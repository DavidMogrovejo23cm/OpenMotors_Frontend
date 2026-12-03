import { isAxiosError } from 'axios';
import type { LucideIcon } from 'lucide-react';
import { VEHICLE_TYPES } from '../../lib/constants';
/* ─────────────────────────────────────────────
   OpenMotors — Gestión de Clientes
   Historial de servicios, vehículos y compras
   ───────────────────────────────────────────── */

import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { Search, Users, Phone, MapPin, Mail, Lock, Unlock, ChevronRight, Wrench, Shield, ArrowLeft, CreditCard, TrendingUp, Calendar, Car, Activity, CheckCircle, Clock, Package, ChevronDown, ChevronUp, Gauge, Send, CircleAlert, Edit3, UserPlus, Eye, EyeOff } from 'lucide-react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { safeFromTo } from '../../hooks/useGsap';
import {
  usuariosApi, registrosApi, carrosApi,
  facturasApi, detallesFacturaApi, authApi, ofertaApi,
} from '../../lib/api';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../contexts/AuthContext';
import { fmtDate, fmtMoney, ESTADO_REGISTRO, extractPhone, extractCedula, initials, toIsoStr, getErrorMsg } from '../../lib/utils';
import {
  evaluarContrasenaFuerte,
  filtrarCelularEc,
  filtrarSoloDigitos,
  filtrarSoloLetras,
  generarUsuarioDesdeNombre,
  validarCedulaRuc,
  validarCelular,
  validarCiudad,
  validarCorreo,
  validarNombreYApellido,
  validarUsuario,
} from '../../lib/validaciones';
import PasswordStrengthMeter from '../../components/ui/PasswordStrengthMeter';
import { imagenCarro } from '../../lib/fotos';
import { cleanDescripcion, detalleKind } from '../../lib/detalles';
import type { Usuario, Carro, Factura, DetalleFactura } from '../../types';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import Input from '../../components/ui/Input';

/* ═══ PUNTOS (misma lógica que PuntosPage) ═══ */
/* ═══ TIPOS ═══════════════════════════════════ */
interface Reg {
  id: number;
  nombre_cliente: string;
  placa: string;
  tipo_servicio: string;
  costo_total: number;
  estado: number;
  fecha: string;
  descripcion: string;
  kilometraje?: number | null;
  detalles?: DetalleFactura[];
}

type BV = 'warning' | 'info' | 'success' | 'purple' | 'teal' | 'default';
const VARIANT_MAP: Record<number, BV> = { 0: 'warning', 1: 'info', 2: 'success', 3: 'purple', 4: 'teal' };
type DetailTab = 'servicios' | 'carros' | 'compras';

/* ═══ HELPERS ═════════════════════════════════ */
function normalizeReg(r: Record<string, unknown>): Reg {
  return {
    id: Number(r.id_registro ?? r.idRegistro ?? 0),
    nombre_cliente: String(r.nombre_cliente ?? r.nombreCliente ?? ''),
    placa: String(r.placa ?? r.placaCarro ?? ''),
    tipo_servicio: String(r.tipo_servicio ?? r.tipoMantenimiento ?? ''),
    costo_total: Number(r.costo_total ?? r.costoTotal ?? 0),
    estado: Number(r.estado ?? 0),
    fecha: String(r.fecha ?? ''),
    descripcion: String(r.descripcion ?? ''),
    kilometraje: r.kilometraje != null ? Number(r.kilometraje) : null,
    detalles: Array.isArray(r.detalles) ? r.detalles as DetalleFactura[] : [],
  };
}

function getRolName(roles: unknown[] | null | undefined): string {
  if (!roles || roles.length === 0) return '';
  const r = roles[0];
  const raw = typeof r === 'string'
    ? r
    : ((r as { nombre?: string; rol?: { nombre?: string } }).rol?.nombre
      ?? (r as { nombre?: string }).nombre ?? '');
  return raw.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/* ═══ COMPONENTES PEQUEÑOS ════════════════════ */
function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  const palette: [string, string][] = [
    ['#3B82F6', '#1D4ED8'], ['#8B5CF6', '#6D28D9'], ['#10B981', '#047857'],
    ['#F59E0B', '#B45309'], ['#E11428', '#9E0E1B'], ['#06B6D4', '#0E7490'],
  ];
  const [bg, bd] = palette[name.charCodeAt(0) % palette.length];
  const sz = { sm: 'w-9 h-9 text-xs', md: 'w-11 h-11 text-sm', lg: 'w-14 h-14 text-base', xl: 'w-16 h-16 text-lg' }[size];
  return (
    <div className={`${sz} rounded-2xl flex items-center justify-center font-black shrink-0 select-none`}
      style={{ background: `${bg}30`, border: `2px solid ${bd}60`, color: bg }}>
      {initials(name)}
    </div>
  );
}

function StatChip({ icon: Icon, label, value, color = '#3B82F6' }: {
  icon: LucideIcon; label: string; value: string | number; color?: string;
}) {
  return (
    <div className="flex items-center gap-3 p-3 rounded-xl" style={{ background: `${color}12`, border: `1px solid ${color}28` }}>
      <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
        style={{ background: `${color}20` }}>
        <Icon size={15} style={{ color }} />
      </div>
      <div>
        <p className="text-lg font-black leading-none" style={{ color }}>{value}</p>
        <p className="text-[10px] dark:text-white/30 text-slate-900/30 uppercase tracking-wider font-semibold mt-0.5">{label}</p>
      </div>
    </div>
  );
}

