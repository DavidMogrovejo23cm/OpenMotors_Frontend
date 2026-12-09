import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  MessageCircle,
  ScanBarcode,
  RotateCcw,
  Wrench,
  Calendar,
  FileText,
  Check,
  Car,
  User,
} from 'lucide-react';
import { tallerApi, type Flujo, type Recepcion, type Presupuesto } from '../../lib/tallerApi';
import { productosApi, usuariosApi, registrosApi } from '../../lib/api';
import { useArchivoPrivadoUrl } from '../../hooks/useArchivoPrivadoUrl';
import type { Producto, Usuario } from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { getErrorMsg, fmtDate, fmtMoney, toIsoStr } from '../../lib/utils';
import {
  filtrarSoloDigitos,
  filtrarSoloLetras,
  validarCedulaRuc,
  validarSoloLetras,
} from '../../lib/validaciones';
import { buildOrderWhatsappUrl } from '../../lib/whatsapp';
import { buildRecepcionPayload, parseEvidenciasList, parseHorasEstimadas } from '../../lib/ordenFormHelpers';
import { Foto, Firma } from '../../components/taller/Evidencia';
import { MantenimientoPredictivoSimple } from '../../components/taller/MantenimientoPredictivoSimple';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import { OrderProgressBar, OrderStatusBadge, StateBlock } from '../../components/ui/WorkshopUI';

const TABS = [
  ['recepcion', 'Recepción'],
  ['diagnostico', 'Diagnóstico'],
  ['presupuesto', 'Presupuesto'],
  ['reparacion', 'Reparación'],
  ['calidad', 'Calidad'],
  ['cobro', 'Cobro'],
  ['entrega', 'Entrega'],
] as const;

const ORIGEN_OPTIONS = [
  { value: 'CRITERIO_TECNICO', label: 'Revisión manual' },
  { value: 'ESCANER', label: 'Escáner' },
  { value: 'AMBOS', label: 'Ambos' },
] as const;

const ORIGEN_LABEL: Record<string, string> = {
  CRITERIO_TECNICO: 'Revisión manual',
  ESCANER: 'Escáner',
  AMBOS: 'Revisión + Escáner',
};

const FOTOS_RECEPCION = [
  ['foto_frente', 'Frente'],
  ['foto_posterior', 'Posterior'],
  ['foto_lateral_izq', 'Lado izquierdo'],
  ['foto_lateral_der', 'Lado derecho'],
] as const;

type Item = {
  tipo_item: string;
  id_producto?: number;
  descripcion: string;
  cantidad: number;
  precio_unitario: number;
};

const draft = (): Item => ({ tipo_item: 'MANO_OBRA', descripcion: '', cantidad: 1, precio_unitario: 0 });
const values = (form: HTMLFormElement) => Object.fromEntries(new FormData(form)) as Record<string, string>;

function EvidenciaItem({ raw, idx }: { raw: string; idx: number }) {
  const { urlFirmada, urlDescarga, loading } = useArchivoPrivadoUrl(raw);
  const isPdf = raw.toLowerCase().split('?')[0].endsWith('.pdf');
  if (loading || !urlFirmada) {
    return <span className="px-2 py-1 text-xs opacity-60">Cargando…</span>;
  }
  return isPdf ? (
    <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs">
      <a href={urlFirmada} target="_blank" rel="noreferrer" className="font-semibold text-gm-red underline">
        PDF #{idx + 1}
      </a>
      <a href={urlDescarga} download className="underline opacity-70">
        Descargar
      </a>
    </div>
  ) : (
    <a href={urlFirmada} target="_blank" rel="noreferrer">
      <img
        src={urlFirmada}
        alt={`Foto ${idx + 1}`}
        className="h-24 w-28 sm:w-32 object-cover rounded-lg border border-slate-200 dark:border-white/10"
      />
    </a>
  );
}

