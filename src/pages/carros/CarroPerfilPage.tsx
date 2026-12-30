/* ─────────────────────────────────────────────
   OpenMotors — Perfil de Carro
   Historial de diagnósticos + info completa
   ───────────────────────────────────────────── */

import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import { consumeNavBack, getPreviousNavTarget, getRouteTitle } from '../../lib/navigation';
import {
  ArrowLeft, Car, Gauge, Calendar, User, Phone, Mail,
  ClipboardList, Plus, Clock, CheckCircle, AlertTriangle,
  XCircle, ChevronDown, ChevronUp, Cog, Link2, Shield,
  Circle, ArrowUpDown, Droplets, Zap, Activity, Pencil, Save, Search, X, type LucideIcon,
} from 'lucide-react';
import { carrosApi, diagnosticosApi, usuariosApi, registrosApi } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { usePolling } from '../../hooks/usePolling';
import { useToast } from '../../components/ui/Toast';
import { nivelDiagnostico, fmtMoney, fmtDate, toIsoStr, getErrorMsg, extractPhone } from '../../lib/utils';
import { hasMinSearch, matchesSearch } from '../../lib/search';
import SearchMinHint from '../../components/ui/SearchMinHint';
import {
  filtrarSoloLetras,
  validarColorVehiculo,
  validarPlacaVehiculo,
  validarVinVehiculo,
} from '../../lib/validaciones';
import { VEHICLE_TYPES } from '../../lib/constants';
import type { Carro, Usuario, DiagnosticoCarro, RegistroDetalle } from '../../types';
import { EstadoCarroLive } from '../../components/mantenimiento/EstadoMantenimiento';
import { imagenCarro } from '../../lib/fotos';
import { ArchivoPrivadoImg } from '../../components/ui/ArchivoPrivadoImg';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { OrderStatusBadge } from '../../components/ui/WorkshopUI';

/* ── Constantes ── */
const TIPO_COLOR: Record<string, string> = {
  'Sedán': '#2563EB', Hatchback: '#D97706', SUV: '#15803D', Pickup: '#D97706',
  'Coupé': '#C81E2B', Van: '#0284C7', Otro: '#64748B',
};
const getTipoColor = (t: string) => TIPO_COLOR[t] ?? '#64748B';

const PARTES_ICON: Record<string, LucideIcon> = {
  MOTOR: Cog, TRANSMISION: Link2, FRENOS: Shield, LLANTAS: Circle,
  SUSPENSION: ArrowUpDown, ELECTRICO: Zap, CARROCERIA: Car, REFRIGERACION: Droplets,
};
const PARTES_LABEL: Record<string, string> = {
  MOTOR: 'Motor', TRANSMISION: 'Transmisión', FRENOS: 'Frenos', LLANTAS: 'Llantas',
  SUSPENSION: 'Suspensión', ELECTRICO: 'Eléctrico', CARROCERIA: 'Carrocería', REFRIGERACION: 'Refrigeración',
};

const ESTADO_CFG = {
  1: { label: 'Bueno',   color: '#10B981', bg: 'rgba(16,185,129,0.10)', border: 'rgba(16,185,129,0.22)' },
  2: { label: 'Regular', color: '#F59E0B', bg: 'rgba(245,158,11,0.10)', border: 'rgba(245,158,11,0.22)' },
  3: { label: 'Malo',    color: '#E11428', bg: 'rgba(225,20,40,0.10)',   border: 'rgba(225,20,40,0.22)'  },
} as const;

function esPropietarioElegible(u: Usuario, isAdmin: boolean, currentUserId?: number): boolean {
  if (isAdmin) return true;
  if (currentUserId != null && u.id_usuario === currentUserId) return false;
  const roles = (u.roles ?? []) as unknown[];
  const activeRoleNames = roles
    .filter((r) => {
      if (typeof r === 'string') return true;
      if (typeof r !== 'object' || r === null) return false;
      const role = r as { estado?: number };
      return role.estado === 1 || role.estado === undefined;
    })
    .map((r) => {
      const raw = typeof r === 'string'
        ? r
        : ((r as { rol?: { nombre?: string }; nombre?: string }).rol?.nombre
          ?? (r as { nombre?: string }).nombre ?? '');
      return raw.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    })
    .filter(Boolean);
  if (activeRoleNames.includes('ADMIN') || activeRoleNames.includes('MECANICO')) return false;
  return activeRoleNames.includes('CLIENTE');
}