/* ═══ HISTORIAL PANEL — 360° ══════════════════ */
function HistoryPanel({ client, regs, carros, facturas, unlocked, canEdit, onBack, onUnlock, onEdit }: {
  client: Usuario;
  regs: Reg[];
  carros: Carro[];
  facturas: Factura[];
  unlocked: boolean;
  canEdit: boolean;
  onBack: () => void;
  onUnlock: (e: React.MouseEvent) => void;
  onEdit: () => void;
}) {
  const [tab, setTab] = useState<DetailTab>('servicios');
  const [expandedFac, setExpandedFac] = useState<number | null>(null);
  const [facDetalles, setFacDetalles] = useState<Record<number, DetalleFactura[]>>({});
  const [loadingFac, setLoadingFac] = useState<number | null>(null);

  const phone = unlocked ? (client.telefono ?? extractPhone(client.descripcion)) : null;
  const cedula = unlocked ? (client.cedula ?? extractCedula(client.descripcion)) : null;
  const total = regs.reduce((s, r) => s + r.costo_total, 0);
  const done = regs.filter(r => r.estado >= 2).length;
  const pending = regs.filter(r => r.estado < 2).length;

  /* ── Compras: toggle expand ── */
  const toggleFac = async (facId: number) => {
    if (expandedFac === facId) { setExpandedFac(null); return; }
    setExpandedFac(facId);
    if (!facDetalles[facId]) {
      setLoadingFac(facId);
      try {
        const res = await detallesFacturaApi.byFactura(facId);
        setFacDetalles(prev => ({ ...prev, [facId]: res.data as DetalleFactura[] }));
      } catch { /* silent */ }
      finally { setLoadingFac(null); }
    }
  };

  const TABS: { id: DetailTab; label: string; icon: LucideIcon; count?: number }[] = [
    { id: 'servicios', label: 'Servicios', icon: Wrench, count: regs.length },
    { id: 'carros', label: 'Vehículos', icon: Car, count: carros.length },
    { id: 'compras', label: 'Compras', icon: Package, count: facturas.length },
  ];

  return (
    <div className="space-y-6">
      {/* Volver */}
      <button onClick={onBack}
        className="flex items-center gap-2 text-[13px] dark:text-white/35 text-slate-900/35 hover:dark:text-white/80 text-slate-900/80 font-semibold transition-colors group">
        <ArrowLeft size={14} className="group-hover:-translate-x-0.5 transition-transform" />
        Volver a clientes
      </button>

      {/* Tarjeta de perfil */}
      <div className="gm-card-d rounded-2xl overflow-hidden">
        <div className="h-[3px] bg-gradient-to-r from-gm-red via-gm-red/50 to-transparent" />
        <div className="p-6">
          <div className="flex items-start gap-4 flex-wrap">
            <Avatar name={client.nombre_completo} size="xl" />
            <div className="flex-1 min-w-0">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-xl font-black dark:text-white/95 text-slate-900/95 leading-tight">{client.nombre_completo}</h2>
                  <p className="text-sm dark:text-white/30 text-slate-900/30 mt-0.5">@{client.nombre_usuario}</p>
                </div>
                <div className="flex items-center gap-2">
                  {canEdit && (
                    <Button variant="secondary" size="sm" onClick={onEdit} icon={<Edit3 size={13} />}>
                      Editar cliente
                    </Button>
                  )}
                  <Badge variant={client.activo === false ? 'danger' : 'success'}>
                    {client.activo === false ? 'Cuenta suspendida' : 'Cliente activo'}
                  </Badge>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5">
                <span className="flex items-center gap-1.5 text-[12px] dark:text-white/40 text-slate-900/40">
                  <Mail size={11} className="dark:text-white/20 text-slate-900/20" />{client.correo}
                </span>
                {client.ciudad && (
                  <span className="flex items-center gap-1.5 text-[12px] dark:text-white/40 text-slate-900/40">
                    <MapPin size={11} className="dark:text-white/20 text-slate-900/20" />{client.ciudad}, {client.pais}
                  </span>
                )}
              </div>

              {/* Datos privados con fondo */}
              <div className="mt-3">
                {unlocked ? (
                  <div className="flex flex-wrap gap-x-5 gap-y-1.5 px-3 py-2.5 rounded-xl"
                    style={{ background: 'rgba(16,185,129,0.06)', border: '1px solid rgba(16,185,129,0.18)' }}>
                    {cedula && (
                      <span className="flex items-center gap-1.5 text-[12px]">
                        <CreditCard size={11} className="text-gm-red" />
                        <span className="dark:text-white/40 text-slate-900/40">C.I.</span>
                        <span className="font-mono font-black dark:text-white/85 text-slate-900/85 tracking-widest">{cedula}</span>
                      </span>
                    )}
                    {(phone || client.telefono) && (
                      <span className="flex items-center gap-1.5 text-[12px]">
                        <Phone size={11} className="text-gm-red" />
                        <span className="font-mono font-black dark:text-white/85 text-slate-900/85 tracking-widest">{client.telefono || phone}</span>
                      </span>
                    )}
                    {client.direccion && (
                      <span className="flex items-center gap-1.5 text-[12px]">
                        <MapPin size={11} className="text-gm-red" />
                        <span className="dark:text-white/85 text-slate-900/85">{client.direccion}</span>
                      </span>
                    )}
                    {!cedula && !phone && !client.telefono && !client.direccion && (
                      <span className="text-[11px] dark:text-white/25 text-slate-900/25 italic">Sin datos de contacto registrados</span>
                    )}
                    <span className="flex items-center gap-1 text-[11px] text-emerald-400/70">
                      <Unlock size={10} /> Datos verificados
                    </span>
                  </div>
                ) : (
                  <button onClick={onUnlock}
                    className="flex items-center gap-2 px-3 py-2 rounded-xl text-[12px] font-semibold transition-all"
                    style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.10)', color: 'rgba(255,255,255,0.45)' }}
                    onMouseOver={e => { (e.currentTarget as HTMLButtonElement).style.background = 'rgba(225,20,40,0.08)'; (e.currentTarget as HTMLButtonElement).style.borderColor = 'rgba(225,20,40,0.25)'; (e.currentTarget as HTMLButtonElement).style.color = '#E11428'; }}
                    onMouseOut={e => { (e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,255,255,0.05)'; (e.currentTarget as HTMLButtonElement).style.borderColor = 'rgba(255,255,255,0.10)'; (e.currentTarget as HTMLButtonElement).style.color = 'rgba(255,255,255,0.45)'; }}>
                    <Shield size={12} />
                    Ver cédula, teléfono y dirección — requiere verificación
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-5 pt-5 border-t border-white/[0.05]">
            <StatChip icon={Wrench} label="Servicios" value={regs.length} color="#E11428" />
            <StatChip icon={CheckCircle} label="Completos" value={done} color="#10B981" />
            <StatChip icon={Clock} label="Pendientes" value={pending} color="#F59E0B" />
            <StatChip icon={TrendingUp} label="Gastado" value={fmtMoney(total)} color="#8B5CF6" />
          </div>
        </div>
      </div>

      {/* Tab bar */}
      <div className="flex gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
        {TABS.map(t => (
          <button key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-[12px] font-black whitespace-nowrap transition-all ${tab === t.id
              ? 'bg-gm-red text-white shadow-lg'
              : 'dark:text-white/40 text-slate-900/40 hover:dark:text-white/70 text-slate-900/70 border border-white/[0.07]'
              }`}
            style={tab !== t.id ? { background: 'rgba(255,255,255,0.03)' } : {}}>
            <t.icon size={12} />
            {t.label}
            {t.count !== undefined && (
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${tab === t.id ? 'bg-white/20 text-white' : 'bg-white/[0.08] text-white/35'
                }`}>{t.count}</span>
            )}
          </button>
        ))}
      </div>

      {/* ── Tab: SERVICIOS ── */}
      {tab === 'servicios' && (
        <div>
          <p className="text-[10px] tracking-[0.3em] uppercase dark:text-white/20 text-slate-900/20 font-black mb-3 flex items-center gap-2">
            <Activity size={10} className="text-gm-red" />
            Historial de servicios ({regs.length})
          </p>
          {regs.length === 0 ? (
            <div className="gm-card-d rounded-2xl py-16 text-center">
              <Wrench size={28} className="mx-auto dark:text-white/10 text-slate-900/10 mb-3" />
              <p className="dark:text-white/25 text-slate-900/25 text-sm">Sin registros de servicio aún</p>
            </div>
          ) : (
            <div className="space-y-2">
              {regs.map((r, i) => {
                const est = ESTADO_REGISTRO[r.estado] ?? ESTADO_REGISTRO[0];
                const v = VARIANT_MAP[r.estado] ?? 'default';
                return (
                  <div key={r.id || i}
                    className="gm-card-d rounded-2xl p-4 flex items-center gap-4 hover:border-white/[0.10] transition-all">
                    <div className="w-8 h-8 rounded-xl shrink-0 flex items-center justify-center text-[11px] font-black"
                      style={{ background: 'rgba(225,20,40,0.1)', color: '#E11428', border: '1px solid rgba(225,20,40,0.2)' }}>
                      {regs.length - i}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-[13px] font-bold dark:text-white/85 text-slate-900/85">{r.tipo_servicio || 'Servicio'}</p>
                        {r.placa && <span className="plate-tag py-0 text-[10px]">{r.placa}</span>}
                      </div>
                      <div className="flex items-center gap-3 mt-0.5 flex-wrap text-[11px] dark:text-white/30 text-slate-900/30">
                        <span className="flex items-center gap-1"><Calendar size={9} />{fmtDate(r.fecha)}</span>
                        {r.kilometraje ? <span className="flex items-center gap-1"><Car size={9} />{r.kilometraje.toLocaleString('es-EC')} km</span> : null}
                        {r.descripcion ? <span className="italic truncate max-w-[160px]">{r.descripcion}</span> : null}
                      </div>
                      {r.descripcion ? (
                        <p className="text-[11px] dark:text-white/35 text-slate-900/35 mt-1 leading-relaxed">{r.descripcion}</p>
                      ) : null}
                      {r.detalles && r.detalles.length > 0 && (
                        <div className="mt-2 space-y-1">
                          {r.detalles.map((d, idx) => {
                            const kind = detalleKind(d);
                            const color = kind === 'descuento' ? 'text-emerald-400' : kind === 'repuesto' ? 'text-amber-400' : 'text-blue-400';
                            return (
                              <div key={d.idDetalleFactura ?? d.id_detalle ?? idx} className="flex items-center gap-2 text-[11px] dark:text-white/45 text-slate-900/45">
                                <span className={`font-black uppercase ${color}`}>{kind === 'descuento' ? 'Cupón' : kind === 'repuesto' ? 'Rep.' : 'MO'}</span>
                                <span className="flex-1 min-w-0 truncate">{cleanDescripcion(d.descripcion) || 'Detalle'}</span>
                                <span className="tabular-nums dark:text-white/55 text-slate-900/55">{fmtMoney(Number(d.subtotal ?? 0))}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <Badge variant={v} dot>{est.label}</Badge>
                      <p className="text-sm font-bold dark:text-white/75 text-slate-900/75 tabular-nums">{fmtMoney(r.costo_total)}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── Tab: CARROS ── */}
      {tab === 'carros' && (
        <div>
          <p className="text-[10px] tracking-[0.3em] uppercase dark:text-white/20 text-slate-900/20 font-black mb-3 flex items-center gap-2">
            <Car size={10} className="text-gm-red" />
            Carros registrados ({carros.length})
          </p>
          {carros.length === 0 ? (
            <div className="gm-card-d rounded-2xl py-16 text-center">
              <Car size={28} className="mx-auto dark:text-white/10 text-slate-900/10 mb-3" />
              <p className="dark:text-white/25 text-slate-900/25 text-sm">Sin vehículos registrados</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {carros.map(m => (
                <div key={m.id_vehiculo} className="gm-card-d rounded-2xl overflow-hidden">
                  <div className="h-[2px] bg-gradient-to-r from-blue-500/50 to-transparent" />
                  <div className="p-4 flex gap-4">
                    {imagenCarro(m) ? (
                      <img src={imagenCarro(m)!} alt={m.placa}
                        className="w-20 h-16 rounded-xl object-cover shrink-0 border border-white/[0.08]" />
                    ) : (
                      <div className="w-20 h-16 rounded-xl shrink-0 flex items-center justify-center"
                        style={{ background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.15)' }}>
                        <Car size={22} style={{ color: '#3B82F6' }} />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <p className="text-[14px] font-black dark:text-white/90 text-slate-900/90">
                          {m.marca} {m.modelo}
                        </p>
                        <span className="plate-tag text-[10px] py-0">{m.placa}</span>
                      </div>
                      {m.nombre_vehiculo && (
                        <p className="text-[11px] dark:text-white/35 text-slate-900/35 italic mb-1">"{m.nombre_vehiculo}"</p>
                      )}
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] dark:text-white/35 text-slate-900/35">
                        <span className="flex items-center gap-1"><Calendar size={9} />{m.anio}</span>
                        <span className="flex items-center gap-1"><Gauge size={9} />{m.kilometraje.toLocaleString('es-EC')} km</span>
                        <span className="capitalize">{m.tipo_vehiculo}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Tab: COMPRAS ── */}
      {tab === 'compras' && (
        <div>
          <p className="text-[10px] tracking-[0.3em] uppercase dark:text-white/20 text-slate-900/20 font-black mb-3 flex items-center gap-2">
            <Package size={10} className="text-gm-red" />
            Compras en inventario ({facturas.length})
          </p>
          {facturas.length === 0 ? (
            <div className="gm-card-d rounded-2xl py-16 text-center">
              <Package size={28} className="mx-auto dark:text-white/10 text-slate-900/10 mb-3" />
              <p className="dark:text-white/25 text-slate-900/25 text-sm">Sin compras registradas</p>
              <p className="dark:text-white/15 text-slate-900/15 text-[11px] mt-1">Las ventas directas de inventario aparecen aquí</p>
            </div>
          ) : (
            <div className="space-y-2">
              {facturas
                .slice()
                .sort((a, b) => toIsoStr(b.fecha_emision).localeCompare(toIsoStr(a.fecha_emision)))
                .map((f, i) => {
                  const isExpanded = expandedFac === f.id_factura;
                  const detalles = facDetalles[f.id_factura];
                  const isLoading = loadingFac === f.id_factura;
                  return (
                    <div key={f.id_factura} className="gm-card-d rounded-2xl overflow-hidden">
                      <button
                        onClick={() => toggleFac(f.id_factura)}
                        className="w-full p-4 flex items-center gap-4 hover:bg-white/[0.02] transition-colors text-left">
                        <div className="w-8 h-8 rounded-xl shrink-0 flex items-center justify-center text-[11px] font-black"
                          style={{ background: 'rgba(139,92,246,0.12)', color: '#8B5CF6', border: '1px solid rgba(139,92,246,0.22)' }}>
                          {facturas.length - i}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-[13px] font-bold dark:text-white/85 text-slate-900/85">Nota de venta #{f.id_factura}</p>
                          <p className="text-[11px] dark:text-white/30 text-slate-900/30 flex items-center gap-1 mt-0.5">
                            <Calendar size={9} />{fmtDate(f.fecha_emision)}
                          </p>
                        </div>
                        <p className="text-sm font-black text-purple-400 tabular-nums shrink-0 mr-2">
                          {fmtMoney(f.costo_total)}
                        </p>
                        {isExpanded
                          ? <ChevronUp size={14} className="dark:text-white/30 text-slate-900/30 shrink-0" />
                          : <ChevronDown size={14} className="dark:text-white/30 text-slate-900/30 shrink-0" />
                        }
                      </button>

                      {isExpanded && (
                        <div className="border-t border-white/[0.05] px-4 pb-4 pt-3">
                          {isLoading ? (
                            <div className="space-y-2">
                              {[1, 2].map(k => (
                                <div key={k} className="skeleton-d h-8 rounded-lg" />
                              ))}
                            </div>
                          ) : detalles && detalles.length > 0 ? (
                            <div className="overflow-x-auto dark-scroll">
                              <table className="w-full text-[12px] min-w-[300px]">
                                <thead>
                                  <tr className="text-[10px] dark:text-white/25 text-slate-900/25 uppercase tracking-wider">
                                    <th className="text-left pb-2 font-black">Producto</th>
                                    <th className="text-center pb-2 font-black w-16">Cant.</th>
                                    <th className="text-right pb-2 font-black">Subtotal</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-white/[0.04]">
                                  {detalles.map(d => (
                                    <tr key={d.id_detalle}>
                                      <td className="py-1.5 dark:text-white/70 text-slate-900/70">
                                        {d.descripcion || `Producto #${d.id_producto}`}
                                      </td>
                                      <td className="py-1.5 text-center dark:text-white/40 text-slate-900/40">{d.cantidad}</td>
                                      <td className="py-1.5 text-right font-bold dark:text-white/75 text-slate-900/75 tabular-nums">
                                        {fmtMoney(d.subtotal)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                                <tfoot>
                                  <tr className="border-t border-white/[0.08]">
                                    <td colSpan={2} className="pt-2 text-[11px] dark:text-white/30 text-slate-900/30 font-black uppercase tracking-wider">Total</td>
                                    <td className="pt-2 text-right font-black text-purple-400 tabular-nums">{fmtMoney(f.costo_total)}</td>
                                  </tr>
                                </tfoot>
                              </table>
                            </div>
                          ) : (
                            <p className="text-[11px] dark:text-white/25 text-slate-900/25 italic">Sin detalles disponibles</p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

    </div>
  );
}

/* ═══ TARJETA CLIENTE ═════════════════════════ */
function ClienteCard({ client, regs, unlocked, onSelect, onUnlock }: {
  client: Usuario; regs: Reg[]; unlocked: boolean;
  onSelect: () => void; onUnlock: (e: React.MouseEvent) => void;
}) {
  const phone = unlocked ? (client.telefono ?? extractPhone(client.descripcion)) : null;
  const cedula = unlocked ? (client.cedula ?? extractCedula(client.descripcion)) : null;
  const total = regs.reduce((s, r) => s + r.costo_total, 0);
  const last = regs[0] ?? null;

  return (
    <div
      onClick={onSelect}
      className="gm-card-d rounded-2xl overflow-hidden flex flex-col cursor-pointer group"
      style={{ transition: 'border-color 200ms, box-shadow 200ms, transform 200ms' }}
    >
      <div className="h-[2px] bg-gradient-to-r from-gm-red/40 via-gm-red/20 to-transparent group-hover:from-gm-red/70 transition-all duration-300" />

      <div className="p-5 flex flex-col gap-4 flex-1">
        {/* Header */}
        <div className="flex items-start gap-3">
          <Avatar name={client.nombre_completo} />
          <div className="flex-1 min-w-0">
            <p className="text-[14px] font-black dark:text-white/90 text-slate-900/90 truncate">{client.nombre_completo}</p>
            <p className="text-[11px] dark:text-white/30 text-slate-900/30 mt-0.5">@{client.nombre_usuario}</p>
            <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
              <Badge variant="success">Cliente</Badge>
              {regs.length > 0 && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full font-bold bg-gm-red/10 border border-gm-red/20 text-gm-red">
                  {regs.length} visita{regs.length !== 1 ? 's' : ''}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Info pública */}
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[12px] dark:text-white/40 text-slate-900/40">
            <Mail size={11} className="dark:text-white/20 text-slate-900/20 shrink-0" />
            <span className="truncate">{client.correo}</span>
          </div>
          {client.ciudad && (
            <div className="flex items-center gap-2 text-[12px] dark:text-white/40 text-slate-900/40">
              <MapPin size={11} className="dark:text-white/20 text-slate-900/20 shrink-0" />
              <span>{client.ciudad}</span>
            </div>
          )}
        </div>

        {/* Datos privados */}
        <div className="border-t border-white/[0.04] pt-3">
          {unlocked ? (
            <div className="space-y-1">
              {cedula && (
                <div className="flex items-center gap-2 text-[12px]">
                  <CreditCard size={11} className="text-gm-red shrink-0" />
                  <span className="dark:text-white/35 text-slate-900/35">C.I.</span>
                  <span className="font-mono font-black dark:text-white/85 text-slate-900/85 tracking-widest">{cedula}</span>
                </div>
              )}
              {phone && (
                <div className="flex items-center gap-2 text-[12px]">
                  <Phone size={11} className="text-gm-red shrink-0" />
                  <span className="font-mono font-black dark:text-white/85 text-slate-900/85 tracking-widest">{phone}</span>
                </div>
              )}
              {!cedula && !phone && (
                <p className="text-[11px] dark:text-white/20 text-slate-900/20 italic">Sin datos privados registrados</p>
              )}
            </div>
          ) : (
            <button
              onClick={onUnlock}
              className="flex items-center gap-1.5 text-[11px] font-semibold py-0.5 transition-colors"
              style={{ color: 'rgba(255,255,255,0.30)' }}
              onMouseOver={e => (e.currentTarget as HTMLButtonElement).style.color = '#E11428'}
              onMouseOut={e => (e.currentTarget as HTMLButtonElement).style.color = 'rgba(255,255,255,0.30)'}>
              <Lock size={10} />
              Ver cédula y teléfono
            </button>
          )}
        </div>

        {/* Stats */}
        {regs.length > 0 && (
          <div className="grid grid-cols-2 gap-2 border-t border-white/[0.04] pt-3">
            <div className="text-center rounded-xl py-2 bg-white/[0.025] border border-white/[0.04]">
              <p className="text-[15px] font-black dark:text-white/75 text-slate-900/75">{regs.length}</p>
              <p className="text-[10px] dark:text-white/25 text-slate-900/25 uppercase tracking-wider">Visitas</p>
            </div>
            <div className="text-center rounded-xl py-2 bg-gm-red/[0.06] border border-gm-red/[0.12]">
              <p className="text-[15px] font-black text-gm-red">{fmtMoney(total)}</p>
              <p className="text-[10px] dark:text-white/25 text-slate-900/25 uppercase tracking-wider">Gastado</p>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between mt-auto pt-1">
          {last
            ? <p className="text-[11px] dark:text-white/22 text-slate-900/22 flex items-center gap-1"><Clock size={9} />Última: {fmtDate(last.fecha)}</p>
            : <p className="text-[11px] dark:text-white/20 text-slate-900/20 italic">Sin visitas aún</p>
          }
          <span className="flex items-center gap-1 text-[11px] text-gm-red/40 group-hover:text-gm-red font-bold transition-colors">
            Ver detalle <ChevronRight size={11} />
          </span>
        </div>
      </div>
    </div>
  );
}

/* ═══ SKELETON ════════════════════════════════ */
function SkeletonCard() {
  return (
    <div className="gm-card-d rounded-2xl p-5 space-y-4">
      <div className="flex gap-3">
        <div className="skeleton-d w-11 h-11 rounded-2xl shrink-0" />
        <div className="flex-1 space-y-1.5">
          <div className="skeleton-d h-3.5 w-36" />
          <div className="skeleton-d h-3 w-24" />
          <div className="skeleton-d h-5 w-16 rounded-full mt-1" />
        </div>
      </div>
      <div className="space-y-1.5">
        <div className="skeleton-d h-3 w-44" />
        <div className="skeleton-d h-3 w-28" />
      </div>
      <div className="skeleton-d h-px w-full" />
      <div className="skeleton-d h-3 w-32" />
      <div className="grid grid-cols-2 gap-2">
        <div className="skeleton-d h-12 rounded-xl" />
        <div className="skeleton-d h-12 rounded-xl" />
      </div>
    </div>
  );
}

/* ═══ PÁGINA PRINCIPAL ════════════════════════ */
export default function ClientesPage() {
  const toast = useToast();
  const { user: me, isAdmin } = useAuth();
  const canEditClients = isAdmin || !!me?.permisos?.includes('recepcion');

  const [clientes, setClientes] = useState<Usuario[]>([]);
  const [regs, setRegs] = useState<Reg[]>([]);
  const [carros, setCarros] = useState<Carro[]>([]);
  const [facturas, setFacturas] = useState<Factura[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Usuario | null>(null);
  const [pendingSelect, setPendingSelect] = useState<Usuario | null>(null);

  // Re-auth modal state for the entire page
  const navigate = useNavigate();
  const previousRoute = useOutletContext<string | undefined>();
  const verificationAttempt = useRef(0);
  useEffect(() => () => { verificationAttempt.current += 1; }, []);

  const [pageUnlocked, setPageUnlocked] = useState(false);
  const [reAuthOpen, setReAuthOpen] = useState(false);
  const [reAuthPwd, setReAuthPwd] = useState('');
  const [reAuthLoading, setReAuthLoading] = useState(false);
  const [verificationError, setVerificationError] = useState('');

  /* Edición y alta de cliente (RF-05 / RF-06) */
  const [editOpen, setEditOpen] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editForm, setEditForm] = useState({
    nombre_completo: '', nombre_usuario: '', cedula: '', telefono: '', correo: '', ciudad: '', direccion: '',
  });
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [createOpen, setCreateOpen] = useState(false);
  const [createSaving, setCreateSaving] = useState(false);
  const [createForm, setCreateForm] = useState({
    nombre_completo: '',
    nombre_usuario: '',
    correo: '',
    contrasena: '',
    confirmar_contrasena: '',
    cedula: '',
    telefono: '',
    ciudad: 'Cuenca',
    direccion: '',
  });
  const [createErrors, setCreateErrors] = useState<Record<string, string>>({});
  const [createUserManual, setCreateUserManual] = useState(false);
  const [showCreatePwd, setShowCreatePwd] = useState(false);

  useEffect(() => {
    if (!createOpen || createUserManual) return;
    const base = generarUsuarioDesdeNombre(createForm.nombre_completo);
    if (!base) {
      setCreateForm((f) => (f.nombre_usuario ? { ...f, nombre_usuario: '' } : f));
      return;
    }
    setCreateForm((f) => ({ ...f, nombre_usuario: base }));
    const timer = window.setTimeout(async () => {
      try {
        const { data } = await authApi.sugerirUsuario(createForm.nombre_completo);
        if (data?.nombre_usuario) {
          setCreateForm((f) => ({ ...f, nombre_usuario: data.nombre_usuario }));
          setCreateErrors((e) => ({ ...e, nombre_usuario: '' }));
        }
      } catch {
        /* mantener propuesta local */
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [createForm.nombre_completo, createOpen, createUserManual]);

  /* Ofertas / email masivo */
  const [ofertaOpen, setOfertaOpen] = useState(false);
  const [ofertaAsunto, setOfertaAsunto] = useState('');
  const [ofertaMensaje, setOfertaMensaje] = useState('');
  const [ofertaRoles, setOfertaRoles] = useState<number[]>([2]);
  const [ofertaLoading, setOfertaLoading] = useState(false);
  const [tipoFiltro, setTipoFiltro] = useState('');

  const correosFiltrados = (() => {
    if (!tipoFiltro) return null;
    const duenosIds = new Set(
      carros.filter(m => m.tipo_vehiculo === tipoFiltro).map(m => m.id_usuario)
    );
    return clientes
      .filter(c => duenosIds.has(c.id_usuario) && c.correo && !c.correo.endsWith('@openmotors.local'))
      .map(c => c.correo!);
  })();

  const enviarOferta = async () => {
    if (!ofertaAsunto.trim() || !ofertaMensaje.trim()) { toast.error('Completa asunto y mensaje'); return; }
    setOfertaLoading(true);
    try {
      let d: { enviados: number; total: number };
      if (correosFiltrados) {
        if (!correosFiltrados.length) { toast.error('No hay clientes con ese tipo de vehículo'); setOfertaLoading(false); return; }
        const r = await ofertaApi.enviarAEmails(ofertaAsunto.trim(), ofertaMensaje.trim(), correosFiltrados);
        d = r.data as typeof d;
      } else {
        const r = await ofertaApi.enviar(ofertaAsunto.trim(), ofertaMensaje.trim(), ofertaRoles);
        d = r.data as typeof d;
      }
      toast.success(`${d.enviados} de ${d.total} correos enviados correctamente`);
      setOfertaOpen(false);
      setOfertaAsunto('');
      setOfertaMensaje('');
      setOfertaRoles([2]);
      setTipoFiltro('');
    } catch {
      toast.error('Error al enviar la campaña');
    } finally { setOfertaLoading(false); }
  };

  const fetchData = useCallback(async () => {
    // Solo carga datos si la página está desbloqueada
    if (!pageUnlocked) return;
    setLoading(true);
    try {
      const [uRes, rRes, mRes, fRes] = await Promise.allSettled([
        usuariosApi.list(),
        registrosApi.list(),
        carrosApi.list(),
        facturasApi.list(),
      ]);
      if (uRes.status === 'fulfilled') {
        const all = uRes.value.data as Usuario[];
        /* TODOS son clientes por defecto, EXCEPTO admin/mecánico.
           Un usuario sin rol asignado (rol vacío) también es cliente. */
        setClientes(all.filter(u => {
          const rol = getRolName(u.roles as unknown[]);
          return rol !== 'ADMIN' && rol !== 'MECANICO';
        }));
      }
      if (rRes.status === 'fulfilled') {
        setRegs((rRes.value.data as Record<string, unknown>[]).map(normalizeReg));
      }
      if (mRes.status === 'fulfilled') setCarros(mRes.value.data as Carro[]);
      if (fRes.status === 'fulfilled') setFacturas(fRes.value.data as Factura[]);
    } catch { toast.error('Error cargando datos'); }
    finally { setLoading(false); }
  }, [pageUnlocked, toast]);

  useEffect(() => {
    if (pageUnlocked) {
      fetchData();
    }
  }, [fetchData, pageUnlocked]);

  // Al montar, pedimos la contraseña si no está desbloqueado
  useEffect(() => {
    if (!pageUnlocked) {
      setReAuthOpen(true);
    }
  }, [pageUnlocked]);

  /* GSAP entrada */
  useEffect(() => {
    if (loading || selected) return;
    safeFromTo('.cl-card',
      { y: 20, opacity: 0, scale: 0.97 },
      { y: 0, opacity: 1, scale: 1, stagger: 0.06, duration: 0.45, ease: 'power3.out', clearProps: 'transform' }
    );
  }, [loading, selected]);

  /* Helpers: datos del cliente */
  const regsOf = useCallback((nombre: string) =>
    regs.filter(r => r.nombre_cliente === nombre), [regs]);

  const carrosOf = useCallback((uid: number) =>
    carros.filter(m => m.id_usuario === uid), [carros]);


  const facturasOf = useCallback((uid: number) =>
    facturas.filter(f => f.id_usuario === uid), [facturas]);

  /* Búsqueda */
  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return clientes;
    return clientes.filter(c => {
      const cedula = c.cedula ?? extractCedula(c.descripcion) ?? '';
      const phone = c.telefono ?? extractPhone(c.descripcion) ?? '';
      const placas = carros.filter(m => m.id_usuario === c.id_usuario).map(m => m.placa.toLowerCase());
      return (
        c.nombre_completo.toLowerCase().includes(q) ||
        c.correo.toLowerCase().includes(q) ||
        c.nombre_usuario.toLowerCase().includes(q) ||
        cedula.includes(q) ||
        phone.includes(q) ||
        (c.ciudad ?? '').toLowerCase().includes(q) ||
        placas.some(p => p.includes(q))
      );
    });
  }, [clientes, search, carros]);

  /* KPIs */
  const clienteNombres = useMemo(() => new Set(clientes.map(c => c.nombre_completo)), [clientes]);
  const totalVisitas = regs.filter(r => clienteNombres.has(r.nombre_cliente)).length;
  const now = new Date();
  const visitasMes = regs.filter(r => {
    const d = new Date(toIsoStr(r.fecha) + 'T00:00:00');
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear() && clienteNombres.has(r.nombre_cliente);
  }).length;

  /* Seleccionar cliente */
  const handleSelectClient = (client: Usuario) => {
    setSelected(client);
  };

  const openReAuth = (_client: Usuario | null, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setReAuthPwd('');
    setVerificationError('');
    setReAuthOpen(true);
  };

  const verifyPassword = async () => {
    if (!me || reAuthLoading || !reAuthPwd.trim()) return;
    const attempt = ++verificationAttempt.current;
    setVerificationError('');
    setReAuthLoading(true);
    try {
      await authApi.login(me.correo, reAuthPwd);
      if (verificationAttempt.current !== attempt) return;
      toast.success('Identidad verificada');
      setReAuthOpen(false);
      setReAuthPwd('');

      if (!pageUnlocked) {
        setPageUnlocked(true);
      } else if (pendingSelect) {
        setSelected(pendingSelect);
        setPendingSelect(null);
      }
    } catch (error) {
      if (verificationAttempt.current === attempt) {
        const status = isAxiosError(error) ? error.response?.status : undefined;
        setVerificationError(status === 401 || status === 403
          ? 'Contraseña incorrecta. Inténtalo de nuevo.'
          : 'No pudimos verificar tu contraseña. Inténtalo de nuevo.');
      }
    } finally {
      if (verificationAttempt.current === attempt) setReAuthLoading(false);
    }
  };

  const cancelVerification = () => {
    verificationAttempt.current += 1;
    setReAuthOpen(false);
    setReAuthPwd('');
    setReAuthLoading(false);
    setVerificationError('');
    setPendingSelect(null);
    if (!pageUnlocked) navigate(previousRoute ?? '/dashboard', { replace: true });
  };

  const openEditModal = (c: Usuario) => {
    setEditForm({
      nombre_completo: c.nombre_completo ?? '',
      nombre_usuario: c.nombre_usuario ?? '',
      cedula: c.cedula ?? extractCedula(c.descripcion) ?? '',
      telefono: c.telefono ?? extractPhone(c.descripcion) ?? '',
      correo: c.correo ?? '',
      ciudad: c.ciudad ?? '',
      direccion: c.direccion ?? '',
    });
    setEditErrors({});
    setEditOpen(true);
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || editSaving) return;
    const errs: Record<string, string> = {};
    const errNom = validarNombreYApellido(editForm.nombre_completo);
    if (errNom) errs.nombre_completo = errNom;
    const errUsr = validarUsuario(editForm.nombre_usuario);
    if (errUsr) errs.nombre_usuario = errUsr;
    const errTel = validarCelular(editForm.telefono, true);
    if (errTel) errs.telefono = errTel;
    const errCed = validarCedulaRuc(editForm.cedula, false);
    if (errCed) errs.cedula = errCed;
    const errCiudad = validarCiudad(editForm.ciudad, false);
    if (errCiudad) errs.ciudad = errCiudad;
    if (isAdmin) {
      const errMail = validarCorreo(editForm.correo);
      if (errMail) errs.correo = errMail;
    }
    setEditErrors(errs);
    if (Object.keys(errs).length > 0) {
      toast.error('Corrige los errores marcados en el formulario');
      return;
    }

    setEditSaving(true);
    try {
      const payload: Record<string, unknown> = {
        nombre_completo: editForm.nombre_completo.trim(),
        nombre_usuario: editForm.nombre_usuario.trim(),
        cedula: editForm.cedula.trim() || null,
        telefono: editForm.telefono.trim(),
        ciudad: editForm.ciudad.trim() || null,
        direccion: editForm.direccion.trim() || null,
      };
      if (isAdmin && editForm.correo.trim()) {
        payload.correo = editForm.correo.trim().toLowerCase();
      }
      const { data } = await usuariosApi.update(selected.id_usuario, payload);
      const updated = data as Usuario;
      setClientes(prev => prev.map(u => u.id_usuario === updated.id_usuario ? updated : u));
      setSelected(updated);
      setEditOpen(false);
      toast.success('Información del cliente actualizada');
    } catch (err) {
      const msg = getErrorMsg(err) || 'Error al actualizar cliente';
      const low = msg.toLowerCase();
      const srv: Record<string, string> = {};
      if (low.includes('usuario')) srv.nombre_usuario = msg;
      if (low.includes('correo')) srv.correo = msg;
      if (low.includes('cédula') || low.includes('cedula')) srv.cedula = msg;
      if (low.includes('celular') || low.includes('teléfono') || low.includes('telefono')) srv.telefono = msg;
      if (Object.keys(srv).length) setEditErrors(srv);
      toast.error(msg);
    } finally {
      setEditSaving(false);
    }
  };

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createSaving) return;
    const errs: Record<string, string> = {};
    const errNom = validarNombreYApellido(createForm.nombre_completo);
    if (errNom) errs.nombre_completo = errNom;
    if (createForm.nombre_usuario.trim()) {
      const errUsr = validarUsuario(createForm.nombre_usuario);
      if (errUsr) errs.nombre_usuario = errUsr;
    }
    const errMail = validarCorreo(createForm.correo);
    if (errMail) errs.correo = errMail;
    const errTel = validarCelular(createForm.telefono, true);
    if (errTel) errs.telefono = errTel;
    const errCed = validarCedulaRuc(createForm.cedula, true);
    if (errCed) errs.cedula = errCed;
    const errCiudad = validarCiudad(createForm.ciudad, false);
    if (errCiudad) errs.ciudad = errCiudad;
    const pwdEval = evaluarContrasenaFuerte(createForm.contrasena);
    if (!createForm.contrasena) {
      errs.contrasena = 'La contraseña es obligatoria';
    } else if (!pwdEval.valida) {
      errs.contrasena = pwdEval.mensajeError || 'La contraseña debe tener 8+ caracteres, mayúscula, minúscula y número';
    }
    if (!createForm.confirmar_contrasena) {
      errs.confirmar_contrasena = 'Confirma la contraseña';
    } else if (createForm.contrasena !== createForm.confirmar_contrasena) {
      errs.confirmar_contrasena = 'Las contraseñas no coinciden';
    }

    setCreateErrors(errs);
    if (Object.keys(errs).length > 0) {
      toast.error('Corrige los errores marcados antes de registrar al cliente');
      return;
    }

    setCreateSaving(true);
    try {
      const { data } = await usuariosApi.createClient({
        nombre_completo: createForm.nombre_completo.trim(),
        nombre_usuario: createForm.nombre_usuario.trim() || generarUsuarioDesdeNombre(createForm.nombre_completo),
        correo: createForm.correo.trim().toLowerCase(),
        contrasena: createForm.contrasena,
        cedula: createForm.cedula.trim() || undefined,
        telefono: createForm.telefono.trim() || undefined,
        ciudad: createForm.ciudad.trim() || undefined,
        direccion: createForm.direccion.trim() || undefined,
      });
      setClientes(prev => [data.usuario, ...prev]);
      setCreateOpen(false);
      toast.success(`Cliente ${data.usuario.nombre_completo} registrado (@${data.usuario.nombre_usuario})`);
    } catch (err) {
      const msg = getErrorMsg(err) || 'Error al registrar cliente';
      const low = msg.toLowerCase();
      const srv: Record<string, string> = {};
      if (low.includes('usuario')) srv.nombre_usuario = msg;
      if (low.includes('correo')) srv.correo = msg;
      if (low.includes('contraseña') || low.includes('contrasena') || low.includes('clave')) srv.contrasena = msg;
      if (low.includes('cédula') || low.includes('cedula')) srv.cedula = msg;
      if (low.includes('celular') || low.includes('teléfono') || low.includes('telefono')) srv.telefono = msg;
      if (Object.keys(srv).length) setCreateErrors(srv);
      toast.error(msg);
    } finally {
      setCreateSaving(false);
    }
  };

  /* ── RENDER ── */
  return (
    <div className="space-y-7 pb-10">

      {selected ? (
        <HistoryPanel
          client={selected}
          regs={regsOf(selected.nombre_completo)}
          carros={carrosOf(selected.id_usuario)}
          facturas={facturasOf(selected.id_usuario)}
          unlocked={true}
          canEdit={canEditClients}
          onBack={() => setSelected(null)}
          onUnlock={(e) => openReAuth(selected, e)}
          onEdit={() => openEditModal(selected)}
        />
      ) : (
        <>
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2">
            <div>
              <p className="text-[10px] tracking-[0.35em] uppercase dark:text-white/20 text-slate-900/20 font-black mb-2 flex items-center gap-2">
                <Users size={10} className="text-gm-red" /> Taller · Gestión de clientes
              </p>
              <h1 className="text-[1.9rem] font-black dark:text-white text-slate-900 leading-tight">Clientes</h1>
              <p className="dark:text-white/30 text-slate-900/30 text-sm mt-1">
                {clientes.length} clientes · {totalVisitas} visitas en total
              </p>
            </div>
            {canEditClients && (
              <Button
                onClick={() => {
                  setCreateErrors({});
                  setCreateUserManual(false);
                  setShowCreatePwd(false);
                  setCreateForm({
                    nombre_completo: '',
                    nombre_usuario: '',
                    correo: '',
                    contrasena: '',
                    confirmar_contrasena: '',
                    cedula: '',
                    telefono: '',
                    ciudad: 'Cuenca',
                    direccion: '',
                  });
                  setCreateOpen(true);
                }}
                icon={<UserPlus size={14} />}
              >
                Nuevo cliente
              </Button>
            )}
          </div>

          {/* KPI strip */}
          <div className="grid grid-cols-3 gap-4">
            {[
              { label: 'Total clientes', value: clientes.length, icon: Users, color: '#3B82F6' },
              { label: 'Visitas totales', value: totalVisitas, icon: Wrench, color: '#E11428' },
              { label: 'Activos este mes', value: visitasMes, icon: TrendingUp, color: '#10B981' },
            ].map(({ label, value, icon: Icon, color }) => (
              <div key={label} className="gm-card-d rounded-2xl p-5">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center"
                    style={{ background: `${color}18`, border: `1px solid ${color}28` }}>
                    <Icon size={16} style={{ color }} />
                  </div>
                  <span className="text-[10px] dark:text-white/30 text-slate-900/30 font-black tracking-[0.15em] uppercase">{label}</span>
                </div>
                <p className="text-3xl font-black" style={{ color }}>{value}</p>
              </div>
            ))}
          </div>

          {/* Búsqueda */}
          <div className="flex items-center gap-4 flex-wrap">
            <div className="search-d flex-1 min-w-[220px] max-w-md">
              <Search size={14} />
              <input
                className="gm-input-d w-full"
                placeholder="Nombre, cédula, teléfono, correo, ciudad o placa..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            {search && (
              <button onClick={() => setSearch('')}
                className="text-[11px] dark:text-white/30 text-slate-900/30 hover:dark:text-white/60 text-slate-900/60 transition-colors font-semibold">
                Limpiar
              </button>
            )}
            <span className="text-[11px] dark:text-white/20 text-slate-900/20">{filtered.length} resultado(s)</span>
          </div>

          {/* Grid */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)}
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-24 text-center flex flex-col items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-white/[0.02] border border-white/[0.04] flex items-center justify-center">
                <Users size={26} className="dark:text-white/15 text-slate-900/15" />
              </div>
              <div>
                <p className="text-sm font-bold dark:text-white/35 text-slate-900/35">
                  {search ? 'Sin resultados para esa búsqueda' : 'No hay clientes registrados'}
                </p>
                <p className="text-[11px] dark:text-white/20 text-slate-900/20 mt-1">
                  {search ? 'Prueba con nombre, cédula, teléfono o placa' : 'Registra clientes desde la sección Perfiles'}
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {filtered.map(client => (
                <div key={client.id_usuario} className="cl-card">
                  <ClienteCard
                    client={client}
                    regs={regsOf(client.nombre_completo)}
                    unlocked={true}
                    onSelect={() => handleSelectClient(client)}
                    onUnlock={(e) => openReAuth(client, e)}
                  />
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <Modal
        open={reAuthOpen}
        onClose={cancelVerification}
        title="Confirma tu identidad"
        size="sm"
        portal
      >
        <form className="space-y-4" onSubmit={e => { e.preventDefault(); void verifyPassword(); }}>
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--om-alert)] text-[var(--om-hover)]">
              <Shield size={19} aria-hidden="true" />
            </span>
            <p className="text-sm leading-relaxed text-[var(--om-muted)]">
              Ingresa tu contraseña para ver los datos de clientes.
            </p>
          </div>
          <Input
            label="Contraseña"
            type="password"
            autoComplete="current-password"
            value={reAuthPwd}
            aria-invalid={Boolean(verificationError)}
            aria-describedby={verificationError ? 'client-verification-error' : undefined}
            onChange={e => { setReAuthPwd(e.target.value); setVerificationError(''); }}
            autoFocus
          />
          {verificationError && (
            <p id="client-verification-error" role="alert" className="verification-feedback flex items-start gap-2 rounded-lg px-3 py-2 text-sm">
              <CircleAlert size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
              {verificationError}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={cancelVerification}>Cancelar</Button>
            <Button type="submit" loading={reAuthLoading} disabled={!reAuthPwd.trim()}>
              Verificar
            </Button>
          </div>
        </form>
      </Modal>

      {/* ── Modal: Enviar oferta por email ── */}
      <Modal
        open={ofertaOpen}
        onClose={() => { setOfertaOpen(false); setOfertaAsunto(''); setOfertaMensaje(''); setOfertaRoles([2]); setTipoFiltro(''); }}
        title="Enviar oferta a clientes"
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOfertaOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={enviarOferta} loading={ofertaLoading} disabled={!ofertaAsunto.trim() || !ofertaMensaje.trim()}>
              <Send size={14} /> Enviar campaña
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          {/* Preview estadístico */}
          <div className="flex items-center gap-3 p-4 rounded-xl"
            style={{ background: 'rgba(225,20,40,0.06)', border: '1px solid rgba(225,20,40,0.15)' }}>
            <Mail size={18} className="text-gm-red shrink-0" />
            <div>
              <p className="text-[12px] font-black dark:text-white/80 text-slate-900/80">
                {correosFiltrados
                  ? `${correosFiltrados.length} clientes con vehículo de tipo ${tipoFiltro}`
                  : `${clientes.filter(c => !c.correo?.endsWith('@openmotors.local') && ofertaRoles.includes(2)).length} clientes con correo real`
                }
              </p>
              <p className="text-[11px] dark:text-white/35 text-slate-900/35 mt-0.5">
                Los correos @openmotors.local (seed) se omiten automáticamente
              </p>
            </div>
          </div>

          {/* Destinatarios */}
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.15em] dark:text-white/35 text-slate-900/35 mb-2">Destinatarios</p>
            <div className="flex gap-2 flex-wrap">
              {[
                { id: 2, label: 'Clientes', color: '#3B82F6' },
                { id: 3, label: 'Mecánicos', color: '#10B981' },
              ].map(({ id, label, color }) => {
                const active = ofertaRoles.includes(id);
                return (
                  <button
                    key={id}
                    onClick={() => { setOfertaRoles(prev => active ? prev.filter(r => r !== id) : [...prev, id]); setTipoFiltro(''); }}
                    className="px-3 py-1.5 rounded-lg text-[12px] font-bold transition-all"
                    style={{
                      background: active ? `${color}18` : 'rgba(255,255,255,0.04)',
                      color: active ? color : 'rgba(255,255,255,0.35)',
                      border: `1px solid ${active ? `${color}35` : 'rgba(255,255,255,0.08)'}`,
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Filtro por tipo de vehículo */}
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.15em] dark:text-white/35 text-slate-900/35 mb-2">Filtrar por tipo de vehículo <span className="normal-case font-medium opacity-60">(opcional)</span></p>
            <div className="flex gap-2 flex-wrap">
              <button
                onClick={() => setTipoFiltro('')}
                className="px-3 py-1.5 rounded-lg text-[12px] font-bold transition-all"
                style={{
                  background: !tipoFiltro ? 'rgba(245,158,11,0.15)' : 'rgba(255,255,255,0.04)',
                  color: !tipoFiltro ? '#F59E0B' : 'rgba(255,255,255,0.35)',
                  border: `1px solid ${!tipoFiltro ? 'rgba(245,158,11,0.3)' : 'rgba(255,255,255,0.08)'}`,
                }}
              >
                Todos
              </button>
              {VEHICLE_TYPES.map(tipo => {
                const active = tipoFiltro === tipo;
                const count = carros.filter(m => m.tipo_vehiculo === tipo).length;
                return (
                  <button
                    key={tipo}
                    onClick={() => setTipoFiltro(active ? '' : tipo)}
                    className="px-3 py-1.5 rounded-lg text-[12px] font-bold transition-all"
                    style={{
                      background: active ? 'rgba(245,158,11,0.15)' : 'rgba(255,255,255,0.04)',
                      color: active ? '#F59E0B' : 'rgba(255,255,255,0.35)',
                      border: `1px solid ${active ? 'rgba(245,158,11,0.3)' : 'rgba(255,255,255,0.08)'}`,
                    }}
                  >
                    {tipo} <span style={{ opacity: 0.6 }}>({count})</span>
                  </button>
                );
              })}
            </div>
          </div>

          <Input
            label="Asunto del correo"
            placeholder="Ej: ¡20% de descuento en cambio de aceite este mes!"
            value={ofertaAsunto}
            onChange={e => setOfertaAsunto(e.target.value)}
          />

          <div>
            <label className="block text-[11px] font-black uppercase tracking-[0.15em] dark:text-white/35 text-slate-900/35 mb-2">
              Mensaje
            </label>
            <textarea
              rows={6}
              placeholder="Escribe el mensaje que deseas enviar a tus clientes..."
              value={ofertaMensaje}
              onChange={e => setOfertaMensaje(e.target.value)}
              className="w-full rounded-xl px-4 py-3 text-sm resize-none focus:outline-none focus:ring-1"
              style={{
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.1)',
                color: 'rgba(255,255,255,0.8)',
                lineHeight: '1.6',
              }}
            />
          </div>

          <p className="text-[10px] dark:text-white/20 text-slate-900/20 leading-relaxed">
            El email se envía con la plantilla oficial de OpenMotors. Incluye el asunto como título
            y un botón "Ver portal" al final. El sistema retoma intentos fallidos — si Render está dormido
            puede tardar hasta 60 s.
          </p>
        </div>
      </Modal>

      {/* ── Modal: Editar cliente (RF-06 / HU-08) ── */}
      <Modal
        open={editOpen}
        onClose={() => { if (!editSaving) setEditOpen(false); }}
        title="Editar información del cliente"
        size="md"
      >
        <form onSubmit={handleSaveClient} noValidate className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Nombre y apellido *"
              value={editForm.nombre_completo}
              onChange={e => { setEditForm(f => ({ ...f, nombre_completo: filtrarSoloLetras(e.target.value) })); setEditErrors(p => ({ ...p, nombre_completo: '' })); }}
              error={editErrors.nombre_completo}
              required
            />
            <Input
              label="Usuario único *"
              value={editForm.nombre_usuario}
              onChange={e => { setEditForm(f => ({ ...f, nombre_usuario: e.target.value })); setEditErrors(p => ({ ...p, nombre_usuario: '' })); }}
              error={editErrors.nombre_usuario}
              required
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Cédula / RUC"
              inputMode="numeric"
              maxLength={13}
              placeholder="10 o 13 dígitos"
              value={editForm.cedula}
              onChange={e => { setEditForm(f => ({ ...f, cedula: filtrarSoloDigitos(e.target.value, 13) })); setEditErrors(p => ({ ...p, cedula: '' })); }}
              error={editErrors.cedula}
            />
            <Input
              label="Celular / WhatsApp *"
              type="tel"
              maxLength={13}
              placeholder="0991234567"
              value={editForm.telefono}
              onChange={e => { setEditForm(f => ({ ...f, telefono: filtrarCelularEc(e.target.value) })); setEditErrors(p => ({ ...p, telefono: '' })); }}
              error={editErrors.telefono}
              required
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label={isAdmin ? 'Correo electrónico *' : 'Correo electrónico (solo administrador)'}
              type="email"
              value={editForm.correo}
              disabled={!isAdmin}
              onChange={e => { setEditForm(f => ({ ...f, correo: e.target.value })); setEditErrors(p => ({ ...p, correo: '' })); }}
              error={editErrors.correo}
            />
            <Input
              label="Ciudad"
              value={editForm.ciudad}
              onChange={e => { setEditForm(f => ({ ...f, ciudad: filtrarSoloLetras(e.target.value) })); setEditErrors(p => ({ ...p, ciudad: '' })); }}
              error={editErrors.ciudad}
            />
          </div>
          <Input
            label="Dirección"
            value={editForm.direccion}
            onChange={e => setEditForm(f => ({ ...f, direccion: e.target.value }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEditOpen(false)} disabled={editSaving}>
              Cancelar
            </Button>
            <Button type="submit" loading={editSaving}>
              Guardar cambios
            </Button>
          </div>
        </form>
      </Modal>

      {/* ── Modal: Registrar nuevo cliente (RF-05 / HU-06) ── */}
      <Modal
        open={createOpen}
        onClose={() => { if (!createSaving) setCreateOpen(false); }}
        title="Registrar nuevo cliente"
        size="md"
      >
        <form onSubmit={handleCreateClient} noValidate className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Nombre y apellido *"
              placeholder="Ej. María López"
              value={createForm.nombre_completo}
              onChange={e => { setCreateForm(f => ({ ...f, nombre_completo: filtrarSoloLetras(e.target.value) })); setCreateErrors(p => ({ ...p, nombre_completo: '' })); }}
              error={createErrors.nombre_completo}
              required
            />
            <div>
              <Input
                label="Usuario único (automático) *"
                placeholder="maria.lopez"
                value={createForm.nombre_usuario}
                onChange={e => { setCreateUserManual(true); setCreateForm(f => ({ ...f, nombre_usuario: e.target.value })); setCreateErrors(p => ({ ...p, nombre_usuario: '' })); }}
                error={createErrors.nombre_usuario}
                required
              />
              {createUserManual && createForm.nombre_completo.trim() && (
                <button
                  type="button"
                  className="text-[11px] font-semibold text-gm-red hover:underline mt-1"
                  onClick={() => setCreateUserManual(false)}
                >
                  Regenerar automático
                </button>
              )}
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Correo electrónico *"
              type="email"
              placeholder="maria@gmail.com"
              value={createForm.correo}
              onChange={e => { setCreateForm(f => ({ ...f, correo: e.target.value })); setCreateErrors(p => ({ ...p, correo: '' })); }}
              error={createErrors.correo}
              required
            />
            <Input
              label="Celular / WhatsApp *"
              type="tel"
              maxLength={13}
              placeholder="0991234567"
              value={createForm.telefono}
              onChange={e => { setCreateForm(f => ({ ...f, telefono: filtrarCelularEc(e.target.value) })); setCreateErrors(p => ({ ...p, telefono: '' })); }}
              error={createErrors.telefono}
              required
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Cédula / RUC *"
              inputMode="numeric"
              maxLength={13}
              placeholder="10 o 13 dígitos"
              value={createForm.cedula}
              onChange={e => { setCreateForm(f => ({ ...f, cedula: filtrarSoloDigitos(e.target.value, 13) })); setCreateErrors(p => ({ ...p, cedula: '' })); }}
              error={createErrors.cedula}
              required
            />
            <Input
              label="Ciudad"
              value={createForm.ciudad}
              onChange={e => { setCreateForm(f => ({ ...f, ciudad: filtrarSoloLetras(e.target.value) })); setCreateErrors(p => ({ ...p, ciudad: '' })); }}
              error={createErrors.ciudad}
            />
          </div>
          <Input
            label="Dirección"
            value={createForm.direccion}
            onChange={e => setCreateForm(f => ({ ...f, direccion: e.target.value }))}
          />
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Contraseña *"
              type={showCreatePwd ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Mínimo 8 caracteres"
              value={createForm.contrasena}
              onChange={e => { setCreateForm(f => ({ ...f, contrasena: e.target.value })); setCreateErrors(p => ({ ...p, contrasena: '' })); }}
              error={createErrors.contrasena}
              suffix={
                <button
                  type="button"
                  onClick={() => setShowCreatePwd(v => !v)}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
                  aria-label={showCreatePwd ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showCreatePwd ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              }
              required
            />
            <Input
              label="Confirmar contraseña *"
              type={showCreatePwd ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Repite la contraseña"
              value={createForm.confirmar_contrasena}
              onChange={e => { setCreateForm(f => ({ ...f, confirmar_contrasena: e.target.value })); setCreateErrors(p => ({ ...p, confirmar_contrasena: '' })); }}
              error={createErrors.confirmar_contrasena}
              required
            />
          </div>
          {createForm.contrasena && <PasswordStrengthMeter password={createForm.contrasena} />}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)} disabled={createSaving}>
              Cancelar
            </Button>
            <Button type="submit" loading={createSaving}>
              <UserPlus size={14} /> Registrar cliente
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
