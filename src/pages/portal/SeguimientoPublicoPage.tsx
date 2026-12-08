/* ─────────────────────────────────────────────
   OpenMotors — Vista pública privada de seguimiento (HU-58)
   Accesible solo con token vigente no revocado, en modo solo lectura.
   ───────────────────────────────────────────── */
import { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Car, CheckCircle, Clock, FileText, Image as ImageIcon, Package, ShieldAlert, Wrench } from 'lucide-react';
import { seguimientoApi, resolverUrlArchivoPrivado } from '../../lib/api';
import { hasRouterHistory } from '../../lib/navigation';
import { fmtMoney, getErrorMsg } from '../../lib/utils';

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
    seguimientoApi.consultar(token)
      .then((res) => setData(res.data as SeguimientoData))
      .catch((err) => setError(getErrorMsg(err)))
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0c0f17] p-6">
        <p className="text-sm text-slate-500">Cargando seguimiento de orden…</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0c0f17] p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center space-y-3">
          <ShieldAlert size={32} className="mx-auto text-red-500" />
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Enlace no disponible</h1>
          <p className="text-sm text-slate-500">{error ?? 'El enlace expiró o fue revocado.'}</p>
          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ArrowLeft size={13} /> Volver
            </button>
            <Link to="/login" className="inline-block text-sm font-semibold text-[#D62828] hover:underline">
              Ir al portal de clientes
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { orden, vehiculo, trabajos, repuestos_consumidos, recomendaciones, bitacoras, entrega, evidencias = [] } = data;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0c0f17] py-8 px-4">
      <div className="max-w-3xl mx-auto space-y-5">
        <div>
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <ArrowLeft size={14} /> Volver
          </button>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#D62828]">Open Motors · Seguimiento de Orden</p>
            <h1 className="text-xl font-black text-slate-900 dark:text-white mt-1">
              Orden #{orden.id_registro} · {vehiculo?.placa ?? 'Vehículo'}
            </h1>
            {vehiculo && (
              <p className="text-sm text-slate-500 flex items-center gap-1.5 mt-0.5">
                <Car size={14} /> {vehiculo.marca} {vehiculo.modelo} {vehiculo.anio ?? ''} {vehiculo.color ? `· ${vehiculo.color}` : ''}
              </p>
            )}
          </div>
          <div className="text-right space-y-1">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-red-50 text-[#D62828] dark:bg-red-950/40">
              <CheckCircle size={13} /> {orden.estado_etiqueta}
            </span>
            <p className="text-xs text-slate-500">Pago: <strong>{orden.estado_pago}</strong></p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500">Total orden</p>
            <p className="text-lg font-black text-slate-900 dark:text-white">{fmtMoney(orden.costo_total)}</p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500">Abonado</p>
            <p className="text-lg font-black text-emerald-600">{fmtMoney(orden.monto_pagado)}</p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500">Saldo pendiente</p>
            <p className="text-lg font-black text-amber-600">{fmtMoney(orden.saldo_pendiente)}</p>
          </div>
        </div>

        {(orden.fecha_entrega_estimada || orden.horas_estimadas) && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap gap-4 text-sm text-slate-700 dark:text-slate-300">
            <span className="flex items-center gap-1.5"><Clock size={15} /> Entrega estimada: <strong>{orden.fecha_entrega_estimada?.slice(0, 16).replace('T', ' ') ?? 'Por definir'}</strong></span>
            {orden.horas_estimadas != null && <span>Tiempo estimado: <strong>{orden.horas_estimadas} h</strong></span>}
          </div>
        )}

        {trabajos.length > 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2"><Wrench size={15} /> Trabajos registrados</h2>
            {trabajos.map((t, idx) => (
              <div key={idx} className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800 pt-2 text-sm">
                <div>
                  <p className="font-semibold text-slate-800 dark:text-slate-200">{t.titulo}</p>
                  {t.descripcion && <p className="text-xs text-slate-500">{t.descripcion}</p>}
                </div>
                <span className="text-xs font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{t.estado}</span>
              </div>
            ))}
          </div>
        )}

        {repuestos_consumidos.length > 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2"><Package size={15} /> Repuestos instalados</h2>
            {repuestos_consumidos.map((r, idx) => (
              <div key={idx} className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800 pt-2 text-sm">
                <span>{r.nombre} ({r.cantidad_consumida} {r.unidad_medida ?? 'UNIDAD'})</span>
                <span className="font-semibold">{fmtMoney(r.subtotal_estimado)}</span>
              </div>
            ))}
          </div>
        )}

        {recomendaciones.length > 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2"><FileText size={15} /> Recomendaciones técnicas</h2>
            {recomendaciones.map((rec, idx) => (
              <div key={idx} className="border-t border-slate-100 dark:border-slate-800 pt-2 text-sm">
                <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded mr-2 ${rec.prioridad === 'URGENTE' ? 'bg-red-100 text-red-700' : rec.prioridad === 'PREVENTIVA' ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-700'}`}>
                  {rec.prioridad}
                </span>
                <span>{rec.descripcion}</span>
              </div>
            ))}
          </div>
        )}

        {evidencias.length > 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2"><ImageIcon size={15} /> Evidencias y reportes</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {evidencias.map((ev, idx) => {
                const resolved = resolverUrlArchivoPrivado(ev.url);
                const isPdf = ev.url.toLowerCase().split('?')[0].endsWith('.pdf');
                return (
                  <div key={idx} className="border border-slate-200 dark:border-slate-800 rounded-lg p-2 space-y-1.5">
                    <p className="text-[11px] font-semibold text-slate-500 truncate">{ev.etiqueta}</p>
                    {isPdf ? (
                      <div className="flex flex-col gap-1 text-xs">
                        <a href={resolved} target="_blank" rel="noreferrer" className="text-[#D62828] font-semibold underline">Ver PDF</a>
                        <a href={`${resolved}${resolved.includes('?') ? '&' : '?'}download=1`} download className="text-slate-500 underline">Descargar</a>
                      </div>
                    ) : (
                      <a href={resolved} target="_blank" rel="noreferrer">
                        <img src={resolved} alt={ev.etiqueta} className="h-24 w-full object-cover rounded" />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {bitacoras.length > 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Avances del taller</h2>
            {bitacoras.map((b, idx) => (
              <div key={idx} className="border-t border-slate-100 dark:border-slate-800 pt-2 text-sm space-y-1">
                <p className="text-xs text-slate-400">{b.fecha?.slice(0, 16).replace('T', ' ')}</p>
                <p className="text-slate-800 dark:text-slate-200">{b.descripcion_trabajo}</p>
              </div>
            ))}
          </div>
        )}

        {entrega && (
          <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl p-4 text-sm text-emerald-900 dark:text-emerald-200">
            Entregado a <strong>{entrega.persona_recibe}</strong> el {entrega.fecha_entrega?.slice(0, 16).replace('T', ' ')} ({entrega.kilometraje_salida ?? 0} km).
          </div>
        )}

        <p className="text-center text-xs text-slate-400">
          Vista de solo lectura · Open Motors{data.expira_en ? ` · Enlace válido hasta ${data.expira_en.slice(0, 16).replace('T', ' ')}` : ''}
        </p>
      </div>
    </div>
  );
}
