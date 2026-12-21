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
  Circle, ArrowUpDown, Droplets, Zap, Activity, Pencil, Save, type LucideIcon,
} from 'lucide-react';
import { carrosApi, diagnosticosApi, usuariosApi, registrosApi } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { usePolling } from '../../hooks/usePolling';
import { useToast } from '../../components/ui/Toast';
import { nivelDiagnostico, fmtMoney, fmtDate, toIsoStr, getErrorMsg, extractPhone } from '../../lib/utils';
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
import { useTheme } from '../../lib/theme';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { OrderStatusBadge } from '../../components/ui/WorkshopUI';

/* ── Constantes ── */
const TIPO_COLOR: Record<string, string> = {
  'Sedán': '#3B82F6', Hatchback: '#FF8C00', SUV: '#00E676', Pickup: '#F59E0B',
  'Coupé': '#FF3B47', Van: '#00C9FF', Otro: '#8A8A9E',
};
const getTipoColor = (t: string) => TIPO_COLOR[t] ?? '#8A8A9E';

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

/* ── Sub-componente: card de un diagnóstico ── */
function DiagCard({ d, usuarios }: { d: DiagnosticoCarro; usuarios: Usuario[] }) {
  const [open, setOpen] = useState(false);
  const [theme] = useTheme();
  const isDark = theme === 'dark';
  const mec  = usuarios.find(u => u.id_usuario === d.id_mecanico);
  const worst = (d.detalles ?? []).reduce((a, b) => Math.max(a, nivelDiagnostico(b.estado)), 1) as 1 | 2 | 3;
  const ec   = ESTADO_CFG[worst];

  return (
    <div style={{ border: `1px solid ${ec.border}`, borderRadius: 12, overflow: 'hidden', background: isDark ? '#0E0E14' : '#FFFFFF' }}>
      {/* Header colapsable */}
      <div
        style={{ padding: '13px 18px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 14 }}
        onClick={() => setOpen(o => !o)}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{
              fontSize: 10.5, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase',
              color: ec.color, background: ec.bg, border: `1px solid ${ec.border}`, borderRadius: 99, padding: '2px 9px',
            }}>
              {ec.label}
            </span>
            <span style={{ fontSize: 11, color: isDark ? 'rgba(255,255,255,0.35)' : 'rgba(21,21,27,0.42)', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Clock size={10} />
              {d.fecha
                ? new Date(d.fecha).toLocaleDateString('es-EC', { day: '2-digit', month: 'short', year: 'numeric' })
                : '—'
              }
            </span>
            <span style={{ fontSize: 11, color: isDark ? 'rgba(255,255,255,0.35)' : 'rgba(21,21,27,0.42)', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Gauge size={10} /> {d.kilometraje_ingreso?.toLocaleString() ?? '—'} km
            </span>
          </div>
          {d.observaciones_generales && (
            <p style={{ fontSize: 12, color: isDark ? 'rgba(255,255,255,0.45)' : 'rgba(21,21,27,0.6)', margin: '5px 0 0', lineHeight: 1.55 }}>
              {d.observaciones_generales}
            </p>
          )}
          <p style={{ fontSize: 10.5, color: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(21,21,27,0.42)', margin: '4px 0 0', display: 'flex', alignItems: 'center', gap: 4 }}>
            <User size={9} /> {mec?.nombre_completo ?? `Mecánico #${d.id_mecanico}`}
          </p>
        </div>
        {open ? <ChevronUp size={13} color={isDark ? 'rgba(255,255,255,0.3)' : 'rgba(21,21,27,0.42)'} /> : <ChevronDown size={13} color={isDark ? 'rgba(255,255,255,0.3)' : 'rgba(21,21,27,0.42)'} />}
      </div>

      {/* Detalles expandidos */}
      {open && (d.detalles ?? []).length > 0 && (
        <div className="gm-respgrid" style={{ borderTop: `1px solid ${isDark ? 'rgba(255,255,255,0.05)' : '#E4E7EC'}`, padding: '12px 18px 16px', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))', gap: 8 }}>
          {(d.detalles ?? []).map(det => {
            const pc   = ESTADO_CFG[nivelDiagnostico(det.estado)];
            const Icon = PARTES_ICON[det.parte] ?? Cog;
            const lbl  = PARTES_LABEL[det.parte] ?? det.parte;
            return (
              <div key={det.parte} style={{ background: pc.bg, border: `1px solid ${pc.border}`, borderRadius: 9, padding: '9px 12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 4 }}>
                  <Icon size={13} color={isDark ? 'rgba(255,255,255,0.4)' : 'rgba(21,21,27,0.6)'} />
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: isDark ? '#EBEBEB' : '#15151B' }}>{lbl}</span>
                  {nivelDiagnostico(det.estado) === 1
                    ? <CheckCircle  size={11} color="#10B981" style={{ marginLeft: 'auto' }} />
                    : nivelDiagnostico(det.estado) === 2
                      ? <AlertTriangle size={11} color="#F59E0B" style={{ marginLeft: 'auto' }} />
                      : <XCircle      size={11} color="#E11428" style={{ marginLeft: 'auto' }} />
                  }
                </div>
                <span style={{ fontSize: 10, fontWeight: 700, color: pc.color }}>{pc.label}</span>
                {det.observacion && (
                  <p style={{ fontSize: 10.5, color: isDark ? 'rgba(255,255,255,0.4)' : 'rgba(21,21,27,0.6)', margin: '5px 0 0', lineHeight: 1.4 }}>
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
  const [theme]                    = useTheme();
  const isDark                     = theme === 'dark';
  const { isAdmin, isMecanico, isCliente, user: me } = useAuth();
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
  const [editForm, setEditForm] = useState({
    placa: '',
    anio: new Date().getFullYear(),
    marca: '',
    modelo: '',
    nombre_vehiculo: '',
    tipo_vehiculo: 'Sedán',
    kilometraje: 0,
    color: '',
    vin: '',
    id_usuario: 0,
    confirmar_retroceso_km: false,
    motivo_retroceso_km: '',
  });

  const openEditCarro = () => {
    if (!carro) return;
    setEditForm({
      placa: carro.placa ?? '',
      anio: carro.anio ?? new Date().getFullYear(),
      marca: carro.marca ?? '',
      modelo: carro.modelo ?? '',
      nombre_vehiculo: carro.nombre_vehiculo ?? '',
      tipo_vehiculo: carro.tipo_vehiculo ?? 'Sedán',
      kilometraje: carro.kilometraje ?? 0,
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
    if (!Number.isInteger(Number(editForm.anio)) || Number(editForm.anio) < 1950 || Number(editForm.anio) > maxAnio) {
      errs.anio = `El año debe estar entre 1950 y ${maxAnio}`;
    }
    if (editForm.marca.trim().length < 2) errs.marca = 'La marca debe tener al menos 2 caracteres';
    if (!editForm.modelo.trim()) errs.modelo = 'El modelo es obligatorio';
    if (!editForm.tipo_vehiculo) errs.tipo_vehiculo = 'Selecciona el tipo de vehículo';
    if (Number(editForm.kilometraje) < 0 || !Number.isFinite(Number(editForm.kilometraje))) {
      errs.kilometraje = 'El kilometraje no puede ser negativo';
    } else if (Number(editForm.kilometraje) < (carro.kilometraje ?? 0) && !editForm.confirmar_retroceso_km) {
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
        anio: Number(editForm.anio),
        marca: editForm.marca.trim(),
        modelo: editForm.modelo.trim(),
        nombre_vehiculo: editForm.nombre_vehiculo.trim() || undefined,
        tipo_vehiculo: editForm.tipo_vehiculo,
        kilometraje: Number(editForm.kilometraje),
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
    const carroId = parseInt(id);

    Promise.allSettled([
      carrosApi.get(carroId),
      usuariosApi.list(),
    ]).then(([m, u]) => {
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
        setOwner(usrs.find(usr => usr.id_usuario === carroData.id_usuario) ?? null);
      }
      setLoading(false);
    });

    diagnosticosApi.byCarro(carroId)
      .then(({ data }) => setHistorial((data as DiagnosticoCarro[]).sort((a, b) => {
        return new Date(b.fecha ?? 0).getTime() - new Date(a.fecha ?? 0).getTime();
      })))
      .catch(() => setHistorial([]))
      .finally(() => setLoadDx(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  /* Historial de servicios (órdenes) de este carro — por placa */
  const cargarServicios = useCallback(async () => {
    if (!carro?.placa) return;
    try {
      const { data } = await registrosApi.list();
      setServicios((data as RegistroDetalle[])
        .filter(r => r.placa === carro.placa)
        .sort((a, b) => toIsoStr(b.fecha).localeCompare(toIsoStr(a.fecha))));
    } catch { /* silencioso */ }
  }, [carro?.placa]);

  useEffect(() => { cargarServicios(); }, [cargarServicios]);

  /* Refresco en tiempo real del historial de servicios */
  usePolling(cargarServicios, { intervalMs: 30_000 });

  /* ── Loading ── */
  if (loading) {
    return (
      <div style={{ maxWidth: 800, margin: '0 auto', padding: '40px 0', display: 'flex', justifyContent: 'center' }}>
        <div style={{ width: 32, height: 32, borderRadius: '50%', border: '3px solid rgba(59,130,246,0.2)', borderTopColor: '#3B82F6', animation: 'spin .8s linear infinite' }} />
        <style>{`@keyframes spin { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }`}</style>
      </div>
    );
  }

  /* ── Error ── */
  if (error || !carro) {
    return (
      <div style={{ maxWidth: 800, margin: '0 auto', textAlign: 'center', padding: '60px 20px' }}>
        <p style={{ color: isDark ? 'rgba(255,255,255,0.4)' : 'rgba(21,21,27,0.6)', fontSize: 15 }}>{error || 'Vehículo no encontrado'}</p>
        <button
          type="button"
          onClick={handleBack}
          className="hidden md:inline-block"
          style={{ marginTop: 18, fontSize: 13, color: '#3B82F6', background: 'none', border: 'none', cursor: 'pointer' }}
        >
          Volver a {prevTitle}
        </button>
      </div>
    );
  }

  const tc       = getTipoColor(carro.tipo_vehiculo);
  const anioActual = new Date().getFullYear();
  const antiguedad = anioActual - carro.anio;

  const s: React.CSSProperties = {
    background: isDark ? '#111117' : '#FFFFFF', border: `1px solid ${isDark ? 'rgba(255,255,255,0.07)' : '#E4E7EC'}`, borderRadius: 16, padding: '20px 24px',
  };
  // Color helpers para modo claro/oscuro en las tarjetas (fuera del hero)
  const ct  = isDark ? '#EBEBEB' : '#15151B';           // texto principal
  const cs  = isDark ? 'rgba(255,255,255,0.45)' : 'rgba(21,21,27,0.72)'; // texto secundario
  const cm  = isDark ? 'rgba(255,255,255,0.32)' : 'rgba(21,21,27,0.58)'; // texto muted
  const cbg = isDark ? 'rgba(255,255,255,0.03)' : '#F8FAFC';             // fondo tarjeta mini
  const cbd = isDark ? 'rgba(255,255,255,0.06)' : '#E4E7EC';             // borde tarjeta mini

  return (
    <div style={{ maxWidth: 800, margin: '0 auto' }}>
      <style>{`@keyframes spin { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }`}</style>

      {/* ── Back ── */}
      <button
        type="button"
        onClick={handleBack}
        className="hidden md:inline-flex items-center gap-[7px] mb-[22px] p-0 bg-transparent border-0 cursor-pointer text-[12.5px] font-bold"
        style={{ color: isDark ? 'rgba(255,255,255,0.4)' : 'rgba(21,21,27,0.6)' }}
        onMouseEnter={e => (e.currentTarget.style.color = isDark ? '#EBEBEB' : '#15151B')}
        onMouseLeave={e => (e.currentTarget.style.color = isDark ? 'rgba(255,255,255,0.4)' : 'rgba(21,21,27,0.6)')}
      >
        <ArrowLeft size={14} /> Volver a {prevTitle}
      </button>

      {/* ── Hero: foto + info principal ── */}
      <div style={{ ...s, marginBottom: 16, padding: 0, overflow: 'hidden' }}>
        {/* Foto o placeholder */}
        {imagenCarro(carro) ? (
          <div style={{ width: '100%', height: 200, overflow: 'hidden', position: 'relative' }}>
            <img
              src={imagenCarro(carro)!}
              alt={`${carro.marca} ${carro.modelo}`}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
            <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(to bottom, transparent 50%, ${isDark ? '#111117' : '#FFFFFF'} 100%)` }} />
          </div>
        ) : (
          <div style={{ width: '100%', height: 120, background: `linear-gradient(135deg, ${tc}18, ${tc}08)`, borderBottom: `1px solid ${tc}20`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Car size={48} color={`${tc}40`} />
          </div>
        )}

        {/* Info */}
        <div style={{ padding: '18px 24px 22px' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              {/* Tipo badge */}
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 10.5, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: tc, background: `${tc}15`, border: `1px solid ${tc}30`, borderRadius: 99, padding: '3px 10px', marginBottom: 10 }}>
                <span style={{ width: 5, height: 5, borderRadius: '50%', background: tc, flexShrink: 0 }} />
                {carro.tipo_vehiculo}
              </div>

              {/* Placa + nombre */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
                <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.12em', color: cs, background: cbg, border: `1px solid ${cbd}`, borderRadius: 6, padding: '2px 8px' }}>
                  {carro.placa}
                </span>
              </div>
              <h1 style={{ color: ct, fontWeight: 800, fontSize: 24, margin: '0 0 2px', letterSpacing: '-0.03em' }}>
                {carro.marca} <span style={{ color: cm }}>{carro.modelo}</span>
              </h1>
              {carro.nombre_vehiculo && (
                <p style={{ color: cs, fontSize: 13, margin: 0 }}>
                  "{carro.nombre_vehiculo}"
                </p>
              )}
            </div>

            {/* Acciones */}
            {canManage && (
              <div style={{ display: 'flex', gap: 8, flexShrink: 0, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={openEditCarro}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: ct, background: cbg, border: `1px solid ${cbd}`, borderRadius: 9, padding: '8px 14px', cursor: 'pointer' }}
                >
                  <Pencil size={13} /> Editar vehículo / propietario
                </button>
                <Link
                  to={`/diagnostico?carro_id=${carro.id_vehiculo}`}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: '#fff', background: '#3B82F6', border: 'none', borderRadius: 9, padding: '8px 16px', textDecoration: 'none', cursor: 'pointer' }}
                >
                  <Plus size={13} /> Diagnóstico
                </Link>
              </div>
            )}
          </div>

          {/* Stats */}
          <div style={{ display: 'flex', gap: 0, marginTop: 18, background: cbg, border: `1px solid ${cbd}`, borderRadius: 10, overflow: 'hidden' }}>
            {[
              { icon: <Zap size={13} />,      val: carro.kilometraje.toLocaleString('es-EC'), lbl: 'Kilómetros' },
              { icon: <Calendar size={13} />, val: carro.anio, lbl: antiguedad === 0 ? 'Nuevo' : `${antiguedad} años` },
            ].map((st, i) => (
              <div key={i} style={{ flex: 1, padding: '14px 0', textAlign: 'center', borderRight: i < 1 ? `1px solid ${cbd}` : 'none' }}>
                <div style={{ display: 'flex', justifyContent: 'center', color: cm, marginBottom: 4 }}>{st.icon}</div>
                <p style={{ color: ct, fontWeight: 800, fontSize: 16, margin: 0, letterSpacing: '-0.02em' }}>{st.val}</p>
                <p style={{ color: cm, fontSize: 11, margin: '2px 0 0' }}>{st.lbl}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Propietario y contacto rápido ── */}
      <div style={{ ...s, marginBottom: 16 }}>
        <p style={{ color: cm, fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', margin: '0 0 12px' }}>
          Propietario y contacto
        </p>
        {(() => {
          const telOwner = owner?.telefono || extractPhone(owner?.descripcion);
          return (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div style={{ width: 40, height: 40, borderRadius: 10, background: cbg, border: `1px solid ${cbd}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <User size={18} color={cs} />
                </div>
                <div className="min-w-0">
                  <p style={{ color: ct, fontWeight: 700, fontSize: 14, margin: 0 }}>
                    {owner?.nombre_completo ?? 'Sin propietario asignado'}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 mt-1 text-xs" style={{ color: cs }}>
                    {owner?.correo && (
                      <a href={`mailto:${owner.correo}`} className="inline-flex items-center gap-1 hover:underline">
                        <Mail size={12} /> {owner.correo}
                      </a>
                    )}
                    {telOwner && (
                      <a href={`tel:${telOwner}`} className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400 hover:underline">
                        <Phone size={12} /> {telOwner}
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
      <div style={{ ...s, marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <div style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(200,30,43,0.10)', border: '1px solid rgba(200,30,43,0.22)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Activity size={17} color="#C81E2B" />
          </div>
          <div>
            <p style={{ color: ct, fontWeight: 700, fontSize: 15, margin: 0 }}>Cambio de aceite de motor</p>
            <p style={{ color: cs, fontSize: 11, margin: '2px 0 0' }}>
              Calculado con {carro.kilometraje.toLocaleString('es-EC')} km actuales
            </p>
          </div>
        </div>
        <EstadoCarroLive
          carro={carro}
          onUpdated={() => {
            carrosApi.get(carro.id_vehiculo).then(({ data }) => setCarro(data as Carro)).catch(() => {});
          }}
        />
      </div>

      {/* ── Estadísticas + historial de servicios ── */}
      <div style={{ ...s, marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <div style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Activity size={17} color="#10B981" />
          </div>
          <div>
            <p style={{ color: ct, fontWeight: 700, fontSize: 15, margin: 0 }}>Historial de servicios</p>
            <p style={{ color: cs, fontSize: 11, margin: '2px 0 0' }}>
              {servicios.length} servicio{servicios.length !== 1 ? 's' : ''} · en tiempo real
            </p>
          </div>
        </div>

        {/* Mini-estadísticas */}
        {(() => {
          const total    = servicios.reduce((acc, r) => acc + (r.costo_total ?? 0), 0);
          const completos= servicios.filter(r => r.estado >= 2).length;
          const ultimo   = servicios[0];
          const stat = (label: string, val: string, color: string) => (
            <div style={{ flex: 1, minWidth: 96, background: cbg, border: `1px solid ${cbd}`, borderRadius: 12, padding: '12px 14px' }}>
              <p style={{ margin: 0, fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: cs, fontWeight: 700 }}>{label}</p>
              <p style={{ margin: '5px 0 0', fontSize: 19, fontWeight: 900, color }}>{val}</p>
            </div>
          );
          return (
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
              {stat('Servicios', String(servicios.length), ct)}
              {stat('Completados', String(completos), '#10B981')}
              {stat('Invertido', fmtMoney(total), '#E11428')}
              {stat('Último', ultimo ? fmtDate(ultimo.fecha) : '—', '#3B82F6')}
            </div>
          );
        })()}

        {/* Línea de tiempo */}
        {servicios.length === 0 ? (
          <p style={{ color: cs, fontSize: 13, textAlign: 'center', padding: '20px 0' }}>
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
                  <OrderStatusBadge estado={r.estado} />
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
      <div style={s}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(59,130,246,0.12)', border: '1px solid rgba(59,130,246,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <ClipboardList size={17} color="#3B82F6" />
            </div>
            <div>
              <p style={{ color: ct, fontWeight: 700, fontSize: 15, margin: 0 }}>
                Historial de diagnósticos
              </p>
              <p style={{ color: cs, fontSize: 11, margin: '2px 0 0' }}>
                {loadDx ? '…' : `${historial.length} registro${historial.length !== 1 ? 's' : ''}`}
              </p>
            </div>
          </div>
          {canManage && (
            <Link
              to={`/diagnostico?carro_id=${carro.id_vehiculo}`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 700, color: 'rgba(59,130,246,0.8)', background: 'rgba(59,130,246,0.1)', border: '1px solid rgba(59,130,246,0.25)', borderRadius: 8, padding: '6px 14px', textDecoration: 'none' }}
              onMouseEnter={e => (e.currentTarget.style.background = 'rgba(59,130,246,0.18)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'rgba(59,130,246,0.10)')}
            >
              <Plus size={11} /> Nuevo
            </Link>
          )}
        </div>

        {loadDx ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '32px 0' }}>
            <div style={{ width: 26, height: 26, borderRadius: '50%', border: '3px solid rgba(59,130,246,0.2)', borderTopColor: '#3B82F6', animation: 'spin .8s linear infinite' }} />
          </div>
        ) : historial.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '36px 20px' }}>
            <ClipboardList size={32} color={cs} style={{ marginBottom: 12 }} />
            <p style={{ color: cs, fontSize: 14, fontWeight: 600, margin: '0 0 6px' }}>
              Sin diagnósticos registrados
            </p>
            <p style={{ color: cm, fontSize: 12, margin: '0 0 18px' }}>
              {canManage
                ? 'Crea el primer diagnóstico para este vehículo.'
                : 'El taller aún no ha registrado un diagnóstico para tu vehículo.'
              }
            </p>
            {canManage && (
              <Link
                to={`/diagnostico?carro_id=${carro.id_vehiculo}`}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700, color: '#fff', background: '#3B82F6', borderRadius: 9, padding: '9px 20px', textDecoration: 'none' }}
              >
                <Plus size={13} /> Crear diagnóstico
              </Link>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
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
        title="Editar vehículo y propietario"
        size="lg"
      >
        <form onSubmit={handleSaveCarro} noValidate className="space-y-4">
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
              value={String(editForm.anio)}
              onChange={(e) => { setEditForm(f => ({ ...f, anio: Number(e.target.value) })); setEditErrors(p => ({ ...p, anio: '' })); }}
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
              <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">Tipo *</label>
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
              value={String(editForm.kilometraje)}
              onChange={(e) => { setEditForm(f => ({ ...f, kilometraje: Number(e.target.value) })); setEditErrors(p => ({ ...p, kilometraje: '' })); }}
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

          {Number(editForm.kilometraje) < (carro.kilometraje ?? 0) && (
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

          <div>
            <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">
              Propietario (cliente asociado) *
            </label>
            <select
              className="gm-input-d w-full"
              value={editForm.id_usuario}
              onChange={(e) => { setEditForm(f => ({ ...f, id_usuario: Number(e.target.value) })); setEditErrors(p => ({ ...p, id_usuario: '' })); }}
            >
              <option value={0}>Seleccionar propietario</option>
              {usuarios
                .filter(u => u.activo !== false || u.id_usuario === carro.id_usuario)
                .map(u => (
                  <option key={u.id_usuario} value={u.id_usuario}>
                    {u.nombre_completo}{u.cedula ? ` · C.I. ${u.cedula}` : ''} — {u.correo}
                  </option>
                ))}
            </select>
            {editErrors.id_usuario && <p className="text-xs text-gm-red mt-1">{editErrors.id_usuario}</p>}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEditOpen(false)} disabled={editSaving}>
              Cancelar
            </Button>
            <Button type="submit" loading={editSaving} icon={<Save size={14} />}>
              Guardar cambios
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