/* ── Sub-componente: card de un diagnóstico ── */
function DiagCard({ d, usuarios }: { d: DiagnosticoCarro; usuarios: Usuario[] }) {
  const [open, setOpen] = useState(false);
  const mec  = usuarios.find(u => u.id_usuario === d.id_mecanico);
  const worst = (d.detalles ?? []).reduce((a, b) => Math.max(a, nivelDiagnostico(b.estado)), 1) as 1 | 2 | 3;
  const ec   = ESTADO_CFG[worst];

  return (
    <div
      className="rounded-xl overflow-hidden bg-white dark:bg-[#0E0E14] border"
      style={{ borderColor: ec.border }}
    >
      {/* Header colapsable accesible */}
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className="w-full text-left px-4 py-3.5 sm:px-5 flex items-center gap-3.5 cursor-pointer hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors"
      >
        <div className="flex-1 min-w-0">
          <div className="flex gap-2.5 items-center flex-wrap">
            <span
              className="text-[10.5px] font-extrabold tracking-wider uppercase rounded-full px-2.5 py-0.5 border"
              style={{ color: ec.color, background: ec.bg, borderColor: ec.border }}
            >
              {ec.label}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
              <Clock size={11} aria-hidden="true" />
              {d.fecha
                ? new Date(d.fecha).toLocaleDateString('es-EC', { day: '2-digit', month: 'short', year: 'numeric' })
                : '—'
              }
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 tabular-nums">
              <Gauge size={11} aria-hidden="true" /> {d.kilometraje_ingreso?.toLocaleString('es-EC') ?? '—'} km
            </span>
          </div>
          {d.observaciones_generales && (
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
              {d.observaciones_generales}
            </p>
          )}
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1">
            <User size={10} aria-hidden="true" /> {mec?.nombre_completo ?? `Mecánico #${d.id_mecanico}`}
          </p>
        </div>
        {open ? (
          <ChevronUp size={15} className="text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
        ) : (
          <ChevronDown size={15} className="text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
        )}
      </button>

      {/* Detalles expandidos */}
      {open && (d.detalles ?? []).length > 0 && (
        <div className="gm-respgrid border-t border-slate-200 dark:border-white/10 px-4 py-3.5 sm:px-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {(d.detalles ?? []).map(det => {
            const pc   = ESTADO_CFG[nivelDiagnostico(det.estado)];
            const Icon = PARTES_ICON[det.parte] ?? Cog;
            const lbl  = PARTES_LABEL[det.parte] ?? det.parte;
            return (
              <div key={det.parte} className="rounded-lg p-2.5 border" style={{ background: pc.bg, borderColor: pc.border }}>
                <div className="flex items-center gap-2 mb-1">
                  <Icon size={13} className="text-slate-600 dark:text-slate-300 shrink-0" aria-hidden="true" />
                  <span className="text-xs font-bold text-slate-900 dark:text-white">{lbl}</span>
                  {nivelDiagnostico(det.estado) === 1
                    ? <CheckCircle  size={12} color="#10B981" className="ml-auto shrink-0" aria-hidden="true" />
                    : nivelDiagnostico(det.estado) === 2
                      ? <AlertTriangle size={12} color="#F59E0B" className="ml-auto shrink-0" aria-hidden="true" />
                      : <XCircle      size={12} color="#E11428" className="ml-auto shrink-0" aria-hidden="true" />
                  }
                </div>
                <span className="text-[11px] font-bold" style={{ color: pc.color }}>{pc.label}</span>
                {det.observacion && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 leading-snug">
                    {det.observacion}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════ */
export default function CarroPerfilPage() {
  const { id }                     = useParams<{ id: string }>();
  const navigate                   = useNavigate();
  const location                   = useLocation();
  const { isAdmin, isMecanico, isCliente, user: me } = useAuth();
  const isStaff                    = isAdmin || isMecanico;
  const prevTarget                 = getPreviousNavTarget(location.pathname, location.search, isCliente);
  const prevTitle                  = getRouteTitle(prevTarget);
  const handleBack                 = () => navigate(consumeNavBack(location.pathname, location.search, isCliente));
  const toast                      = useToast();
  const canManage                  = isAdmin || (isMecanico && (me?.permisos?.includes("recepcion") ?? false));

  const [carro,     setCarro]     = useState<Carro | null>(null);
  const [owner,    setOwner]    = useState<Usuario | null>(null);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [historial,setHistorial]= useState<DiagnosticoCarro[]>([]);
  const [servicios,setServicios]= useState<RegistroDetalle[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [loadDx,   setLoadDx]   = useState(true);
  const [error,    setError]    = useState('');

  /* Edición del vehículo y asociación con cliente propietario */
  const [editOpen, setEditOpen] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [ownerQuery, setOwnerQuery] = useState('');
  const [editForm, setEditForm] = useState({
    placa: '',
    anio: String(new Date().getFullYear()),
    marca: '',
    modelo: '',
    nombre_vehiculo: '',
    tipo_vehiculo: 'Sedán',
    kilometraje: '0',
    color: '',
    vin: '',
    id_usuario: 0,
    confirmar_retroceso_km: false,
    motivo_retroceso_km: '',
  });

  const openEditCarro = () => {
    if (!carro) return;
    setOwnerQuery('');
    setEditForm({
      placa: carro.placa ?? '',
      anio: String(carro.anio ?? new Date().getFullYear()),
      marca: carro.marca ?? '',
      modelo: carro.modelo ?? '',
      nombre_vehiculo: carro.nombre_vehiculo ?? '',
      tipo_vehiculo: carro.tipo_vehiculo ?? 'Sedán',
      kilometraje: String(carro.kilometraje ?? 0),
      color: carro.color ?? '',
      vin: carro.vin ?? '',
      id_usuario: carro.id_usuario ?? 0,
      confirmar_retroceso_km: false,
      motivo_retroceso_km: '',
    });
    setEditErrors({});
    setEditOpen(true);
  };

  const handleSaveCarro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!carro || editSaving) return;
    const errs: Record<string, string> = {};
    const errPlaca = validarPlacaVehiculo(editForm.placa);
    if (errPlaca) errs.placa = errPlaca;
    const maxAnio = new Date().getFullYear() + 1;
    const anioNum = editForm.anio.trim() === '' ? NaN : Number(editForm.anio);
    if (!Number.isInteger(anioNum) || anioNum < 1950 || anioNum > maxAnio) {
      errs.anio = `El año debe estar entre 1950 y ${maxAnio}`;
    }
    if (editForm.marca.trim().length < 2) errs.marca = 'La marca debe tener al menos 2 caracteres';
    if (!editForm.modelo.trim()) errs.modelo = 'El modelo es obligatorio';
    if (!editForm.tipo_vehiculo) errs.tipo_vehiculo = 'Selecciona el tipo de vehículo';
    const kmNum = editForm.kilometraje.trim() === '' ? NaN : Number(editForm.kilometraje);
    if (!Number.isFinite(kmNum) || !Number.isInteger(kmNum) || kmNum < 0) {
      errs.kilometraje = 'Ingresa un kilometraje válido (entero >= 0)';
    } else if (kmNum < (carro.kilometraje ?? 0) && !editForm.confirmar_retroceso_km) {
      errs.kilometraje = `Es menor al actual (${carro.kilometraje} km). Marca la confirmación abajo.`;
    }
    if (!editForm.id_usuario || editForm.id_usuario <= 0) {
      errs.id_usuario = 'Debes seleccionar un cliente propietario';
    }
    const errColor = validarColorVehiculo(editForm.color);
    if (errColor) errs.color = errColor;
    const errVin = validarVinVehiculo(editForm.vin);
    if (errVin) errs.vin = errVin;

    setEditErrors(errs);
    if (Object.keys(errs).length > 0) {
      toast.error('Revisa los errores marcados en el formulario');
      return;
    }

    setEditSaving(true);
    try {
      const { data } = await carrosApi.update(carro.id_vehiculo, {
        placa: editForm.placa.trim().toUpperCase(),
        anio: anioNum,
        marca: editForm.marca.trim(),
        modelo: editForm.modelo.trim(),
        nombre_vehiculo: editForm.nombre_vehiculo.trim() || undefined,
        tipo_vehiculo: editForm.tipo_vehiculo,
        kilometraje: kmNum,
        color: editForm.color.trim() || undefined,
        vin: editForm.vin.trim() || undefined,
        id_usuario: Number(editForm.id_usuario),
        confirmar_retroceso_km: editForm.confirmar_retroceso_km,
        motivo_retroceso_km: editForm.motivo_retroceso_km.trim() || undefined,
      });
      const updated = data as Carro;
      setCarro(updated);
      const nuevoOwner = usuarios.find(u => u.id_usuario === updated.id_usuario) ?? null;
      setOwner(nuevoOwner);
      setEditOpen(false);
      toast.success('Datos del vehículo y propietario actualizados');
    } catch (err) {
      const msg = getErrorMsg(err);
      const low = msg.toLowerCase();
      const srv: Record<string, string> = {};
      if (low.includes('placa')) srv.placa = msg;
      if (low.includes('propietario') || low.includes('usuario')) srv.id_usuario = msg;
      if (low.includes('kilometraje')) srv.kilometraje = msg;
      if (Object.keys(srv).length) setEditErrors(srv);
      toast.error(msg);
    } finally {
      setEditSaving(false);
    }
  };

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const carroId = parseInt(id);
    setLoading(true);
    setLoadDx(true);
    setError('');
    setServicios([]);

    Promise.allSettled([
      carrosApi.get(carroId),
      isStaff ? usuariosApi.list() : Promise.resolve({ data: [] as Usuario[] }),
    ]).then(([m, u]) => {
      if (cancelled) return;
      if (m.status === 'rejected') { setError('Vehículo no encontrado'); setLoading(false); return; }
      const carroData = m.value.data as Carro;
      setCarro(carroData);

      /* Cliente: solo puede ver sus propios carros */
      if (isCliente && !isMecanico && !canManage && me && carroData.id_usuario !== me.id_usuario) {
        setError('No tienes acceso a este perfil'); setLoading(false); return;
      }

      if (u.status === 'fulfilled') {
        const usrs = u.value.data as Usuario[];
        setUsuarios(usrs);
        setOwner(
          usrs.find(usr => usr.id_usuario === carroData.id_usuario) ??
          (!isStaff && me && carroData.id_usuario === me.id_usuario ? me : null),
        );
      }
      setLoading(false);
    });

    diagnosticosApi.byCarro(carroId)
      .then(({ data }) => {
        if (cancelled) return;
        setHistorial((data as DiagnosticoCarro[]).sort((a, b) => {
          return new Date(b.fecha ?? 0).getTime() - new Date(a.fecha ?? 0).getTime();
        }));
      })
      .catch(() => { if (!cancelled) setHistorial([]); })
      .finally(() => { if (!cancelled) setLoadDx(false); });

    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  /* Historial de servicios (órdenes) de este carro — por vehículo / placa */
  const cargarServicios = useCallback(async () => {
    if (!carro?.id_vehiculo || !isStaff) return;
    try {
      const { data } = await registrosApi.list();
      setServicios((data as RegistroDetalle[])
        .filter(r => (r.id_vehiculo != null ? r.id_vehiculo === carro.id_vehiculo : r.placa === carro.placa))
        .sort((a, b) => toIsoStr(b.fecha).localeCompare(toIsoStr(a.fecha))));
    } catch { /* silencioso */ }
  }, [carro?.id_vehiculo, carro?.placa, isStaff]);

  useEffect(() => { cargarServicios(); }, [cargarServicios]);

  /* Refresco en tiempo real del historial de servicios */
  usePolling(cargarServicios, { intervalMs: 30_000, enabled: isStaff });

  /* ── Loading ── */
  if (loading) {
    return (
      <div style={{ maxWidth: 800, margin: '0 auto', padding: '40px 0', display: 'flex', justifyContent: 'center' }}>
        <div className="w-8 h-8 rounded-full border-[3px] border-slate-200 dark:border-white/15 border-t-[#C81E2B] animate-spin" />
      </div>
    );
  }

  /* ── Error ── */
  if (error || !carro) {
    return (
      <div className="max-w-[800px] mx-auto text-center px-5 py-14 space-y-4">
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
          {error || 'Vehículo no encontrado'}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={handleBack}
            className="hidden md:inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1C2330] text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#242D3D]"
          >
            <ArrowLeft size={15} /> Volver a {prevTitle}
          </button>
          <Link
            to="/carros"
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-lg bg-[#C81E2B] !text-white text-sm font-semibold hover:bg-[#A11520] transition-colors"
          >
            <Car size={15} /> Ir a vehículos
          </Link>
        </div>
      </div>
    );
  }

  const tc       = getTipoColor(carro.tipo_vehiculo);
  const anioActual = new Date().getFullYear();
  const antiguedad = anioActual - carro.anio;

  return (
    <div className="max-w-[800px] mx-auto space-y-4 pb-8">
      {/* ── Back ── */}
      <button
        type="button"
        onClick={handleBack}
        className="hidden md:inline-flex items-center gap-1.5 min-h-[44px] text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
      >
        <ArrowLeft size={14} /> Volver a {prevTitle}
      </button>

      {/* ── Hero: foto + info principal ── */}
      <div className="om-surface overflow-hidden">
        {/* Foto o placeholder */}
        {imagenCarro(carro) ? (
          <div className="relative w-full h-48 sm:h-52 overflow-hidden">
            <ArchivoPrivadoImg
              src={imagenCarro(carro)}
              alt={`${carro.marca} ${carro.modelo}`}
              className="w-full h-full object-cover block"
              fallback={(
                <div
                  className="w-full h-full flex items-center justify-center border-b"
                  style={{ background: `linear-gradient(135deg, ${tc}18, ${tc}08)`, borderColor: `${tc}20` }}
                >
                  <Car size={44} color={`${tc}45`} />
                </div>
              )}
            />
            <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-white dark:to-[#161B24]" />
          </div>
        ) : (
          <div
            className="w-full h-28 flex items-center justify-center border-b"
            style={{ background: `linear-gradient(135deg, ${tc}18, ${tc}08)`, borderColor: `${tc}20` }}
          >
            <Car size={44} color={`${tc}45`} />
          </div>
        )}

        {/* Info */}
        <div className="p-4 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              {/* Tipo badge */}
              <div
                className="inline-flex items-center gap-1.5 text-[10.5px] font-bold tracking-wider uppercase rounded-full px-2.5 py-0.5 border mb-2.5"
                style={{ color: tc, background: `${tc}15`, borderColor: `${tc}30` }}
              >
                <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: tc }} />
                {carro.tipo_vehiculo}
              </div>

              {/* Placa + nombre */}
              <div className="mb-1.5">
                <span className="plate-tag">{carro.placa}</span>
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                {carro.marca} <span className="text-slate-500 dark:text-slate-400 font-semibold">{carro.modelo}</span>
              </h1>
              {carro.nombre_vehiculo && (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  &ldquo;{carro.nombre_vehiculo}&rdquo;
                </p>
              )}
            </div>

            {/* Acciones */}
            {canManage && (
              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  onClick={openEditCarro}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1C2330] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#242D3D] transition-colors"
                >
                  <Pencil size={13} /> Editar vehículo / propietario
                </button>
                <Link
                  to={`/diagnostico?carro_id=${carro.id_vehiculo}`}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg text-xs font-bold bg-[#C81E2B] !text-white hover:bg-[#A11520] transition-colors"
                >
                  <Plus size={14} /> Diagnóstico
                </Link>
              </div>
            )}
          </div>

          {/* Stats */}
          <div className="grid grid-cols-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] overflow-hidden divide-x divide-slate-200 dark:divide-white/10">
            {[
              { icon: <Zap size={13} />,      val: carro.kilometraje.toLocaleString('es-EC'), lbl: 'Kilómetros' },
              { icon: <Calendar size={13} />, val: carro.anio, lbl: antiguedad === 0 ? 'Nuevo' : `${antiguedad} años` },
            ].map((st, i) => (
              <div key={i} className="py-3.5 px-2 text-center">
                <div className="flex justify-center text-slate-500 dark:text-slate-400 mb-1">{st.icon}</div>
                <p className="text-base font-extrabold text-slate-900 dark:text-white tabular-nums">{st.val}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{st.lbl}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Propietario y contacto rápido ── */}
      <div className="om-surface p-4 sm:p-6 space-y-3">
        <p className="text-[11px] font-bold tracking-wider uppercase text-slate-500 dark:text-slate-400">
          Propietario y contacto
        </p>
        {(() => {
          const telOwner = owner?.telefono || extractPhone(owner?.descripcion);
          return (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/10 flex items-center justify-center shrink-0 text-slate-600 dark:text-slate-300">
                  <User size={18} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {owner?.nombre_completo ?? 'Sin propietario asignado'}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                    {owner?.correo && (
                      <a
                        href={`mailto:${owner.correo}`}
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-1.5 -ml-1.5 rounded-md hover:underline text-slate-700 dark:text-slate-300 break-all"
                      >
                        <Mail size={13} className="shrink-0" aria-hidden="true" /> {owner.correo}
                      </a>
                    )}
                    {telOwner && (
                      <a
                        href={`tel:${telOwner}`}
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-1.5 rounded-md font-semibold text-emerald-700 dark:text-emerald-400 hover:underline tabular-nums"
                      >
                        <Phone size={13} className="shrink-0" aria-hidden="true" /> {telOwner}
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* ── Control de cambio de aceite ── */}
      <div className="om-surface p-4 sm:p-6 space-y-3.5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#FDF2F2] dark:bg-[#C81E2B]/15 border border-[#F5C2C7] dark:border-[#C81E2B]/30 flex items-center justify-center shrink-0">
            <Activity size={17} className="text-[#C81E2B] dark:text-red-400" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">Cambio de aceite de motor</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              Calculado con {carro.kilometraje.toLocaleString('es-EC')} km actuales
            </p>
          </div>
        </div>
        <EstadoCarroLive
          carro={carro}
          canEdit={isAdmin || (isMecanico && servicios.length > 0)}
          onUpdated={() => {
            carrosApi.get(carro.id_vehiculo).then(({ data }) => setCarro(data as Carro)).catch(() => {});
          }}
        />
      </div>

      {/* ── Estadísticas + historial de servicios ── */}
      <div className="om-surface p-4 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center shrink-0">
            <Activity size={17} className="text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">Historial de servicios</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {servicios.length} servicio{servicios.length !== 1 ? 's' : ''} · en tiempo real
            </p>
          </div>
        </div>

        {/* Mini-estadísticas */}
        {(() => {
          const total     = servicios.reduce((acc, r) => acc + (r.costo_total ?? 0), 0);
          const completos = servicios.filter(r => r.estado >= 2).length;
          const ultimo    = servicios[0];
          const kpis = [
            { label: 'Servicios', val: String(servicios.length), cls: 'text-slate-900 dark:text-white' },
            { label: 'Completados', val: String(completos), cls: 'text-emerald-700 dark:text-emerald-400' },
            { label: 'Invertido', val: fmtMoney(total), cls: 'text-[#C81E2B] dark:text-red-400' },
            { label: 'Último', val: ultimo ? fmtDate(ultimo.fecha) : '—', cls: 'text-blue-700 dark:text-blue-400' },
          ];
          return (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {kpis.map(k => (
                <div key={k.label} className="om-surface-alt p-3 rounded-xl">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {k.label}
                  </p>
                  <p className={`text-lg font-extrabold mt-1 tabular-nums truncate ${k.cls}`}>
                    {k.val}
                  </p>
                </div>
              ))}
            </div>
          );
        })()}

        {/* Línea de tiempo */}
        {servicios.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-5">
            Aún no hay servicios registrados para este vehículo
          </p>
        ) : (
          <div className="space-y-2">
            {servicios.slice(0, 12).map(r => (
              <Link
                key={r.id_registro}
                to={`/ordenes/${r.id_registro}`}
                className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] hover:border-slate-300 dark:hover:border-white/20 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    #{r.id_registro} · {r.tipo_servicio ?? 'Servicio'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {fmtDate(r.fecha)}{r.kilometraje ? ` · ${r.kilometraje.toLocaleString('es-EC')} km` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <OrderStatusBadge estado={r.estado} forClient={!isAdmin && !isMecanico} />
                  <span className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                    {fmtMoney(r.costo_total ?? 0)}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* ── Historial de diagnósticos ── */}
      <div className="om-surface p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 flex items-center justify-center shrink-0">
              <ClipboardList size={17} className="text-blue-700 dark:text-blue-400" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Historial de diagnósticos
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {loadDx ? '…' : `${historial.length} registro${historial.length !== 1 ? 's' : ''}`}
              </p>
            </div>
          </div>
          {canManage && (
            <Link
              to={`/diagnostico?carro_id=${carro.id_vehiculo}`}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 hover:bg-blue-100 dark:hover:bg-blue-500/25 transition-colors"
            >
              <Plus size={13} /> Nuevo
            </Link>
          )}
        </div>

        {loadDx ? (
          <div className="flex justify-center py-8">
            <div className="w-7 h-7 rounded-full border-[3px] border-slate-200 dark:border-white/15 border-t-[#C81E2B] animate-spin" />
          </div>
        ) : historial.length === 0 ? (
          <div className="text-center py-8 px-4 space-y-2.5">
            <ClipboardList size={32} className="mx-auto text-slate-400 dark:text-slate-500" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              Sin diagnósticos registrados
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {canManage
                ? 'Crea el primer diagnóstico para este vehículo.'
                : 'El taller aún no ha registrado un diagnóstico para tu vehículo.'
              }
            </p>
            {canManage && (
              <div className="pt-1">
                <Link
                  to={`/diagnostico?carro_id=${carro.id_vehiculo}`}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-5 py-2 rounded-lg text-xs font-bold bg-[#C81E2B] !text-white hover:bg-[#A11520] transition-colors"
                >
                  <Plus size={14} /> Crear diagnóstico
                </Link>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {historial.map(d => (
              <DiagCard key={d.id_diagnostico ?? `${d.id_vehiculo}-${d.fecha}`} d={d} usuarios={usuarios} />
            ))}
          </div>
        )}
      </div>

      {/* ── Modal: Editar datos del vehículo y propietario ── */}
      <Modal
        open={editOpen}
        onClose={() => { if (!editSaving) setEditOpen(false); }}
        dismissible={!editSaving}
        title="Editar vehículo y propietario"
        size="lg"
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setEditOpen(false)} disabled={editSaving}>
              Cancelar
            </Button>
            <Button type="submit" form="edit-carro-form" loading={editSaving} icon={<Save size={14} />}>
              Guardar cambios
            </Button>
          </>
        }
      >
        <form id="edit-carro-form" onSubmit={handleSaveCarro} noValidate className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Placa *"
              placeholder="ABC-1234"
              value={editForm.placa}
              onChange={(e) => { setEditForm(f => ({ ...f, placa: e.target.value.toUpperCase() })); setEditErrors(p => ({ ...p, placa: '' })); }}
              error={editErrors.placa}
              required
            />
            <Input
              label="Año *"
              type="number"
              value={editForm.anio}
              onChange={(e) => { setEditForm(f => ({ ...f, anio: e.target.value })); setEditErrors(p => ({ ...p, anio: '' })); }}
              error={editErrors.anio}
              required
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Marca *"
              value={editForm.marca}
              onChange={(e) => { setEditForm(f => ({ ...f, marca: e.target.value })); setEditErrors(p => ({ ...p, marca: '' })); }}
              error={editErrors.marca}
              required
            />
            <Input
              label="Modelo *"
              value={editForm.modelo}
              onChange={(e) => { setEditForm(f => ({ ...f, modelo: e.target.value })); setEditErrors(p => ({ ...p, modelo: '' })); }}
              error={editErrors.modelo}
              required
            />
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="text-sm font-medium text-slate-700 dark:text-slate-300 block mb-1.5">Tipo *</label>
              <select
                className="gm-input-d w-full"
                value={editForm.tipo_vehiculo}
                onChange={(e) => { setEditForm(f => ({ ...f, tipo_vehiculo: e.target.value })); setEditErrors(p => ({ ...p, tipo_vehiculo: '' })); }}
              >
                <option value="">Seleccionar</option>
                {(carro && !VEHICLE_TYPES.includes(carro.tipo_vehiculo) ? [...VEHICLE_TYPES, carro.tipo_vehiculo] : VEHICLE_TYPES).map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
              {editErrors.tipo_vehiculo && <p className="text-xs text-gm-red mt-1">{editErrors.tipo_vehiculo}</p>}
            </div>
            <Input
              label="Kilometraje *"
              type="number"
              min={0}
              value={editForm.kilometraje}
              onChange={(e) => { setEditForm(f => ({ ...f, kilometraje: e.target.value })); setEditErrors(p => ({ ...p, kilometraje: '' })); }}
              error={editErrors.kilometraje}
            />
            <Input
              label="Color"
              value={editForm.color}
              onChange={(e) => { setEditForm(f => ({ ...f, color: filtrarSoloLetras(e.target.value) })); setEditErrors(p => ({ ...p, color: '' })); }}
              error={editErrors.color}
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Alias / Nombre (opcional)"
              value={editForm.nombre_vehiculo}
              onChange={(e) => setEditForm(f => ({ ...f, nombre_vehiculo: e.target.value }))}
            />
            <Input
              label="VIN / Chasis (opcional)"
              value={editForm.vin}
              onChange={(e) => { setEditForm(f => ({ ...f, vin: e.target.value.toUpperCase() })); setEditErrors(p => ({ ...p, vin: '' })); }}
              error={editErrors.vin}
            />
          </div>

          {editForm.kilometraje.trim() !== '' && Number.isFinite(Number(editForm.kilometraje)) && Number(editForm.kilometraje) < (carro.kilometraje ?? 0) && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 space-y-2">
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={editForm.confirmar_retroceso_km}
                  onChange={(e) => setEditForm(f => ({ ...f, confirmar_retroceso_km: e.target.checked }))}
                />
                Confirmo corrección de kilometraje menor al actual ({carro.kilometraje.toLocaleString('es-EC')} km)
              </label>
              <Input
                label="Motivo de corrección"
                value={editForm.motivo_retroceso_km}
                onChange={(e) => setEditForm(f => ({ ...f, motivo_retroceso_km: e.target.value }))}
              />
            </div>
          )}

          <div className="space-y-2">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300 block">
              Propietario (cliente asociado) *
            </label>
            <div>
              <div className="search-d w-full">
                <Search size={14} aria-hidden="true" />
                <input
                  type="text"
                  className="gm-input-d w-full text-xs !pr-11"
                  placeholder="Filtrar cliente por nombre, cédula, teléfono o correo..."
                  value={ownerQuery}
                  onChange={e => setOwnerQuery(e.target.value)}
                />
                {ownerQuery && (
                  <button
                    type="button"
                    onClick={() => setOwnerQuery('')}
                    aria-label="Limpiar filtro de cliente"
                    className="!right-0 min-h-[44px] min-w-[44px] flex items-center justify-center"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
              <SearchMinHint query={ownerQuery} />
            </div>
            <select
              className="gm-input-d w-full"
              value={editForm.id_usuario}
              onChange={(e) => { setEditForm(f => ({ ...f, id_usuario: Number(e.target.value) })); setEditErrors(p => ({ ...p, id_usuario: '' })); }}
            >
              <option value={0}>Seleccionar propietario</option>
              {[...usuarios]
                .filter(u => {
                  if (!esPropietarioElegible(u, isAdmin, me?.id_usuario)) return false;
                  if (u.activo === false && u.id_usuario !== carro.id_usuario && u.id_usuario !== editForm.id_usuario) return false;
                  if (!hasMinSearch(ownerQuery)) return true;
                  return (
                    u.id_usuario === carro.id_usuario ||
                    u.id_usuario === editForm.id_usuario ||
                    matchesSearch(ownerQuery, [u.nombre_completo, u.correo, u.nombre_usuario, u.cedula, u.telefono])
                  );
                })
                .sort((a, b) => (a.nombre_completo ?? '').localeCompare(b.nombre_completo ?? ''))
                .map(u => (
                  <option key={u.id_usuario} value={u.id_usuario}>
                    {u.nombre_completo}{u.cedula ? ` · C.I. ${u.cedula}` : ''} — {u.correo}
                  </option>
                ))}
            </select>
            {editErrors.id_usuario && <p className="text-xs text-gm-red mt-1">{editErrors.id_usuario}</p>}
          </div>
        </form>
      </Modal>
    </div>
  );
}
