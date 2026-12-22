import { useMobile } from '../../hooks/useMobile';
import { DateFilter } from './DateFilter';
/* ─────────────────────────────────────────────
   OpenMotors — Portal del Cliente
   Explica el avance del vehículo en lenguaje sencillo
   y facilita consultar evidencias, historial y mantenimiento.
   ───────────────────────────────────────────── */

import { useEffect, useState, useMemo, useCallback, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  Car,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileImage,
  Gauge,
  MessageCircle,
  Plus,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import { alertasApi, carrosApi, notificacionesApi, registrosApi, type AlertaAceiteVehiculoAPI, type NotificacionClienteAPI } from '../../lib/api';
import { usePolling } from '../../hooks/usePolling';
import { useArchivoPrivadoUrl } from '../../hooks/useArchivoPrivadoUrl';
import { useAuth } from '../../contexts/AuthContext';
import { whatsappCitaLink } from '../../lib/constants';
import { imagenCarro } from '../../lib/fotos';
import { paginateItems } from '../../lib/pagination';
import type { Carro, RegistroDetalle } from '../../types';
import { fmtDate, fmtMoney, serviceDay, toIsoStr } from '../../lib/utils';
import { matchesSearch } from '../../lib/search';
import Badge, { type BadgeVariant } from '../../components/ui/Badge';
import Pagination from '../../components/ui/Pagination';
import {
  PageHeader,
  StateBlock,
  OrderStatusBadge,
  OrderProgressBar,
  getOrderStateMeta,
} from '../../components/ui/WorkshopUI';

function VehiculoFoto({
  ruta,
  alt,
  className,
  fallback = null,
}: {
  ruta?: string | null;
  alt: string;
  className: string;
  fallback?: ReactNode;
}) {
  const clean = ruta && ruta !== 'Desconocido' && ruta.trim() !== '' ? ruta.trim() : null;
  const { urlFirmada, loading } = useArchivoPrivadoUrl(clean);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [clean]);

  if (!clean) return <>{fallback}</>;
  if (loading) return <div className={`${className} skeleton-d`} aria-hidden="true" />;
  if (!urlFirmada || imgError) return <>{fallback}</>;

  return (
    <img
      src={urlFirmada}
      alt={alt}
      className={className}
      onError={() => setImgError(true)}
    />
  );
}

const URGENCY_CFG: Record<
  'overdue' | 'due' | 'soon' | 'ok' | 'unknown',
  { label: string; variant: BadgeVariant; barColor: string }
> = {
  overdue: { label: 'Cambio vencido', variant: 'danger', barColor: '#C81E2B' },
  due:     { label: 'Próximo a cambiar', variant: 'warning', barColor: '#D97706' },
  soon:    { label: 'Revisar pronto', variant: 'info', barColor: '#2563EB' },
  ok:      { label: 'Aceite al día', variant: 'success', barColor: '#15803D' },
  unknown: { label: 'Sin registro', variant: 'default', barColor: '#64748B' },
};

