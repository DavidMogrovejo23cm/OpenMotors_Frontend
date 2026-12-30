import type { LucideIcon } from 'lucide-react';
import { VEHICLE_TYPES } from '../../lib/constants';
/* ─────────────────────────────────────────────
   OpenMotors — Gestión de Clientes
   Historial de servicios, vehículos y compras
   ───────────────────────────────────────────── */

import { useEffect, useState, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Search, Users, Phone, MapPin, Mail, ChevronRight, Wrench, ArrowLeft, CreditCard, TrendingUp, Calendar, Car, Activity, CheckCircle, Clock, Package, ChevronDown, ChevronUp, Gauge, Send, Edit3, UserPlus, Eye, EyeOff, X } from 'lucide-react';
import { safeFromTo } from '../../hooks/useGsap';
import {
  usuariosApi, registrosApi, carrosApi,
  facturasApi, detallesFacturaApi, authApi, ofertaApi,
} from '../../lib/api';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../contexts/AuthContext';
import { ArchivoPrivadoImg } from '../../components/ui/ArchivoPrivadoImg';
import { fmtDate, fmtMoney, extractPhone, extractCedula, initials, toIsoStr, getErrorMsg } from '../../lib/utils';
import {
  evaluarContrasenaFuerte,
  filtrarCelularEc,
  prepararDocumentoIdentidad,
  filtrarSoloLetras,
  prepararNombrePersona,
  generarUsuarioDesdeNombre,
  validarCedulaRuc,
  validarCelular,
  validarCiudad,
  validarCorreo,
  validarNombreYApellido,
  validarUsuario,
} from '../../lib/validaciones';
import PasswordStrengthMeter from '../../components/ui/PasswordStrengthMeter';
import { PageHeader, StateBlock, OrderStatusBadge } from '../../components/ui/WorkshopUI';
import { imagenCarro } from '../../lib/fotos';
import { hasMinSearch, matchesSearch } from '../../lib/search';
import SearchMinHint from '../../components/ui/SearchMinHint';
import { paginateItems } from '../../lib/pagination';
import Pagination from '../../components/ui/Pagination';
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
  id_cliente?: number | null;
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

type DetailTab = 'servicios' | 'carros' | 'compras';