function ImageList({ data }: { data?: string | string[] }) {
  const valid = parseEvidenciasList(data);
  if (!valid.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {valid.map((raw, i) => (
        <EvidenciaItem key={`${raw}-${i}`} raw={raw} idx={i} />
      ))}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="gm-card-d rounded-2xl p-4 sm:p-5 space-y-4">
      <h2 className="text-base sm:text-lg font-bold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

function Field({
  label,
  name,
  defaultValue,
  type = 'text',
  required = false,
  min,
  step,
  placeholder,
}: {
  label: string;
  name: string;
  defaultValue?: string | number;
  type?: string;
  required?: boolean;
  min?: number;
  step?: number;
  placeholder?: string;
}) {
  return (
    <label className="block text-sm font-medium">
      <span>{label}</span>
      <input
        name={name}
        type={type}
        className="gm-input-d block w-full mt-1 min-h-[44px]"
        defaultValue={defaultValue}
        required={required}
        min={min}
        step={step}
        placeholder={placeholder}
      />
    </label>
  );
}

export default function OrdenPage() {
  const { id } = useParams();
  const orderId = Number(id);
  const { user, isAdmin, isMecanico } = useAuth();
  const toast = useToast();

  const [flow, setFlow] = useState<Flujo | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<string>('recepcion');
  const [productos, setProductos] = useState<Producto[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [recDraft, setRecDraft] = useState<Partial<Recepcion>>({});
  const [items, setItems] = useState<Item[]>([draft()]);
  const [diagOrigen, setDiagOrigen] = useState<'CRITERIO_TECNICO' | 'ESCANER' | 'AMBOS'>('CRITERIO_TECNICO');
  const [diagObs, setDiagObs] = useState('');
  const [diagEscaner, setDiagEscaner] = useState('');
  const [diagDtc, setDiagDtc] = useState('');
  const [diagLectura, setDiagLectura] = useState('');
  const [diagFoto, setDiagFoto] = useState('');
  const [trabajoFoto, setTrabajoFoto] = useState('');
  const [danoFoto, setDanoFoto] = useState('');
  const [firmaEntrega, setFirmaEntrega] = useState('');
  const [approved, setApproved] = useState<number[]>([]);
  const [prepared, setPrepared] = useState(false);
  const paymentKey = useRef(crypto.randomUUID());

  const staff = isAdmin || isMecanico;
  const reception = isAdmin || !!user?.permisos?.includes('recepcion');
  const consume = isAdmin || !!user?.permisos?.includes('inventario_consumos');

  const load = useCallback(async () => {
    setError('');
    try {
      const result = await tallerApi.flujo(orderId);
      setFlow(result.data);
      setRecDraft(result.data.recepcion ?? {});
    } catch (e) {
      setError(getErrorMsg(e));
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    if (!Number.isInteger(orderId) || orderId <= 0) {
      setError('Orden inválida');
      setLoading(false);
      return;
    }
    load();
  }, [load, orderId]);

  useEffect(() => {
    if (staff) productosApi.list().then(r => setProductos(r.data)).catch(() => {});
    if (isAdmin) usuariosApi.list().then(r => setUsuarios(r.data)).catch(() => {});
  }, [staff, isAdmin]);

  const run = async (action: () => Promise<unknown>, message: string) => {
    if (busy) return false;
    setBusy(true);
    try {
      await action();
      await load();
      toast.success(message);
      return true;
    } catch (e) {
      toast.error(getErrorMsg(e));
      await load();
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <StateBlock kind="loading" title="Cargando detalle de la orden…" />;
  if (error || !flow) {
    return (
      <StateBlock
        kind="error"
        title="No pudimos cargar esta orden"
        description={error || 'La orden no está disponible o no tienes permisos para verla.'}
        actionLabel="Reintentar"
        onAction={load}
      />
    );
  }

  const r = flow.registro;
  const closed = r.estado === 3;
  const budget = flow.presupuestos[0];
  const rec = flow.recepcion;
  const receptionReady = !!rec?.completa;
  const approvedBudget = !!budget && ['APROBADO_TOTAL', 'APROBADO_PARCIAL'].includes(budget.estado);
  const canAnswer = isAdmin || !isMecanico;
  const canWork = staff && !closed;
  const mechanics = usuarios.filter(u => u.roles?.some(role => role.estado === 1 && role.rol?.nombre === 'MECANICO'));
  const waUrl = staff ? buildOrderWhatsappUrl(r) : null;
  const saldoPendiente = r.saldo_pendiente ?? r.costo_total;

  const doneSteps: Record<string, boolean> = {
    recepcion: receptionReady,
    diagnostico: flow.diagnosticos.length > 0,
    presupuesto: approvedBudget,
    reparacion: flow.bitacoras.length > 0,
    calidad: flow.controles.some(c => c.paso_inspeccion),
    cobro: saldoPendiente <= 0 && r.costo_total > 0,
    entrega: !!flow.entrega,
  };

  const doneCount = Object.values(doneSteps).filter(Boolean).length;
  const nextPendingTab = TABS.find(([key]) => !doneSteps[key]);
  const pagoBadgeVariant =
    r.estado_pago === 'PAGADO' ? 'success' : r.estado_pago === 'PARCIAL' ? 'info' : 'warning';
  const pagoLabel =
    r.estado_pago === 'PAGADO' ? 'Pagado' : r.estado_pago === 'PARCIAL' ? 'Abono parcial' : 'Pago pendiente';

  const agregarSugerenciaDiagnostico = (texto: string) => {
    setDiagObs(prev => {
      const clean = prev.trim();
      if (clean.includes(texto)) return prev;
      return clean ? `${clean}\n• ${texto}` : `• ${texto}`;
    });
  };

  const decide = (p: Presupuesto, decision: string) =>
    run(
      () =>
        tallerApi.decidir(p.id_presupuesto, {
          decision,
          items_aprobados_ids: decision === 'APROBADO_PARCIAL' ? approved : undefined,
          cobrar_solo_diagnostico: decision === 'RECHAZADO',
          motivo: decision === 'RECHAZADO' ? 'Rechazado por el cliente' : undefined,
        }),
      'Respuesta guardada',
    );

  return (
    <div className="space-y-5 pb-10">
      {/* Breadcrumb discreto */}
      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <Link
          to={staff ? '/registros' : '/portal'}
          className="inline-flex items-center gap-1.5 font-semibold hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft size={14} /> {staff ? 'Órdenes de trabajo' : 'Mi portal'}
        </Link>
        <span>Etapa {doneCount} de {TABS.length} completadas</span>
      </div>

      {/* Cabecera completa de la orden */}
      <section className="om-surface p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            {r.ruta_imagen_vehiculo ? (
              <img
                src={r.ruta_imagen_vehiculo}
                alt={`${r.marca_vehiculo} ${r.modelo_vehiculo}`}
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover border border-slate-200 dark:border-white/10 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-500 shrink-0">
                <Car size={24} aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white leading-tight">
                  Orden #{r.id_registro}
                </h1>
                <span className="plate-tag">{r.placa}</span>
                <OrderStatusBadge estado={r.estado} forClient={!staff} />
              </div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                {r.marca_vehiculo} {r.modelo_vehiculo} · Cliente: {r.nombre_cliente}
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <User size={12} aria-hidden="true" />
                  Responsable: <strong className="text-slate-700 dark:text-slate-200">{r.nombre_encargado || 'Por asignar'}</strong>
                </span>
                <span>Ingreso: {fmtDate(r.fecha)}</span>
                {r.fecha_entrega_estimada && (
                  <span className="inline-flex items-center gap-1">
                    <Calendar size={12} aria-hidden="true" />
                    Entrega est.: {fmtDate(r.fecha_entrega_estimada)}
                    {r.horas_estimadas != null ? ` (${r.horas_estimadas} h)` : ''}
                  </span>
                )}
              </div>
              {(r.descripcion || r.tipo_servicio) && (
                <p className="text-xs text-slate-600 dark:text-slate-300 pt-0.5">
                  {r.descripcion || r.tipo_servicio}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {waUrl && (
              <a
                href={waUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg bg-emerald-600 !text-white text-xs font-semibold hover:bg-emerald-700 w-full sm:w-auto transition-colors"
              >
                <MessageCircle size={15} /> Avisar por WhatsApp
              </a>
            )}
          </div>
        </div>

        {/* Resumen económico y de pago */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-slate-200 dark:border-white/10">
          <div className="om-surface-alt px-3 py-2.5">
            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Estado de orden</span>
            <div className="mt-1"><OrderStatusBadge estado={r.estado} forClient={!staff} /></div>
          </div>
          <div className="om-surface-alt px-3 py-2.5">
            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Estado de pago</span>
            <div className="mt-1"><Badge variant={pagoBadgeVariant}>{pagoLabel}</Badge></div>
          </div>
          <div className="om-surface-alt px-3 py-2.5">
            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Total</span>
            <strong className="block text-base font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
              {fmtMoney(r.costo_total)}
            </strong>
          </div>
          <div className="om-surface-alt px-3 py-2.5">
            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Saldo pendiente</span>
            <strong className={`block text-base font-extrabold tabular-nums mt-0.5 ${saldoPendiente > 0 ? 'text-[#C81E2B] dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
              {fmtMoney(saldoPendiente)}
            </strong>
          </div>
        </div>

        {/* Línea de progreso real de los 4 estados */}
        <div className="pt-1">
          <OrderProgressBar estado={r.estado} forClient={!staff} />
        </div>

        {/* Siguiente paso claro para el usuario */}
        {!closed && nextPendingTab && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-[#FDF2F2] dark:bg-[#C81E2B]/15 border border-[#F5C2C7] dark:border-[#C81E2B]/35">
            <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-100">
              <span className="font-bold text-[#A11520] dark:text-red-300">Siguiente paso: </span>
              Completar la etapa de <strong>{nextPendingTab[1]}</strong>.
            </p>
            {tab !== nextPendingTab[0] && (
              <button
                type="button"
                onClick={() => setTab(nextPendingTab[0])}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#C81E2B] dark:text-red-300 hover:underline"
              >
                Ir a {nextPendingTab[1]} <ArrowRight size={13} />
              </button>
            )}
          </div>
        )}

        {r.revision_estado && (
          <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
            Estado histórico pendiente de revisión.
          </p>
        )}
      </section>

      {/* Opciones administrativas plegables para no estorbar en móvil */}
      {(canWork || (isAdmin && !closed)) && (
        <details className="gm-card-d rounded-2xl overflow-hidden group">
          <summary className="flex items-center justify-between px-4 py-3 text-sm font-bold cursor-pointer select-none list-none">
            <span className="flex items-center gap-2">
              <Wrench size={14} className="text-gm-red" />
              Entrega, mecánicos y enlace
            </span>
            <ChevronDown size={16} className="transition-transform group-open:rotate-180 opacity-60" />
          </summary>

          <div className="px-4 pb-4 pt-1 space-y-4 border-t border-slate-200/70 dark:border-white/10">
            {canWork && (
              <form
                className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
                onSubmit={e => {
                  e.preventDefault();
                  const v = values(e.currentTarget);
                  const horas = parseHorasEstimadas(v.horas_estimadas);
                  if (!horas.ok) {
                    toast.error(horas.error || 'Las horas estimadas deben ser mayores a 0');
                    return;
                  }
                  run(
                    () =>
                      registrosApi.actualizarEstimacion(orderId, {
                        fecha_entrega_estimada: v.fecha_entrega_estimada || null,
                        horas_estimadas: horas.value,
                      }),
                    'Estimación guardada',
                  );
                }}
              >
                <label className="text-sm font-medium block">
                  Fecha entrega
                  <input
                    type="date"
                    name="fecha_entrega_estimada"
                    min={toIsoStr(r.fecha)}
                    defaultValue={toIsoStr(r.fecha_entrega_estimada)}
                    className="gm-input-d block w-full mt-1 min-h-[44px]"
                  />
                </label>
                <label className="text-sm font-medium block">
                  Horas
                  <input
                    type="number"
                    name="horas_estimadas"
                    min={0.5}
                    step={0.5}
                    defaultValue={r.horas_estimadas ?? ''}
                    placeholder="Ej. 4"
                    className="gm-input-d block w-full mt-1 min-h-[44px]"
                  />
                </label>
                <Button type="submit" variant="secondary" loading={busy} className="w-full sm:w-auto min-h-[44px]">
                  Guardar
                </Button>
              </form>
            )}

            {isAdmin && !closed && (
              <div className="space-y-3 pt-3 border-t border-slate-200/60 dark:border-white/10">
                <form
                  className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
                  onSubmit={e => {
                    e.preventDefault();
                    const v = values(e.currentTarget);
                    run(
                      () =>
                        tallerApi.asignarMecanicoAdicional(
                          orderId,
                          Number(v.mecanico),
                          (v.rol_orden as 'PRINCIPAL' | 'APOYO') || 'PRINCIPAL',
                        ),
                      'Mecánico asignado',
                    );
                  }}
                >
                  <label className="text-sm font-medium block">
                    Mecánico
                    <select
                      name="mecanico"
                      required
                      className="gm-input-d block w-full mt-1 min-h-[44px]"
                      defaultValue={r.id_encargado ?? ''}
                    >
                      <option value="">Seleccionar</option>
                      {mechanics.map(m => (
                        <option key={m.id_usuario} value={m.id_usuario}>
                          {m.nombre_completo}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm font-medium block">
                    Rol
                    <select name="rol_orden" className="gm-input-d block w-full mt-1 min-h-[44px]" defaultValue="PRINCIPAL">
                      <option value="PRINCIPAL">Principal</option>
                      <option value="APOYO">Apoyo</option>
                    </select>
                  </label>
                  <Button type="submit" loading={busy} className="w-full sm:w-auto min-h-[44px]">
                    Asignar
                  </Button>
                </form>

                {!!flow.mecanicos?.length && (
                  <div className="flex flex-wrap gap-2 text-xs">
                    {flow.mecanicos.map(m => (
                      <span
                        key={m.id_asignacion}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800"
                      >
                        {m.nombre_mecanico || `Mecánico #${m.id_mecanico}`} ({m.rol_orden})
                        <button
                          type="button"
                          className="text-red-500 font-bold ml-0.5"
                          aria-label="Retirar mecánico"
                          onClick={() => run(() => tallerApi.retirarMecanico(orderId, m.id_mecanico), 'Mecánico retirado')}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    type="button"
                    variant="secondary"
                    loading={busy}
                    className="w-full sm:w-auto min-h-[42px]"
                    onClick={() => run(() => tallerApi.crearEnlace(orderId, 72), 'Enlace generado')}
                  >
                    Generar enlace cliente
                  </Button>
                </div>

                {!!flow.enlaces?.length && (
                  <div className="space-y-1.5 text-xs">
                    {flow.enlaces.slice(0, 3).map(e => (
                      <div key={e.id_enlace} className="flex flex-wrap items-center justify-between gap-2">
                        <a
                          href={e.url_publica}
                          target="_blank"
                          rel="noreferrer"
                          className="text-gm-red underline break-all"
                        >
                          {window.location.origin}
                          {e.url_publica}
                        </a>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="opacity-65">{e.vigente ? 'Vigente' : 'Expirado'}</span>
                          {e.vigente && (
                            <button
                              type="button"
                              className="text-red-500 underline"
                              onClick={() => run(() => tallerApi.revocarEnlace(e.id_enlace), 'Enlace revocado')}
                            >
                              Revocar
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </details>
      )}

      {/* Pestañas de etapas numeradas — scroll horizontal táctil */}
      <nav
        className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 no-scrollbar"
        aria-label="Etapas de la orden"
      >
        {TABS.map(([key, label], idx) => {
          const active = tab === key;
          const isDone = doneSteps[key];
          return (
            <button
              key={key}
              type="button"
              aria-current={active ? 'step' : undefined}
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap border transition-colors shrink-0 ${
                active
                  ? 'bg-[#C81E2B] !text-white border-[#C81E2B]'
                  : isDone
                    ? 'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-200 hover:border-emerald-400'
                    : 'bg-white dark:bg-[#161B24] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-white/25'
              }`}
            >
              {isDone ? (
                <Check
                  size={14}
                  className={active ? 'text-white' : 'text-emerald-700 dark:text-emerald-400'}
                  aria-hidden="true"
                />
              ) : (
                <span className={`text-[11px] font-bold ${active ? 'text-white/90' : 'text-slate-400'}`}>
                  {idx + 1}.
                </span>
              )}
              {label}
            </button>
          );
        })}
      </nav>

      {/* 1. RECEPCIÓN */}
      {tab === 'recepcion' && (
        <Card title="Recepción">
          <p className={`text-xs font-semibold ${rec?.completa ? 'text-emerald-600' : 'text-amber-600'}`}>
            {rec
              ? rec.completa
                ? 'Completa'
                : `Falta: ${rec.faltantes.join(', ')}`
              : 'Pendiente de registro'}
          </p>

          {reception && !closed && r.estado === 0 ? (
            <form
              key={rec?.id_recepcion ?? 'new'}
              className="space-y-4"
              onSubmit={e => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                const v = Object.fromEntries(formData) as Record<string, string>;
                const sinDanos = formData.get('sin_danos_previos') === 'on';
                const payload = buildRecepcionPayload({
                  isUpdate: Boolean(rec),
                  isAdmin,
                  orderId,
                  idVehiculo: r.id_vehiculo,
                  ordenIdEncargado: r.id_encargado,
                  formValues: v,
                  sinDanosPrevios: sinDanos,
                  draft: recDraft,
                });
                run(
                  () => (rec ? tallerApi.actualizarRecepcion(rec.id_recepcion, payload) : tallerApi.recepcion(payload)),
                  'Recepción guardada',
                );
              }}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field
                  name="kilometraje"
                  label="Kilometraje"
                  type="number"
                  min={0}
                  required
                  defaultValue={rec?.kilometraje ?? r.kilometraje ?? 0}
                />
                <label className="block text-sm font-medium">
                  Combustible
                  <select
                    name="nivel_combustible"
                    className="gm-input-d block w-full mt-1 min-h-[44px]"
                    defaultValue={rec?.nivel_combustible ?? '1/2'}
                  >
                    {['Vacío', '1/4', '1/2', '3/4', 'Lleno'].map(x => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
              </div>

              <Field name="danos_previos" label="Daños previos" defaultValue={rec?.danos_previos ?? ''} />

              <label className="inline-flex items-center gap-2.5 text-sm min-h-[36px]">
                <input
                  type="checkbox"
                  name="sin_danos_previos"
                  className="w-4 h-4 accent-red-600"
                  defaultChecked={Boolean((rec as { sin_danos_previos?: boolean } | undefined)?.sin_danos_previos)}
                />
                Sin daños previos visibles
              </label>

              <Field name="observaciones" label="Observaciones" defaultValue={rec?.observaciones ?? ''} />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {FOTOS_RECEPCION.map(([key, label]) => (
                  <Foto
                    key={key}
                    label={label}
                    value={recDraft[key]}
                    disabled={busy}
                    endpoint={`/recepciones/fotos?tipo=${key.replace('foto_', '')}`}
                    onChange={url => setRecDraft(p => ({ ...p, [key]: url }))}
                  />
                ))}
              </div>

              <Firma
                value={recDraft.firma_cliente}
                disabled={busy}
                onChange={url => setRecDraft(p => ({ ...p, firma_cliente: url }))}
              />

              <Button type="submit" loading={busy} className="w-full sm:w-auto min-h-[44px]">
                Guardar recepción
              </Button>
            </form>
          ) : (
            rec && (
              <div className="space-y-3 text-sm">
                <p>
                  Km: <strong>{rec.kilometraje}</strong> · Combustible: <strong>{rec.nivel_combustible}</strong>
                </p>
                {(rec.danos_previos || rec.observaciones) && (
                  <p className="opacity-80">{[rec.danos_previos, rec.observaciones].filter(Boolean).join(' · ')}</p>
                )}
                <ImageList data={FOTOS_RECEPCION.map(([key]) => rec[key] ?? '')} />
                <ImageList data={rec.firma_cliente} />
              </div>
            )
          )}
        </Card>
      )}

      {/* 2. DIAGNÓSTICO */}
      {tab === 'diagnostico' && (
        <div className="space-y-4">
          {/* Control de aceite de motor del vehículo */}
          <MantenimientoPredictivoSimple
            idVehiculo={r.id_vehiculo}
            placa={r.placa}
            kmActual={rec?.kilometraje ?? r.kilometraje ?? 0}
            idRegistro={orderId}
            canEditAceite={canWork}
            onAgregarSugerencia={canWork && r.estado < 2 && receptionReady ? agregarSugerenciaDiagnostico : undefined}
          />

          {canWork && r.estado < 2 && (
            <Card title="Registrar diagnóstico">
              {!receptionReady ? (
                <p className="text-sm opacity-70">Completa la recepción primero.</p>
              ) : (
                <form
                  className="space-y-4"
                  onSubmit={e => {
                    e.preventDefault();
                    const obsClean = diagObs.trim();
                    const dtcClean = diagDtc.trim();
                    const lecturaClean = diagLectura.trim();
                    if (!obsClean && !lecturaClean) {
                      toast.error('Describe lo que se encontró en el vehículo');
                      return;
                    }
                    if (diagOrigen !== 'CRITERIO_TECNICO' && !dtcClean && !lecturaClean) {
                      toast.error('Ingresa los códigos o lo que arrojó el escáner');
                      return;
                    }
                    run(
                      () =>
                        tallerApi.diagnostico({
                          id_registro: orderId,
                          id_vehiculo: r.id_vehiculo,
                          id_mecanico: isMecanico ? user!.id_usuario : r.id_encargado || user!.id_usuario,
                          id_recepcion: rec?.id_recepcion,
                          kilometraje_ingreso: rec?.kilometraje ?? r.kilometraje,
                          origen_diagnostico: diagOrigen,
                          observaciones_generales: obsClean || lecturaClean,
                          escaner_utilizado: diagOrigen !== 'CRITERIO_TECNICO' ? diagEscaner.trim() || null : null,
                          codigos_dtc: diagOrigen !== 'CRITERIO_TECNICO' ? dtcClean || null : null,
                          descripcion_escaner: diagOrigen !== 'CRITERIO_TECNICO' ? lecturaClean || null : null,
                          fotos_problemas: diagFoto || null,
                          detalles: [],
                        }),
                      'Diagnóstico guardado',
                    ).then(ok => {
                      if (ok) {
                        setDiagObs('');
                        setDiagEscaner('');
                        setDiagDtc('');
                        setDiagLectura('');
                        setDiagFoto('');
                        setDiagOrigen('CRITERIO_TECNICO');
                      }
                    });
                  }}
                >
                  <div className="space-y-1.5">
                    <span className="block text-xs font-bold uppercase tracking-wider opacity-65">Tipo de revisión</span>
                    <div className="grid grid-cols-3 gap-2">
                      {ORIGEN_OPTIONS.map(opt => {
                        const active = diagOrigen === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setDiagOrigen(opt.value)}
                            className={`min-h-[42px] px-2.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                              active
                                ? 'bg-gm-red text-white border-gm-red'
                                : 'border-slate-300 dark:border-white/15 bg-white dark:bg-white/[0.03] opacity-80 hover:opacity-100'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <label className="block text-sm font-medium">
                    ¿Qué se encontró?
                    <textarea
                      value={diagObs}
                      onChange={e => setDiagObs(e.target.value)}
                      placeholder="Describe fallas detectadas, ruidos, fugas o trabajos recomendados…"
                      className="gm-input-d block w-full mt-1"
                      rows={4}
                      required={diagOrigen === 'CRITERIO_TECNICO'}
                    />
                  </label>

                  {diagOrigen !== 'CRITERIO_TECNICO' && (
                    <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] p-3.5 space-y-3">
                      <span className="block text-xs font-bold uppercase tracking-wider opacity-70">Datos del escáner</span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="block text-sm font-medium">
                          Escáner (opcional)
                          <input
                            value={diagEscaner}
                            onChange={e => setDiagEscaner(e.target.value)}
                            placeholder="Ej. Launch, Autel, OBD2"
                            className="gm-input-d block w-full mt-1 min-h-[44px]"
                          />
                        </label>
                        <label className="block text-sm font-medium">
                          Códigos de falla (DTC)
                          <input
                            value={diagDtc}
                            onChange={e => setDiagDtc(e.target.value)}
                            placeholder="Ej. P0300, P0171"
                            className="gm-input-d block w-full mt-1 min-h-[44px]"
                          />
                        </label>
                      </div>
                      <label className="block text-sm font-medium">
                        Resultado del escáner
                        <textarea
                          value={diagLectura}
                          onChange={e => setDiagLectura(e.target.value)}
                          placeholder="Qué arrojó el escáner y su interpretación…"
                          className="gm-input-d block w-full mt-1"
                          rows={3}
                        />
                      </label>
                    </div>
                  )}

                  <Foto
                    label="Foto o reporte PDF"
                    value={diagFoto}
                    onChange={setDiagFoto}
                    endpoint="/diagnosticos/fotos-evidencia?sistema=GENERAL"
                    disabled={busy}
                    allowPdf
                  />

                  <Button type="submit" loading={busy} className="w-full sm:w-auto min-h-[44px]">
                    Guardar diagnóstico
                  </Button>
                </form>
              )}
            </Card>
          )}

          <Card title="Historial de diagnósticos">
            {!flow.diagnosticos.length && <p className="text-sm opacity-60">Sin diagnósticos registrados.</p>}
            {flow.diagnosticos.map(d => (
              <article key={d.id_diagnostico} className="border border-slate-200 dark:border-white/10 rounded-xl p-3.5 space-y-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs opacity-70">
                  <span>{fmtDate(d.fecha)}</span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/10 font-semibold">
                    {ORIGEN_LABEL[d.origen_diagnostico] ?? d.origen_diagnostico}
                  </span>
                </div>
                {d.observaciones_generales && (
                  <p className="whitespace-pre-line leading-relaxed">{d.observaciones_generales}</p>
                )}
                {(d.escaner_utilizado || d.codigos_dtc || d.descripcion_escaner) && (
                  <div className="rounded-lg bg-slate-100/70 dark:bg-white/[0.03] p-2.5 text-xs space-y-1">
                    {(d.escaner_utilizado || d.codigos_dtc) && (
                      <p className="font-semibold">
                        {d.escaner_utilizado ? `Escáner: ${d.escaner_utilizado}` : 'Escáner'}
                        {d.codigos_dtc ? ` · Códigos: ${d.codigos_dtc}` : ''}
                      </p>
                    )}
                    {d.descripcion_escaner && <p className="opacity-85 whitespace-pre-line">{d.descripcion_escaner}</p>}
                  </div>
                )}
                <ImageList data={d.fotos_problemas} />
              </article>
            ))}
          </Card>
        </div>
      )}

      {/* 3. PRESUPUESTO */}
      {tab === 'presupuesto' && (
        <div className="space-y-4">
          {!flow.presupuestos.length && (
            <Card title="Presupuestos">
              <p className="text-sm opacity-60">Sin presupuestos.</p>
            </Card>
          )}

          {flow.presupuestos.map(p => (
            <Card key={p.id_presupuesto} title={`${p.numero_presupuesto} · ${p.estado}`}>
              {/* Vista móvil en tarjetas */}
              <div className="space-y-2 sm:hidden">
                {p.items.map(item => (
                  <div key={item.id_item} className="border border-slate-200 dark:border-white/10 rounded-xl p-3 space-y-1 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <label className="flex items-start gap-2 font-semibold">
                        {canAnswer && p.estado === 'ENVIADO' && (
                          <input
                            type="checkbox"
                            className="mt-1 w-4 h-4 accent-red-600"
                            aria-label={`Aprobar ${item.descripcion}`}
                            checked={approved.includes(item.id_item)}
                            onChange={e =>
                              setApproved(ids =>
                                e.target.checked ? [...ids, item.id_item] : ids.filter(x => x !== item.id_item),
                              )
                            }
                          />
                        )}
                        <span>{item.descripcion}</span>
                      </label>
                      <strong className="shrink-0">{fmtMoney(item.subtotal)}</strong>
                    </div>
                    <p className="text-xs opacity-65">
                      {item.cantidad} × {fmtMoney(item.precio_unitario)} · {item.estado_aprobacion}
                    </p>
                  </div>
                ))}
              </div>

              {/* Vista escritorio en tabla */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="gm-table-d">
                  <thead>
                    <tr>
                      <th>Concepto</th>
                      <th>Cant.</th>
                      <th>Precio</th>
                      <th>Subtotal</th>
                      <th>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.items.map(item => (
                      <tr key={item.id_item}>
                        <td>
                          {canAnswer && p.estado === 'ENVIADO' && (
                            <input
                              type="checkbox"
                              className="mr-2 accent-red-600"
                              aria-label={`Aprobar ${item.descripcion}`}
                              checked={approved.includes(item.id_item)}
                              onChange={e =>
                                setApproved(ids =>
                                  e.target.checked ? [...ids, item.id_item] : ids.filter(x => x !== item.id_item),
                                )
                              }
                            />
                          )}
                          {item.descripcion}
                        </td>
                        <td>{item.cantidad}</td>
                        <td>{fmtMoney(item.precio_unitario)}</td>
                        <td>{fmtMoney(item.subtotal)}</td>
                        <td>{item.estado_aprobacion}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <p className="text-sm">
                Total: <strong>{fmtMoney(p.total_presupuestado)}</strong> · Aprobado:{' '}
                <strong>{fmtMoney(p.total_aprobado)}</strong>
              </p>
              {p.observaciones && <p className="text-xs opacity-75">{p.observaciones}</p>}

              {isAdmin && p.estado === 'BORRADOR' && !closed && (
                <Button
                  loading={busy}
                  className="w-full sm:w-auto min-h-[44px]"
                  onClick={() => run(() => tallerApi.enviar(p.id_presupuesto), 'Presupuesto enviado')}
                >
                  Enviar al cliente
                </Button>
              )}

              {canAnswer && p.estado === 'ENVIADO' && !closed && (
                <div className="flex flex-col sm:flex-row flex-wrap gap-2">
                  <Button disabled={busy} className="min-h-[44px]" onClick={() => decide(p, 'APROBADO_TOTAL')}>
                    Aprobar todo
                  </Button>
                  <Button
                    variant="secondary"
                    className="min-h-[44px]"
                    disabled={busy || !approved.some(itemId => p.items.some(i => i.id_item === itemId))}
                    onClick={() => decide(p, 'APROBADO_PARCIAL')}
                  >
                    Aprobar seleccionados
                  </Button>
                  <Button variant="danger" className="min-h-[44px]" disabled={busy} onClick={() => decide(p, 'RECHAZADO')}>
                    Rechazar
                  </Button>
                </div>
              )}
            </Card>
          ))}

          {isAdmin && !closed && (!budget || budget.estado === 'RECHAZADO') && (
            <Card title="Nuevo presupuesto">
              {!flow.diagnosticos.length ? (
                <p className="text-sm opacity-70">Registra el diagnóstico primero.</p>
              ) : (
                <form
                  className="space-y-4"
                  onSubmit={e => {
                    e.preventDefault();
                    const v = values(e.currentTarget);
                    run(
                      () =>
                        tallerApi.presupuesto({
                          id_registro: orderId,
                          id_vehiculo: r.id_vehiculo,
                          id_diagnostico: flow.diagnosticos[0]?.id_diagnostico,
                          id_usuario: r.id_cliente,
                          descuento: Number(v.descuento),
                          costo_diagnostico: Number(v.costo_diagnostico),
                          observaciones: v.observaciones,
                          items,
                        }),
                      'Presupuesto creado',
                    );
                  }}
                >
                  {items.map((item, i) => (
                    <div key={i} className="border border-slate-200 dark:border-white/10 rounded-xl p-3 space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <label className="text-sm font-medium block">
                          Tipo
                          <select
                            className="gm-input-d block w-full mt-1 min-h-[44px]"
                            value={item.tipo_item}
                            onChange={e => setItems(old => old.map((x, n) => (n === i ? { ...draft(), tipo_item: e.target.value } : x)))}
                          >
                            <option value="MANO_OBRA">Mano de obra</option>
                            <option value="REPUESTO">Repuesto</option>
                          </select>
                        </label>
                        {item.tipo_item === 'REPUESTO' && (
                          <label className="text-sm font-medium block">
                            Producto
                            <select
                              className="gm-input-d block w-full mt-1 min-h-[44px]"
                              value={item.id_producto ?? ''}
                              onChange={e => {
                                const p = productos.find(prod => prod.id_producto === Number(e.target.value));
                                setItems(old =>
                                  old.map((x, n) =>
                                    n === i
                                      ? { ...x, id_producto: p?.id_producto, descripcion: p?.nombre ?? '', precio_unitario: p?.pvp ?? 0 }
                                      : x,
                                  ),
                                );
                              }}
                            >
                              <option value="">Externo / manual</option>
                              {productos
                                .filter(p => p.activo !== false)
                                .map(p => (
                                  <option key={p.id_producto} value={p.id_producto}>
                                    {p.nombre} · Disp. {p.stock_disponible ?? Math.max(0, p.stock - (p.stock_reservado ?? 0))}
                                  </option>
                                ))}
                            </select>
                          </label>
                        )}
                      </div>

                      <label className="text-sm font-medium block">
                        Descripción
                        <input
                          required
                          className="gm-input-d block w-full mt-1 min-h-[44px]"
                          value={item.descripcion}
                          onChange={e => setItems(old => old.map((x, n) => (n === i ? { ...x, descripcion: e.target.value } : x)))}
                        />
                      </label>

                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="text-sm font-medium block">
                          Cantidad
                          <input
                            type="number"
                            required
                            min={item.id_producto ? 1 : 0.01}
                            step={item.id_producto ? 1 : 0.01}
                            className="gm-input-d block w-full mt-1 min-h-[44px]"
                            value={item.cantidad}
                            onChange={e => setItems(old => old.map((x, n) => (n === i ? { ...x, cantidad: Number(e.target.value) } : x)))}
                          />
                        </label>
                        <label className="text-sm font-medium block">
                          Precio
                          <input
                            type="number"
                            required
                            min={0}
                            step="0.01"
                            className="gm-input-d block w-full mt-1 min-h-[44px]"
                            value={item.precio_unitario}
                            onChange={e =>
                              setItems(old => old.map((x, n) => (n === i ? { ...x, precio_unitario: Number(e.target.value) } : x)))
                            }
                          />
                        </label>
                      </div>

                      <Button
                        type="button"
                        variant="secondary"
                        disabled={items.length === 1}
                        onClick={() => setItems(old => old.filter((_, n) => n !== i))}
                      >
                        Quitar
                      </Button>
                    </div>
                  ))}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Button type="button" variant="secondary" onClick={() => setItems(old => [...old, draft()])}>
                      Agregar concepto
                    </Button>
                    <p className="text-sm font-bold">
                      Subtotal: {fmtMoney(items.reduce((s, x) => s + x.cantidad * x.precio_unitario, 0))}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field name="descuento" label="Descuento" type="number" min={0} step={0.01} defaultValue={0} />
                    <Field name="costo_diagnostico" label="Costo diagnóstico" type="number" min={0} step={0.01} defaultValue={0} />
                  </div>
                  <Field name="observaciones" label="Observaciones" />

                  <Button type="submit" loading={busy} className="w-full sm:w-auto min-h-[44px]">
                    Guardar presupuesto
                  </Button>
                </form>
              )}
            </Card>
          )}
        </div>
      )}

      {/* 4. REPARACIÓN */}
      {tab === 'reparacion' && (
        <div className="space-y-4">
          <Card title="Tareas">
            {!flow.trabajos?.length && <p className="text-sm opacity-60">Sin tareas.</p>}
            {flow.trabajos?.map(t => (
              <div
                key={t.id_trabajo}
                className="border border-slate-200 dark:border-white/10 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-sm"
              >
                <div className="min-w-0">
                  <strong>{t.titulo}</strong>{' '}
                  <span className="text-xs opacity-60">
                    ({t.tipo}
                    {t.horas_estimadas != null ? ` · ${t.horas_estimadas} h` : ''})
                  </span>
                  {t.descripcion && <p className="text-xs opacity-70 mt-0.5">{t.descripcion}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {canWork ? (
                    <select
                      className="gm-input-d text-xs min-h-[38px]"
                      value={t.estado}
                      onChange={e =>
                        run(() => tallerApi.actualizarTrabajo(orderId, t.id_trabajo, { estado: e.target.value }), 'Estado actualizado')
                      }
                    >
                      <option value="PENDIENTE">PENDIENTE</option>
                      <option value="EN_PROCESO">EN_PROCESO</option>
                      <option value="COMPLETADO">COMPLETADO</option>
                      <option value="CANCELADO">CANCELADO</option>
                    </select>
                  ) : (
                    <span className="text-xs font-bold">{t.estado}</span>
                  )}
                  {canWork && (
                    <button
                      type="button"
                      className="text-xs text-red-500 font-semibold px-2 py-1"
                      onClick={() => run(() => tallerApi.eliminarTrabajo(orderId, t.id_trabajo), 'Tarea eliminada')}
                    >
                      Quitar
                    </button>
                  )}
                </div>
              </div>
            ))}

            {canWork && (
              <form
                className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end pt-3 border-t border-slate-200/70 dark:border-white/10"
                onSubmit={e => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const v = values(form);
                  const horas = parseHorasEstimadas(v.horas);
                  if (!horas.ok) {
                    toast.error(horas.error || 'Las horas estimadas deben ser mayores a 0');
                    return;
                  }
                  run(
                    () =>
                      tallerApi.crearTrabajo(orderId, {
                        titulo: v.titulo,
                        descripcion: v.descripcion || null,
                        tipo: v.tipo,
                        horas_estimadas: horas.value,
                      }),
                    'Tarea agregada',
                  ).then(ok => {
                    if (ok) form.reset();
                  });
                }}
              >
                <Field name="titulo" label="Tarea" required />
                <Field name="descripcion" label="Detalle" />
                <label className="text-sm font-medium block">
                  Tipo
                  <select name="tipo" className="gm-input-d block w-full mt-1 min-h-[44px]">
                    <option value="SOLICITADO">SOLICITADO</option>
                    <option value="ADICIONAL">ADICIONAL</option>
                    <option value="DIAGNOSTICO">DIAGNOSTICO</option>
                  </select>
                </label>
                <div className="flex gap-2 items-end">
                  <div className="flex-1">
                    <Field name="horas" label="Horas" type="number" min={0.5} step={0.5} />
                  </div>
                  <Button type="submit" loading={busy} className="min-h-[44px]">
                    Agregar
                  </Button>
                </div>
              </form>
            )}
          </Card>

          <Card title="Repuestos">
            {consume && !closed && (
              <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2">
                {approvedBudget && (
                  <Button
                    loading={busy}
                    className="w-full sm:w-auto min-h-[42px]"
                    onClick={() => run(() => tallerApi.reservar(budget!.id_presupuesto), 'Repuestos reservados')}
                  >
                    Reservar repuestos
                  </Button>
                )}
                {isAdmin && (
                  <Link
                    className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl border border-orange-500/40 bg-orange-500/10 text-orange-600 dark:text-orange-400 text-xs font-bold hover:bg-orange-500/20"
                    to={`/inventario/escaneo?orden=${orderId}&tipo=salida`}
                  >
                    <ScanBarcode size={15} /> Escanear salida
                  </Link>
                )}
                {isAdmin && (
                  <Link
                    className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl border border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-400 text-xs font-bold hover:bg-sky-500/20"
                    to={`/inventario/escaneo?orden=${orderId}&tipo=devolucion`}
                  >
                    <RotateCcw size={14} /> Devolver repuesto
                  </Link>
                )}
              </div>
            )}

            {!flow.reservas.length && <p className="text-sm opacity-60">Sin repuestos reservados.</p>}
            {flow.reservas.map(res => (
              <div
                key={res.id_reserva}
                className="border border-slate-200 dark:border-white/10 rounded-xl p-3 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2.5"
              >
                <p className="text-sm">
                  <strong>{res.producto_nombre || res.nombre_producto || `Producto #${res.id_producto}`}</strong> · {res.cantidad} u. ·{' '}
                  <span className="font-semibold">
                    {res.estado === 'RESERVADO' ? 'Reservado' : res.estado === 'RETIRADO' ? 'Retirado' : 'Liberado'}
                  </span>
                </p>
                {res.estado === 'RESERVADO' && !closed && (
                  <div className="flex flex-wrap gap-2">
                    {consume && (
                      <Button
                        disabled={busy}
                        className="flex-1 sm:flex-none min-h-[40px]"
                        onClick={() => run(() => tallerApi.retirar(res.id_reserva), 'Repuesto retirado')}
                      >
                        Retirar
                      </Button>
                    )}
                    {isAdmin && (
                      <Button
                        variant="secondary"
                        disabled={busy}
                        className="flex-1 sm:flex-none min-h-[40px]"
                        onClick={() => run(() => tallerApi.liberar(res.id_reserva), 'Reserva liberada')}
                      >
                        Liberar
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ))}

            {!!flow.repuestos_consumidos?.length && (
              <div className="border-t border-slate-200/70 dark:border-white/10 pt-3 space-y-1">
                <p className="text-xs font-bold uppercase opacity-60">Consumidos</p>
                {flow.repuestos_consumidos.map(rc => (
                  <div key={rc.id_producto} className="flex justify-between text-sm">
                    <span>
                      {rc.nombre} ({rc.cantidad_consumida} {rc.unidad_medida ?? 'u.'})
                    </span>
                    <strong>{fmtMoney(rc.subtotal_estimado)}</strong>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card title="Avances">
            {!flow.bitacoras.length && <p className="text-sm opacity-60">Sin avances.</p>}
            {flow.bitacoras.map(log => (
              <article key={log.id_bitacora} className="border border-slate-200 dark:border-white/10 rounded-xl p-3 space-y-2 text-sm">
                <p className="text-xs opacity-65">
                  {fmtDate(log.fecha)} · {log.horas_trabajadas} h
                </p>
                <p>{log.descripcion_trabajo}</p>
                <ImageList data={log.fotos_evidencia} />
              </article>
            ))}

            {canWork && approvedBudget && (
              <form
                className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-white/10"
                onSubmit={e => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const v = values(form);
                  run(
                    () =>
                      tallerApi.bitacora({
                        id_registro: orderId,
                        descripcion_trabajo: v.descripcion,
                        horas_trabajadas: Number(v.horas),
                        fotos_evidencia: trabajoFoto || null,
                      }),
                    'Avance guardado',
                  ).then(ok => {
                    if (ok) {
                      form.reset();
                      setTrabajoFoto('');
                    }
                  });
                }}
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <Field name="descripcion" label="Trabajo realizado" required />
                  </div>
                  <Field name="horas" label="Horas" type="number" min={0} step={0.25} required defaultValue={0} />
                </div>
                <Foto
                  label="Foto del trabajo"
                  endpoint="/reparaciones/fotos?tipo=avance"
                  value={trabajoFoto}
                  onChange={setTrabajoFoto}
                  disabled={busy}
                />
                <Button type="submit" loading={busy} className="w-full sm:w-auto min-h-[44px]">
                  Guardar avance
                </Button>
              </form>
            )}
          </Card>

          <Card title="Daños adicionales">
            {!flow.danos.length && <p className="text-sm opacity-60">Sin daños adicionales.</p>}
            {flow.danos.map(d => (
              <article key={d.id_dano} className="border border-slate-200 dark:border-white/10 rounded-xl p-3 space-y-2 text-sm">
                <p>
                  <strong>{d.descripcion}</strong> · {fmtMoney(d.costo_estimado)} · {d.estado}
                </p>
                <ImageList data={d.fotos_evidencia} />
                {canAnswer && d.estado === 'PENDIENTE' && !closed && (
                  <div className="flex gap-2">
                    <Button disabled={busy} className="flex-1 sm:flex-none min-h-[40px]" onClick={() => run(() => tallerApi.decidirDano(d.id_dano, true), 'Daño aprobado')}>
                      Aprobar
                    </Button>
                    <Button variant="secondary" disabled={busy} className="flex-1 sm:flex-none min-h-[40px]" onClick={() => run(() => tallerApi.decidirDano(d.id_dano, false), 'Daño rechazado')}>
                      Rechazar
                    </Button>
                  </div>
                )}
              </article>
            ))}

            {canWork && approvedBudget && (
              <form
                className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-white/10"
                onSubmit={e => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const v = values(form);
                  run(
                    () =>
                      tallerApi.dano({
                        id_registro: orderId,
                        descripcion: v.descripcion,
                        costo_estimado: Number(v.costo),
                        id_producto: v.producto ? Number(v.producto) : null,
                        fotos_evidencia: danoFoto || null,
                      }),
                    'Daño reportado',
                  ).then(ok => {
                    if (ok) {
                      form.reset();
                      setDanoFoto('');
                    }
                  });
                }}
              >
                <Field name="descripcion" label="Daño detectado" required />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field name="costo" label="Costo adicional" type="number" min={0} step={0.01} defaultValue={0} />
                  <label className="text-sm font-medium block">
                    Repuesto
                    <select name="producto" className="gm-input-d block w-full mt-1 min-h-[44px]">
                      <option value="">No aplica</option>
                      {productos.map(p => (
                        <option key={p.id_producto} value={p.id_producto}>
                          {p.nombre}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <Foto
                  label="Foto del daño"
                  endpoint="/reparaciones/fotos?tipo=dano"
                  value={danoFoto}
                  onChange={setDanoFoto}
                  disabled={busy}
                />
                <Button type="submit" loading={busy} className="w-full sm:w-auto min-h-[44px]">
                  Reportar daño
                </Button>
              </form>
            )}
          </Card>

          <Card title="Recomendaciones">
            {!flow.recomendaciones?.length && <p className="text-sm opacity-60">Sin recomendaciones.</p>}
            {flow.recomendaciones?.map(recItem => (
              <div key={recItem.id_recomendacion} className="border border-slate-200 dark:border-white/10 rounded-xl p-3 text-sm">
                <span
                  className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded mr-2 ${
                    recItem.prioridad === 'URGENTE'
                      ? 'bg-red-100 text-red-700'
                      : recItem.prioridad === 'PREVENTIVA'
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-blue-100 text-blue-700'
                  }`}
                >
                  {recItem.prioridad}
                </span>
                {recItem.descripcion}
              </div>
            ))}
            {canWork && (
              <form
                className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end pt-2 border-t border-slate-200/70 dark:border-white/10"
                onSubmit={e => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const v = values(form);
                  run(
                    () =>
                      tallerApi.crearRecomendacion(orderId, {
                        prioridad: v.prioridad as 'INFORMATIVA' | 'PREVENTIVA' | 'URGENTE',
                        descripcion: v.descripcion,
                      }),
                    'Recomendación guardada',
                  ).then(ok => {
                    if (ok) form.reset();
                  });
                }}
              >
                <label className="text-sm font-medium block">
                  Prioridad
                  <select name="prioridad" className="gm-input-d block w-full mt-1 min-h-[44px]">
                    <option value="PREVENTIVA">PREVENTIVA</option>
                    <option value="URGENTE">URGENTE</option>
                    <option value="INFORMATIVA">INFORMATIVA</option>
                  </select>
                </label>
                <div className="sm:col-span-2">
                  <Field name="descripcion" label="Detalle" required />
                </div>
                <Button type="submit" loading={busy} className="w-full sm:w-auto min-h-[44px]">
                  Guardar
                </Button>
              </form>
            )}
          </Card>
        </div>
      )}

      {/* 5. CALIDAD */}
      {tab === 'calidad' && (
        <Card title="Control de calidad">
          {!flow.controles.length && <p className="text-sm opacity-60">Sin controles.</p>}
          {flow.controles.map(c => (
            <article key={c.id_control} className="border border-slate-200 dark:border-white/10 rounded-xl p-3 text-sm space-y-1">
              <p className="text-xs opacity-65">
                {fmtDate(c.fecha)} · <strong>{c.paso_inspeccion ? 'Aprobado' : 'Devuelto'}</strong>
              </p>
              <p>{c.observaciones || c.motivo_devolucion}</p>
            </article>
          ))}

          {canWork && approvedBudget && (
            <form
              className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-white/10"
              onSubmit={e => {
                e.preventDefault();
                const v = values(e.currentTarget);
                run(
                  () =>
                    tallerApi.calidad({
                      id_registro: orderId,
                      paso_inspeccion: v.resultado === 'si',
                      observaciones: v.observaciones,
                      motivo_devolucion: v.motivo || null,
                      escaner_utilizado: v.escaner || null,
                      codigos_dtc_detectados: v.dtc || 'Sin códigos',
                    }),
                  'Control guardado',
                );
              }}
            >
              <label className="block text-sm font-medium">
                Resultado
                <select name="resultado" className="gm-input-d block w-full mt-1 min-h-[44px]">
                  <option value="si">Aprobado</option>
                  <option value="no">Requiere corrección</option>
                </select>
              </label>
              <Field name="observaciones" label="Observaciones" required />
              <Field name="motivo" label="Motivo de devolución (si aplica)" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field name="escaner" label="Escáner (opcional)" />
                <Field name="dtc" label="Códigos DTC" />
              </div>
              <Button type="submit" loading={busy} className="w-full sm:w-auto min-h-[44px]">
                Guardar control
              </Button>
            </form>
          )}
        </Card>
      )}

      {/* 6. COBRO */}
      {tab === 'cobro' && (
        <Card title="Cobro">
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-xl bg-slate-100/70 dark:bg-white/[0.03] p-2.5">
              <span className="block opacity-60">Total</span>
              <strong className="text-sm">{fmtMoney(r.costo_total)}</strong>
            </div>
            <div className="rounded-xl bg-slate-100/70 dark:bg-white/[0.03] p-2.5">
              <span className="block opacity-60">Cobrado</span>
              <strong className="text-sm text-emerald-600">{fmtMoney(r.monto_pagado ?? 0)}</strong>
            </div>
            <div className="rounded-xl bg-slate-100/70 dark:bg-white/[0.03] p-2.5">
              <span className="block opacity-60">Saldo</span>
              <strong className="text-sm text-gm-red">{fmtMoney(saldoPendiente)}</strong>
            </div>
          </div>

          {!!r.pagos?.length && (
            <div className="space-y-1.5 text-sm">
              {r.pagos.map(p => (
                <p key={p.id_pago} className="flex justify-between border-b border-slate-200/60 dark:border-white/10 pb-1.5">
                  <span>
                    {fmtDate(p.fecha)} · {p.metodo}
                  </span>
                  <strong>{fmtMoney(p.monto)}</strong>
                </p>
              ))}
            </div>
          )}

          {isAdmin && !closed && r.estado === 2 && (
            <>
              <form
                className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end pt-2 border-t border-slate-200/70 dark:border-white/10"
                onSubmit={e => {
                  e.preventDefault();
                  const v = values(e.currentTarget);
                  run(
                    () => tallerApi.prepararCobro({ id_registro: orderId, tarifa_hora_mecanico: Number(v.tarifa) }),
                    'Liquidación lista',
                  ).then(ok => {
                    if (ok) setPrepared(true);
                  });
                }}
              >
                <Field name="tarifa" label="Tarifa mecánico / hora" type="number" min={0} step={0.01} defaultValue={10} />
                <Button loading={busy} type="submit" className="w-full sm:w-auto min-h-[44px]">
                  Preparar liquidación
                </Button>
              </form>

              <form
                className="space-y-3 border-t border-slate-200/70 dark:border-white/10 pt-4"
                onChange={() => {
                  paymentKey.current = crypto.randomUUID();
                }}
                onSubmit={e => {
                  e.preventDefault();
                  const v = values(e.currentTarget);
                  run(
                    () =>
                      registrosApi.pagar(
                        orderId,
                        Number(v.monto),
                        v.metodo,
                        v.referencia || undefined,
                        paymentKey.current,
                      ),
                    'Pago registrado',
                  ).then(ok => {
                    if (ok) {
                      paymentKey.current = crypto.randomUUID();
                      setPrepared(false);
                    }
                  });
                }}
              >
                <p className="text-xs opacity-70">{prepared ? 'Liquidación lista.' : 'Prepara la liquidación primero.'}</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Field name="monto" label="Monto" type="number" min={0.01} step={0.01} defaultValue={saldoPendiente} required />
                  <label className="text-sm font-medium block">
                    Método
                    <select name="metodo" className="gm-input-d block w-full mt-1 min-h-[44px]">
                      <option>EFECTIVO</option>
                      <option>TRANSFERENCIA</option>
                      <option>TARJETA</option>
                    </select>
                  </label>
                  <Field name="referencia" label="Referencia" />
                </div>
                <Button
                  type="submit"
                  loading={busy}
                  className="w-full sm:w-auto min-h-[44px]"
                  disabled={!prepared || saldoPendiente <= 0}
                >
                  Registrar pago
                </Button>
              </form>
            </>
          )}
        </Card>
      )}

      {/* 7. ENTREGA */}
      {tab === 'entrega' && (
        <Card title="Entrega">
          {flow.entrega ? (
            <div className="space-y-3 text-sm">
              <p>
                Recibió: <strong>{flow.entrega.persona_recibe}</strong> · {fmtDate(flow.entrega.fecha_entrega)}
              </p>
              <ImageList data={flow.entrega.firma_cliente_entrega} />
              <Link
                to={`/invoice/${orderId}`}
                className="inline-flex items-center gap-1.5 text-sm font-bold text-gm-red underline"
              >
                <FileText size={15} /> Ver comprobante
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs opacity-70">Requiere orden finalizada, pago completo y firma.</p>
              {isAdmin && r.estado === 2 && (
                <form
                  className="space-y-3"
                  onSubmit={e => {
                    e.preventDefault();
                    const v = values(e.currentTarget);
                    const errPersona = validarSoloLetras(v.persona ?? '', 'quien recibe', true);
                    if (errPersona) {
                      toast.error(errPersona);
                      return;
                    }
                    const errCed = validarCedulaRuc(v.cedula ?? '', false);
                    if (errCed) {
                      toast.error(errCed);
                      return;
                    }
                    run(
                      () =>
                        tallerApi.entregar({
                          id_registro: orderId,
                          persona_recibe: v.persona.trim(),
                          cedula_recibe: v.cedula?.trim() || null,
                          kilometraje_salida: Number(v.kilometraje),
                          firma_cliente_entrega: firmaEntrega,
                          observaciones: v.observaciones,
                        }),
                      'Vehículo entregado',
                    );
                  }}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block text-sm font-medium">
                      <span>Quién recibe</span>
                      <input
                        name="persona"
                        type="text"
                        required
                        placeholder="Nombre y apellido"
                        className="gm-input-d block w-full mt-1 min-h-[44px]"
                        onInput={e => {
                          e.currentTarget.value = filtrarSoloLetras(e.currentTarget.value);
                        }}
                      />
                    </label>
                    <label className="block text-sm font-medium">
                      <span>Cédula</span>
                      <input
                        name="cedula"
                        type="text"
                        inputMode="numeric"
                        maxLength={13}
                        placeholder="10 o 13 dígitos"
                        className="gm-input-d block w-full mt-1 min-h-[44px]"
                        onInput={e => {
                          e.currentTarget.value = filtrarSoloDigitos(e.currentTarget.value, 13);
                        }}
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field
                      name="kilometraje"
                      label="Km de salida"
                      type="number"
                      min={r.kilometraje ?? 0}
                      defaultValue={r.kilometraje ?? 0}
                      required
                    />
                    <Field name="observaciones" label="Observaciones" />
                  </div>
                  <Firma value={firmaEntrega} onChange={setFirmaEntrega} disabled={busy} />
                  <Button
                    type="submit"
                    loading={busy}
                    className="w-full sm:w-auto min-h-[44px]"
                    disabled={!firmaEntrega || saldoPendiente > 0}
                  >
                    Confirmar entrega
                  </Button>
                </form>
              )}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
