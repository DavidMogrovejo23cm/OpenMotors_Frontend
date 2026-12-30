/* ─────────────────────────────────────────────
   OpenMotors — Vista pública privada de seguimiento (HU-58)
   Accesible solo con token vigente no revocado, en modo solo lectura.
   Lenguaje sencillo y evidencias claras para el cliente.
   ───────────────────────────────────────────── */

import { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Car,
  CheckCircle2,
  Clock,
  FileText,
  Image as ImageIcon,
  Package,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { seguimientoApi, resolverUrlArchivoPrivado } from '../../lib/api';
import { hasRouterHistory } from '../../lib/navigation';
import { fmtDate, fmtMoney, getErrorMsg } from '../../lib/utils';
import Badge from '../../components/ui/Badge';
import {
  OrderProgressBar,
  OrderStatusBadge,
  getOrderStateMeta,
} from '../../components/ui/WorkshopUI';

interface SeguimientoData {
  solo_lectura: boolean;
  expira_en?: string | null;
  evidencias?: Array<{ etapa: string; etiqueta: string; url: string }>;
  orden: {
    id_registro: number;
    fecha?: string | null;
    fecha_entrega_estimada?: string | null;
    horas_estimadas?: number | null;
    estado: number;
    estado_etiqueta: string;
    estado_pago: string;
    costo_total: number;
    monto_pagado: number;
    saldo_pendiente: number;
    descripcion?: string | null;
  };
  vehiculo?: {
    placa?: string | null;
    marca?: string | null;
    modelo?: string | null;
    anio?: number | null;
    color?: string | null;
  } | null;
  trabajos: Array<{ titulo: string; descripcion?: string | null; tipo: string; estado: string; horas_estimadas?: number | null }>;
  repuestos_consumidos: Array<{ nombre: string; cantidad_consumida: number; unidad_medida?: string; pvp_unitario: number; subtotal_estimado: number }>;
  recomendaciones: Array<{ prioridad: string; descripcion: string; fecha?: string | null }>;
  bitacoras: Array<{ fecha?: string | null; descripcion_trabajo: string; lista_fotos?: string[] }>;
  entrega?: { fecha_entrega?: string | null; persona_recibe?: string | null; kilometraje_salida?: number | null } | null;
}

function fmtDateTime(iso?: string | null): string {
  if (!iso) return 'Por confirmar';
  const datePart = fmtDate(iso);
  const timeMatch = iso.match(/T(\d{2}:\d{2})/);
  return timeMatch ? `${datePart}, ${timeMatch[1]}` : datePart;
}

export default function SeguimientoPublicoPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<SeguimientoData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const handleBack = () => {
    if (hasRouterHistory()) navigate(-1);
    else navigate('/login');
  };

  useEffect(() => {
    if (!token) {
      setError('Enlace inválido');
      setLoading(false);
      return;
    }
    seguimientoApi
      .consultar(token)
      .then((res) => setData(res.data as SeguimientoData))
      .catch((err) => setError(getErrorMsg(err)))
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F5F7] dark:bg-[#0E1117] p-6">
        <p className="text-sm text-slate-600 dark:text-slate-400">Cargando seguimiento de tu vehículo…</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F5F7] dark:bg-[#0E1117] p-6">
        <div className="max-w-md w-full om-surface p-6 text-center space-y-3">
          <ShieldAlert size={34} className="mx-auto text-[#C81E2B]" />
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Enlace no disponible</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {error ?? 'Este enlace expiró o fue desactivado por el taller.'}
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1C2330] text-slate-700 dark:text-slate-200"
            >
              <ArrowLeft size={14} /> Volver
            </button>
            <Link to="/login" className="inline-flex items-center min-h-[44px] px-2 text-sm font-semibold text-[#C81E2B] hover:underline">
              Iniciar sesión
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const {
    orden,
    vehiculo,
    trabajos,
    repuestos_consumidos,
    recomendaciones,
    bitacoras,
    entrega,
    evidencias = [],
  } = data;

  const stateMeta = getOrderStateMeta(orden.estado);
  const pagoLabel =
    orden.estado_pago === 'PAGADO'
      ? 'Pagado'
      : orden.estado_pago === 'PARCIAL'
        ? 'Abono registrado'
        : 'Pendiente';

  return (
    <div className="min-h-screen bg-[#F4F5F7] dark:bg-[#0E1117] py-6 sm:py-8 px-4">
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <button
            type="button"
            onClick={handleBack}
            className="justify-self-start inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/15 bg-white dark:bg-[#161B24] text-slate-700 dark:text-slate-200 hover:bg-slate-50 transition-colors"
          >
            <ArrowLeft size={14} /> Volver
          </button>
          <span className="justify-self-center font-brand text-xl tracking-wide text-slate-900 dark:text-white">
            OPEN<span className="text-[#C81E2B]">MOTORS</span>
          </span>
          <span aria-hidden="true" />
        </div>

        {/* Resumen principal en lenguaje claro */}
        <section className="om-surface p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Seguimiento de servicio · Orden #{orden.id_registro}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
                  {vehiculo ? `${vehiculo.marca ?? ''} ${vehiculo.modelo ?? ''}`.trim() : 'Tu vehículo'}
                </h1>
                {vehiculo?.placa && <span className="plate-tag">{vehiculo.placa}</span>}
              </div>
              {vehiculo && (
                <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Car size={13} aria-hidden="true" />
                  {[vehiculo.anio && `Año ${vehiculo.anio}`, vehiculo.color].filter(Boolean).join(' · ')}
                </p>
              )}
              <p className="text-sm text-slate-700 dark:text-slate-300 pt-1">
                {stateMeta.clientExplain}
              </p>
            </div>
            <div className="flex flex-wrap sm:flex-col items-start sm:items-end gap-1.5 shrink-0">
              <OrderStatusBadge estado={orden.estado} forClient />
              <Badge variant={orden.estado_pago === 'PAGADO' ? 'success' : 'warning'}>
                Pago: {pagoLabel}
              </Badge>
            </div>
          </div>

          <OrderProgressBar estado={orden.estado} forClient />

          {(orden.fecha_entrega_estimada || orden.horas_estimadas != null) && (
            <div className="pt-3 border-t border-slate-200 dark:border-white/10 flex flex-wrap gap-4 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Clock size={14} className="text-slate-400" aria-hidden="true" />
                Entrega estimada: <strong>{fmtDateTime(orden.fecha_entrega_estimada)}</strong>
              </span>
              {orden.horas_estimadas != null && (
                <span>
                  Tiempo estimado: <strong>{orden.horas_estimadas} h</strong>
                </span>
              )}
            </div>
          )}
        </section>

        {/* Resumen económico */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="om-surface p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total del servicio</p>
            <p className="text-xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-1">
              {fmtMoney(orden.costo_total)}
            </p>
          </div>
          <div className="om-surface p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Abonado</p>
            <p className="text-xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
              {fmtMoney(orden.monto_pagado)}
            </p>
          </div>
          <div className="om-surface p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Saldo pendiente</p>
            <p className={`text-xl font-extrabold tabular-nums mt-1 ${orden.saldo_pendiente > 0 ? 'text-[#C81E2B] dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
              {fmtMoney(orden.saldo_pendiente)}
            </p>
          </div>
        </div>

        {/* Evidencias y fotos */}
        {evidencias.length > 0 && (
          <section className="om-surface p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ImageIcon size={16} className="text-[#C81E2B]" aria-hidden="true" />
              Fotos y reportes de tu vehículo ({evidencias.length})
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {evidencias.map((ev, idx) => {
                const resolved = resolverUrlArchivoPrivado(ev.url);
                const isPdf = ev.url.toLowerCase().split('?')[0].endsWith('.pdf');
                return (
                  <div key={idx} className="border border-slate-200 dark:border-white/10 rounded-lg p-2 space-y-1.5 bg-slate-50 dark:bg-white/[0.02]">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">{ev.etiqueta}</p>
                    {isPdf ? (
                      <div className="flex flex-col gap-1 text-xs py-1">
                        <a href={resolved} target="_blank" rel="noreferrer" className="inline-flex items-center min-h-[44px] px-1 text-[#C81E2B] dark:text-red-400 font-semibold underline">
                          Abrir reporte PDF
                        </a>
                        <a
                          href={`${resolved}${resolved.includes('?') ? '&' : '?'}download=1`}
                          download
                          className="inline-flex items-center min-h-[44px] px-1 text-slate-600 dark:text-slate-400 underline"
                        >
                          Descargar archivo
                        </a>
                      </div>
                    ) : (
                      <a href={resolved} target="_blank" rel="noreferrer" className="block">
                        <img src={resolved} alt={ev.etiqueta} className="h-28 w-full object-cover rounded-md" />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Trabajos realizados */}
        {trabajos.length > 0 && (
          <section className="om-surface p-5 space-y-2.5">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Wrench size={15} className="text-slate-500" aria-hidden="true" /> Trabajos realizados
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-white/10">
              {trabajos.map((t, idx) => (
                <div key={idx} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">{t.titulo}</p>
                    {t.descripcion && <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{t.descripcion}</p>}
                  </div>
                  <Badge className="shrink-0" variant={t.estado === 'COMPLETADO' ? 'success' : t.estado === 'EN_PROCESO' ? 'info' : 'default'}>
                    {t.estado.replace('_', ' ')}
                  </Badge>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Repuestos instalados */}
        {repuestos_consumidos.length > 0 && (
          <section className="om-surface p-5 space-y-2.5">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Package size={15} className="text-slate-500" aria-hidden="true" /> Repuestos instalados
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-white/10">
              {repuestos_consumidos.map((r, idx) => (
                <div key={idx} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="text-slate-700 dark:text-slate-200">
                    {r.nombre} ({r.cantidad_consumida} {r.unidad_medida ?? 'u.'})
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white tabular-nums shrink-0">
                    {fmtMoney(r.subtotal_estimado)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Avances del taller (incluye fotos de bitácora si existen) */}
        {bitacoras.length > 0 && (
          <section className="om-surface p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Avances del taller</h2>
            <div className="divide-y divide-slate-100 dark:divide-white/10">
              {bitacoras.map((b, idx) => (
                <div key={idx} className="py-3 first:pt-0 last:pb-0 text-sm space-y-2">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{fmtDateTime(b.fecha)}</p>
                  <p className="text-slate-800 dark:text-slate-200">{b.descripcion_trabajo}</p>
                  {b.lista_fotos && b.lista_fotos.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {b.lista_fotos.map((url, fi) => {
                        const resolved = resolverUrlArchivoPrivado(url);
                        return (
                          <a key={fi} href={resolved} target="_blank" rel="noreferrer">
                            <img
                              src={resolved}
                              alt={`Evidencia de avance ${fi + 1}`}
                              className="h-20 w-24 object-cover rounded-md border border-slate-200 dark:border-white/10"
                            />
                          </a>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Recomendaciones técnicas */}
        {recomendaciones.length > 0 && (
          <section className="om-surface p-5 space-y-2.5">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <FileText size={15} className="text-slate-500" aria-hidden="true" /> Recomendaciones para tu vehículo
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-white/10">
              {recomendaciones.map((rec, idx) => (
                <div key={idx} className="py-2.5 text-sm flex items-start gap-2.5">
                  <Badge className="shrink-0" variant={rec.prioridad === 'URGENTE' ? 'danger' : rec.prioridad === 'PREVENTIVA' ? 'warning' : 'info'}>
                    {rec.prioridad}
                  </Badge>
                  <span className="text-slate-700 dark:text-slate-200">{rec.descripcion}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {entrega && (
          <div className="rounded-xl p-4 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-sm text-emerald-900 dark:text-emerald-200 flex items-center gap-2.5">
            <CheckCircle2 size={18} className="shrink-0" aria-hidden="true" />
            <span>
              Entregado a <strong>{entrega.persona_recibe}</strong> el {fmtDateTime(entrega.fecha_entrega)} (
              {(entrega.kilometraje_salida ?? 0).toLocaleString('es-EC')} km).
            </span>
          </div>
        )}

        <p className="text-center text-xs text-slate-500 dark:text-slate-400 pb-4">
          Vista de seguimiento en solo lectura · OpenMotors
          {data.expira_en ? ` · Enlace válido hasta ${fmtDateTime(data.expira_en)}` : ''}
        </p>
      </div>
    </div>
  );
}
