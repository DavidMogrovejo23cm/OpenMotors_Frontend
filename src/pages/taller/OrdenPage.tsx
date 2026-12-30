import { useMobile } from '../../hooks/useMobile';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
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
  Pencil,
  Plus,
  Trash2,
  Package,
  ClipboardCheck,
  AlertCircle,
} from 'lucide-react';
import { tallerApi, type Flujo, type Recepcion, type Presupuesto } from '../../lib/tallerApi';
import { productosApi, usuariosApi, registrosApi } from '../../lib/api';
import { useArchivoPrivadoUrl } from '../../hooks/useArchivoPrivadoUrl';
import type { Producto, Usuario } from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { DurationHoursSelect } from '../../components/ui/TimeSelect';
import { getErrorMsg, fmtDate, fmtMoney, toIsoStr } from '../../lib/utils';
import {
  filtrarSoloDigitos,
  filtrarSoloLetras,
  validarCedulaRuc,
  validarSoloLetras,
} from '../../lib/validaciones';
import { buildOrderWhatsappUrl } from '../../lib/whatsapp';
import {
  buildRecepcionPayload,
  calcularTotalPresupuestoBorrador,
  construirDesgloseCobroOrden,
  construirResumenCierreOrden,
  parseEvidenciasList,
  parseHorasEstimadas,
  parseHorasRequeridas,
  resolveNextOrderTab,
  sanitizeNumericInput,
  type OrderTabKey,
  type OrderPhaseProgress,
} from '../../lib/ordenFormHelpers';
import { Foto, Firma } from '../../components/taller/Evidencia';
import { MantenimientoPredictivoSimple } from '../../components/taller/MantenimientoPredictivoSimple';
import RepuestosOrdenModal from '../../components/taller/RepuestosOrdenModal';
import { ResumenCierreOrdenCard } from '../../components/taller/ResumenCierreOrdenCard';
import Button from '../../components/ui/Button';
import Badge, { type BadgeVariant } from '../../components/ui/Badge';
import Modal from '../../components/ui/Modal';
import { OrderProgressBar, OrderStatusBadge, StateBlock } from '../../components/ui/WorkshopUI';

type TabKey = OrderTabKey;

const TABS: readonly [TabKey, string][] = [
  ['ingreso', 'Ingreso'],
  ['trabajo', 'Trabajo'],
  ['presupuesto', 'Presupuesto'],
  ['cierre', 'Cierre'],
] as const;

const TAB_LABELS: Record<TabKey, string> = {
  ingreso: 'Ingreso',
  trabajo: 'Trabajo',
  presupuesto: 'Presupuesto',
  cierre: 'Cierre',
};

const CLIENT_TAB_LABELS: Record<TabKey, string> = {
  ingreso: 'Recepción',
  trabajo: 'Avances',
  presupuesto: 'Cotización',
  cierre: 'Entrega',
};

const DANO_ESTADO_CLIENT: Record<string, string> = {
  PENDIENTE: 'Pendiente de tu respuesta',
  APROBADO: 'Aprobado',
  RECHAZADO: 'Rechazado',
};

const RECOMENDACION_PRIORIDAD_LABEL: Record<string, string> = {
  URGENTE: 'Urgente',
  PREVENTIVA: 'Preventiva',
  INFORMATIVA: 'Informativa',
};

const getPhaseProgress = (data: Flujo): OrderPhaseProgress => ({
  ingreso: Boolean(data.recepcion?.completa) && data.diagnosticos.length > 0,
  trabajo: data.bitacoras.length > 0,
  presupuesto: Boolean(
    data.presupuestos[0] && ['APROBADO_TOTAL', 'APROBADO_PARCIAL', 'RECHAZADO'].includes(data.presupuestos[0].estado),
  ),
  cierre: Boolean(data.entrega),
});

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

const BUDGET_STATE_META: Record<string, { label: string; variant: BadgeVariant }> = {
  BORRADOR: { label: 'Borrador', variant: 'default' },
  ENVIADO: { label: 'Enviado al cliente', variant: 'info' },
  APROBADO_TOTAL: { label: 'Aprobado', variant: 'success' },
  APROBADO_PARCIAL: { label: 'Aprobado parcial', variant: 'warning' },
  RECHAZADO: { label: 'Rechazado', variant: 'danger' },
};

const ITEM_STATE_LABEL: Record<string, string> = {
  APROBADO: 'Aprobado',
  PENDIENTE: 'Pendiente',
  POSTERGADO: 'Postergado',
  RECHAZADO: 'Rechazado',
};

type ItemDraft = {
  tipo_item: 'MANO_OBRA' | 'REPUESTO';
  id_producto?: number;
  descripcion: string;
  cantidad: string;
  precio_unitario: string;
};

const draftItem = (tipo: 'MANO_OBRA' | 'REPUESTO' = 'MANO_OBRA'): ItemDraft => ({
  tipo_item: tipo,
  descripcion: '',
  cantidad: '1',
  precio_unitario: '',
});

const values = (form: HTMLFormElement) => Object.fromEntries(new FormData(form)) as Record<string, string>;

function VehiculoCabeceraFoto({ ruta, alt }: { ruta?: string | null; alt: string }) {
  const clean = ruta && ruta !== 'Desconocido' && ruta.trim() !== '' ? ruta.trim() : null;
  const { urlFirmada, loading } = useArchivoPrivadoUrl(clean);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [clean]);

  if (!clean) {
    return (
      <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-500 shrink-0">
        <Car size={24} aria-hidden="true" />
      </div>
    );
  }

  if (loading) {
    return <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl skeleton-d shrink-0" aria-hidden="true" />;
  }

  if (!urlFirmada || imgError) {
    return (
      <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-500 shrink-0">
        <Car size={24} aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={urlFirmada}
      alt={alt}
      className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover border border-slate-200 dark:border-white/10 shrink-0"
      onError={() => setImgError(true)}
    />
  );
}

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