/* ═══ HELPERS ═════════════════════════════════ */
function normalizeReg(r: Record<string, unknown>): Reg {
  return {
    id: Number(r.id_registro ?? r.idRegistro ?? 0),
    id_cliente: r.id_cliente != null ? Number(r.id_cliente) : (r.idCliente != null ? Number(r.idCliente) : null),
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
  const activeNames = roles
    .filter((r) => {
      if (typeof r === 'string') return true;
      if (typeof r !== 'object' || r === null) return false;
      const role = r as { estado?: number };
      return role.estado === 1 || role.estado === undefined;
    })
    .map((r) => {
      const raw = typeof r === 'string'
        ? r
        : ((r as { nombre?: string; rol?: { nombre?: string } }).rol?.nombre
          ?? (r as { nombre?: string }).nombre ?? '');
      return raw.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    })
    .filter(Boolean);
  if (activeNames.length === 0) return '';
  if (activeNames.includes('ADMIN')) return 'ADMIN';
  if (activeNames.includes('MECANICO')) return 'MECANICO';
  return activeNames[0];
}

/* ═══ COMPONENTES PEQUEÑOS ════════════════════ */
function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  const tones = [
    'bg-slate-100 text-slate-700 border-slate-200/90 dark:bg-slate-800 dark:text-slate-200 dark:border-white/10',
    'bg-blue-50 text-blue-700 border-blue-200/70 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-400/20',
    'bg-emerald-50 text-emerald-700 border-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/20',
    'bg-amber-50 text-amber-800 border-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-400/20',
    'bg-rose-50 text-rose-700 border-rose-200/70 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/20',
    'bg-indigo-50 text-indigo-700 border-indigo-200/70 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-400/20',
  ];
  const tone = tones[(name?.charCodeAt(0) || 0) % tones.length];
  const sz = {
    sm: 'w-9 h-9 text-xs rounded-lg',
    md: 'w-11 h-11 text-sm rounded-xl',
    lg: 'w-14 h-14 text-base rounded-xl',
    xl: 'w-16 h-16 text-lg rounded-2xl',
  }[size];
  return (
    <div className={`${sz} ${tone} border flex items-center justify-center font-bold shrink-0 select-none tracking-tight`}>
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
function HistoryPanel({ client, regs, carros, facturas, canEdit, onBack, onEdit }: {
  client: Usuario;
  regs: Reg[];
  carros: Carro[];
  facturas: Factura[];
  canEdit: boolean;
  onBack: () => void;
  onEdit: () => void;
}) {
  const [tab, setTab] = useState<DetailTab>('servicios');
  const [expandedFac, setExpandedFac] = useState<number | null>(null);
  const [facDetalles, setFacDetalles] = useState<Record<number, DetalleFactura[]>>({});
  const [loadingFac, setLoadingFac] = useState<number | null>(null);

  const phone = client.telefono ?? extractPhone(client.descripcion);
  const cedula = client.cedula ?? extractCedula(client.descripcion);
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
      {/* Regresar al listado */}
      <button type="button" onClick={onBack}
        className="flex items-center gap-2 min-h-[44px] md:min-h-0 text-[13px] dark:text-white/55 text-slate-600 hover:dark:text-white/90 hover:text-slate-900 font-semibold transition-colors group">
        <ArrowLeft size={14} className="group-hover:-translate-x-0.5 transition-transform" />
        Lista de clientes
      </button>

      {/* Tarjeta de perfil */}
      <div className="gm-card-d rounded-2xl overflow-hidden">
        <div className="h-[3px] bg-gradient-to-r from-gm-red via-gm-red/50 to-transparent" />
        <div className="p-4 sm:p-6">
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

              {/* Datos de contacto */}
              <div className="mt-3">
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
                    <a
                      href={`tel:${client.telefono || phone}`}
                      className="inline-flex items-center gap-1.5 min-h-[44px] py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      <Phone size={12} />
                      <span className="font-mono">{client.telefono || phone}</span>
                    </a>
                  )}
                  {client.direccion && (
                    <span className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                      <MapPin size={12} className="text-slate-400" />
                      <span>{client.direccion}</span>
                    </span>
                  )}
                  {!cedula && !phone && !client.telefono && !client.direccion && (
                    <span className="text-xs text-slate-500 italic">Sin datos de contacto registrados</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* KPIs en 4 columnas reales */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-5 border-t border-slate-200 dark:border-white/10">
            <StatChip icon={Wrench} label="Servicios" value={regs.length} color="#C81E2B" />
            <StatChip icon={CheckCircle} label="Completos" value={done} color="#15803D" />
            <StatChip icon={Clock} label="Pendientes" value={pending} color="#B45309" />
            <StatChip icon={TrendingUp} label="Gastado" value={fmtMoney(total)} color="#1D4ED8" />
          </div>
        </div>
      </div>

      {/* Pestañas limpias con buen contraste */}
      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
        {TABS.map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors ${
              tab === t.id
                ? 'bg-[#C81E2B] !text-white border-[#C81E2B]'
                : 'bg-white dark:bg-[#161B24] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:border-slate-300'
            }`}
          >
            <t.icon size={14} />
            {t.label}
            {t.count !== undefined && (
              <span
                className={`px-1.5 py-0.5 rounded text-[11px] font-bold ${
                  tab === t.id
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300'
                }`}
              >
                {t.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ── Tab: SERVICIOS ── */}
      {tab === 'servicios' && (
        <div>
          <p className="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 font-bold mb-3 flex items-center gap-2">
            <Activity size={13} className="text-[#C81E2B]" />
            Historial de órdenes ({regs.length})
          </p>
          {regs.length === 0 ? (
            <StateBlock
              kind="empty"
              icon={Wrench}
              title="Sin órdenes registradas"
              description="Cuando este cliente ingrese un vehículo al taller, aquí aparecerá todo su historial."
            />
          ) : (
            <div className="space-y-2.5">
              {regs.map((r, i) => {
                const orderId = r.id;
                return (
                  <div
                    key={orderId || i}
                    className="om-surface p-4 flex flex-col sm:flex-row sm:items-center gap-3"
                  >
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <div className="w-8 h-8 rounded-lg shrink-0 flex items-center justify-center text-xs font-bold bg-[#FDF2F2] dark:bg-[#C81E2B]/15 text-[#C81E2B] dark:text-red-300 border border-[#F5C2C7] dark:border-[#C81E2B]/30">
                        {regs.length - i}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">{r.tipo_servicio || 'Servicio'}</p>
                          {r.placa && <span className="plate-tag">{r.placa}</span>}
                        </div>
                        <div className="flex items-center gap-3 mt-1 flex-wrap text-xs text-slate-500 dark:text-slate-400">
                          <span className="inline-flex items-center gap-1"><Calendar size={11} />{fmtDate(r.fecha)}</span>
                          {r.kilometraje ? <span className="inline-flex items-center gap-1"><Car size={11} />{r.kilometraje.toLocaleString('es-EC')} km</span> : null}
                        </div>
                        {r.descripcion ? (
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">{r.descripcion}</p>
                        ) : null}
                        {r.detalles && r.detalles.length > 0 && (
                          <div className="mt-2 space-y-1">
                            {r.detalles.map((d, idx) => {
                              const kind = detalleKind(d);
                              const color = kind === 'descuento' ? 'text-emerald-700 dark:text-emerald-400' : kind === 'repuesto' ? 'text-amber-700 dark:text-amber-400' : 'text-blue-700 dark:text-blue-400';
                              return (
                                <div key={d.idDetalleFactura ?? d.id_detalle ?? idx} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                                  <span className={`font-bold uppercase text-[11px] ${color}`}>{kind === 'descuento' ? 'Desc.' : kind === 'repuesto' ? 'Rep.' : 'MO'}</span>
                                  <span className="flex-1 min-w-0 truncate">{cleanDescripcion(d.descripcion) || 'Detalle'}</span>
                                  <span className="tabular-nums font-medium">{fmtMoney(Number(d.subtotal ?? 0))}</span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-white/10">
                      <OrderStatusBadge estado={r.estado} />
                      <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">{fmtMoney(r.costo_total)}</p>
                      {orderId ? (
                        <Link
                          to={`/ordenes/${orderId}`}
                          className="inline-flex items-center min-h-[44px] px-1 text-xs font-semibold text-[#C81E2B] dark:text-red-400 hover:underline whitespace-nowrap"
                        >
                          Ver orden →
                        </Link>
                      ) : null}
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
                      <ArchivoPrivadoImg
                        src={imagenCarro(m)}
                        alt={m.placa}
                        className="w-20 h-16 rounded-xl object-cover shrink-0 border border-white/[0.08]"
                        fallback={(
                          <div className="w-20 h-16 rounded-xl shrink-0 flex items-center justify-center"
                            style={{ background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.15)' }}>
                            <Car size={22} style={{ color: '#3B82F6' }} />
                          </div>
                        )}
                      />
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
                        type="button"
                        onClick={() => toggleFac(f.id_factura)}
                        className="w-full p-4 flex items-center gap-4 hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors text-left">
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
                        <div className="border-t border-slate-200/80 dark:border-white/[0.05] px-4 pb-4 pt-3">
                          {isLoading ? (
                            <div className="space-y-2">
                              {[1, 2].map(k => (
                                <div key={k} className="skeleton-d h-8 rounded-lg" />
                              ))}
                            </div>
                          ) : detalles && detalles.length > 0 ? (
                            <>
                              <div className="space-y-2 md:hidden">
                                {detalles.map(d => (
                                  <div key={d.id_detalle} className="rounded-xl p-3 om-surface-alt space-y-1 text-xs">
                                    <p className="font-semibold text-slate-800 dark:text-white/85 break-words">
                                      {d.descripcion || `Producto #${d.id_producto}`}
                                    </p>
                                    <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                                      <span>Cant.: {d.cantidad}</span>
                                      <strong className="text-slate-900 dark:text-white tabular-nums">{fmtMoney(d.subtotal)}</strong>
                                    </div>
                                  </div>
                                ))}
                                <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-white/[0.08] text-xs">
                                  <span className="font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">Total</span>
                                  <strong className="font-black text-purple-700 dark:text-purple-400 tabular-nums">{fmtMoney(f.costo_total)}</strong>
                                </div>
                              </div>
                              <div className="hidden md:block">
                                <table className="w-full text-[12px]">
                                  <thead>
                                    <tr className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                                      <th className="text-left pb-2 font-black">Producto</th>
                                      <th className="text-center pb-2 font-black w-16">Cant.</th>
                                      <th className="text-right pb-2 font-black">Subtotal</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.04]">
                                    {detalles.map(d => (
                                      <tr key={d.id_detalle}>
                                        <td className="py-1.5 text-slate-800 dark:text-white/70">
                                          {d.descripcion || `Producto #${d.id_producto}`}
                                        </td>
                                        <td className="py-1.5 text-center text-slate-600 dark:text-white/40">{d.cantidad}</td>
                                        <td className="py-1.5 text-right font-bold text-slate-900 dark:text-white/75 tabular-nums">
                                          {fmtMoney(d.subtotal)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                  <tfoot>
                                    <tr className="border-t border-slate-200 dark:border-white/[0.08]">
                                      <td colSpan={2} className="pt-2 text-[11px] text-slate-500 dark:text-white/30 font-black uppercase tracking-wider">Total</td>
                                      <td className="pt-2 text-right font-black text-purple-700 dark:text-purple-400 tabular-nums">{fmtMoney(f.costo_total)}</td>
                                    </tr>
                                  </tfoot>
                                </table>
                              </div>
                            </>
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
function ClienteCard({ client, regs, carros, onSelect }: {
  client: Usuario; regs: Reg[]; carros: Carro[];
  onSelect: () => void;
}) {
  const phone = client.telefono ?? extractPhone(client.descripcion);
  const cedula = client.cedula ?? extractCedula(client.descripcion);
  const total = regs.reduce((s, r) => s + r.costo_total, 0);
  const last = regs[0] ?? null;

  return (
    <article
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(); } }}
      className="h-full flex flex-col bg-white dark:bg-[#161B24] border border-slate-200/90 dark:border-white/10 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-slate-300 dark:hover:border-white/20 hover:shadow-[0_8px_24px_-12px_rgba(15,23,42,0.16)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C81E2B]/40 transition-all duration-200 cursor-pointer group overflow-hidden"
    >
      <div className="p-5 flex flex-col gap-4 flex-1">
        {/* Cabecera */}
        <div className="flex items-start gap-3">
          <Avatar name={client.nombre_completo} />
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-[15px] font-bold text-slate-900 dark:text-white leading-snug truncate">
                {client.nombre_completo}
              </h3>
              {regs.length > 0 ? (
                <span className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-red-50 text-[#C81E2B] border border-red-200/70 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/25">
                  {regs.length} {regs.length === 1 ? 'visita' : 'visitas'}
                </span>
              ) : (
                <span className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-400">
                  Nuevo
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              @{client.nombre_usuario}
              {client.ciudad ? ` · ${client.ciudad}` : ''}
            </p>
          </div>
        </div>

        {/* Datos de contacto */}
        <div className="space-y-2 text-[13px]">
          <div className="flex items-center gap-2.5 text-slate-600 dark:text-slate-300">
            <Mail size={14} className="text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
            <span className="truncate">{client.correo || 'Sin correo'}</span>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <div className="flex items-center gap-2 min-w-0">
              <Phone size={14} className="text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
              <span className={`truncate tabular-nums ${phone ? 'font-medium text-slate-800 dark:text-slate-100' : 'text-xs text-slate-400 dark:text-slate-500'}`}>
                {phone || 'Sin teléfono'}
              </span>
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <CreditCard size={14} className="text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
              <span className={`truncate tabular-nums ${cedula ? 'font-medium text-slate-800 dark:text-slate-100' : 'text-xs text-slate-400 dark:text-slate-500'}`}>
                {cedula || 'Sin cédula'}
              </span>
            </div>
          </div>

          {carros.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap pt-1">
              {carros.slice(0, 2).map(c => (
                <span
                  key={c.id_vehiculo}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200/80 dark:bg-white/[0.06] dark:text-slate-200 dark:border-white/10"
                >
                  <Car size={11} className="text-slate-500 dark:text-slate-400" aria-hidden="true" />
                  <span className="font-mono tracking-wide">{c.placa}</span>
                </span>
              ))}
              {carros.length > 2 && (
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  +{carros.length - 2} más
                </span>
              )}
            </div>
          )}
        </div>

        {/* Resumen uniforme (misma altura en todas las cards) */}
        <div className="mt-auto pt-3 border-t border-slate-100 dark:border-white/[0.07] space-y-3">
          <div className="grid grid-cols-1 min-[360px]:grid-cols-3 divide-y min-[360px]:divide-y-0 min-[360px]:divide-x divide-slate-200/80 dark:divide-white/10 rounded-lg bg-slate-50/90 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.07] py-1 min-[360px]:py-2">
            <div className="px-2 py-1.5 min-[360px]:py-0 text-center min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums truncate">{carros.length}</p>
              <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide truncate">Vehículos</p>
            </div>
            <div className="px-2 py-1.5 min-[360px]:py-0 text-center min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums truncate">{regs.length}</p>
              <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide truncate">Visitas</p>
            </div>
            <div className="px-2 py-1.5 min-[360px]:py-0 text-center min-w-0">
              <p className={`text-sm font-bold tabular-nums truncate ${total > 0 ? 'text-[#C81E2B] dark:text-red-400' : 'text-slate-700 dark:text-slate-300'}`}>
                {fmtMoney(total)}
              </p>
              <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide truncate">Total</p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
              <Clock size={12} className="shrink-0 text-slate-400 dark:text-slate-500" aria-hidden="true" />
              {last ? `Última: ${fmtDate(last.fecha)}` : 'Sin visitas registradas'}
            </span>
            <span className="shrink-0 inline-flex items-center gap-0.5 font-semibold text-slate-700 dark:text-slate-200 group-hover:text-[#C81E2B] dark:group-hover:text-red-400 transition-colors">
              Ver ficha
              <ChevronRight size={14} className="transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}

/* ═══ SKELETON ════════════════════════════════ */
function SkeletonCard() {
  return (
    <div className="h-full bg-white dark:bg-[#161B24] border border-slate-200/90 dark:border-white/10 rounded-xl p-5 space-y-4">
      <div className="flex gap-3">
        <div className="skeleton-d w-11 h-11 rounded-xl shrink-0" />
        <div className="flex-1 space-y-2 pt-0.5">
          <div className="skeleton-d h-4 w-36 rounded" />
          <div className="skeleton-d h-3 w-24 rounded" />
        </div>
      </div>
      <div className="space-y-2">
        <div className="skeleton-d h-3.5 w-48 rounded" />
        <div className="grid grid-cols-2 gap-2">
          <div className="skeleton-d h-3.5 rounded" />
          <div className="skeleton-d h-3.5 rounded" />
        </div>
      </div>
      <div className="skeleton-d h-12 w-full rounded-lg" />
      <div className="flex justify-between">
        <div className="skeleton-d h-3 w-28 rounded" />
        <div className="skeleton-d h-3 w-16 rounded" />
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
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(9);
  const [selected, setSelected] = useState<Usuario | null>(null);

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
    let cancelled = false;
    const base = generarUsuarioDesdeNombre(createForm.nombre_completo);
    if (!base) {
      setCreateForm((f) => (f.nombre_usuario ? { ...f, nombre_usuario: '' } : f));
      return;
    }
    setCreateForm((f) => ({ ...f, nombre_usuario: base }));
    const timer = window.setTimeout(async () => {
      try {
        const { data } = await authApi.sugerirUsuario(createForm.nombre_completo);
        if (!cancelled && data?.nombre_usuario) {
          setCreateForm((f) => ({ ...f, nombre_usuario: data.nombre_usuario }));
          setCreateErrors((e) => ({ ...e, nombre_usuario: '' }));
        }
      } catch {
        /* mantener propuesta local */
      }
    }, 260);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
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
      let d: { enviados: number; programados: number; total: number };
      if (correosFiltrados) {
        if (!correosFiltrados.length) { toast.error('No hay clientes con ese tipo de vehículo'); setOfertaLoading(false); return; }
        const r = await ofertaApi.enviarAEmails(ofertaAsunto.trim(), ofertaMensaje.trim(), correosFiltrados);
        d = r.data as typeof d;
      } else {
        const r = await ofertaApi.enviar(ofertaAsunto.trim(), ofertaMensaje.trim(), ofertaRoles);
        d = r.data as typeof d;
      }
      toast.success(`Campaña programada para ${d.programados} destinatarios. El envío se procesará en segundo plano.`);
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
    setLoading(true);
    try {
      const [uRes, rRes, mRes, fRes] = await Promise.allSettled([
        usuariosApi.list(),
        registrosApi.list(),
        carrosApi.list(),
        isAdmin ? facturasApi.list() : Promise.resolve({ data: [] as Factura[] }),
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
  }, [toast, isAdmin]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  /* GSAP entrada */
  useEffect(() => {
    if (loading || selected) return;
    safeFromTo('.cl-card',
      { y: 20, opacity: 0, scale: 0.97 },
      { y: 0, opacity: 1, scale: 1, stagger: 0.06, duration: 0.45, ease: 'power3.out', clearProps: 'transform' }
    );
  }, [loading, selected]);

  /* Helpers: datos del cliente */
  const regsOf = useCallback((client: Usuario) =>
    regs.filter(r => (
      r.id_cliente != null
        ? r.id_cliente === client.id_usuario
        : r.nombre_cliente === client.nombre_completo
    )), [regs]);

  const carrosOf = useCallback((uid: number) =>
    carros.filter(m => m.id_usuario === uid), [carros]);


  const facturasOf = useCallback((uid: number) =>
    facturas.filter(f => f.id_usuario === uid), [facturas]);

  /* Búsqueda */
  const hasActiveSearch = hasMinSearch(search);
  const filtered = useMemo(() => {
    if (!hasActiveSearch) return clientes;
    return clientes.filter(c => {
      const cedula = c.cedula ?? extractCedula(c.descripcion) ?? '';
      const phone = c.telefono ?? extractPhone(c.descripcion) ?? '';
      const placas = carros.filter(m => m.id_usuario === c.id_usuario).map(m => m.placa);
      return matchesSearch(search, [
        c.nombre_completo,
        c.correo,
        c.nombre_usuario,
        cedula,
        phone,
        c.ciudad,
        ...placas,
      ]);
    });
  }, [clientes, search, hasActiveSearch, carros]);

  const paginated = useMemo(() => paginateItems(filtered, page, pageSize), [filtered, page, pageSize]);

  /* KPIs */
  const clienteIds = useMemo(() => new Set(clientes.map(c => c.id_usuario)), [clientes]);
  const clienteNombres = useMemo(() => new Set(clientes.map(c => c.nombre_completo)), [clientes]);
  const belongsToCliente = (r: Reg) =>
    r.id_cliente != null ? clienteIds.has(r.id_cliente) : clienteNombres.has(r.nombre_cliente);
  const totalVisitas = regs.filter(belongsToCliente).length;
  const now = new Date();
  const visitasMes = regs.filter(r => {
    const d = new Date(toIsoStr(r.fecha) + 'T00:00:00');
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear() && belongsToCliente(r);
  }).length;

  /* Seleccionar cliente */
  const handleSelectClient = (client: Usuario) => {
    setSelected(client);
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
    if (isAdmin) {
      const errUsr = validarUsuario(editForm.nombre_usuario);
      if (errUsr) errs.nombre_usuario = errUsr;
    }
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
        cedula: editForm.cedula.trim() || null,
        telefono: editForm.telefono.trim(),
        ciudad: editForm.ciudad.trim() || null,
        direccion: editForm.direccion.trim() || null,
      };
      if (isAdmin) {
        payload.nombre_usuario = editForm.nombre_usuario.trim();
        if (editForm.correo.trim()) {
          payload.correo = editForm.correo.trim().toLowerCase();
        }
      }
      const { data } = await usuariosApi.update(selected.id_usuario, payload);
      const updated = data as Usuario;
      setClientes(prev => prev.map(u => u.id_usuario === updated.id_usuario ? updated : u));
      if (selected.nombre_completo !== updated.nombre_completo) {
        setRegs(prev => prev.map(r => (
          (r.id_cliente != null && r.id_cliente === updated.id_usuario) || r.nombre_cliente === selected.nombre_completo
            ? { ...r, nombre_cliente: updated.nombre_completo, id_cliente: r.id_cliente ?? updated.id_usuario }
            : r
        )));
      }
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
          regs={regsOf(selected)}
          carros={carrosOf(selected.id_usuario)}
          facturas={facturasOf(selected.id_usuario)}
          canEdit={canEditClients}
          onBack={() => setSelected(null)}
          onEdit={() => openEditModal(selected)}
        />
      ) : (
        <>
          {/* Cabecera */}
          <PageHeader
            section="Trabajo diario · Clientes"
            title="Directorio de clientes"
            description="Encuentra rápidamente datos de contacto, vehículos asociados e historial de órdenes de cada cliente."
            meta={<Badge variant="default">{clientes.length} clientes</Badge>}
            actions={
              canEditClients ? (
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
                  icon={<UserPlus size={15} />}
                >
                  Nuevo cliente
                </Button>
              ) : undefined
            }
          />

          {/* Resumen responsivo */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { label: 'Total clientes', value: clientes.length, icon: Users },
              { label: 'Visitas registradas', value: totalVisitas, icon: Wrench },
              { label: 'Activos este mes', value: visitasMes, icon: TrendingUp },
            ].map(({ label, value, icon: Icon }) => (
              <div key={label} className="metric-card flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{label}</p>
                  <p className="metric-num mt-1">{value}</p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-white/[0.06] flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
                  <Icon size={18} aria-hidden="true" />
                </div>
              </div>
            ))}
          </div>

          {/* Búsqueda */}
          <div className="om-surface p-3.5 flex items-start justify-between gap-3 flex-wrap">
            <div className="w-full sm:flex-1 sm:max-w-lg">
              <div className="search-d w-full">
                <Search size={15} />
                <input
                  className="gm-input-d w-full"
                  placeholder="Buscar por nombre, cédula, teléfono, correo o placa..."
                  value={search}
                  onChange={e => { setSearch(e.target.value); setPage(1); }}
                />
                {search && (
                  <button type="button" onClick={() => { setSearch(''); setPage(1); }} aria-label="Limpiar búsqueda">
                    <X size={14} />
                  </button>
                )}
              </div>
              <SearchMinHint query={search} />
            </div>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0 sm:pt-2.5">
              {filtered.length} {filtered.length === 1 ? 'cliente' : 'clientes'}
            </span>
          </div>

          {/* Grid */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)}
            </div>
          ) : filtered.length === 0 ? (
            <StateBlock
              kind="empty"
              icon={Users}
              title={hasActiveSearch ? 'Sin clientes para esa búsqueda' : 'Todavía no hay clientes registrados'}
              description={
                hasActiveSearch
                  ? 'Prueba buscando por nombre, cédula, celular o placa de su vehículo.'
                  : 'Registra el primer cliente para asociar sus vehículos y órdenes.'
              }
              actionLabel={hasActiveSearch ? 'Limpiar búsqueda' : canEditClients ? 'Nuevo cliente' : undefined}
              onAction={
                hasActiveSearch
                  ? () => setSearch('')
                  : canEditClients
                    ? () => setCreateOpen(true)
                    : undefined
              }
            />
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 items-stretch">
                {paginated.items.map(client => (
                  <div key={client.id_usuario} className="cl-card h-full">
                    <ClienteCard
                      client={client}
                      regs={regsOf(client)}
                      carros={carrosOf(client.id_usuario)}
                      onSelect={() => handleSelectClient(client)}
                    />
                  </div>
                ))}
              </div>
              <Pagination
                total={filtered.length}
                page={paginated.page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
                pageSizeOptions={[9, 18, 36]}
                itemLabel="clientes"
              />
            </>
          )}
        </>
      )}

      {/* ── Modal: Enviar oferta por email ── */}
      <Modal
        open={ofertaOpen}
        onClose={() => { if (!ofertaLoading) { setOfertaOpen(false); setOfertaAsunto(''); setOfertaMensaje(''); setOfertaRoles([2]); setTipoFiltro(''); } }}
        dismissible={!ofertaLoading}
        title="Enviar oferta a clientes"
        size="md"
        footer={
          <>
            <Button variant="secondary" disabled={ofertaLoading} onClick={() => setOfertaOpen(false)}>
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
                    type="button"
                    onClick={() => { setOfertaRoles(prev => active ? prev.filter(r => r !== id) : [...prev, id]); setTipoFiltro(''); }}
                    className="px-3 py-1.5 rounded-lg text-[12px] font-bold transition-all"
                    style={{
                      background: active ? `${color}18` : 'var(--om-surface-alt)',
                      color: active ? color : 'var(--om-muted)',
                      border: `1px solid ${active ? `${color}35` : 'var(--om-border)'}`,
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
                type="button"
                onClick={() => setTipoFiltro('')}
                className="px-3 py-1.5 rounded-lg text-[12px] font-bold transition-all"
                style={{
                  background: !tipoFiltro ? 'rgba(245,158,11,0.15)' : 'var(--om-surface-alt)',
                  color: !tipoFiltro ? '#F59E0B' : 'var(--om-muted)',
                  border: `1px solid ${!tipoFiltro ? 'rgba(245,158,11,0.3)' : 'var(--om-border)'}`,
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
                    type="button"
                    onClick={() => setTipoFiltro(active ? '' : tipo)}
                    className="px-3 py-1.5 rounded-lg text-[12px] font-bold transition-all"
                    style={{
                      background: active ? 'rgba(245,158,11,0.15)' : 'var(--om-surface-alt)',
                      color: active ? '#F59E0B' : 'var(--om-muted)',
                      border: `1px solid ${active ? 'rgba(245,158,11,0.3)' : 'var(--om-border)'}`,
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
              className="gm-input-d w-full rounded-xl px-4 py-3 text-sm resize-none leading-relaxed"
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
        dismissible={!editSaving}
        title="Editar información del cliente"
        size="md"
      >
        <form onSubmit={handleSaveClient} noValidate className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Nombre y apellido *"
              value={editForm.nombre_completo}
              onChange={e => { setEditForm(f => ({ ...f, nombre_completo: prepararNombrePersona(e.target.value) })); setEditErrors(p => ({ ...p, nombre_completo: '' })); }}
              error={editErrors.nombre_completo}
              required
            />
            <Input
              label={isAdmin ? 'Usuario único *' : 'Usuario único (solo administrador)'}
              value={editForm.nombre_usuario}
              disabled={!isAdmin}
              onChange={e => { setEditForm(f => ({ ...f, nombre_usuario: e.target.value })); setEditErrors(p => ({ ...p, nombre_usuario: '' })); }}
              error={editErrors.nombre_usuario}
              required={isAdmin}
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Cédula / RUC / pasaporte"
              inputMode="text"
              maxLength={20}
              placeholder="Cédula, RUC o pasaporte"
              value={editForm.cedula}
              onChange={e => { setEditForm(f => ({ ...f, cedula: prepararDocumentoIdentidad(e.target.value) })); setEditErrors(p => ({ ...p, cedula: '' })); }}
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
        dismissible={!createSaving}
        title="Registrar nuevo cliente"
        size="md"
      >
        <form onSubmit={handleCreateClient} noValidate className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Nombre y apellido *"
              placeholder="Ej. María López"
              value={createForm.nombre_completo}
              onChange={e => { setCreateForm(f => ({ ...f, nombre_completo: prepararNombrePersona(e.target.value) })); setCreateErrors(p => ({ ...p, nombre_completo: '' })); }}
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
              label="Cédula / RUC / pasaporte *"
              inputMode="text"
              maxLength={20}
              placeholder="Cédula, RUC o pasaporte"
              value={createForm.cedula}
              onChange={e => { setCreateForm(f => ({ ...f, cedula: prepararDocumentoIdentidad(e.target.value) })); setCreateErrors(p => ({ ...p, cedula: '' })); }}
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
