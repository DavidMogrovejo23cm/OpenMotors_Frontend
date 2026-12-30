import { useMobile } from '../../hooks/useMobile';
import { DateFilter } from './DateFilter';
/* ─────────────────────────────────────────────
   OpenMotors — Inicio del cliente
   Explica el avance del vehículo en lenguaje sencillo
   y facilita consultar evidencias, historial y mantenimiento.
   ───────────────────────────────────────────── */

import { useEffect, useState, useMemo, useCallback, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Car,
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
import { alertasApi, carrosApi, registrosApi, type AlertaAceiteVehiculoAPI } from '../../lib/api';
import { usePolling } from '../../hooks/usePolling';
import { useArchivoPrivadoUrl } from '../../hooks/useArchivoPrivadoUrl';
import { useAuth } from '../../contexts/AuthContext';
import { whatsappCitaLink } from '../../lib/constants';
import { imagenCarro } from '../../lib/fotos';
import { paginateItems } from '../../lib/pagination';
import type { Carro, RegistroDetalle } from '../../types';
import { fmtDate, fmtMoney, getErrorMsg, serviceDay, toIsoStr } from '../../lib/utils';
import { hasMinSearch, matchesSearch } from '../../lib/search';
import SearchMinHint from '../../components/ui/SearchMinHint';
import Badge, { type BadgeVariant } from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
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
  const [aceiteMap, setAceiteMap] = useState<Record<number, AlertaAceiteVehiculoAPI>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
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
    setLoadError('');
    const [mr, rr, ar] = await Promise.allSettled([
      carrosApi.byUser(uid),
      registrosApi.byClient(uid),
      alertasApi.aceite(),
    ]);
    if (mr.status === 'rejected' || rr.status === 'rejected') {
      const reason = mr.status === 'rejected' ? mr.reason : rr.status === 'rejected' ? rr.reason : null;
      setLoadError(getErrorMsg(reason) || 'No se pudo cargar tu información. Revisa tu conexión e intenta nuevamente.');
    }
    if (mr.status === 'fulfilled') {
      const allCarros: Carro[] = mr.value.data;
      const myCarros = allCarros.filter((m) => m.id_usuario === uid);
      setCarros(myCarros);
      if (rr.status === 'fulfilled') {
        const myPlacas = new Set(myCarros.map((m) => m.placa));
        const allRegistros: RegistroDetalle[] = rr.value.data;
        setRegistros(
          allRegistros
            .filter((r) => myPlacas.has(r.placa))
            .sort((a, b) => toIsoStr(b.fecha).localeCompare(toIsoStr(a.fecha))),
        );
      }
    } else if (rr.status === 'fulfilled') {
      const allRegistros: RegistroDetalle[] = rr.value.data;
      setRegistros(
        [...allRegistros].sort((a, b) => toIsoStr(b.fecha).localeCompare(toIsoStr(a.fecha))),
      );
    }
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

  if (loadError && carros.length === 0 && registros.length === 0) {
    return (
      <StateBlock
        kind="error"
        icon={AlertTriangle}
        title="No pudimos cargar tu resumen"
        description={loadError}
        actionLabel="Reintentar"
        onAction={() => {
          setLoading(true);
          void load();
        }}
      />
    );
  }

  const hasActiveFilter = hasMinSearch(filterPlaca) || (mobile && Boolean(range.from || range.to));

  const searched = hasMinSearch(filterPlaca)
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
  const paginated = paginateItems(filtered, page, 10);
  const primerNombre = user?.nombre_completo?.trim().split(/\s+/)[0] || 'Cliente';

  return (
    <div className="space-y-5 sm:space-y-6 pb-8 [&>header_p.max-w-2xl]:hidden sm:[&>header_p.max-w-2xl]:block">
      {/* Cabecera clara del inicio */}
      <PageHeader
        section="Resumen"
        title={`Hola, ${primerNombre}`}
        description="Consulta cómo va el servicio de tu vehículo, revisa fotos o reportes disponibles y accede a tu historial."
        meta={
          ordenesActivas.length > 0 ? (
            <Badge variant="info" icon={<Wrench size={12} />}>
              {ordenesActivas.length} en el taller
            </Badge>
          ) : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={whatsappCitaLink(
                `Hola! Soy ${user?.nombre_completo ?? 'cliente'} y quiero agendar o consultar sobre mi vehículo en OpenMotors.`,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1C2330] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#242D3D] transition-colors"
            >
              <MessageCircle size={16} className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" /> Agendar / WhatsApp
            </a>
            {carros.length === 0 && (
              <Link
                to="/mi-carro?nuevo=1"
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold bg-[#C81E2B] !text-white hover:bg-[#A11520] transition-colors"
              >
                <Plus size={16} /> Registrar vehículo
              </Link>
            )}
            {carros.length > 0 && (
              <Link
                to="/mi-carro"
                className="hidden md:inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1C2330] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#242D3D]"
              >
                <Car size={16} /> Ver mis vehículos ({carros.length})
              </Link>
            )}
          </div>
        }
      />

      {loadError && (
        <div role="alert" className="rounded-xl border border-red-300 dark:border-red-500/35 bg-red-50 dark:bg-red-500/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle size={17} className="text-[#C81E2B] dark:text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-xs font-medium text-slate-800 dark:text-slate-200">{loadError}</p>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={() => void load()}>
            Reintentar
          </Button>
        </div>
      )}

      {/* 1. Avance actual en lenguaje sencillo */}
      <section className="space-y-3" aria-label="Avance de tus órdenes activas">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          ¿Cómo va tu vehículo?
        </h2>
        {ordenesActivas.length === 0 ? (
          <div className="om-surface p-3.5 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <CheckCircle2 size={18} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Sin vehículos en servicio ahora
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Aquí verás el avance y evidencias cuando ingreses al taller.
              </p>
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
              const abonado = Math.max(0, Number(r.monto_pagado ?? 0));
              const debe = Math.max(0, Number(r.saldo_pendiente ?? r.costo_total - abonado));
              const mostrarDesglosePago =
                abonado > 0 || (r.costo_total > 0 &&
                  (r.estado_pago === 'PARCIAL' || (r.estado === 2 && debe > 0)));
              return (
                <article key={r.id_registro} className="om-surface p-4 sm:p-5 space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <VehiculoFoto
                        ruta={r.ruta_imagen_vehiculo}
                        alt={`${r.marca_vehiculo} ${r.modelo_vehiculo}`}
                        className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-white/10 shrink-0"
                        fallback={
                          <div className="w-12 h-12 rounded-lg bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-500 shrink-0">
                            <Car size={18} aria-hidden="true" />
                          </div>
                        }
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="plate-tag">{r.placa}</span>
                          <OrderStatusBadge estado={r.estado} forClient />
                        </div>
                        <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug">
                          {r.marca_vehiculo} {r.modelo_vehiculo}
                        </p>
                        <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                          {r.tipo_servicio || 'Servicio de taller'}
                        </p>
                      </div>
                    </div>
                  </div>

                  <OrderProgressBar estado={r.estado} forClient />

                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                    {meta.clientExplain}
                  </p>

                  {mostrarDesglosePago && (
                    <div
                      className={`grid ${abonado > 0 ? 'grid-cols-3' : 'grid-cols-2'} gap-2 rounded-lg border border-slate-200/80 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.03] px-3 py-2 text-center`}
                      aria-label="Resumen de pago de la orden"
                    >
                      <div>
                        <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          Total
                        </p>
                        <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                          {fmtMoney(r.costo_total)}
                        </p>
                      </div>
                      {abonado > 0 && <div>
                        <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          Abonado
                        </p>
                        <p className="text-xs sm:text-sm font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {fmtMoney(abonado)}
                        </p>
                      </div>}
                      <div>
                        <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          Debe
                        </p>
                        <p className="text-xs sm:text-sm font-semibold text-[#C81E2B] dark:text-red-400 tabular-nums">
                          {fmtMoney(debe)}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-slate-200 dark:border-white/10">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={13} aria-hidden="true" />
                        {r.fecha_entrega_estimada
                          ? `Entrega estimada: ${fmtDate(r.fecha_entrega_estimada)}`
                          : 'Entrega por confirmar'}
                      </span>
                      {r.costo_total > 0 && !mostrarDesglosePago && (
                        <span>
                          Total: <strong className="text-slate-900 dark:text-white tabular-nums">{fmtMoney(r.costo_total)}</strong> ({pagoLabel})
                        </span>
                      )}
                    </div>
                    <Link
                      to={`/ordenes/${r.id_registro}`}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg bg-[#C81E2B] !text-white text-xs sm:text-sm font-semibold hover:bg-[#A11520] transition-colors w-full sm:w-auto"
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

      {/* 2. Mis vehículos (compacto en móvil + tarjetas completas en escritorio) */}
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
          <>
            {/* Móvil: tarjetas horizontales compactas */}
            <div className="space-y-2.5 md:hidden">
              {carros.map((m) => {
                const alert = oilAlerts.find((a) => a.carro.id_vehiculo === m.id_vehiculo);
                const cfg = URGENCY_CFG[alert?.urgency ?? 'unknown'];
                const foto = imagenCarro(m);
                return (
                  <Link
                    key={m.id_vehiculo}
                    to="/mi-carro"
                    className="om-surface p-3 flex items-center gap-3 min-h-[72px] hover:border-slate-300 dark:hover:border-white/20 transition-colors"
                  >
                    <VehiculoFoto
                      ruta={foto}
                      alt={`${m.marca} ${m.modelo} (${m.placa})`}
                      className="w-14 h-14 rounded-lg object-cover border border-slate-200 dark:border-white/10 shrink-0"
                      fallback={
                        <div className="w-14 h-14 rounded-lg bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-500 shrink-0">
                          <Car size={20} aria-hidden="true" />
                        </div>
                      }
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="plate-tag">{m.placa}</span>
                        <Badge variant={cfg.variant}>{cfg.label}</Badge>
                      </div>
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {m.marca} {m.modelo}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {(m.kilometraje ?? 0).toLocaleString('es-EC')} km
                      </p>
                    </div>
                    <ChevronRight size={18} className="text-slate-400 shrink-0" aria-hidden="true" />
                  </Link>
                );
              })}
            </div>

            {/* Escritorio */}
            <div className="hidden md:grid md:grid-cols-2 xl:grid-cols-3 gap-4">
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
          </>
        )}
      </section>

      {/* 4. Historial de servicios (tarjetas en móvil + tabla en escritorio) */}
      <section className="om-surface overflow-hidden" aria-label="Historial de servicios">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-start justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-white sm:pt-2">
            Historial de servicios ({filtered.length})
          </h2>
          {registros.length > 0 && (
            <div className="w-full sm:w-auto min-w-0">
              <div className="history-tools flex flex-nowrap items-center gap-2 w-full sm:w-auto min-w-0">
                <label htmlFor="history-search" className="sr-only">Placa, vehículo o servicio</label>
                <div className="search-d flex-1 min-w-0 sm:w-72 md:flex-none">
                  <Search size={14} />
                  <input
                    className="gm-input-d w-full"
                    id="history-search"
                    aria-label="Filtrar por placa, vehículo o servicio"
                    placeholder={mobile ? 'Buscar placa o servicio…' : 'Filtrar por placa, vehículo o servicio…'}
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
              <SearchMinHint query={filterPlaca} />
            </div>
          )}
        </div>

        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400 space-y-2.5">
            <p>
              {hasActiveFilter ? 'No hay servicios que coincidan con tu búsqueda.' : 'Aún no tienes servicios registrados.'}
            </p>
            {hasActiveFilter && (
              <div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setFilterPlaca('');
                    setRange({ from: '', to: '' });
                    setPage(1);
                  }}
                >
                  Limpiar filtros
                </Button>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Móvil */}
            <div className="divide-y divide-slate-200 dark:divide-white/10 md:hidden">
              {paginated.items.map((r) => (
                <Link
                  key={r.id_registro}
                  to={`/ordenes/${r.id_registro}`}
                  className="flex w-full items-center justify-between gap-3 p-3.5 min-h-[64px] hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="plate-tag">{r.placa}</span>
                      <OrderStatusBadge estado={r.estado} forClient />
                    </div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {r.tipo_servicio ?? 'Servicio de taller'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {fmtDate(mobile ? serviceDay(r.fecha) : r.fecha)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                      {fmtMoney(r.costo_total)}
                      {Number(r.monto_pagado ?? 0) > 0 && (
                        <span className="block text-xs font-semibold text-emerald-700 dark:text-emerald-400 mt-1">
                          Abonado: {fmtMoney(r.monto_pagado!)}
                        </span>
                      )}
                    </span>
                    <ChevronRight size={16} className="text-slate-400" aria-hidden="true" />
                  </div>
                </Link>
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
                        {Number(r.monto_pagado ?? 0) > 0 && (
                          <span className="block text-xs font-semibold text-emerald-700 dark:text-emerald-400 mt-1">
                            Abonado: {fmtMoney(r.monto_pagado!)}
                          </span>
                        )}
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