function Card({
  title,
  subtitle,
  action,
  keepMounted = false,
  collapsible = false,
  defaultOpen = true,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  keepMounted?: boolean;
  collapsible?: boolean;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  if (collapsible) {
    return (
      <section className="gm-card-d rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-4 py-2 sm:px-5 sm:py-2.5 min-h-[54px] hover:bg-slate-50/80 dark:hover:bg-white/[0.02] transition-colors">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(v => !v)}
            className="flex-1 min-w-0 flex items-center justify-between gap-2 py-2 min-h-[44px] text-left"
          >
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold tracking-tight">{title}</h2>
              {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">{subtitle}</p>}
            </div>
            {!action && (
              <ChevronDown
                size={16}
                aria-hidden="true"
                className={`text-slate-400 shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
              />
            )}
          </button>
          {action && (
            <div className="flex items-center gap-1.5 shrink-0">
              {action}
              <button
                type="button"
                aria-expanded={open}
                aria-label={`${open ? 'Contraer' : 'Expandir'} ${title}`}
                onClick={() => setOpen(v => !v)}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
              >
                <ChevronDown
                  size={16}
                  aria-hidden="true"
                  className={`text-slate-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
                />
              </button>
            </div>
          )}
        </div>
        {(open || keepMounted) && (
          <div hidden={!open} className="px-4 pb-4 sm:px-5 sm:pb-5 pt-3 border-t border-slate-200/70 dark:border-white/10 space-y-4">
            {children}
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="gm-card-d rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-bold tracking-tight">{title}</h2>
          {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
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
  max,
  step,
  placeholder,
}: {
  label: string;
  name: string;
  defaultValue?: string | number;
  type?: string;
  required?: boolean;
  min?: number;
  max?: number;
  step?: number | 'any';
  placeholder?: string;
}) {
  return (
    <label className="block text-sm font-medium min-w-0">
      <span>{label}</span>
      <input
        name={name}
        type={type}
        className="gm-input-d block w-full mt-1 min-h-[44px]"
        defaultValue={defaultValue}
        required={required}
        min={min}
        max={max}
        step={step}
        placeholder={placeholder}
      />
    </label>
  );
}

export default function OrdenPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const orderId = Number(id);
  const { user, isAdmin, isMecanico } = useAuth();
  const toast = useToast();

  const mobile = useMobile();
  const [editLog, setEditLog] = useState<number | null>(null);
  const [editReception, setEditReception] = useState(false);
  const taskForm = useRef<HTMLFormElement>(null);
  const [editId, setEditId] = useState<number | null>(null);
  const [repuestosModal, setRepuestosModal] = useState<'agregar' | 'salida' | 'devolucion' | null>(null);
  const [flow, setFlow] = useState<Flujo | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [deletingOrder, setDeletingOrder] = useState(false);
  const [confirmDeleteBitacoraId, setConfirmDeleteBitacoraId] = useState<number | null>(null);
  const [tab, setTab] = useState<TabKey>('ingreso');
  const initialTabSet = useRef(false);
  const tabsSectionRef = useRef<HTMLElement>(null);

  const [productos, setProductos] = useState<Producto[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [recDraft, setRecDraft] = useState<Partial<Recepcion>>({});
  const [kmIngresoInput, setKmIngresoInput] = useState<string>('');

  /* Editor de presupuesto (sirve tanto para crear uno nuevo como para editar el actual) */
  const [editingBudgetId, setEditingBudgetId] = useState<number | null>(null);
  const [creatingBudget, setCreatingBudget] = useState(false);
  const [items, setItems] = useState<ItemDraft[]>([draftItem('MANO_OBRA')]);
  const [budgetObs, setBudgetObs] = useState<string>('');
  const [budgetDescuento, setBudgetDescuento] = useState<string>('');
  const [budgetCostoDiagnostico, setBudgetCostoDiagnostico] = useState<string>('');
  const [approved, setApproved] = useState<number[]>([]);

  /* Diagnóstico */
  const [diagOrigen, setDiagOrigen] = useState<'CRITERIO_TECNICO' | 'ESCANER' | 'AMBOS'>('CRITERIO_TECNICO');
  const [diagObs, setDiagObs] = useState('');
  const [diagEscaner, setDiagEscaner] = useState('');
  const [diagDtc, setDiagDtc] = useState('');
  const [diagLectura, setDiagLectura] = useState('');
  const [diagFoto, setDiagFoto] = useState('');

  /* Trabajo / Entrega / Cobro */
  const [trabajoFoto, setTrabajoFoto] = useState('');
  const [danoFoto, setDanoFoto] = useState('');
  const [firmaPendiente, setFirmaPendiente] = useState(false);
  const [firmaEntrega, setFirmaEntrega] = useState('');
  const [firmaEntregaPendiente, setFirmaEntregaPendiente] = useState(false);
  const [pagoError, setPagoError] = useState('');
  const paymentKey = useRef(crypto.randomUUID());
  const loadSeqRef = useRef(0);
  const dirtyFormsRef = useRef<Set<string>>(new Set());
  const tabPanelRef = useRef<HTMLDivElement>(null);

  const markFormDirty = (formKey: string) => {
    dirtyFormsRef.current.add(formKey);
  };

  const clearFormDirty = (formKey: string) => {
    dirtyFormsRef.current.delete(formKey);
  };

  const hasDirtyUncontrolledDom = (): boolean => {
    const root = tabPanelRef.current;
    if (!root) return false;
    const forms = root.querySelectorAll<HTMLFormElement>('form[data-unsaved-guard]');
    for (const form of forms) {
      const fields = form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
        'input, textarea, select',
      );
      for (const el of fields) {
        if (el instanceof HTMLInputElement) {
          if (el.type === 'file' || el.type === 'hidden') continue;
          if (el.type === 'checkbox' || el.type === 'radio') {
            if (el.checked !== el.defaultChecked) return true;
          } else if (el.value !== el.defaultValue) {
            return true;
          }
        } else if (el instanceof HTMLTextAreaElement) {
          if (el.value !== el.defaultValue) return true;
        } else if (el instanceof HTMLSelectElement) {
          const defaultOpt = Array.from(el.options).find(o => o.defaultSelected) ?? el.options[0];
          if (defaultOpt && el.value !== defaultOpt.value) return true;
        }
      }
    }
    return false;
  };

  const hasUnsavedTabChanges = (currentTab: TabKey): boolean => {
    if (currentTab === 'ingreso' && (firmaPendiente || editReception)) return true;
    if (currentTab === 'trabajo' && (editId !== null || editLog !== null || Boolean(trabajoFoto) || Boolean(danoFoto))) {
      return true;
    }
    if (currentTab === 'cierre' && firmaEntregaPendiente) return true;
    if (dirtyFormsRef.current.size > 0) return true;
    return hasDirtyUncontrolledDom();
  };

  const handleSelectTab = (nextTab: TabKey): boolean => {
    if (nextTab === tab) return true;
    const pendingSig = (tab === 'ingreso' && firmaPendiente) || (tab === 'cierre' && firmaEntregaPendiente);
    if (hasUnsavedTabChanges(tab)) {
      const msg = pendingSig
        ? 'La firma del cliente todavía se está guardando. ¿Seguro que deseas cambiar de pestaña?'
        : 'Tienes cambios o una edición sin guardar en esta pestaña. Si cambias de pestaña se perderán los datos no guardados. ¿Deseas continuar?';
      if (!window.confirm(msg)) return false;
      dirtyFormsRef.current.clear();
      if (tab === 'trabajo') {
        setEditId(null);
        setEditLog(null);
        setTrabajoFoto('');
        setDanoFoto('');
      }
      if (tab === 'ingreso') {
        setEditReception(false);
      }
    }
    setTab(nextTab);
    return true;
  };

  const staff = isAdmin || isMecanico;
  const reception = isAdmin || !!user?.permisos?.includes('recepcion');
  const consume = isAdmin || !!user?.permisos?.includes('inventario_consumos');

  const load = useCallback(async (): Promise<Flujo | null> => {
    const seq = ++loadSeqRef.current;
    setError('');
    try {
      const result = await tallerApi.flujo(orderId);
      if (seq !== loadSeqRef.current) return null;
      const data = result.data;
      setFlow(data);
      setRecDraft(data.recepcion ?? {});
      const kmBase = data.recepcion?.kilometraje ?? data.registro.kilometraje ?? 0;
      setKmIngresoInput(String(kmBase));

      if (!initialTabSet.current) {
        initialTabSet.current = true;
        const reg = data.registro;
        const hasRec = Boolean(data.recepcion?.completa);
        const hasDiag = data.diagnosticos.length > 0;
        const activeBudget = data.presupuestos[0];
        if (reg.estado >= 2 || activeBudget?.estado === 'RECHAZADO') {
          setTab('cierre');
        } else if (!hasRec || !hasDiag) {
          setTab('ingreso');
        } else if (activeBudget?.estado === 'ENVIADO' && !isMecanico) {
          setTab('presupuesto');
        } else if (!isAdmin && !isMecanico && data.danos.some(d => d.estado === 'PENDIENTE')) {
          setTab('trabajo');
        } else {
          setTab('trabajo');
        }
      }
      return data;
    } catch (e) {
      if (seq !== loadSeqRef.current) return null;
      setError(getErrorMsg(e));
      return null;
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, [orderId, isAdmin, isMecanico]);

  useEffect(() => {
    loadSeqRef.current += 1;
    initialTabSet.current = false;
    setFlow(null);
    setError('');
    setLoading(true);
    setRecDraft({});
    setKmIngresoInput('');
    setEditingBudgetId(null);
    setCreatingBudget(false);
    setItems([draftItem('MANO_OBRA')]);
    setBudgetObs('');
    setBudgetDescuento('');
    setBudgetCostoDiagnostico('');
    setApproved([]);
    setDiagOrigen('CRITERIO_TECNICO');
    setDiagObs('');
    setDiagEscaner('');
    setDiagDtc('');
    setDiagLectura('');
    setDiagFoto('');
    setTrabajoFoto('');
    setDanoFoto('');
    setFirmaPendiente(false);
    setFirmaEntrega('');
    setFirmaEntregaPendiente(false);
    setPagoError('');
    setEditLog(null);
    setEditReception(false);
    setEditId(null);
    dirtyFormsRef.current.clear();
    setRepuestosModal(null);
    setConfirmDeleteOpen(false);
    setDeleteConfirmed(false);
    setConfirmDeleteBitacoraId(null);
    setTab('ingreso');
    paymentKey.current = crypto.randomUUID();
  }, [orderId]);

  useEffect(() => {
    if (!Number.isInteger(orderId) || orderId <= 0) {
      setError('Orden inválida');
      setLoading(false);
      return;
    }
    load();
  }, [load, orderId]);

  const refreshProductos = useCallback(() => {
    if (staff) productosApi.list().then(r => setProductos(r.data)).catch(() => { });
  }, [staff]);

  useEffect(() => {
    refreshProductos();
    if (isAdmin) usuariosApi.list().then(r => setUsuarios(r.data)).catch(() => { });
  }, [refreshProductos, isAdmin]);

  const run = async (action: () => Promise<unknown>, message: string) => {
    if (busy) return false;
    setBusy(true);
    const currentTab = tab;
    const prevProgress = flow ? getPhaseProgress(flow) : null;
    try {
      await action();
      dirtyFormsRef.current.clear();
      const nextFlow = await load();
      refreshProductos();
      const nextTab = nextFlow ? resolveNextOrderTab(currentTab, prevProgress, getPhaseProgress(nextFlow)) : null;
      if (nextTab) {
        setTab(nextTab);
        const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
        toast.success(`${message} · Avanzando a ${TAB_LABELS[nextTab]}`);
      } else {
        toast.success(message);
      }
      return true;
    } catch (e) {
      toast.error(getErrorMsg(e));
      await load();
      refreshProductos();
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
  const hasPayments = Number(r.monto_pagado ?? 0) > 0;
  const budget = flow.presupuestos[0];
  const pastBudgets = flow.presupuestos.slice(1);
  const rec = flow.recepcion;
  const receptionReady = !!rec?.completa;
  const hasDiag = flow.diagnosticos.length > 0;
  const approvedBudget = !!budget && ['APROBADO_TOTAL', 'APROBADO_PARCIAL'].includes(budget.estado);
  const rejectedBudget = budget?.estado === 'RECHAZADO';
  const canBillRejected = rejectedBudget && !closed;
  const canEditBudget = isAdmin && !closed && !hasPayments && (!budget || budget.estado !== 'RECHAZADO');
  const canAnswer = isAdmin || !isMecanico;
  const canWork = staff && !closed;
  const mechanics = usuarios.filter(
    u => u.activo !== false && u.roles?.some(role => role.estado === 1 && role.rol?.nombre === 'MECANICO'),
  );
  const currentAssignedUser = r.id_encargado != null
    ? usuarios.find(u => u.id_usuario === r.id_encargado) ?? null
    : null;
  const preserveCurrentMechanic =
    r.id_encargado != null && !mechanics.some(m => m.id_usuario === r.id_encargado);
  const waUrl = staff ? buildOrderWhatsappUrl(r) : null;
  const saldoPendiente = r.saldo_pendiente ?? r.costo_total;

  const qualityPassed = flow.controles.some(c => c.paso_inspeccion) && r.estado >= 2;
  const paidComplete = saldoPendiente <= 0 && r.costo_total > 0;

  const doneTabs: Record<TabKey, boolean> = {
    ingreso: receptionReady && hasDiag,
    trabajo: flow.bitacoras.length > 0,
    presupuesto: approvedBudget || rejectedBudget,
    cierre: !!flow.entrega,
  };

  const doneCount = Object.values(doneTabs).filter(Boolean).length;
  const resumenCierre = construirResumenCierreOrden(flow);
  const desgloseCobro = construirDesgloseCobroOrden(flow);
  const pagoBadgeVariant =
    r.estado_pago === 'PAGADO' ? 'success' : r.estado_pago === 'PARCIAL' ? 'info' : 'warning';
  const pagoLabel =
    r.estado_pago === 'PAGADO' ? 'Pagado' : r.estado_pago === 'PARCIAL' ? 'Abono parcial' : 'Pago pendiente';

  /* Mensaje guía concreto para que el equipo siempre sepa qué sigue */
  const guide: { text: string; actionLabel?: string; targetTab?: TabKey } | null = !staff
    ? null
    : (() => {
      if (closed) return null;
      if (!receptionReady) {
        return { text: 'Completa la recepción del vehículo (fotos y firma) para iniciar.', actionLabel: 'Ir a Ingreso', targetTab: 'ingreso' };
      }
      if (!hasDiag) {
        return { text: 'Registra el diagnóstico inicial del vehículo.', actionLabel: 'Ir a Ingreso', targetTab: 'ingreso' };
      }
      if (budget?.estado === 'ENVIADO') {
        return { text: 'El presupuesto está enviado y esperando aprobación del cliente.', actionLabel: 'Ver Presupuesto', targetTab: 'presupuesto' };
      }
      if (rejectedBudget) {
        if (saldoPendiente > 0) {
          return { text: `Presupuesto rechazado. Cobra ${fmtMoney(saldoPendiente)} de diagnóstico y registra la entrega en Cierre.`, actionLabel: 'Ir a Cierre', targetTab: 'cierre' };
        }
        if (!flow.entrega) {
          return { text: 'Presupuesto rechazado y sin saldo pendiente. Registra la firma de entrega para cerrar la orden.', actionLabel: 'Ir a Cierre', targetTab: 'cierre' };
        }
        return null;
      }
      if (!approvedBudget && flow.bitacoras.length === 0) {
        return {
          text: 'Puedes anotar avances en Trabajo o cargar mano de obra y repuestos en Presupuesto (siempre editable antes del cobro).',
          actionLabel: 'Ir a Presupuesto',
          targetTab: 'presupuesto',
        };
      }
      if (!approvedBudget) {
        return { text: 'Registra y aprueba el detalle de mano de obra y repuestos (el stock de bodega se descuenta automáticamente).', actionLabel: 'Ir a Presupuesto', targetTab: 'presupuesto' };
      }
      if (flow.bitacoras.length === 0) {
        return { text: 'Registra al menos un avance del trabajo realizado.', actionLabel: 'Ir a Trabajo', targetTab: 'trabajo' };
      }
      if (resumenCierre.tareas.abiertas > 0 && r.estado < 2) {
        return {
          text: `Hay ${resumenCierre.tareas.abiertas} tarea${resumenCierre.tareas.abiertas === 1 ? '' : 's'} pendiente${resumenCierre.tareas.abiertas === 1 ? '' : 's'} o en proceso. Complétala${resumenCierre.tareas.abiertas === 1 ? '' : 's'} o cancélala${resumenCierre.tareas.abiertas === 1 ? '' : 's'} antes del control de calidad.`,
          actionLabel: 'Ir a Trabajo',
          targetTab: 'trabajo',
        };
      }
      if (r.estado < 2) {
        return { text: 'Cuando termines la reparación, registra el control de calidad.', actionLabel: 'Ir a Cierre', targetTab: 'cierre' };
      }
      if (saldoPendiente > 0) {
        return { text: `Orden lista para entrega. Falta cobrar ${fmtMoney(saldoPendiente)}.`, actionLabel: 'Ir a Cierre', targetTab: 'cierre' };
      }
      if (!flow.entrega) {
        return { text: 'Pago completo. Registra la firma de entrega para cerrar la orden.', actionLabel: 'Ir a Cierre', targetTab: 'cierre' };
      }
      return null;
    })();

  const presupuestoPendienteCliente = !staff && !closed && budget?.estado === 'ENVIADO';
  const danosPendientesCliente = !staff && !closed ? flow.danos.filter(d => d.estado === 'PENDIENTE') : [];

  const irAResponder = (target: TabKey) => {
    if (!handleSelectTab(target)) return;
    const reduceMotion =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    requestAnimationFrame(() => {
      tabsSectionRef.current?.scrollIntoView({
        behavior: reduceMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    });
  };

  const agregarSugerenciaDiagnostico = (texto: string) => {
    setDiagObs(prev => {
      const clean = prev.trim();
      if (clean.includes(texto)) return prev;
      return clean ? `${clean}\n• ${texto}` : `• ${texto}`;
    });
  };

  const abrirEditorPresupuesto = (existente?: Presupuesto, tipoInicial: 'MANO_OBRA' | 'REPUESTO' = 'MANO_OBRA') => {
    if (existente && existente.estado !== 'RECHAZADO') {
      setEditingBudgetId(existente.id_presupuesto);
      setCreatingBudget(false);
      setItems(
        existente.items.length > 0
          ? existente.items.map(it => ({
            tipo_item: String(it.tipo_item).toUpperCase() === 'REPUESTO' ? 'REPUESTO' : 'MANO_OBRA',
            id_producto: it.id_producto ?? undefined,
            descripcion: it.descripcion,
            cantidad: String(Number(it.cantidad || 1)),
            precio_unitario: Number(it.precio_unitario || 0) === 0 ? '' : String(Number(it.precio_unitario)),
          }))
          : [draftItem(tipoInicial)],
      );
      setBudgetObs(existente.observaciones ?? '');
      setBudgetDescuento(Number(existente.descuento ?? 0) === 0 ? '' : String(Number(existente.descuento)));
      setBudgetCostoDiagnostico(
        Number(existente.costo_diagnostico ?? 0) === 0 ? '' : String(Number(existente.costo_diagnostico)),
      );
    } else {
      setEditingBudgetId(null);
      setCreatingBudget(true);
      setItems([draftItem(tipoInicial)]);
      setBudgetObs('');
      setBudgetDescuento('');
      setBudgetCostoDiagnostico('');
    }
    setTab('presupuesto');
  };

  const cerrarEditorPresupuesto = () => {
    setEditingBudgetId(null);
    setCreatingBudget(false);
  };

  const guardarPresupuesto = async (aprobarDirecto: boolean) => {
    const validItems = items
      .map(it => ({
        tipo_item: it.tipo_item,
        id_producto: it.id_producto,
        descripcion: it.descripcion.trim(),
        cantidad: Number(it.cantidad),
        precio_unitario: it.precio_unitario.trim() === '' ? 0 : Number(it.precio_unitario),
      }))
      .filter(it => it.descripcion.length > 0);

    if (!validItems.length) {
      toast.error('Agrega al menos un concepto de mano de obra o repuesto.');
      return;
    }

    for (const it of validItems) {
      if (!Number.isFinite(it.cantidad) || it.cantidad <= 0) {
        toast.error(`La cantidad de "${it.descripcion}" debe ser mayor a 0.`);
        return;
      }
      if (it.id_producto && !Number.isInteger(it.cantidad)) {
        toast.error(`El repuesto "${it.descripcion}" requiere unidades enteras.`);
        return;
      }
      if (!Number.isFinite(it.precio_unitario) || it.precio_unitario < 0) {
        toast.error(`El precio de "${it.descripcion}" no puede ser negativo.`);
        return;
      }
    }

    const descuentoVal = budgetDescuento.trim() === '' ? 0 : Number(budgetDescuento);
    const costoDiagVal = budgetCostoDiagnostico.trim() === '' ? 0 : Number(budgetCostoDiagnostico);
    if (!Number.isFinite(descuentoVal) || descuentoVal < 0) {
      toast.error('El descuento no puede ser negativo.');
      return;
    }
    if (!Number.isFinite(costoDiagVal) || costoDiagVal < 0) {
      toast.error('El costo de diagnóstico no puede ser negativo.');
      return;
    }
    const subtotalItems = validItems.reduce((s, it) => s + it.cantidad * it.precio_unitario, 0);
    if (descuentoVal > subtotalItems) {
      toast.error('El descuento no puede superar el subtotal de mano de obra y repuestos.');
      return;
    }

    const ok = await run(
      () =>
        editingBudgetId
          ? tallerApi.actualizarPresupuesto(editingBudgetId, {
            descuento: descuentoVal,
            costo_diagnostico: costoDiagVal,
            observaciones: budgetObs.trim() || null,
            aprobar_inmediatamente: aprobarDirecto,
            consumir_repuestos: true,
            items: validItems,
          })
          : tallerApi.presupuesto({
            id_registro: orderId,
            id_vehiculo: r.id_vehiculo,
            id_diagnostico: flow.diagnosticos[0]?.id_diagnostico,
            id_usuario: r.id_cliente,
            descuento: descuentoVal,
            costo_diagnostico: costoDiagVal,
            observaciones: budgetObs.trim() || null,
            aprobar_inmediatamente: aprobarDirecto,
            consumir_repuestos: true,
            items: validItems,
          }),
      editingBudgetId
        ? aprobarDirecto
          ? 'Presupuesto actualizado, aprobado y stock sincronizado'
          : 'Presupuesto actualizado'
        : aprobarDirecto
          ? 'Presupuesto guardado, aprobado y stock descontado'
          : 'Borrador de presupuesto guardado',
    );
    if (ok) {
      cerrarEditorPresupuesto();
    }
  };

  const decide = (p: Presupuesto, decision: string) =>
    run(
      () =>
        tallerApi.decidir(p.id_presupuesto, {
          decision,
          items_aprobados_ids: decision === 'APROBADO_PARCIAL' ? approved : undefined,
          cobrar_solo_diagnostico: decision === 'RECHAZADO',
          motivo: decision === 'RECHAZADO' ? 'Rechazado por el cliente' : undefined,
          consumir_repuestos: decision !== 'RECHAZADO',
        }),
      'Respuesta guardada',
    );

  const registrarPagoDirecto = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = values(e.currentTarget);
    const monto = Number(v.monto);
    if (busy) return;
    if (!Number.isFinite(monto) || monto <= 0 || Math.round(monto * 100) > Math.round(saldoPendiente * 100)) {
      const msg = 'Ingresa un monto mayor a cero y menor o igual al saldo pendiente.';
      setPagoError(msg);
      toast.error(msg);
      return;
    }
    setBusy(true);
    setPagoError('');
    let prepared = false;
    try {
      // Sincroniza automáticamente la liquidación/nota de venta antes de registrar el pago
      await tallerApi.prepararCobro({ id_registro: orderId });
      prepared = true;
      await registrosApi.pagar(
        orderId,
        monto,
        v.metodo,
        v.referencia?.trim() || undefined,
        paymentKey.current,
      );
      paymentKey.current = crypto.randomUUID();
      clearFormDirty('pago');
      await load();
      refreshProductos();
      toast.success('Pago registrado');
    } catch (err) {
      const msg = getErrorMsg(err) || 'No se pudo registrar el pago.';
      const fullMsg = prepared
        ? `La nota de cobro se preparó, pero el pago falló: ${msg}`
        : msg;
      setPagoError(fullMsg);
      toast.error(fullMsg);
      if (prepared) {
        const hasHttpStatus =
          typeof err === 'object' &&
          err !== null &&
          'response' in err &&
          Boolean((err as { response?: unknown }).response);
        if (hasHttpStatus) {
          paymentKey.current = crypto.randomUUID();
        }
      }
      await load();
      refreshProductos();
    } finally {
      setBusy(false);
    }
  };

  const subtotalBorrador = items.reduce((s, x) => s + (Number(x.cantidad) || 0) * (Number(x.precio_unitario) || 0), 0);
  const descuentoBorrador = Math.max(0, Number(budgetDescuento) || 0);
  const totalBorrador = calcularTotalPresupuestoBorrador(subtotalBorrador, descuentoBorrador);
  const kmIngresoActual =
    kmIngresoInput.trim() !== '' && Number.isFinite(Number(kmIngresoInput)) && Number(kmIngresoInput) >= 0
      ? Math.round(Number(kmIngresoInput))
      : (rec?.kilometraje ?? r.kilometraje ?? 0);
  const showBudgetEditor = isAdmin && !closed && !hasPayments && (editingBudgetId !== null || creatingBudget || !budget || budget.estado === 'RECHAZADO');
  const canDeleteThisOrder = Boolean(isAdmin && (r.estado === 0 || r.estado === 1));
  const pendientesPorConsumir = (() => {
    const aprobadosMap = new Map<number, number>();
    if (budget && ['APROBADO_TOTAL', 'APROBADO_PARCIAL'].includes(budget.estado)) {
      budget.items
        .filter(it => it.id_producto && it.estado_aprobacion === 'APROBADO')
        .forEach(it => {
          aprobadosMap.set(it.id_producto!, (aprobadosMap.get(it.id_producto!) ?? 0) + Number(it.cantidad || 0));
        });
    }
    flow.danos
      .filter(d => d.id_producto && d.estado === 'APROBADO')
      .forEach(d => {
        aprobadosMap.set(d.id_producto!, (aprobadosMap.get(d.id_producto!) ?? 0) + 1);
      });
    const consumidosMap = new Map<number, number>();
    (flow.repuestos_consumidos ?? []).forEach(rc => {
      consumidosMap.set(rc.id_producto, Number(rc.cantidad_consumida || 0));
    });
    let pendientes = 0;
    aprobadosMap.forEach((cant, pid) => {
      pendientes += Math.max(0, cant - (consumidosMap.get(pid) ?? 0));
    });
    return pendientes;
  })();

  const recFotosCount = FOTOS_RECEPCION.filter(([key]) => Boolean(recDraft[key])).length;
  const recFirmaOk = Boolean(recDraft.firma_cliente);
  const tareasPendientesCount = (flow.trabajos ?? []).filter(
    t => t.estado === 'PENDIENTE' || t.estado === 'EN_PROCESO',
  ).length;
  const repuestosDefaultOpen =
    pendientesPorConsumir > 0 ||
    flow.reservas.some(res => res.estado === 'RESERVADO') ||
    flow.bitacoras.length === 0;
  const tareasDefaultOpen = tareasPendientesCount > 0 || flow.bitacoras.length === 0;

  const handleDeleteOrder = async () => {
    if (!canDeleteThisOrder || !deleteConfirmed) return;
    setDeletingOrder(true);
    try {
      await registrosApi.remove(orderId);
      window.dispatchEvent(new CustomEvent('gm:notifications:refresh'));
      toast.success(`Orden #${orderId} eliminada correctamente`);
      navigate('/registros', { replace: true });
    } catch (err) {
      toast.error(getErrorMsg(err));
      setDeletingOrder(false);
    }
  };

  const editing = flow.trabajos?.find(t => t.id_trabajo === editId);
  const complete = [
    !!flow.trabajos?.length && !tareasPendientesCount,
    !!flow.danos.length && !flow.danos.some(d => d.estado === 'PENDIENTE'),
    !!flow.repuestos_consumidos?.length && !pendientesPorConsumir,
    !!flow.recomendaciones?.length,
    !!flow.bitacoras.length,
  ];
  const firstPending = complete.indexOf(false) + 1;
  const status = (step: number) =>
    (complete[step - 1] ? 'Completado' : 'Pendiente') + (step < 5 ? ' · Opcional' : '');

  const tasks = staff && tab === 'trabajo' && (
    <Card
      key={mobile ? "tasks" : "tasks-" + tareasDefaultOpen}
      collapsible
      keepMounted={mobile}
      defaultOpen={mobile ? firstPending === 1 : tareasDefaultOpen}
      title={mobile ? '1. Lista de tareas' : 'Lista de tareas'}
      subtitle={mobile ? status(1) : "Opcional: divide el trabajo en tareas puntuales para seguir el avance."}
      action={
        mobile ? undefined : tareasPendientesCount > 0 ? (
          <Badge variant="warning">{tareasPendientesCount} pend.</Badge>
        ) : flow.trabajos?.length ? (
          <Badge variant="success">{flow.trabajos.length} listas</Badge>
        ) : undefined
      }
    >
      {!flow.trabajos?.length && <p className="text-sm opacity-60">Sin tareas registradas.</p>}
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
          <div className={mobile ? "task-actions" : "flex items-center gap-2 shrink-0"}>
            {canWork ? (
              <label className={mobile ? "col-span-2" : "contents"}>
                {mobile && "Estado"}
                <select
                  className="gm-input-d text-xs min-h-[44px] sm:min-h-[40px]"
                  aria-label="Estado de la tarea" value={t.estado}
                  onChange={e =>
                    run(() => tallerApi.actualizarTrabajo(orderId, t.id_trabajo, { estado: e.target.value }), 'Estado actualizado')
                  }
                >
                  <option value="PENDIENTE">Pendiente</option>
                  <option value="EN_PROCESO">En proceso</option>
                  <option value="COMPLETADO">Completado</option>
                  <option value="CANCELADO">Cancelado</option>
                </select>
              </label>
            ) : (
              <span className="text-xs font-bold">{t.estado}</span>
            )}
            {canWork && (
              <button
                className="om-edit inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-3 text-xs font-semibold rounded-lg text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
                type="button"
                onClick={() => {
                  setEditId(t.id_trabajo);
                  requestAnimationFrame(() => taskForm.current?.querySelector('input')?.focus());
                }}
              >
                <Pencil size={15} /> Editar
              </button>
            )}
            {canWork && (
              <button
                type="button"
                className="om-remove inline-flex items-center justify-center min-h-[44px] sm:min-h-[40px] px-3 text-xs text-red-600 dark:text-red-400 font-semibold rounded-lg hover:bg-red-500/10"
                onClick={() => {
                  if (window.confirm('¿Quitar la tarea «' + t.titulo + '»?')) {
                    run(() => tallerApi.eliminarTrabajo(orderId, t.id_trabajo), 'Tarea eliminada')
                      .then(ok => { if (ok && editId === t.id_trabajo) setEditId(null); });
                  }
                }}
              >
                {mobile && <Trash2 size={16} />} Quitar
              </button>
            )}
          </div>
        </div>
      ))}

      {canWork && (
        <form id="work-task" ref={taskForm} key={editing?.id_trabajo ?? "new"}
          data-unsaved-guard="task"
          onInput={() => markFormDirty('task')}
          onChange={() => markFormDirty('task')}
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
            const payload = {
              titulo: v.titulo,
              descripcion: editing ? v.descripcion : v.descripcion || null,
              tipo: v.tipo,
              horas_estimadas: horas.value,
            };
            run(
              () => editing
                ? tallerApi.actualizarTrabajo(orderId, editing.id_trabajo, payload)
                : tallerApi.crearTrabajo(orderId, payload),
              editing ? 'Tarea actualizada' : 'Tarea agregada',
            ).then(ok => {
              if (ok) { form.reset(); clearFormDirty('task'); setEditId(null); }
            });
          }}
        >
          <Field name="titulo" defaultValue={editing?.titulo} label="Tarea" placeholder="Ej. Revisar frenos traseros" required />
          <Field name="descripcion" defaultValue={editing?.descripcion ?? ""} label="Detalle (opcional)" />
          <label className="text-sm font-medium block min-w-0">
            Tipo
            <select name="tipo" defaultValue={editing?.tipo} className="gm-input-d block w-full mt-1 min-h-[44px]">
              <option value="SOLICITADO">Solicitado</option>
              <option value="ADICIONAL">Adicional</option>
              <option value="DIAGNOSTICO">Diagnóstico</option>
            </select>
          </label>
          <div className="flex gap-2 items-end">
            <div className="flex-1 min-w-0">
              <DurationHoursSelect
                name="horas"
                label="Tiempo estimado"
                defaultValue={editing?.horas_estimadas ?? ''}
                required={editing?.horas_estimadas != null}
                placeholder="Sin especificar"
              />
            </div>
            <Button type="submit" loading={busy} className="min-h-[44px] shrink-0">
              {editing ? "Guardar cambios" : "Agregar"}
            </Button>
          </div>
          {editing && (
            <div className="sm:col-span-4 flex justify-end">
              <Button
                type="button"
                variant="secondary"
                className="min-h-[44px] sm:min-h-[38px]"
                onClick={() => {
                  clearFormDirty('task');
                  setEditId(null);
                }}
              >
                Cancelar edición
              </Button>
            </div>
          )}
        </form>
      )}
    </Card>
  );

  const damage = tab === 'trabajo' && (staff || flow.danos.length > 0) && (
    <details className="gm-card-d rounded-2xl overflow-hidden group" open={!staff ? true : mobile ? firstPending === 2 : flow.danos.length > 0}>
      <summary className="flex items-center justify-between px-4 py-3.5 text-sm font-bold cursor-pointer select-none list-none">
        <span>
          {staff && mobile && '2. '}Daños adicionales detectados ({flow.danos.length})
          {staff && mobile && <small className="block font-normal mt-1">{status(2)}</small>}
        </span>
        <ChevronDown size={16} className="transition-transform group-open:rotate-180 opacity-60" />
      </summary>
      <div className="px-4 pb-4 pt-2 space-y-3 border-t border-slate-200/70 dark:border-white/10">
        {staff && !flow.danos.length && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Si durante la reparación aparece un daño oculto que requiere aprobación del cliente con foto, repórtalo aquí.
          </p>
        )}
        {flow.danos.map(d => (
          <article key={d.id_dano} className="border border-slate-200 dark:border-white/10 rounded-xl p-3 space-y-2 text-sm">
            <p>
              <strong>{d.descripcion}</strong> · {fmtMoney(d.costo_estimado)} ·{' '}
              {!staff ? (DANO_ESTADO_CLIENT[d.estado] ?? d.estado) : d.estado}
            </p>
            <ImageList data={d.fotos_evidencia} />
            {canAnswer && d.estado === 'PENDIENTE' && !closed && (
              <div className="flex gap-2">
                <Button disabled={busy} className="flex-1 sm:flex-none min-h-[44px] sm:min-h-[40px]" onClick={() => run(() => tallerApi.decidirDano(d.id_dano, true), 'Daño aprobado')}>
                  Aprobar
                </Button>
                <Button variant="secondary" disabled={busy} className="flex-1 sm:flex-none min-h-[44px] sm:min-h-[40px]" onClick={() => run(() => tallerApi.decidirDano(d.id_dano, false), 'Daño rechazado')}>
                  Rechazar
                </Button>
              </div>
            )}
          </article>
        ))}

        {mobile && canWork && !approvedBudget && (
          <p className="text-sm">Para reportar un daño, primero se necesita un presupuesto aprobado.</p>
        )}
        {canWork && approvedBudget && (
          <form
            data-unsaved-guard="dano"
            onInput={() => markFormDirty('dano')}
            onChange={() => markFormDirty('dano')}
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
                  clearFormDirty('dano');
                  setDanoFoto('');
                }
              });
            }}
          >
            <Field name="descripcion" label="Daño detectado" required />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field name="costo" label="Costo adicional" type="number" min={0} step={0.01} defaultValue={0} />
              <label className="text-sm font-medium block min-w-0">
                Repuesto (opcional)
                <select name="producto" className="gm-input-d block w-full mt-1 min-h-[44px]">
                  <option value="">No aplica</option>
                  {productos
                    .filter(p => p.activo !== false)
                    .map(p => (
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
      </div>
    </details>
  );

  const parts = staff && tab === 'trabajo' && (
    <Card
      key={mobile ? "parts" : "parts-" + repuestosDefaultOpen}
      collapsible
      keepMounted={mobile}
      defaultOpen={mobile ? firstPending === 3 : repuestosDefaultOpen}
      title={mobile ? '3. Repuestos usados' : 'Repuestos del trabajo'}
      subtitle={mobile ? status(3) : "Agrega, retira o devuelve repuestos aquí. El presupuesto se actualiza automáticamente."}
      action={
        isAdmin && r.estado < 2 && !hasPayments && receptionReady && hasDiag && (!mobile || approvedBudget) ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={<Pencil size={14} />}
            onClick={() => setRepuestosModal('agregar')}
          >
            Agregar repuestos
          </Button>
        ) : undefined
      }
    >
      {!approvedBudget && (
        <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
          <span className="flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            Usa «Agregar repuestos» para registrar y utilizar unidades nuevas con su aprobación y cargo en el presupuesto.
          </span>
          {isAdmin && r.estado < 2 && !hasPayments && receptionReady && hasDiag && (
            <button
              type="button"
              onClick={() => setRepuestosModal('agregar')}
              className="inline-flex items-center min-h-[44px] sm:min-h-[40px] px-2 font-bold underline shrink-0"
            >
              {mobile ? "Agregar repuestos" : "Agregar ahora"}
            </button>
          )}
        </div>
      )}

      {consume && !closed && (
        <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2">
          {approvedBudget && pendientesPorConsumir > 0 && (
            <Button
              loading={busy}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px]"
              onClick={() => run(() => tallerApi.reservar(budget!.id_presupuesto), 'Repuestos reservados')}
            >
              Reservar repuestos pendientes ({pendientesPorConsumir})
            </Button>
          )}
          {isAdmin && approvedBudget && pendientesPorConsumir > 0 && (
            <button type="button" disabled={busy}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl border border-orange-500/40 bg-orange-500/10 text-orange-700 dark:text-orange-400 text-xs font-bold hover:bg-orange-500/20"
              onClick={() => setRepuestosModal('salida')}
            >
              <ScanBarcode size={15} /> Escanear salida
            </button>
          )}
          {isAdmin && (
            <button type="button" disabled={busy || hasPayments}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl border border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400 text-xs font-bold hover:bg-sky-500/20"
              onClick={() => setRepuestosModal('devolucion')}
            >
              <RotateCcw size={14} /> Devolver a bodega
            </button>
          )}
        </div>
      )}

      {approvedBudget && pendientesPorConsumir === 0 && !!flow.repuestos_consumidos?.length && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
          Los repuestos aprobados ya fueron descontados automáticamente del inventario.
        </div>
      )}

      {!flow.reservas.length && !flow.repuestos_consumidos?.length && (
        <p className="text-sm opacity-60">Aún no hay repuestos reservados ni retirados para esta orden.</p>
      )}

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
                  className="flex-1 sm:flex-none min-h-[44px] sm:min-h-[40px]"
                  onClick={() => run(() => tallerApi.retirar(res.id_reserva), 'Repuesto retirado')}
                >
                  Retirar de bodega
                </Button>
              )}
              {isAdmin && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  className="flex-1 sm:flex-none min-h-[44px] sm:min-h-[40px]"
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
        <div className="border-t border-slate-200/70 dark:border-white/10 pt-3 space-y-1.5">
          <p className="text-xs font-bold uppercase opacity-60">Retirados en esta orden</p>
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
  );

  const recommendations = tab === 'trabajo' && (staff || (flow.recomendaciones?.length ?? 0) > 0) && (
    <details className="gm-card-d rounded-2xl overflow-hidden group" open={!staff ? true : mobile ? firstPending === 4 : (flow.recomendaciones?.length ?? 0) > 0}>
      <summary className="flex items-center justify-between px-4 py-3.5 text-sm font-bold cursor-pointer select-none list-none">
        <span>
          {staff && mobile && '4. '}Recomendaciones para el cliente ({flow.recomendaciones?.length ?? 0})
          {staff && mobile && <small className="block font-normal mt-1">{status(4)}</small>}
        </span>
        <ChevronDown size={16} className="transition-transform group-open:rotate-180 opacity-60" />
      </summary>
      <div className="px-4 pb-4 pt-2 space-y-3 border-t border-slate-200/70 dark:border-white/10">
        {staff && !flow.recomendaciones?.length && <p className="text-xs opacity-60">Sin recomendaciones registradas.</p>}
        {flow.recomendaciones?.map(recItem => (
          <div key={recItem.id_recomendacion} className="border border-slate-200 dark:border-white/10 rounded-xl p-3 text-sm flex flex-wrap items-start gap-2">
            <Badge
              variant={
                recItem.prioridad === 'URGENTE'
                  ? 'danger'
                  : recItem.prioridad === 'PREVENTIVA'
                    ? 'warning'
                    : 'info'
              }
              className="text-[10px] shrink-0"
            >
              {!staff ? (RECOMENDACION_PRIORIDAD_LABEL[recItem.prioridad] ?? recItem.prioridad) : recItem.prioridad}
            </Badge>
            <span className="min-w-0 flex-1">{recItem.descripcion}</span>
          </div>
        ))}
        {canWork && (
          <form
            data-unsaved-guard="recomendacion"
            onInput={() => markFormDirty('recomendacion')}
            onChange={() => markFormDirty('recomendacion')}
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
                if (ok) {
                  form.reset();
                  clearFormDirty('recomendacion');
                }
              });
            }}
          >
            <label className="text-sm font-medium block min-w-0">
              Prioridad
              <select name="prioridad" className="gm-input-d block w-full mt-1 min-h-[44px]">
                <option value="PREVENTIVA">Preventiva</option>
                <option value="URGENTE">Urgente</option>
                <option value="INFORMATIVA">Informativa</option>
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
      </div>
    </details>
  );

  const logs = tab === 'trabajo' && (
    <Card
      collapsible={staff && mobile}
      keepMounted={staff && mobile}
      defaultOpen={!staff || !mobile || firstPending === 5}
      title={!staff ? 'Avances del servicio' : mobile ? '5. Avances del trabajo' : 'Avances del trabajo'}
      subtitle={
        !staff
          ? 'Seguimiento y evidencias del trabajo realizado en tu vehículo.'
          : mobile
            ? status(5)
            : 'Registra lo que vas haciendo, horas trabajadas y fotos de evidencia (no hace falta cerrar el presupuesto antes).'
      }
    >
      {!flow.bitacoras.length && (
        <p className="text-sm opacity-60">
          {!staff ? 'El taller aún no ha subido avances fotográficos.' : 'Todavía no hay avances registrados.'}
        </p>
      )}
      {flow.bitacoras.map(log => {
        const puedeEliminarAvance = canWork && (isAdmin || log.id_mecanico === user?.id_usuario);
        const confirmando = confirmDeleteBitacoraId === log.id_bitacora;
        return (
          <article key={log.id_bitacora} className="border border-slate-200 dark:border-white/10 rounded-xl p-3 space-y-2 text-sm">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs opacity-65">
                {fmtDate(log.fecha)} · {log.horas_trabajadas} h
                {log.nombre_mecanico ? ` · ${log.nombre_mecanico}` : ''}
              </p>
              {puedeEliminarAvance && !confirmando && editLog !== log.id_bitacora && (
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon={<Pencil size={13} />}
                    onClick={() => setEditLog(log.id_bitacora)}
                  >
                    Editar
                  </Button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmDeleteBitacoraId(log.id_bitacora)}
                    title="Eliminar avance"
                    aria-label="Eliminar avance"
                    className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] inline-flex items-center justify-center rounded-lg hover:bg-red-500/10 transition-colors shrink-0"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              )}
            </div>
            {puedeEliminarAvance && !confirmando && editLog === log.id_bitacora ? (
              <form
                data-unsaved-guard="edit-log"
                onInput={() => markFormDirty('edit-log')}
                onChange={() => markFormDirty('edit-log')}
                className="grid gap-3 pt-1"
                onSubmit={e => {
                  e.preventDefault();
                  const v = values(e.currentTarget);
                  const hours = parseHorasRequeridas(v.horas);
                  if (!hours.ok || hours.value === null) {
                    toast.error(hours.error || 'Revisa las horas trabajadas');
                    return;
                  }
                  run(() => tallerApi.editarBitacora(log.id_bitacora, {
                    descripcion_trabajo: v.descripcion,
                    horas_trabajadas: hours.value,
                  }), 'Avance actualizado').then(ok => {
                    if (ok) {
                      clearFormDirty('edit-log');
                      setEditLog(null);
                    }
                  });
                }}
              >
                <Field name="descripcion" label="Trabajo realizado" required defaultValue={log.descripcion_trabajo} />
                <DurationHoursSelect
                  name="horas"
                  label="Tiempo trabajado"
                  required
                  defaultValue={log.horas_trabajadas}
                />
                <div className="flex flex-wrap gap-2">
                  <Button loading={busy} type="submit" className="min-h-[44px] sm:min-h-[40px]">Guardar cambios</Button>
                  <Button
                    type="button"
                    variant="secondary"
                    className="min-h-[44px] sm:min-h-[40px]"
                    onClick={() => {
                      clearFormDirty('edit-log');
                      setEditLog(null);
                    }}
                  >
                    Cancelar
                  </Button>
                </div>
              </form>
            ) : (
              <p>{log.descripcion_trabajo}</p>
            )}
            <ImageList data={log.fotos_evidencia} />
            {puedeEliminarAvance && confirmando && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/10 text-xs">
                <span className="text-slate-600 dark:text-slate-300">¿Eliminar este avance?</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmDeleteBitacoraId(null)}
                    className="min-h-[44px] sm:min-h-0 px-3 py-2 sm:px-2.5 sm:py-1 rounded-lg border border-slate-200 dark:border-white/15 text-slate-600 dark:text-slate-300 font-semibold"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      run(() => tallerApi.eliminarBitacora(log.id_bitacora), 'Avance eliminado').then(ok => {
                        if (ok) setConfirmDeleteBitacoraId(null);
                      });
                    }}
                    className="min-h-[44px] sm:min-h-0 px-3 py-2 sm:px-2.5 sm:py-1 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700"
                  >
                    Eliminar
                  </button>
                </div>
              </div>
            )}
          </article>
        );
      })}

      {canWork && receptionReady && hasDiag && (
        <form
          data-unsaved-guard="new-log"
          onInput={() => markFormDirty('new-log')}
          onChange={() => markFormDirty('new-log')}
          className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-white/10"
          onSubmit={e => {
            e.preventDefault();
            const form = e.currentTarget;
            const v = values(form);
            const horas = parseHorasRequeridas(v.horas);
            if (!horas.ok || horas.value === null) {
              toast.error(horas.error || 'Las horas trabajadas deben ser mayores a 0');
              return;
            }
            run(
              () =>
                tallerApi.bitacora({
                  id_registro: orderId,
                  descripcion_trabajo: v.descripcion,
                  horas_trabajadas: horas.value,
                  fotos_evidencia: trabajoFoto || null,
                }),
              'Avance guardado',
            ).then(ok => {
              if (ok) {
                form.reset();
                clearFormDirty('new-log');
                setTrabajoFoto('');
              }
            });
          }}
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Field name="descripcion" label="¿Qué trabajo se realizó?" placeholder="Ej. Cambio de pastillas delanteras y purgado" required />
            </div>
            <DurationHoursSelect
              name="horas"
              label="Tiempo dedicado"
              required
              defaultValue={1}
            />
          </div>
          <Foto
            label="Foto del trabajo (opcional)"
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
  );

  const oil = tab === 'trabajo' && (
    <MantenimientoPredictivoSimple idVehiculo={r.id_vehiculo} placa={r.placa}
      kmActual={rec?.kilometraje ?? r.kilometraje ?? 0} idRegistro={orderId}
      canEditAceite={canWork} cambioSolicitado={flow.cambio_aceite_solicitado}
      cambioRegistrado={flow.cambio_aceite_registrado} onAceiteSaved={load} />
  );

  return (
    <div className="space-y-5 pb-10">
      {repuestosModal && (
        <RepuestosOrdenModal
          flow={flow}
          modo={repuestosModal}
          productos={productos}
          onClose={() => setRepuestosModal(null)}
          onSaved={async () => {
            await load();
            refreshProductos();
            toast.success('Repuestos y presupuesto actualizados');
          }}
        />
      )}
      {/* Breadcrumb discreto */}
      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <Link
          to={staff ? '/registros' : '/portal'}
          className="hidden md:inline-flex items-center gap-1.5 font-semibold hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft size={14} /> {staff ? 'Órdenes de trabajo' : 'Inicio'}
        </Link>
        <span className="md:hidden text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Detalle de servicio
        </span>
        {staff && (
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
            Fases completadas: {doneCount}/{TABS.length}
          </span>
        )}
      </div>

      {/* Cabecera completa de la orden */}
      <section className="om-surface p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <VehiculoCabeceraFoto
              ruta={r.ruta_imagen_vehiculo}
              alt={`${r.marca_vehiculo} ${r.modelo_vehiculo}`}
            />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white leading-tight">
                  Orden #{r.id_registro}
                </h1>
                <span className="plate-tag">{r.placa}</span>
                <OrderStatusBadge estado={r.estado} forClient={!staff} />
              </div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 break-words">
                {r.marca_vehiculo} {r.modelo_vehiculo}{staff ? ` · Cliente: ${r.nombre_cliente}` : ''}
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
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-lg bg-emerald-600 !text-white text-xs font-semibold hover:bg-emerald-700 w-full sm:w-auto transition-colors"
              >
                <MessageCircle size={15} /> Avisar por WhatsApp
              </a>
            )}
            {canDeleteThisOrder && (
              <Button
                variant="danger"
                size="md"
                icon={<Trash2 size={15} />}
                onClick={() => {
                  setDeleteConfirmed(false);
                  setConfirmDeleteOpen(true);
                }}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px]"
              >
                Eliminar orden
              </Button>
            )}
          </div>
        </div>

        {/* Resumen económico y de pago */}
        <div
          className={`grid ${staff ? 'grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'} gap-2 sm:gap-2.5 pt-3 border-t border-slate-200 dark:border-white/10`}
        >
          {staff && (
            <div className="om-surface-alt px-3 py-2.5 min-w-0 overflow-hidden">
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Estado de orden</span>
              <div className="mt-1 max-w-full"><OrderStatusBadge estado={r.estado} forClient={!staff} /></div>
            </div>
          )}
          <div className={`om-surface-alt ${staff ? 'px-3 py-2.5' : 'px-2.5 py-2 sm:px-3 sm:py-2.5'} min-w-0 overflow-hidden`}>
            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Estado de pago</span>
            <div className="mt-1 max-w-full"><Badge variant={pagoBadgeVariant}>{pagoLabel}</Badge></div>
          </div>
          <div className={`om-surface-alt ${staff ? 'px-3 py-2.5' : 'px-2.5 py-2 sm:px-3 sm:py-2.5'} min-w-0 overflow-hidden`}>
            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">{staff ? 'Total actual' : 'Total'}</span>
            <strong className="block text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5 break-words">
              {fmtMoney(r.costo_total)}
            </strong>
          </div>
          <div className={`om-surface-alt ${staff ? 'px-3 py-2.5' : 'px-2.5 py-2 sm:px-3 sm:py-2.5'} min-w-0 overflow-hidden`}>
            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">{staff ? 'Saldo pendiente' : 'Debe'}</span>
            <strong className={`block text-sm sm:text-base font-extrabold tabular-nums mt-0.5 break-words ${saldoPendiente > 0 ? 'text-[#C81E2B] dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
              {fmtMoney(saldoPendiente)}
            </strong>
          </div>
        </div>

        {/* Línea de progreso real de los 4 estados */}
        <div className="pt-1">
          <OrderProgressBar estado={r.estado} forClient={!staff} />
        </div>

        {/* Aviso destacado para el cliente cuando requiere aprobar presupuesto o daño adicional */}
        {!staff && !closed && (presupuestoPendienteCliente || danosPendientesCliente.length > 0) && (
          <div
            role="status"
            className="rounded-xl border-2 border-[#C81E2B]/55 bg-[#FDF2F2] dark:bg-[#C81E2B]/15 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertCircle size={18} className="text-[#C81E2B] dark:text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {presupuestoPendienteCliente && danosPendientesCliente.length > 0
                    ? 'Tienes un presupuesto y un daño adicional pendientes de tu respuesta'
                    : presupuestoPendienteCliente
                      ? 'Tienes un presupuesto esperando tu respuesta'
                      : `Tienes ${danosPendientesCliente.length} ${danosPendientesCliente.length === 1 ? 'daño adicional pendiente' : 'daños adicionales pendientes'} de tu respuesta`}
                </p>
                <p className="text-xs text-slate-700 dark:text-slate-300">
                  {presupuestoPendienteCliente
                    ? 'Revisa el detalle y elige si apruebas o rechazas para que el taller pueda avanzar.'
                    : 'El taller encontró un trabajo adicional y necesita tu aprobación para continuar.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {presupuestoPendienteCliente && (
                <button
                  type="button"
                  onClick={() => irAResponder('presupuesto')}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg bg-[#C81E2B] !text-white text-xs sm:text-sm font-bold hover:bg-[#A11520] transition-colors w-full sm:w-auto"
                >
                  Responder presupuesto <ArrowRight size={15} aria-hidden="true" />
                </button>
              )}
              {danosPendientesCliente.length > 0 && (
                <button
                  type="button"
                  onClick={() => irAResponder('trabajo')}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg bg-[#C81E2B] !text-white text-xs sm:text-sm font-bold hover:bg-[#A11520] transition-colors w-full sm:w-auto"
                >
                  Responder daño adicional <ArrowRight size={15} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Siguiente paso claro */}
        {guide && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-[#FDF2F2] dark:bg-[#C81E2B]/15 border border-[#F5C2C7] dark:border-[#C81E2B]/35">
            <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-100">
              <span className="font-bold text-[#A11520] dark:text-red-300">Siguiente paso: </span>
              {guide.text}
            </p>
            {guide.targetTab && tab !== guide.targetTab && (
              <button
                type="button"
                onClick={() => handleSelectTab(guide.targetTab!)}
                className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[40px] px-2 text-xs font-bold text-[#C81E2B] dark:text-red-300 hover:underline shrink-0"
              >
                {guide.actionLabel} <ArrowRight size={13} />
              </button>
            )}
          </div>
        )}

        {staff && r.revision_estado && (
          <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
            Estado histórico pendiente de revisión.
          </p>
        )}
      </section>

      {/* Opciones administrativas plegables */}
      {(canWork || (isAdmin && !closed)) && (
        <details className="gm-card-d rounded-2xl overflow-hidden group">
          <summary className="flex items-center justify-between px-4 py-3 text-sm font-bold cursor-pointer select-none list-none">
            <span className="flex items-center gap-2">
              <Wrench size={14} className="text-gm-red" />
              Fecha estimada, mecánicos y enlace cliente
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
                <label className="text-sm font-medium block min-w-0">
                  Fecha entrega
                  <input
                    type="date"
                    name="fecha_entrega_estimada"
                    min={toIsoStr(r.fecha)}
                    defaultValue={toIsoStr(r.fecha_entrega_estimada)}
                    className="gm-input-d block w-full mt-1 min-h-[44px]"
                  />
                </label>
                <DurationHoursSelect
                  key={`est-horas-${orderId}-${r.horas_estimadas ?? ''}`}
                  name="horas_estimadas"
                  label="Tiempo estimado"
                  defaultValue={r.horas_estimadas ?? ''}
                  placeholder="Sin especificar"
                />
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
                  <label className="text-sm font-medium block min-w-0">
                    Mecánico
                    <select
                      key={`mec-${r.id_encargado ?? 'none'}-${usuarios.length}`}
                      name="mecanico"
                      required
                      className="gm-input-d block w-full mt-1 min-h-[44px]"
                      defaultValue={r.id_encargado ?? ''}
                    >
                      <option value="">Seleccionar</option>
                      {preserveCurrentMechanic && (
                        <option value={r.id_encargado!}>
                          {currentAssignedUser?.nombre_completo || r.nombre_encargado || `Usuario #${r.id_encargado}`}
                          {currentAssignedUser?.activo === false ? ' (inactivo · actual)' : ' (actual)'}
                        </option>
                      )}
                      {mechanics.map(m => (
                        <option key={m.id_usuario} value={m.id_usuario}>
                          {m.nombre_completo}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm font-medium block min-w-0">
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
                        className="inline-flex items-center gap-1.5 pl-3 pr-1 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800"
                      >
                        {m.nombre_mecanico || `Mecánico #${m.id_mecanico}`} ({m.rol_orden})
                        <button
                          type="button"
                          className="text-red-600 dark:text-red-400 font-bold min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] inline-flex items-center justify-center rounded-full hover:bg-red-500/10"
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
                    className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px]"
                    onClick={() => run(() => tallerApi.crearEnlace(orderId, 72), 'Enlace generado')}
                  >
                    Generar enlace cliente
                  </Button>
                </div>

                {!!flow.enlaces?.length && (
                  <div className="space-y-1.5 text-xs">
                    {flow.enlaces.slice(0, 3).map(e => {
                      const publicUrl = /^https?:\/\//i.test(e.url_publica)
                        ? e.url_publica
                        : `${window.location.origin}${e.url_publica.startsWith('/') ? '' : '/'}${e.url_publica}`;
                      return (
                        <div key={e.id_enlace} className="flex flex-wrap items-center justify-between gap-2">
                          <a
                            href={publicUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-gm-red underline break-all"
                          >
                            {publicUrl}
                          </a>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="opacity-65">{e.vigente ? 'Vigente' : 'Expirado'}</span>
                            {e.vigente && (
                              <button
                                type="button"
                                className="inline-flex items-center min-h-[44px] sm:min-h-[40px] px-2 text-red-600 dark:text-red-400 font-semibold underline"
                                onClick={() => run(() => tallerApi.revocarEnlace(e.id_enlace), 'Enlace revocado')}
                              >
                                Revocar
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </details>
      )}

      {/* 4 fases conectadas al contenedor inferior */}
      <section ref={tabsSectionRef} className="space-y-0">
        <nav
          className="stages grid grid-cols-4 gap-1 sm:gap-1.5 items-end px-0.5 relative z-10"
          aria-label="Fases de la orden"
        >
          {(staff ? TABS : TABS.map(([k]) => [k, CLIENT_TAB_LABELS[k]] as const)).map(([key, label], idx) => {
            const active = tab === key;
            const isDone = doneTabs[key];
            return (
              <button
                key={key}
                type="button"
                aria-current={active ? 'step' : undefined}
                aria-label={`${label}: ${active ? 'pestaña actual, ' : ''}${isDone ? 'fase realizada' : 'fase pendiente'}`}
                onClick={() => handleSelectTab(key)}
                className={`relative overflow-hidden flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 min-w-0 rounded-t-2xl rounded-b-none border border-b-0 px-1 sm:px-3 transition-all ${active
                    ? 'bg-[#C81E2B] !text-white border-[#C81E2B] pt-3 pb-3 shadow-sm -mb-px z-10'
                    : isDone
                      ? 'bg-white dark:bg-[#171C26] border-slate-200 dark:border-white/10 text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-[#1D2431] pt-2.5 pb-2'
                      : 'bg-slate-100/80 dark:bg-white/[0.03] border-slate-200/80 dark:border-white/10 text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-white/[0.06] pt-2.5 pb-2'
                  }`}
              >
                {!active && isDone && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-[3px] bg-slate-800 dark:bg-slate-200"
                  />
                )}
                <span
                  aria-hidden="true"
                  className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-[10px] font-extrabold tabular-nums shrink-0 ${active
                      ? 'bg-white/20 text-white'
                      : isDone
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'border border-slate-300 dark:border-white/20 text-slate-400 dark:text-slate-500'
                    }`}
                >
                  {mobile && isDone && !active ? <Check size={14} /> : idx + 1}
                </span>
                <span
                  className={`text-[10.5px] min-[360px]:text-[11.5px] sm:text-sm leading-tight tracking-tight truncate max-w-full ${active || isDone ? 'font-bold' : 'font-medium'
                    }`}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </nav>

        <div ref={tabPanelRef} className="rounded-b-2xl rounded-t-none border border-slate-200/90 dark:border-white/10 border-t-2 border-t-[#C81E2B] bg-slate-50/70 dark:bg-[#11151E]/85 p-2.5 sm:p-4 shadow-sm">
          {/* ═══════════════════════════════════════════
              FASE 1: INGRESO (Recepción + Diagnóstico)
             ═══════════════════════════════════════════ */}
          {tab === 'ingreso' && (
            <div className="space-y-4">
              {/* Recepción */}
              {receptionReady && rec && !(editReception && reception && r.estado === 0) ? (
                <details className="gm-card-d rounded-2xl overflow-hidden group" open={!staff}>
                  <summary className="flex items-center justify-between gap-2 px-4 py-3.5 cursor-pointer select-none list-none">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                        <Check size={14} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold">Recepción completa</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {rec.kilometraje.toLocaleString('es-EC')} km · Combustible: {rec.nivel_combustible}
                        </p>
                      </div>
                    </div>
                    <ChevronDown size={16} className="transition-transform group-open:rotate-180 opacity-60 shrink-0" />
                  </summary>
                  <div className="px-4 pb-4 pt-2 space-y-3 border-t border-slate-200/70 dark:border-white/10 text-sm">
                    {(rec.danos_previos || rec.observaciones) && (
                      <p className="opacity-80">{[rec.danos_previos, rec.observaciones].filter(Boolean).join(' · ')}</p>
                    )}
                    <ImageList data={FOTOS_RECEPCION.map(([key]) => rec[key] ?? '')} />
                    <ImageList data={rec.firma_cliente} />
                    {reception && r.estado === 0 && (
                      <Button
                        type="button"
                        variant="secondary"
                        icon={<Pencil size={14} />}
                        onClick={() => setEditReception(true)}
                      >
                        Editar
                      </Button>
                    )}
                  </div>
                </details>
              ) : !staff ? (
                <Card title="Recepción en taller">
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    Tu vehículo está pendiente de registro de ingreso en el taller.
                  </p>
                </Card>
              ) : (
                <Card
                  title="1. Recepción del vehículo"
                  subtitle={
                    rec
                      ? receptionReady ? 'Corrige los datos de ingreso.' : `Falta completar: ${rec.faltantes.join(', ')}`
                      : 'Registra las 4 fotos del estado inicial y la firma del cliente.'
                  }
                  action={
                    <Badge variant={recFotosCount === 4 && recFirmaOk ? 'success' : 'warning'}>
                      {recFotosCount}/4 fotos + Firma{recFirmaOk ? ' ✓' : ''}
                    </Badge>
                  }
                >
                  {reception && !closed && r.estado === 0 ? (
                    <form
                      key={rec?.id_recepcion ?? 'new'}
                      data-unsaved-guard="recepcion"
                      onInput={() => markFormDirty('recepcion')}
                      onChange={() => markFormDirty('recepcion')}
                      className="space-y-4"
                      onSubmit={e => {
                        e.preventDefault();
                        if (firmaPendiente) {
                          toast.error('Espera un momento mientras se guarda la firma del cliente.');
                          return;
                        }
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
                        ).then(ok => {
                          if (ok) {
                            clearFormDirty('recepcion');
                            setEditReception(false);
                          }
                        });
                      }}
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="block text-sm font-medium min-w-0">
                          <span>Kilometraje</span>
                          <input
                            name="kilometraje"
                            type="text"
                            inputMode="numeric"
                            required
                            placeholder="0"
                            className="gm-input-d block w-full mt-1 min-h-[44px]"
                            value={kmIngresoInput}
                            onChange={e => setKmIngresoInput(sanitizeNumericInput(e.target.value, false))}
                          />
                        </label>
                        <label className="block text-sm font-medium min-w-0">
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

                      <label className="inline-flex items-center gap-2.5 text-sm min-h-[44px] sm:min-h-[40px] cursor-pointer">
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
                        key={`firma-rec-${orderId}-${rec?.id_recepcion ?? 'new'}`}
                        value={recDraft.firma_cliente}
                        disabled={busy}
                        onPendingChange={setFirmaPendiente}
                        onChange={url => setRecDraft(p => ({ ...p, firma_cliente: url }))}
                      />

                      {firmaPendiente && (
                        <p role="status" className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                          Esperando a que se guarde la firma del cliente para habilitar «Guardar recepción»…
                        </p>
                      )}

                      <div className="flex flex-col sm:flex-row flex-wrap gap-2">
                        <Button
                          type="submit"
                          loading={busy}
                          disabled={busy || firmaPendiente}
                          className="w-full sm:w-auto min-h-[44px]"
                        >
                          Guardar recepción
                        </Button>
                        {receptionReady && rec && (
                          <Button
                            type="button"
                            variant="secondary"
                            className="w-full sm:w-auto min-h-[44px]"
                            onClick={() => {
                              clearFormDirty('recepcion');
                              setRecDraft(rec);
                              setKmIngresoInput(String(rec.kilometraje));
                              setEditReception(false);
                            }}
                          >
                            Cancelar
                          </Button>
                        )}
                      </div>
                    </form>
                  ) : (
                    <p className="text-sm text-slate-500">Recepción pendiente de registro por el taller.</p>
                  )}
                </Card>
              )}

              {/* Control de aceite */}
              <MantenimientoPredictivoSimple
                idVehiculo={r.id_vehiculo}
                placa={r.placa}
                kmActual={kmIngresoActual}
                idRegistro={orderId}
                canEditAceite={canWork}
                cambioSolicitado={flow.cambio_aceite_solicitado}
                cambioRegistrado={flow.cambio_aceite_registrado}
                onAceiteSaved={load}
                onAgregarSugerencia={canWork && r.estado < 2 && receptionReady ? agregarSugerenciaDiagnostico : undefined}
              />

              {/* Diagnóstico */}
              {canWork && r.estado < 2 && (
                <Card
                  key={`diag-card-${receptionReady}`}
                  collapsible
                  defaultOpen={receptionReady}
                  title="2. Diagnóstico técnico"
                  subtitle={
                    receptionReady
                      ? 'Anota qué se encontró en el vehículo antes o durante la revisión.'
                      : 'Se habilita al completar la recepción (fotos y firma).'
                  }
                  action={
                    !receptionReady ? <Badge variant="warning">Requiere recepción</Badge> : undefined
                  }
                >
                  {!receptionReady ? (
                    <p className="text-sm text-amber-700 dark:text-amber-300">
                      Completa primero la recepción de arriba (fotos y firma) para habilitar el diagnóstico.
                    </p>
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
                        <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-2">
                          {ORIGEN_OPTIONS.map(opt => {
                            const active = diagOrigen === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() => setDiagOrigen(opt.value)}
                                className={`min-h-[44px] sm:min-h-[40px] px-2 py-2 rounded-xl text-xs font-bold border transition-all ${active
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
                          placeholder="Describe fallas detectadas, ruidos, fugas o trabajos necesarios…"
                          className="gm-input-d block w-full mt-1"
                          rows={3}
                          required={diagOrigen === 'CRITERIO_TECNICO'}
                        />
                      </label>

                      {diagOrigen !== 'CRITERIO_TECNICO' && (
                        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] p-3.5 space-y-3">
                          <span className="block text-xs font-bold uppercase tracking-wider opacity-70">Datos del escáner</span>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <label className="block text-sm font-medium min-w-0">
                              Escáner (opcional)
                              <input
                                value={diagEscaner}
                                onChange={e => setDiagEscaner(e.target.value)}
                                placeholder="Ej. Launch, Autel, OBD2"
                                className="gm-input-d block w-full mt-1 min-h-[44px]"
                              />
                            </label>
                            <label className="block text-sm font-medium min-w-0">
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
                              rows={2}
                            />
                          </label>
                        </div>
                      )}

                      <Foto
                        label="Foto o reporte PDF (opcional)"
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

              {!!flow.diagnosticos.length && (
                <Card title="Diagnósticos registrados">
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
              )}
              {!staff && receptionReady && !flow.diagnosticos.length && (
                <Card title="Diagnóstico">
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    El taller aún no ha registrado el diagnóstico de tu vehículo.
                  </p>
                </Card>
              )}
            </div>
          )}

          {/* ═══════════════════════════════════════════
          FASE 2: TRABAJO (Avances, Repuestos, Tareas)
         ═══════════════════════════════════════════ */}
          {tab === 'trabajo' && (
            <div className="work-steps space-y-4">
              {!mobile && oil}
              {staff && (!receptionReady || !hasDiag) ? (
                <Card title="Antes de trabajar">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      {!receptionReady
                        ? 'Completa primero la recepción del vehículo (fotos y firma).'
                        : 'Registra el diagnóstico inicial antes de anotar avances o repuestos.'}
                    </p>
                    <Button type="button" onClick={() => handleSelectTab('ingreso')}>
                      Ir a Ingreso
                    </Button>
                  </div>
                </Card>
              ) : null}
              {mobile ? (
                <>{tasks}{damage}{parts}{recommendations}{logs}{oil}</>
              ) : (
                <>{logs}{parts}{tasks}{damage}{recommendations}</>
              )}
            </div>
          )}

          {/* ═══════════════════════════════════════════
          FASE 3: PRESUPUESTO Y REPUESTOS (100% EDITABLE)
         ═══════════════════════════════════════════ */}
          {tab === 'presupuesto' && (() => {
            const visibleBudget = !staff && budget?.estado === 'BORRADOR' ? undefined : budget;
            const visiblePastBudgets = !staff ? pastBudgets.filter(pb => pb.estado !== 'BORRADOR') : pastBudgets;
            return (
            <div className="space-y-4">
              {isAdmin && !closed && !hasPayments && !!flow.repuestos_consumidos?.length && (
                <Button variant="secondary" icon={<RotateCcw size={15} />} disabled={busy}
                  onClick={() => { cerrarEditorPresupuesto(); setRepuestosModal('devolucion'); }}>
                  Devolver repuestos y ajustar presupuesto
                </Button>
              )}
              {/* Presupuesto actual (cuando no está en modo edición) */}
              {visibleBudget && editingBudgetId !== visibleBudget.id_presupuesto && (
                <Card
                  title={!staff ? `Cotización ${visibleBudget.numero_presupuesto}` : `Presupuesto ${visibleBudget.numero_presupuesto}`}
                  subtitle={
                    !staff
                      ? visibleBudget.estado === 'ENVIADO'
                        ? 'Revisa los conceptos y confirma tu aprobación.'
                        : 'Detalle de tu cotización.'
                      : hasPayments
                        ? 'Bloqueado porque esta orden ya tiene pagos registrados.'
                        : closed
                          ? 'Orden cerrada y entregada.'
                          : 'Puedes editar mano de obra, repuestos y precios en cualquier momento antes del pago.'
                  }
                  action={
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={BUDGET_STATE_META[visibleBudget.estado]?.variant ?? 'default'}>
                        {!staff && visibleBudget.estado === 'ENVIADO'
                          ? 'Pendiente de respuesta'
                          : (BUDGET_STATE_META[visibleBudget.estado]?.label ?? visibleBudget.estado)}
                      </Badge>
                      {canEditBudget && visibleBudget.estado !== 'RECHAZADO' && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          icon={<Pencil size={14} />}
                          onClick={() => abrirEditorPresupuesto(visibleBudget)}
                        >
                          Editar
                        </Button>
                      )}
                    </div>
                  }
                >
                  {/* Vista móvil en tarjetas */}
                  <div className="space-y-2 sm:hidden">
                    {visibleBudget.items.map(item => (
                      <div key={item.id_item} className="border border-slate-200 dark:border-white/10 rounded-xl p-3 space-y-1 text-sm">
                        <div className="flex items-start justify-between gap-2">
                          <label className={`flex items-center gap-3 font-semibold min-w-0 ${canAnswer && visibleBudget.estado === 'ENVIADO' ? 'min-h-[44px] cursor-pointer' : ''}`}>
                            {canAnswer && visibleBudget.estado === 'ENVIADO' && (
                              <input
                                type="checkbox"
                                className="w-5 h-5 accent-red-600 shrink-0"
                                aria-label={`Aprobar ${item.descripcion}`}
                                checked={approved.includes(item.id_item)}
                                onChange={e =>
                                  setApproved(ids =>
                                    e.target.checked ? [...ids, item.id_item] : ids.filter(x => x !== item.id_item),
                                  )
                                }
                              />
                            )}
                            <span className="break-words">{item.descripcion}</span>
                          </label>
                          <strong className="shrink-0 tabular-nums">{fmtMoney(item.subtotal)}</strong>
                        </div>
                        <p className="text-xs opacity-65">
                          {item.tipo_item === 'MANO_OBRA' ? 'Mano de obra' : !staff ? 'Repuesto' : item.id_producto ? 'Repuesto bodega' : 'Repuesto externo'} ·{' '}
                          {item.cantidad} × {fmtMoney(item.precio_unitario)} · {ITEM_STATE_LABEL[item.estado_aprobacion] ?? item.estado_aprobacion}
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
                          <th>Tipo</th>
                          <th>Cant.</th>
                          <th>Precio</th>
                          <th>Subtotal</th>
                          <th>Estado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleBudget.items.map(item => (
                          <tr key={item.id_item}>
                            <td>
                              {canAnswer && visibleBudget.estado === 'ENVIADO' ? (
                                <label className="inline-flex items-center gap-2.5 min-h-[44px] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    className="w-4 h-4 accent-red-600 shrink-0"
                                    aria-label={`Aprobar ${item.descripcion}`}
                                    checked={approved.includes(item.id_item)}
                                    onChange={e =>
                                      setApproved(ids =>
                                        e.target.checked ? [...ids, item.id_item] : ids.filter(x => x !== item.id_item),
                                      )
                                    }
                                  />
                                  <span>{item.descripcion}</span>
                                </label>
                              ) : (
                                item.descripcion
                              )}
                            </td>
                            <td className="text-xs">
                              {item.tipo_item === 'MANO_OBRA' ? 'Mano de obra' : !staff ? 'Repuesto' : item.id_producto ? 'Repuesto bodega' : 'Repuesto externo'}
                            </td>
                            <td>{item.cantidad}</td>
                            <td>{fmtMoney(item.precio_unitario)}</td>
                            <td><strong>{fmtMoney(item.subtotal)}</strong></td>
                            <td>{ITEM_STATE_LABEL[item.estado_aprobacion] ?? item.estado_aprobacion}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10 p-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {Number(visibleBudget.costo_diagnostico ?? 0) > 0 && (
                        <span>Diagnóstico: <strong>+{fmtMoney(visibleBudget.costo_diagnostico ?? 0)}</strong></span>
                      )}
                      {Number(visibleBudget.descuento ?? 0) > 0 && (
                        <span>Descuento: <strong>-{fmtMoney(visibleBudget.descuento ?? 0)}</strong></span>
                      )}
                      <span>Total cotizado: <strong>{fmtMoney(visibleBudget.total_presupuestado)}</strong></span>
                    </div>
                    <span className="text-base font-extrabold text-slate-900 dark:text-white">
                      Aprobado: {fmtMoney(visibleBudget.total_aprobado)}
                    </span>
                  </div>

                  {visibleBudget.observaciones && <p className="text-xs opacity-75">{visibleBudget.observaciones}</p>}

                  {/* Acciones según estado */}
                  {isAdmin && visibleBudget.estado === 'BORRADOR' && !closed && (
                    <div className="flex flex-col sm:flex-row flex-wrap gap-2">
                      <Button
                        loading={busy}
                        className="min-h-[44px]"
                        onClick={() =>
                          run(
                            () =>
                              tallerApi.actualizarPresupuesto(visibleBudget.id_presupuesto, {
                                aprobar_inmediatamente: true,
                                consumir_repuestos: true,
                              }),
                            'Presupuesto aprobado y stock descontado',
                          )
                        }
                      >
                        Aprobar ahora (cliente autorizó)
                      </Button>
                      <Button
                        variant="secondary"
                        loading={busy}
                        className="min-h-[44px]"
                        onClick={() => run(() => tallerApi.enviar(visibleBudget.id_presupuesto), 'Presupuesto enviado al cliente')}
                      >
                        Enviar al cliente para revisión
                      </Button>
                    </div>
                  )}

                  {canAnswer && visibleBudget.estado === 'ENVIADO' && !closed && (
                    <div className="flex flex-col sm:flex-row flex-wrap gap-2">
                      <Button disabled={busy} className="min-h-[44px] w-full sm:w-auto" onClick={() => decide(visibleBudget, 'APROBADO_TOTAL')}>
                        Aprobar todo
                      </Button>
                      <Button
                        variant="secondary"
                        className="min-h-[44px] w-full sm:w-auto"
                        disabled={busy || !approved.some(itemId => visibleBudget.items.some(i => i.id_item === itemId))}
                        onClick={() => decide(visibleBudget, 'APROBADO_PARCIAL')}
                      >
                        Aprobar seleccionados
                      </Button>
                      <Button variant="danger" className="min-h-[44px] w-full sm:w-auto" disabled={busy} onClick={() => decide(visibleBudget, 'RECHAZADO')}>
                        Rechazar
                      </Button>
                    </div>
                  )}
                </Card>
              )}

              {/* Editor de presupuesto (crear o editar existente) */}
              {showBudgetEditor && (
                <Card
                  title={editingBudgetId ? 'Editar presupuesto y repuestos' : 'Armar presupuesto y repuestos'}
                  subtitle="Agrega mano de obra y repuestos. Si luego cambia algo durante el trabajo, puedes volver a editarlo antes de cobrar."
                >
                  {!receptionReady || !hasDiag ? (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        {!receptionReady
                          ? 'Completa primero la recepción del vehículo.'
                          : 'Registra primero el diagnóstico inicial en Ingreso.'}
                      </p>
                      <Button type="button" onClick={() => handleSelectTab('ingreso')}>
                        Ir a Ingreso
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {items.map((item, i) => (
                        <div key={i} className="border border-slate-200 dark:border-white/10 rounded-xl p-3 space-y-2.5 bg-slate-50/40 dark:bg-white/[0.02]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                              {item.tipo_item === 'MANO_OBRA' ? 'Mano de obra' : 'Repuesto'} #{i + 1}
                            </span>
                            <button
                              type="button"
                              disabled={items.length === 1}
                              onClick={() => { if (window.confirm('¿Quitar este ítem?')) setItems(old => old.filter((_, n) => n !== i)); }}
                              className="om-remove inline-flex items-center gap-1 min-h-[44px] sm:min-h-[40px] px-2.5 rounded-lg text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10 disabled:opacity-30"
                            >
                              <Trash2 size={13} /> Quitar
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <label className="text-sm font-medium block min-w-0">
                              Tipo
                              <select
                                className="gm-input-d block w-full mt-1 min-h-[44px]"
                                value={item.tipo_item}
                                onChange={e =>
                                  setItems(old =>
                                    old.map((x, n) =>
                                      n === i
                                        ? {
                                          ...draftItem(e.target.value as 'MANO_OBRA' | 'REPUESTO'),
                                          descripcion: e.target.value === 'MANO_OBRA' ? x.descripcion : '',
                                          precio_unitario: e.target.value === 'MANO_OBRA' ? x.precio_unitario : '',
                                        }
                                        : x,
                                    ),
                                  )
                                }
                              >
                                <option value="MANO_OBRA">Mano de obra</option>
                                <option value="REPUESTO">Repuesto</option>
                              </select>
                            </label>

                            {item.tipo_item === 'REPUESTO' && (() => {
                              const activeProducts = productos.filter(p => p.activo !== false);
                              const missingSelected =
                                item.id_producto != null &&
                                !activeProducts.some(p => p.id_producto === item.id_producto);
                              const inactiveProduct = missingSelected
                                ? productos.find(p => p.id_producto === item.id_producto) ?? null
                                : null;
                              return (
                                <label className="text-sm font-medium block min-w-0">
                                  Producto de bodega
                                  <select
                                    className="gm-input-d block w-full mt-1 min-h-[44px]"
                                    value={item.id_producto ?? ''}
                                    onChange={e => {
                                      const p = productos.find(prod => prod.id_producto === Number(e.target.value));
                                      setItems(old =>
                                        old.map((x, n) =>
                                          n === i
                                            ? {
                                              ...x,
                                              id_producto: p?.id_producto,
                                              descripcion: p ? p.nombre : x.descripcion,
                                              precio_unitario: p ? (Number(p.pvp ?? 0) === 0 ? '' : String(Number(p.pvp))) : x.precio_unitario,
                                            }
                                            : x,
                                        ),
                                      );
                                    }}
                                  >
                                    <option value="">Externo / compra manual</option>
                                    {missingSelected && (
                                      <option value={item.id_producto!}>
                                        {inactiveProduct
                                          ? `${inactiveProduct.nombre} (inactivo) · Disp. ${inactiveProduct.stock_disponible ?? Math.max(0, inactiveProduct.stock - (inactiveProduct.stock_reservado ?? 0))} · ${fmtMoney(inactiveProduct.pvp)}`
                                          : `${item.descripcion || `Producto #${item.id_producto}`} (actual)`}
                                      </option>
                                    )}
                                    {activeProducts.map(p => (
                                      <option key={p.id_producto} value={p.id_producto}>
                                        {p.nombre} · Disp. {p.stock_disponible ?? Math.max(0, p.stock - (p.stock_reservado ?? 0))} · {fmtMoney(p.pvp)}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              );
                            })()}
                          </div>

                          <label className="text-sm font-medium block min-w-0">
                            Descripción
                            <input
                              required
                              placeholder={item.tipo_item === 'MANO_OBRA' ? 'Ej. Cambio de aceite y filtros' : 'Ej. Aceite 5W-30 sintético'}
                              className="gm-input-d block w-full mt-1 min-h-[44px]"
                              value={item.descripcion}
                              onChange={e => setItems(old => old.map((x, n) => (n === i ? { ...x, descripcion: e.target.value } : x)))}
                            />
                          </label>

                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-2.5 items-end">
                            <label className="text-sm font-medium block min-w-0">
                              Cantidad
                              <input
                                type="text"
                                inputMode={item.id_producto ? 'numeric' : 'decimal'}
                                required
                                placeholder="1"
                                className="gm-input-d block w-full mt-1 min-h-[44px]"
                                value={item.cantidad}
                                onChange={e =>
                                  setItems(old =>
                                    old.map((x, n) =>
                                      n === i
                                        ? { ...x, cantidad: sanitizeNumericInput(e.target.value, !item.id_producto) }
                                        : x,
                                    ),
                                  )
                                }
                              />
                            </label>
                            <label className="text-sm font-medium block min-w-0">
                              <span className="sm:hidden">P. unit. ($)</span>
                              <span className="hidden sm:inline">Precio unit. ($)</span>
                              <input
                                type="text"
                                inputMode="decimal"
                                required
                                placeholder="0.00"
                                className="gm-input-d block w-full mt-1 min-h-[44px]"
                                value={item.precio_unitario}
                                onChange={e =>
                                  setItems(old =>
                                    old.map((x, n) =>
                                      n === i
                                        ? { ...x, precio_unitario: sanitizeNumericInput(e.target.value, true) }
                                        : x,
                                    ),
                                  )
                                }
                              />
                            </label>
                            <div className="col-span-2 sm:col-span-1 text-right sm:pb-2 text-sm font-bold tabular-nums">
                              Subtotal: {fmtMoney((Number(item.cantidad) || 0) * (Number(item.precio_unitario) || 0))}
                            </div>
                          </div>
                        </div>
                      ))}

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            icon={<Plus size={14} />}
                            onClick={() => setItems(old => [...old, draftItem('MANO_OBRA')])}
                          >
                            Mano de obra
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            icon={<Package size={14} />}
                            onClick={() => setItems(old => [...old, draftItem('REPUESTO')])}
                          >
                            Repuesto
                          </Button>
                        </div>
                        <p className="text-base font-extrabold tabular-nums">
                          Total: {fmtMoney(totalBorrador)}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="block text-sm font-medium min-w-0">
                          <span>Costo diagnóstico ($)</span>
                          <input
                            type="text"
                            inputMode="decimal"
                            className="gm-input-d block w-full mt-1 min-h-[44px]"
                            value={budgetCostoDiagnostico}
                            onChange={e => setBudgetCostoDiagnostico(sanitizeNumericInput(e.target.value, true))}
                            placeholder="0.00"
                          />
                        </label>
                        <label className="block text-sm font-medium min-w-0">
                          <span>Descuento ($)</span>
                          <input
                            type="text"
                            inputMode="decimal"
                            className="gm-input-d block w-full mt-1 min-h-[44px]"
                            value={budgetDescuento}
                            onChange={e => setBudgetDescuento(sanitizeNumericInput(e.target.value, true))}
                            placeholder="0.00"
                          />
                        </label>
                      </div>

                      <label className="block text-sm font-medium min-w-0">
                        <span>Observaciones (opcional)</span>
                        <input
                          type="text"
                          className="gm-input-d block w-full mt-1 min-h-[44px]"
                          value={budgetObs}
                          onChange={e => setBudgetObs(e.target.value)}
                          placeholder="Notas sobre garantía, precios estimados o tiempos…"
                        />
                      </label>

                      <div className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-100/80 dark:bg-white/[0.04] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs text-slate-600 dark:text-slate-300">
                          <span>{items.filter(it => it.descripcion.trim().length > 0).length} ítem(s) · </span>
                          <span className="font-semibold">Total acumulado del presupuesto</span>
                        </div>
                        <strong className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                          {fmtMoney(totalBorrador)}
                        </strong>
                      </div>

                      <div className="flex flex-col sm:flex-row flex-wrap gap-2 pt-1">
                        {editingBudgetId && approvedBudget ? (
                          <Button
                            type="button"
                            loading={busy}
                            className="min-h-[44px]"
                            onClick={() => guardarPresupuesto(true)}
                          >
                            Guardar cambios
                          </Button>
                        ) : (
                          <>
                            <Button
                              type="button"
                              loading={busy}
                              className="min-h-[44px]"
                              onClick={() => guardarPresupuesto(true)}
                            >
                              Guardar y aprobar
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              loading={busy}
                              className="min-h-[44px]"
                              onClick={() => guardarPresupuesto(false)}
                            >
                              Guardar borrador
                            </Button>
                          </>
                        )}
                        {editingBudgetId && (
                          <Button
                            type="button"
                            variant="secondary"
                            className="min-h-[44px]"
                            onClick={cerrarEditorPresupuesto}
                          >
                            Cancelar
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </Card>
              )}

              {!visibleBudget && !isAdmin && (
                <Card title={!staff ? 'Cotización' : 'Presupuesto'}>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    {!staff
                      ? 'El taller todavía está preparando tu cotización.'
                      : 'El taller todavía no ha generado un presupuesto para esta orden.'}
                  </p>
                </Card>
              )}

              {visiblePastBudgets.length > 0 && (
                <details className="gm-card-d rounded-2xl overflow-hidden group">
                  <summary className="flex items-center justify-between px-4 py-3 text-xs font-bold uppercase tracking-wider opacity-70 cursor-pointer select-none list-none">
                    <span>{!staff ? `Cotizaciones anteriores (${visiblePastBudgets.length})` : `Presupuestos anteriores (${visiblePastBudgets.length})`}</span>
                    <ChevronDown size={15} className="transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="px-4 pb-4 pt-2 space-y-2 border-t border-slate-200/70 dark:border-white/10 text-xs">
                    {visiblePastBudgets.map(pb => (
                      <div key={pb.id_presupuesto} className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-b last:border-0 border-slate-200/50 dark:border-white/10">
                        <span>
                          <strong>{pb.numero_presupuesto}</strong> ·{' '}
                          {!staff && pb.estado === 'ENVIADO'
                            ? 'Pendiente de respuesta'
                            : (BUDGET_STATE_META[pb.estado]?.label ?? pb.estado)}
                        </span>
                        <span className="tabular-nums font-semibold">{fmtMoney(pb.total_presupuestado)}</span>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>
            );
          })()}

          {/* ═══════════════════════════════════════════
          FASE 4: CIERRE (Calidad + Cobro + Entrega)
         ═══════════════════════════════════════════ */}
          {tab === 'cierre' && !staff && (
            <div className="space-y-4">
              <Card
                title="Pagos y comprobante"
                action={<Badge variant={pagoBadgeVariant}>{pagoLabel}</Badge>}
              >
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-center text-xs">
                  <div className="rounded-xl bg-slate-100/70 dark:bg-white/[0.03] p-2 sm:p-2.5 min-w-0 overflow-hidden">
                    <span className="block opacity-60">Total</span>
                    <strong className="text-[13px] sm:text-sm tabular-nums break-words">{fmtMoney(r.costo_total)}</strong>
                  </div>
                  <div className="rounded-xl bg-slate-100/70 dark:bg-white/[0.03] p-2 sm:p-2.5 min-w-0 overflow-hidden">
                    <span className="block opacity-60">Pagado</span>
                    <strong className="text-[13px] sm:text-sm text-emerald-600 dark:text-emerald-400 tabular-nums break-words">
                      {fmtMoney(r.monto_pagado ?? 0)}
                    </strong>
                  </div>
                  <div className="rounded-xl bg-slate-100/70 dark:bg-white/[0.03] p-2 sm:p-2.5 min-w-0 overflow-hidden">
                    <span className="block opacity-60">Debe</span>
                    <strong className={`text-[13px] sm:text-sm tabular-nums break-words ${saldoPendiente > 0 ? 'text-[#C81E2B] dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                      {fmtMoney(saldoPendiente)}
                    </strong>
                  </div>
                </div>

                {(approvedBudget || hasPayments || rejectedBudget) && desgloseCobro.lineas.length > 0 && (
                  <details className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] text-xs group/desglose">
                    <summary className="flex items-center justify-between gap-2 px-3 py-2.5 min-h-[44px] cursor-pointer select-none list-none">
                      <span className="font-bold uppercase tracking-wider text-[11px] text-slate-600 dark:text-slate-300">
                        Desglose ({desgloseCobro.lineas.length})
                      </span>
                      <ChevronDown size={15} className="text-slate-400 transition-transform group-open/desglose:rotate-180 shrink-0" />
                    </summary>
                    <div className="px-3 pb-3 pt-2 border-t border-slate-200/70 dark:border-white/10 space-y-2">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {desgloseCobro.subtotalManoObra > 0 && (
                          <span>Mano de obra: <strong className="text-slate-700 dark:text-slate-200">{fmtMoney(desgloseCobro.subtotalManoObra)}</strong></span>
                        )}
                        {desgloseCobro.subtotalRepuestos > 0 && (
                          <span>Repuestos: <strong className="text-slate-700 dark:text-slate-200">{fmtMoney(desgloseCobro.subtotalRepuestos)}</strong></span>
                        )}
                        {desgloseCobro.subtotalDanos > 0 && (
                          <span>Adicionales: <strong className="text-slate-700 dark:text-slate-200">{fmtMoney(desgloseCobro.subtotalDanos)}</strong></span>
                        )}
                      </div>
                      <ul className="space-y-1">
                        {desgloseCobro.lineas.map(linea => (
                          <li key={linea.key} className="flex items-start justify-between gap-2 text-slate-700 dark:text-slate-200">
                            <span className="min-w-0 break-words">
                              {linea.descripcion}
                              {linea.cantidad != null && linea.precioUnitario != null && (
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {' '}({linea.cantidad} × {fmtMoney(linea.precioUnitario)})
                                </span>
                              )}
                            </span>
                            <span className="shrink-0 font-semibold tabular-nums">{fmtMoney(linea.subtotal)}</span>
                          </li>
                        ))}
                        {desgloseCobro.descuento > 0 && (
                          <li className="flex items-center justify-between gap-2 text-emerald-700 dark:text-emerald-300">
                            <span>Descuento aplicado</span>
                            <span className="shrink-0 font-semibold tabular-nums">−{fmtMoney(desgloseCobro.descuento)}</span>
                          </li>
                        )}
                      </ul>
                    </div>
                  </details>
                )}

                {!!r.pagos?.length && (
                  <div className="space-y-1.5 text-sm">
                    {r.pagos.map(p => (
                      <p key={p.id_pago} className="flex justify-between border-b border-slate-200/60 dark:border-white/10 pb-1.5">
                        <span>
                          {fmtDate(p.fecha)} · {p.metodo}
                        </span>
                        <strong className="tabular-nums">{fmtMoney(p.monto)}</strong>
                      </p>
                    ))}
                  </div>
                )}

                {(paidComplete || !!flow.entrega) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {paidComplete && (
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        Pago completado al 100%.
                      </p>
                    )}
                    <Link
                      to={`/invoice/${orderId}`}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg bg-[#C81E2B] !text-white text-xs sm:text-sm font-bold hover:bg-[#A11520] transition-colors w-full sm:w-auto"
                    >
                      <FileText size={15} /> Ver comprobante
                    </Link>
                  </div>
                )}
              </Card>

              <Card
                title="Entrega del vehículo"
                action={flow.entrega ? <Badge variant="success">Entregado</Badge> : undefined}
              >
                {flow.entrega ? (
                  <div className="space-y-3 text-sm">
                    <p>
                      Recibió: <strong>{flow.entrega.persona_recibe}</strong> · {fmtDate(flow.entrega.fecha_entrega)}
                    </p>
                    <ImageList data={flow.entrega.firma_cliente_entrega} />
                    <Link
                      to={`/invoice/${orderId}`}
                      className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-bold text-gm-red underline"
                    >
                      <FileText size={15} /> Ver comprobante
                    </Link>
                  </div>
                ) : (
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    {r.estado === 2
                      ? 'Tu vehículo está listo para retirar en el taller.'
                      : 'El taller te avisará cuando tu vehículo esté listo para entrega.'}
                  </p>
                )}
              </Card>
            </div>
          )}

          {tab === 'cierre' && staff && (
            <div className="space-y-4">
              {/* Resumen consolidado del trabajo realizado antes del cierre */}
              <ResumenCierreOrdenCard resumen={resumenCierre} onNavigateTab={handleSelectTab} />

              {/* 1. Control de calidad */}
              <Card
                collapsible
                defaultOpen={canWork && !qualityPassed && resumenCierre.puedeGuardarCalidad}
                title="1. Control de calidad"
                subtitle="Revisión final antes de pasar la orden a cobro y entrega."
                action={
                  qualityPassed ? <Badge variant="success">Aprobado</Badge> : <Badge variant="warning">Pendiente</Badge>
                }
              >
                {!flow.controles.length && <p className="text-sm opacity-60">Sin revisiones de calidad registradas.</p>}
                {flow.controles.map(c => (
                  <article key={c.id_control} className="border border-slate-200 dark:border-white/10 rounded-xl p-3 text-sm space-y-1">
                    <p className="text-xs opacity-65">
                      {fmtDate(c.fecha)} · <strong>{c.paso_inspeccion ? 'Aprobado' : 'Requiere corrección'}</strong>
                    </p>
                    <p>{c.observaciones || c.motivo_devolucion}</p>
                  </article>
                ))}

                {canWork && !qualityPassed && (
                  !resumenCierre.puedeGuardarCalidad ? (
                    <div className="rounded-xl bg-amber-50/90 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-3.5 text-xs text-amber-950 dark:text-amber-100 space-y-2.5">
                      <p className="font-bold flex items-center gap-1.5">
                        <AlertCircle size={15} className="shrink-0" />
                        No puedes guardar el control de calidad hasta resolver lo siguiente:
                      </p>
                      <ul className="space-y-2">
                        {resumenCierre.bloqueosCalidad.map(bloq => (
                          <li key={bloq.codigo} className="flex flex-wrap items-center justify-between gap-2">
                            <span>• {bloq.mensaje}</span>
                            <button
                              type="button"
                              onClick={() => handleSelectTab(bloq.targetTab)}
                              className="inline-flex items-center min-h-[44px] sm:min-h-[40px] px-2 font-bold underline underline-offset-2 shrink-0"
                            >
                              {bloq.actionLabel}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <form
                      data-unsaved-guard="calidad"
                      onInput={() => markFormDirty('calidad')}
                      onChange={() => markFormDirty('calidad')}
                      className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-white/10"
                      onSubmit={e => {
                        e.preventDefault();
                        if (!resumenCierre.puedeGuardarCalidad) {
                          toast.error(resumenCierre.bloqueosCalidad[0]?.mensaje ?? 'Aún hay requisitos pendientes antes del control de calidad');
                          return;
                        }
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
                              consumir_repuestos: true,
                            }),
                          'Control de calidad guardado',
                        );
                      }}
                    >
                      <label className="block text-sm font-medium min-w-0">
                        Resultado
                        <select name="resultado" className="gm-input-d block w-full mt-1 min-h-[44px]">
                          <option value="si">Aprobado — listo para cobro y entrega</option>
                          <option value="no">Requiere corrección</option>
                        </select>
                      </label>
                      <Field name="observaciones" label="Observaciones" placeholder="Ej. Prueba de manejo correcta, sin fugas ni alertas" required />
                      <details className="text-xs">
                        <summary className="cursor-pointer font-semibold opacity-70 select-none">
                          Campos opcionales (escáner / devolución)
                        </summary>
                        <div className="space-y-3 pt-2">
                          <Field name="motivo" label="Motivo de devolución (si requiere corrección)" />
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <Field name="escaner" label="Escáner (opcional)" />
                            <Field name="dtc" label="Códigos DTC" />
                          </div>
                        </div>
                      </details>
                      <Button type="submit" loading={busy} icon={<ClipboardCheck size={15} />} className="w-full sm:w-auto min-h-[44px]">
                        Guardar control de calidad
                      </Button>
                    </form>
                  )
                )}
              </Card>

              {/* 2. Cobro directo en 1 paso */}
              <Card
                key={`cobro-${r.estado}-${isAdmin ? 'admin' : 'staff'}-${saldoPendiente > 0 ? 'pend' : 'ok'}-${canBillRejected ? 'rej' : 'std'}`}
                collapsible
                defaultOpen={isAdmin && !closed && (r.estado === 2 || canBillRejected) && saldoPendiente > 0}
                title="2. Cobro"
                subtitle={`Total ${fmtMoney(r.costo_total)} · Cobrado ${fmtMoney(r.monto_pagado ?? 0)}`}
                action={<Badge variant={pagoBadgeVariant}>{pagoLabel}</Badge>}
              >
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-center text-xs">
                  <div className="rounded-xl bg-slate-100/70 dark:bg-white/[0.03] p-2 sm:p-2.5 min-w-0 overflow-hidden">
                    <span className="block opacity-60">Total</span>
                    <strong className="text-[13px] sm:text-sm tabular-nums break-words">{fmtMoney(r.costo_total)}</strong>
                  </div>
                  <div className="rounded-xl bg-slate-100/70 dark:bg-white/[0.03] p-2 sm:p-2.5 min-w-0 overflow-hidden">
                    <span className="block opacity-60">Cobrado</span>
                    <strong className="text-[13px] sm:text-sm text-emerald-600 tabular-nums break-words">{fmtMoney(r.monto_pagado ?? 0)}</strong>
                  </div>
                  <div className="rounded-xl bg-slate-100/70 dark:bg-white/[0.03] p-2 sm:p-2.5 min-w-0 overflow-hidden">
                    <span className="block opacity-60">Debe</span>
                    <strong className="text-[13px] sm:text-sm text-gm-red tabular-nums break-words">{fmtMoney(saldoPendiente)}</strong>
                  </div>
                </div>

                {desgloseCobro.lineas.length > 0 && (
                  <details className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] text-xs group/desglose">
                    <summary className="flex items-center justify-between gap-2 px-3 py-2.5 min-h-[44px] cursor-pointer select-none list-none">
                      <span className="font-bold uppercase tracking-wider text-[11px] text-slate-600 dark:text-slate-300">
                        Desglose de costos ({desgloseCobro.lineas.length})
                      </span>
                      <ChevronDown size={15} className="text-slate-400 transition-transform group-open/desglose:rotate-180 shrink-0" />
                    </summary>
                    <div className="px-3 pb-3 pt-2 border-t border-slate-200/70 dark:border-white/10 space-y-2">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {desgloseCobro.subtotalManoObra > 0 && (
                          <span>Mano de obra: <strong className="text-slate-700 dark:text-slate-200">{fmtMoney(desgloseCobro.subtotalManoObra)}</strong></span>
                        )}
                        {desgloseCobro.subtotalRepuestos > 0 && (
                          <span>Repuestos: <strong className="text-slate-700 dark:text-slate-200">{fmtMoney(desgloseCobro.subtotalRepuestos)}</strong></span>
                        )}
                        {desgloseCobro.subtotalDanos > 0 && (
                          <span>Adicionales: <strong className="text-slate-700 dark:text-slate-200">{fmtMoney(desgloseCobro.subtotalDanos)}</strong></span>
                        )}
                      </div>
                      <ul className="space-y-1">
                        {desgloseCobro.lineas.map(linea => (
                          <li key={linea.key} className="flex items-start justify-between gap-2 text-slate-700 dark:text-slate-200">
                            <span className="min-w-0 break-words">
                              {linea.descripcion}
                              {linea.cantidad != null && linea.precioUnitario != null && (
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {' '}({linea.cantidad} × {fmtMoney(linea.precioUnitario)})
                                </span>
                              )}
                            </span>
                            <span className="shrink-0 font-semibold tabular-nums">{fmtMoney(linea.subtotal)}</span>
                          </li>
                        ))}
                        {desgloseCobro.descuento > 0 && (
                          <li className="flex items-center justify-between gap-2 text-emerald-700 dark:text-emerald-300">
                            <span>Descuento aplicado</span>
                            <span className="shrink-0 font-semibold tabular-nums">−{fmtMoney(desgloseCobro.descuento)}</span>
                          </li>
                        )}
                      </ul>
                    </div>
                  </details>
                )}

                {!!r.pagos?.length && (
                  <div className="space-y-1.5 text-sm">
                    {r.pagos.map(p => (
                      <p key={p.id_pago} className="flex justify-between border-b border-slate-200/60 dark:border-white/10 pb-1.5">
                        <span>
                          {fmtDate(p.fecha)} · {p.metodo}
                        </span>
                        <strong className="tabular-nums">{fmtMoney(p.monto)}</strong>
                      </p>
                    ))}
                  </div>
                )}

                {isAdmin && !closed && r.estado < 2 && !rejectedBudget && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Aprueba el control de calidad arriba para habilitar el cobro. Si necesitas ajustar precios o repuestos, aún puedes editarlos en la pestaña <strong>Presupuesto</strong>.
                  </p>
                )}

                {staff && !isAdmin && saldoPendiente > 0 && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Solo un usuario con rol Administrador puede registrar cobros en esta orden.
                  </p>
                )}

                {isAdmin && closed && saldoPendiente > 0 && r.flujo_integrado && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Esta orden figura cerrada con saldo pendiente. Gestiona el abono desde{' '}
                    <Link to="/pagos" className="font-bold text-gm-red underline">
                      Pagos y cuentas por cobrar
                    </Link>.
                  </p>
                )}

                {isAdmin && saldoPendiente > 0 && (r.estado === 2 || canBillRejected || (closed && !r.flujo_integrado)) && (
                  <form
                    key={`pago-${r.costo_total}-${saldoPendiente}`}
                    data-unsaved-guard="pago"
                    onInput={() => markFormDirty('pago')}
                    className="space-y-3 border-t border-slate-200/70 dark:border-white/10 pt-4"
                    onChange={() => {
                      markFormDirty('pago');
                      paymentKey.current = crypto.randomUUID();
                      if (pagoError) setPagoError('');
                    }}
                    onSubmit={registrarPagoDirecto}
                  >
                    <fieldset disabled={busy} className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <Field name="monto" label="Monto a cobrar ($)" type="number" min={0.01} max={saldoPendiente} step={0.01} defaultValue={saldoPendiente} required />
                        <label className="text-sm font-medium block min-w-0">
                          Método de pago
                          <select name="metodo" className="gm-input-d block w-full mt-1 min-h-[44px]">
                            <option value="EFECTIVO">Efectivo</option>
                            <option value="TRANSFERENCIA">Transferencia</option>
                          </select>
                        </label>
                        <Field name="referencia" label="Referencia (opcional)" placeholder="Nro. comprobante" />
                      </div>
                    </fieldset>

                    {pagoError && (
                      <p role="alert" className="text-xs font-semibold text-red-600 dark:text-red-400">
                        {pagoError}
                      </p>
                    )}

                    <Button type="submit" loading={busy} className="w-full sm:w-auto min-h-[44px]">
                      Registrar pago
                    </Button>
                  </form>
                )}

                {paidComplete && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      Pago completado al 100%.
                    </p>
                    <Link
                      to={`/invoice/${orderId}`}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-gm-red underline"
                    >
                      <FileText size={14} /> Ver comprobante
                    </Link>
                  </div>
                )}
              </Card>

              {/* 3. Entrega del vehículo */}
              <Card
                collapsible
                defaultOpen={isAdmin && (r.estado === 2 || canBillRejected) && saldoPendiente <= 0 && !flow.entrega}
                title="3. Entrega del vehículo"
                subtitle={flow.entrega ? `Recibió: ${flow.entrega.persona_recibe} · ${fmtDate(flow.entrega.fecha_entrega)}` : rejectedBudget ? 'Presupuesto rechazado: confirma cobro de diagnóstico (si aplica) y registra la entrega.' : 'Se habilita cuando la orden pasa calidad y el pago está completo.'}
                action={flow.entrega ? <Badge variant="success">Entregado</Badge> : undefined}
              >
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
                    {((!rejectedBudget && r.estado < 2) || saldoPendiente > 0) ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {!rejectedBudget && r.estado < 2
                          ? 'Primero aprueba el control de calidad y completa el cobro.'
                          : `Falta cobrar ${fmtMoney(saldoPendiente)} antes de confirmar la entrega.`}
                      </p>
                    ) : null}

                    {isAdmin && !closed && (r.estado === 2 || rejectedBudget) && (
                      <form
                        data-unsaved-guard="entrega"
                        onInput={() => markFormDirty('entrega')}
                        onChange={() => markFormDirty('entrega')}
                        className="space-y-3"
                        onSubmit={e => {
                          e.preventDefault();
                          if (firmaEntregaPendiente) {
                            toast.error('Espera un momento mientras se guarda la firma de entrega.');
                            return;
                          }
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
                          <label className="block text-sm font-medium min-w-0">
                            <span>Quién recibe</span>
                            <input
                              name="persona"
                              type="text"
                              required
                              placeholder="Nombre y apellido"
                              defaultValue={r.nombre_cliente !== 'Cliente General' ? r.nombre_cliente : ''}
                              className="gm-input-d block w-full mt-1 min-h-[44px]"
                              onInput={e => {
                                e.currentTarget.value = filtrarSoloLetras(e.currentTarget.value);
                              }}
                            />
                          </label>
                          <label className="block text-sm font-medium min-w-0">
                            <span>Cédula (opcional)</span>
                            <input
                              name="cedula"
                              type="text"
                              inputMode="numeric"
                              maxLength={13}
                              placeholder="10 o 13 dígitos"
                              defaultValue={r.cliente_cedula ?? ''}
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
                          <Field name="observaciones" label="Observaciones (opcional)" />
                        </div>
                        <Firma
                          key={`firma-entrega-${orderId}`}
                          value={firmaEntrega}
                          onChange={setFirmaEntrega}
                          onPendingChange={setFirmaEntregaPendiente}
                          disabled={busy}
                        />
                        {firmaEntregaPendiente && (
                          <p role="status" className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                            Esperando a que se guarde la firma de entrega…
                          </p>
                        )}
                        <Button
                          type="submit"
                          loading={busy}
                          className="w-full sm:w-auto min-h-[44px]"
                          disabled={!firmaEntrega || firmaEntregaPendiente || saldoPendiente > 0}
                        >
                          Confirmar entrega
                        </Button>
                      </form>
                    )}
                  </div>
                )}
              </Card>
            </div>
          )}
        </div>
      </section>

      {canDeleteThisOrder && (
        <Modal
          open={confirmDeleteOpen}
          onClose={() => {
            if (!deletingOrder) {
              setConfirmDeleteOpen(false);
              setDeleteConfirmed(false);
            }
          }}
          title={`Eliminar orden #${r.id_registro}`}
          description="Esta acción es irreversible y solo aplica a órdenes en estado Pendiente o En proceso."
          size="md"
          footer={
            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 w-full">
              <Button
                variant="secondary"
                disabled={deletingOrder}
                onClick={() => {
                  setConfirmDeleteOpen(false);
                  setDeleteConfirmed(false);
                }}
              >
                Cancelar
              </Button>
              <Button
                variant="danger"
                loading={deletingOrder}
                disabled={!deleteConfirmed || deletingOrder}
                icon={<Trash2 size={15} />}
                onClick={() => { void handleDeleteOrder(); }}
              >
                Confirmar eliminación
              </Button>
            </div>
          }
        >
          <div className="space-y-3 text-sm">
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Placa</span>
                <span className="font-bold text-slate-900 dark:text-white">{r.placa}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Cliente</span>
                <span className="text-slate-800 dark:text-slate-200">{r.nombre_cliente}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Estado actual</span>
                <OrderStatusBadge estado={r.estado} />
              </div>
            </div>
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-300/60 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
              <AlertCircle size={16} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <p>
                Se eliminará la orden junto con su recepción, diagnóstico y presupuestos asociados, liberando las reservas activas de repuestos. No se permitirá eliminar si existen pagos, movimientos de caja o salidas registradas en Kardex.
              </p>
            </div>
            <label className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50/70 dark:bg-red-500/10 p-3 text-xs text-red-900 dark:text-red-200 cursor-pointer select-none">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded accent-[#C81E2B] shrink-0"
                checked={deleteConfirmed}
                onChange={e => setDeleteConfirmed(e.target.checked)}
                disabled={deletingOrder}
              />
              <span>
                Confirmo que deseo eliminar permanentemente la <strong>orden #{r.id_registro}</strong>.
              </span>
            </label>
          </div>
        </Modal>
      )}
    </div>
  );
}