export default function PortalClientePage() {
  const { user } = useAuth();
  const [carros, setCarros] = useState<Carro[]>([]);
  const [registros, setRegistros] = useState<RegistroDetalle[]>([]);
  const [notifs, setNotifs] = useState<NotificacionClienteAPI[]>([]);
  const [aceiteMap, setAceiteMap] = useState<Record<number, AlertaAceiteVehiculoAPI>>({});
  const [loading, setLoading] = useState(true);
  const mobile = useMobile();
  const [range, setRange] = useState({ from: '', to: '' });
  const [filterPlaca, setFilterPlaca] = useState('');
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    const uid = user?.id_usuario;
    if (uid == null) {
      setLoading(false);
      return;
    }
    const [mr, rr, nr, ar] = await Promise.allSettled([
      carrosApi.byUser(uid),
      registrosApi.byClient(uid),
      notificacionesApi.list(),
      alertasApi.aceite(),
    ]);
    const allCarros: Carro[] = mr.status === 'fulfilled' ? mr.value.data : [];
    const allRegistros: RegistroDetalle[] = rr.status === 'fulfilled' ? rr.value.data : [];
    const myCarros = allCarros.filter((m) => m.id_usuario === uid);
    const myPlacas = new Set(myCarros.map((m) => m.placa));
    const myRegistros = allRegistros
      .filter((r) => myPlacas.has(r.placa))
      .sort((a, b) => toIsoStr(b.fecha).localeCompare(toIsoStr(a.fecha)));

    setCarros(myCarros);
    setRegistros(myRegistros);
    if (nr.status === 'fulfilled') setNotifs(nr.value.data ?? []);
    if (ar.status === 'fulfilled' && Array.isArray(ar.value.data)) {
      const map: Record<number, AlertaAceiteVehiculoAPI> = {};
      ar.value.data.forEach((a) => {
        map[a.id_vehiculo] = a;
      });
      setAceiteMap(map);
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  usePolling(load, { intervalMs: 25_000 });

  const ordenesActivas = useMemo(
    () => registros.filter((r) => r.estado < 3),
    [registros],
  );

  const oilAlerts = useMemo(
    () =>
      carros.map((m) => {
        const st = aceiteMap[m.id_vehiculo];
        if (!st || !st.registrado) {
          return {
            carro: m,
            pct: 0,
            urgency: 'unknown' as const,
            aceite: null as string | null,
            intervaloKm: 5000,
            proximoCambioKm: 0,
            kmRestante: 0,
            kmExcedido: 0,
          };
        }
        const urgency =
          st.estado === 'VENCIDO'
            ? ('overdue' as const)
            : st.estado === 'PROXIMO'
              ? ('due' as const)
              : ('ok' as const);
        return {
          carro: m,
          pct: Math.max(0, Math.min(100, st.porcentajeDesgaste)),
          urgency,
          aceite: st.aceiteUtilizado,
          intervaloKm: st.intervaloKm,
          proximoCambioKm: st.proximoCambioKm,
          kmRestante: st.kmRestante,
          kmExcedido: st.kmExcedido,
        };
      }),
    [carros, aceiteMap],
  );



  if (loading) {
    return (
      <div className="space-y-4">
        <div className="skeleton-d h-16 w-72" />
        {[1, 2, 3].map((i) => (
          <div key={i} className="skeleton-d h-28" />
        ))}
      </div>
    );
  }

  const searched = filterPlaca.trim()
    ? registros.filter((r) =>
        matchesSearch(filterPlaca, [
          r.placa,
          r.tipo_servicio,
          r.marca_vehiculo,
          r.modelo_vehiculo,
          r.id_registro,
        ]),
      )
    : registros;

  const filtered = mobile ? searched.filter(r => {
    const day = serviceDay(r.fecha);
    return (!range.from || day >= range.from) && (!range.to || (!!day && day <= range.to));
  }) : searched;
  const gastoTotal = filtered.reduce((s, r) => s + (r.costo_total ?? 0), 0);
  const paginated = paginateItems(filtered, page, 10);
  const unreadNotifs = notifs.filter((n) => !n.leida).length;

  return (
    <div className="space-y-6 pb-8">
      {/* Cabecera clara del portal */}
      <PageHeader
        section="Portal del cliente"
        title={`Hola, ${user?.nombre_completo?.split(' ')[0] ?? 'Cliente'}`}
        description="Consulta cómo va el servicio de tu vehículo, revisa fotos o reportes disponibles y accede a tu historial."
        meta={
          <Badge variant={ordenesActivas.length > 0 ? 'info' : 'success'} icon={ordenesActivas.length > 0 ? <Wrench size={12} /> : <CheckCircle2 size={12} />}>
            {ordenesActivas.length > 0
              ? `${ordenesActivas.length} en el taller`
              : 'Sin trabajos pendientes'}
          </Badge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={whatsappCitaLink(
                `Hola! Soy ${user?.nombre_completo ?? 'cliente'} y quiero agendar o consultar sobre mi vehículo en OpenMotors.`,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-600 !text-white hover:bg-emerald-700 transition-colors"
            >
              <MessageCircle size={16} aria-hidden="true" /> Agendar / WhatsApp
            </a>
            <Link
              to="/mi-carro?nuevo=1"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold bg-[#C81E2B] !text-white hover:bg-[#A11520] transition-colors"
            >
              <Plus size={16} /> Registrar vehículo
            </Link>
            <Link
              to="/mi-carro"
              className="hidden md:inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1C2330] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#242D3D]"
            >
              <Car size={16} /> Ver mis vehículos ({carros.length})
            </Link>
          </div>
        }
      />

      {/* 1. Avance actual en lenguaje sencillo */}
      <section className="space-y-3" aria-label="Avance de tus órdenes activas">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          ¿Cómo va tu vehículo?
        </h2>
        {ordenesActivas.length === 0 ? (
          <div className="om-surface p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <CheckCircle2 size={20} aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  No tienes vehículos en servicio en este momento
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Cuando ingreses tu vehículo a OpenMotors, aquí verás cada paso del trabajo y las fotos de evidencia.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {ordenesActivas.map((r) => {
              const meta = getOrderStateMeta(r.estado);
              const pagoLabel =
                r.estado_pago === 'PAGADO'
                  ? 'Pagado'
                  : r.estado_pago === 'PARCIAL'
                    ? 'Abono registrado'
                    : 'Pendiente de pago';
              const pagoVar: BadgeVariant =
                r.estado_pago === 'PAGADO'
                  ? 'success'
                  : r.estado_pago === 'PARCIAL'
                    ? 'info'
                    : 'warning';
              return (
                <article key={r.id_registro} className="om-surface p-4 sm:p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <VehiculoFoto
                        ruta={r.ruta_imagen_vehiculo}
                        alt={`${r.marca_vehiculo} ${r.modelo_vehiculo}`}
                        className="w-14 h-14 rounded-lg object-cover border border-slate-200 dark:border-white/10 shrink-0"
                        fallback={
                          <div className="w-14 h-14 rounded-lg bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-500 shrink-0">
                            <Car size={20} aria-hidden="true" />
                          </div>
                        }
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="plate-tag">{r.placa}</span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            Orden #{r.id_registro} · Ingreso {fmtDate(mobile ? serviceDay(r.fecha) : r.fecha)}
                          </span>
                        </div>
                        <p className="text-base font-bold text-slate-900 dark:text-white">
                          {r.marca_vehiculo} {r.modelo_vehiculo} — {r.tipo_servicio || 'Servicio de taller'}
                        </p>
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          {meta.clientExplain}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap sm:flex-col items-start sm:items-end gap-1.5 shrink-0 max-w-full">
                      <OrderStatusBadge estado={r.estado} forClient />
                      <Badge variant={pagoVar}>{pagoLabel}</Badge>
                    </div>
                  </div>

                  <OrderProgressBar estado={r.estado} forClient />

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-white/10">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={13} aria-hidden="true" />
                        {r.fecha_entrega_estimada
                          ? `Entrega estimada: ${fmtDate(r.fecha_entrega_estimada)}`
                          : 'Fecha de entrega por confirmar'}
                      </span>
                      {r.costo_total > 0 && (
                        <span>
                          Total: <strong className="text-slate-900 dark:text-white tabular-nums">{fmtMoney(r.costo_total)}</strong>
                        </span>
                      )}
                    </div>
                    <Link
                      to={`/ordenes/${r.id_registro}`}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-4 py-2 rounded-lg bg-[#C81E2B] !text-white text-xs sm:text-sm font-semibold hover:bg-[#A11520] transition-colors w-full sm:w-auto"
                    >
                      <FileImage size={15} /> Ver detalle y evidencias <ArrowRight size={14} />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. Actualizaciones y avisos */}
      {notifs.length > 0 && (
        <section className="om-surface p-4 sm:p-5 space-y-3" aria-label="Actualizaciones de tus órdenes">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Bell size={15} className="text-[#C81E2B]" aria-hidden="true" />
              Avisos del taller
            </h2>
            {unreadNotifs > 0 && <Badge variant="gold">{unreadNotifs} sin leer</Badge>}
          </div>
          <div className="space-y-2">
            {notifs.slice(0, 6).map((n) => (
              <div
                key={n.id_notificacion}
                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-lg px-3.5 py-2.5 border text-xs ${
                  n.leida
                    ? 'bg-slate-50/70 dark:bg-white/[0.02] border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
                    : 'bg-[#FDF2F2] dark:bg-[#C81E2B]/15 border-[#F5C2C7] dark:border-[#C81E2B]/35 text-slate-900 dark:text-white'
                }`}
              >
                <div className="min-w-0">
                  <p className="font-bold">{n.titulo}</p>
                  <p className="text-slate-600 dark:text-slate-300 mt-0.5">{n.mensaje}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {n.id_registro && (
                    <Link
                      to={`/ordenes/${n.id_registro}`}
                      className="inline-flex items-center min-h-[44px] sm:min-h-[36px] px-2 font-bold text-[#C81E2B] dark:text-red-400 hover:underline"
                    >
                      Ver orden →
                    </Link>
                  )}
                  {!n.leida && (
                    <button
                      type="button"
                      onClick={() => {
                        notificacionesApi.marcarLeida(n.id_notificacion).catch(() => {});
                        setNotifs((prev) =>
                          prev.map((x) =>
                            x.id_notificacion === n.id_notificacion ? { ...x, leida: true } : x,
                          ),
                        );
                      }}
                      className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-2 font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      <Check size={13} /> Marcar leída
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3. Mis vehículos con foto real y próximo cambio de aceite */}
      <section className="space-y-3" aria-label="Mis vehículos">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Mis vehículos ({carros.length})
          </h2>
          <Link
            to="/mi-carro"
            className="min-h-[44px] sm:min-h-[36px] px-1 text-xs font-semibold text-[#C81E2B] dark:text-red-400 hover:underline inline-flex items-center gap-1"
          >
            Administrar mis vehículos <ChevronRight size={13} />
          </Link>
        </div>

        {carros.length === 0 ? (
          <StateBlock
            kind="empty"
            icon={Car}
            title="Aún no tienes vehículos registrados"
            description="Registra tu vehículo en tu cuenta para consultar su historial y llevar el control de mantenimiento."
            actionLabel="Registrar vehículo"
            actionTo="/mi-carro?nuevo=1"
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {carros.map((m) => {
              const alert = oilAlerts.find((a) => a.carro.id_vehiculo === m.id_vehiculo);
              const cfg = URGENCY_CFG[alert?.urgency ?? 'unknown'];
              const pct = alert?.pct ?? 0;
              const foto = imagenCarro(m);
              return (
                <article key={m.id_vehiculo} className="om-surface overflow-hidden flex flex-col">
                  <VehiculoFoto
                    ruta={foto}
                    alt={`${m.marca} ${m.modelo} (${m.placa})`}
                    className="h-36 w-full object-cover border-b border-slate-200 dark:border-white/10"
                  />
                  <div className="p-4 space-y-3 flex-1 flex flex-col">
                    <div className="flex items-center justify-between gap-2">
                      <span className="plate-tag">{m.placa}</span>
                      <Badge variant={cfg.variant}>{cfg.label}</Badge>
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-white">
                        {m.marca} {m.modelo}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Año {m.anio} · {m.tipo_vehiculo} · {(m.kilometraje ?? 0).toLocaleString('es-EC')} km
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-white/10 mt-auto space-y-1.5">
                      <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400">
                        <span>Aceite de motor</span>
                        <span className="font-semibold tabular-nums">
                          {alert?.urgency === 'unknown' ? 'Sin registro' : `${pct}%`}
                        </span>
                      </div>
                      {alert?.urgency === 'unknown' ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Se activará el recordatorio automáticamente a partir de tu próximo cambio de aceite en el taller.
                        </p>
                      ) : (
                        <>
                          <div className="prog-bar">
                            <div
                              className="prog-bar-fill"
                              style={{ width: `${pct}%`, backgroundColor: cfg.barColor }}
                            />
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {alert?.urgency === 'overdue'
                              ? alert.kmExcedido > 0
                                ? `Excedido por ${alert.kmExcedido.toLocaleString('es-EC')} km · tocaba a los ${alert.proximoCambioKm.toLocaleString('es-EC')} km`
                                : `Toca cambio ahora (${alert.proximoCambioKm.toLocaleString('es-EC')} km)`
                              : `Próximo cambio: ${alert?.proximoCambioKm.toLocaleString('es-EC')} km (faltan ${alert?.kmRestante.toLocaleString('es-EC')} km)`}
                          </p>
                          {alert?.aceite && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              Aceite: <strong className="text-slate-700 dark:text-slate-200">{alert.aceite}</strong>
                            </p>
                          )}
                        </>
                      )}
                    </div>

                    <div className="pt-2">
                      <Link
                        to="/mi-carro"
                        className="inline-flex items-center justify-center gap-1.5 w-full min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/[0.04] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors"
                      >
                        <Gauge size={14} aria-hidden="true" /> Ver / actualizar km <ChevronRight size={14} aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Historial de servicios (tarjetas en móvil + tabla en escritorio) */}
      <section className="om-surface overflow-hidden" aria-label="Historial de servicios">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Historial de servicios ({filtered.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Total acumulado: <strong className="text-slate-800 dark:text-slate-200 tabular-nums">{fmtMoney(gastoTotal)}</strong>
            </p>
          </div>
          {registros.length > 0 && (
            <div className="history-tools flex flex-wrap gap-2 w-full sm:w-auto min-w-0 md:contents">
              {mobile && <label htmlFor="history-search" className="w-full text-sm font-medium">Placa, vehículo o servicio</label>}
              <div className="search-d flex-1 min-w-0 sm:w-72 md:flex-none">
                <Search size={14} />
                <input
                  className="gm-input-d w-full"
                  id="history-search"
                  aria-label="Filtrar por placa, vehículo o servicio"
                  placeholder={mobile ? "Buscar…" : "Filtrar por placa, vehículo o servicio…"}
                  value={filterPlaca}
                  onChange={(e) => {
                    setFilterPlaca(e.target.value);
                    setPage(1);
                  }}
                />
                {filterPlaca && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilterPlaca('');
                      setPage(1);
                    }}
                    aria-label="Limpiar filtro"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
              {mobile && <DateFilter value={range} onChange={next => { setRange(next); setPage(1); }} />}
            </div>
          )}
        </div>

        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {filterPlaca || (mobile && (range.from || range.to)) ? 'No hay servicios que coincidan con tu búsqueda.' : 'Aún no tienes servicios registrados.'}
          </div>
        ) : (
          <>
            {/* Móvil */}
            <div className="divide-y divide-slate-200 dark:divide-white/10 md:hidden">
              {paginated.items.map((r) => (
                <div key={r.id_registro} className="p-4 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <span className="plate-tag">{r.placa}</span>
                      <p className="text-sm font-bold text-slate-900 dark:text-white mt-1 break-words">
                        {r.tipo_servicio ?? 'Servicio de taller'}
                      </p>
                      <p className="text-xs text-slate-500">{fmtDate(mobile ? serviceDay(r.fecha) : r.fecha)}</p>
                    </div>
                    <div className="max-w-full">
                      <OrderStatusBadge estado={r.estado} forClient />
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                      {fmtMoney(r.costo_total)}
                    </span>
                    <Link
                      to={`/ordenes/${r.id_registro}`}
                      className="inline-flex items-center min-h-[44px] sm:min-h-[36px] px-2 text-xs font-semibold text-[#C81E2B] dark:text-red-400 hover:underline"
                    >
                      Ver detalle y evidencias →
                    </Link>
                  </div>
                </div>
              ))}
            </div>

            {/* Escritorio */}
            <div className="hidden md:block overflow-x-auto dark-scroll">
              <table className="gm-table-d">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Vehículo</th>
                    <th>Servicio</th>
                    <th>Estado</th>
                    <th>Pago</th>
                    <th className="text-right">Total</th>
                    <th>Detalle</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.items.map((r) => (
                    <tr key={r.id_registro}>
                      <td className="text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {fmtDate(mobile ? serviceDay(r.fecha) : r.fecha)}
                      </td>
                      <td>
                        <span className="plate-tag">{r.placa}</span>
                      </td>
                      <td className="font-medium text-slate-800 dark:text-slate-200">
                        {r.tipo_servicio ?? 'Servicio de taller'}
                      </td>
                      <td>
                        <OrderStatusBadge estado={r.estado} forClient />
                      </td>
                      <td>
                        <Badge
                          variant={
                            r.estado_pago === 'PAGADO'
                              ? 'success'
                              : r.estado_pago === 'PARCIAL'
                                ? 'info'
                                : 'warning'
                          }
                        >
                          {r.estado_pago === 'PAGADO'
                            ? 'Pagado'
                            : r.estado_pago === 'PARCIAL'
                              ? 'Parcial'
                              : 'Pendiente'}
                        </Badge>
                      </td>
                      <td className="text-right font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                        {fmtMoney(r.costo_total)}
                      </td>
                      <td>
                        <Link
                          to={`/ordenes/${r.id_registro}`}
                          className="text-xs font-semibold text-[#C81E2B] dark:text-red-400 hover:underline whitespace-nowrap"
                        >
                          Ver seguimiento →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {filtered.length > 10 && (
              <Pagination
                total={filtered.length}
                page={paginated.page}
                pageSize={10}
                onPageChange={setPage}
                itemLabel="servicios"
                className="rounded-none border-0 border-t border-slate-200 dark:border-white/10"
              />
            )}
          </>
        )}
      </section>
    </div>
  );
}
