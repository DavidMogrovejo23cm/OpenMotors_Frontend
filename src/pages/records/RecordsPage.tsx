import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { VEHICLE_TYPES } from '../../lib/constants';
/* ─────────────────────────────────────────────
   OpenMotors — Órdenes de trabajo
   Estados reales · Nueva Orden · Historial cliente · Reportes
   ───────────────────────────────────────────── */

import { useEffect, useState, useCallback, useRef } from 'react';
import { sanitizarFilaObjeto } from '../../lib/excelSafe';
import { hasMinSearch, matchesSearch } from '../../lib/search';
import SearchMinHint from '../../components/ui/SearchMinHint';
import { paginateItems } from '../../lib/pagination';
import Pagination from '../../components/ui/Pagination';
import { ArchivoPrivadoImg } from '../../components/ui/ArchivoPrivadoImg';
import {
  Search, Wrench, ChevronRight,
  Plus, Printer, Phone, Package, History, X, Gauge,
  UserPlus, Zap, AlertTriangle, CreditCard, MapPin,
  Download, MessageCircle, Calendar, Car, User, Trash2,
} from 'lucide-react';
import { registrosApi, usuariosApi, carrosApi, tiposApi, alertasApi, productosApi, esRutaArchivoPrivado, obtenerUrlArchivoFirmado, type ReporteTrabajosResp, type EstadoAceiteAPI } from '../../lib/api';
import { buildOrderWhatsappUrl } from '../../lib/whatsapp';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../lib/theme';
import {
  fmtDate, fmtMoney, getErrorMsg, ESTADO_REGISTRO, extractPhone, extractCedula, localDay, toIsoStr, escapeHtml,
} from '../../lib/utils';
import {
  evaluarContrasenaFuerte,
  filtrarCelularEc,
  filtrarPlaca,
  prepararDocumentoIdentidad,
  prepararNombrePersona,
  generarUsuarioDesdeNombre,
  validarCedulaRuc,
  validarCelular,
  validarCorreo,
  validarNombreYApellido,
  validarPlacaVehiculo,
} from '../../lib/validaciones';
import PasswordStrengthMeter from '../../components/ui/PasswordStrengthMeter';
import { WORKSHOP_CONTACT } from '../../lib/constants';
import { usePolling } from '../../hooks/usePolling';
import { cleanDescripcion, detalleKind } from '../../lib/detalles';
import type { RegistroDetalle, Usuario, Carro, Tipo, Producto } from '../../types';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import FacturaEditor from '../../components/registros/FacturaEditor';
import {
  PageHeader,
  StateBlock,
  OrderStatusBadge,
  ORDER_STATES,
  getOrderStateMeta,
} from '../../components/ui/WorkshopUI';

/* ─── Variantes para modal de historial ─── */

type BadgeVar = 'warning' | 'info' | 'success' | 'purple' | 'teal' | 'default';
const VARIANT_MAP: Record<number, BadgeVar> = {
  0: 'warning', 1: 'info', 2: 'success', 3: 'purple', 4: 'teal',
};

const isoDateOffset = (days = 0) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return localDay(date);
};

function SkeletonRow() {
  return (
    <tr>
      {[72, 130, 80, 110, 60, 70, 80, 90].map((w, i) => (
        <td key={i} className="px-4 py-3.5">
          <div className="skeleton-d h-3.5 rounded-md" style={{ width: w }} />
        </td>
      ))}
    </tr>
  );
}

/* ─── Buscador con dropdown ─── */
function SearchDropdown<T>({
  label, placeholder, items, selected, onSelect, getLabel, getSubLabel,
}: {
  label: string;
  placeholder: string;
  items: T[];
  selected: T | null;
  onSelect: (item: T) => void;
  getLabel: (item: T) => string;
  getSubLabel?: (item: T) => string;
}) {
  const [theme] = useTheme();
  const isDark  = theme === 'dark';
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);

  const filtered = items.filter((it) =>
    matchesSearch(q, [getLabel(it), getSubLabel ? getSubLabel(it) : undefined])
  );

  return (
    <div className="relative min-w-0 w-full">
      <label className="text-xs font-semibold dark:text-white/50 text-slate-900/50 uppercase tracking-wider block mb-1.5">
        {label}
      </label>
      {selected ? (
        <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-gm-red/10 border border-gm-red/30 min-w-0">
          <div className="min-w-0">
            <p className="text-sm font-bold dark:text-white/90 text-slate-900/90 truncate">{getLabel(selected)}</p>
            {getSubLabel && <p className="text-xs dark:text-white/40 text-slate-900/40 truncate">{getSubLabel(selected)}</p>}
          </div>
          <button type="button" onClick={() => { onSelect(null as unknown as T); setQ(''); }} aria-label="Quitar selección" className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-white/40 hover:text-[#C81E2B] transition-colors shrink-0">
            <X size={14} />
          </button>
        </div>
      ) : (
        <div>
          <div className="relative min-w-0">
            <input
              className="gm-input-d w-full has-suffix !pr-9"
              placeholder={placeholder}
              value={q}
              onChange={(e) => { setQ(e.target.value); setOpen(true); }}
              onFocus={() => setOpen(true)}
              onBlur={() => setTimeout(() => setOpen(false), 150)}
            />
            <Search size={13} className="absolute right-3 top-1/2 -translate-y-1/2 dark:text-white/25 text-slate-900/25 pointer-events-none" />
          </div>
          <SearchMinHint query={q} />
        </div>
      )}
      {open && !selected && filtered.length > 0 && (
        <div className="absolute left-0 right-0 z-50 w-full mt-1 rounded-xl overflow-hidden dark-scroll max-h-52 overflow-y-auto"
          style={{
            background: isDark ? '#1C1C24' : '#FFFFFF',
            border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #E4E7EC',
            boxShadow: isDark ? '0 8px 32px rgba(0,0,0,0.5)' : '0 8px 24px rgba(0,0,0,0.12)',
          }}>
          {filtered.slice(0, 8).map((item, i) => (
            <button
              key={i}
              type="button"
              className="w-full min-h-[44px] text-left px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-white/[0.06] transition-colors border-b border-slate-200 dark:border-white/[0.06] last:border-0"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { onSelect(item); setQ(''); setOpen(false); }}
            >
              <p className="text-sm font-medium dark:text-white/85 text-slate-900/85">{getLabel(item)}</p>
              {getSubLabel && <p className="text-xs dark:text-white/45 text-slate-600">{getSubLabel(item)}</p>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ══════════════════ PÁGINA PRINCIPAL ══════════════════ */
export default function RecordsPage() {
  const pageRef = useRef<HTMLDivElement>(null);
  const toast   = useToast();
  const { user: me, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [theme] = useTheme();
  const isDark  = theme === 'dark';

  /* ─── Estado principal ─── */
  const [registros,  setRegistros]  = useState<RegistroDetalle[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [search,     setSearch]     = useState('');
  const [estadoFlt,  setEstadoFlt]  = useState(() => {
    const param = searchParams.get('estado');
    if (param !== null && ['0', '1', '2', '3'].includes(param)) return Number(param);
    return -1;
  });
  const [updating,   setUpdating]   = useState<number | null>(null);

  /* ─── Datos auxiliares ─── */
  const [usuarios,   setUsuarios]   = useState<Usuario[]>([]);
  const [tipos,      setTipos]      = useState<Tipo[]>([]);
  const [todasCarros, setTodasCarros] = useState<Carro[]>([]);
  const [productos,  setProductos]  = useState<Producto[]>([]);

  /* ─── Nueva Orden ─── */
  const [newOrderOpen,   setNewOrderOpen]   = useState(false);
  const [nCliente,       setNCliente]       = useState<Usuario | null>(null);
  const [nCarro,          setNCarro]          = useState<Carro | null>(null);
  const [nTipo,          setNTipo]          = useState<Tipo | null>(null);
  const [nKm,            setNKm]            = useState('');
  const [nObs,           setNObs]           = useState('');
  const [nPartes,        setNPartes]        = useState<string[]>([]);
  const [nFecha,         setNFecha]         = useState(isoDateOffset());
  const [nFechaEntrega,  setNFechaEntrega]  = useState(isoDateOffset(1));
  const [nMecanicoId,    setNMecanicoId]    = useState('');
  const [creatingOrder,  setCreatingOrder]  = useState(false);

  /* ─── Vista Reporte de Trabajos por Período (RF-54 / HU-65) ─── */
  const [vista, setVista] = useState<'ordenes' | 'reporte'>('ordenes');
  const [repInicio, setRepInicio] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return localDay(d);
  });
  const [repFin, setRepFin] = useState(isoDateOffset());
  const [repEstado, setRepEstado] = useState<string>('');
  const [repMecanico, setRepMecanico] = useState<string>('');
  const [repTipo, setRepTipo] = useState<string>('');
  const [repData, setRepData] = useState<ReporteTrabajosResp | null>(null);
  const [repLoading, setRepLoading] = useState(false);
  const [repError, setRepError] = useState('');

  /* ─── Búsqueda por placa + creación rápida ─── */
  const [plateQuery,    setPlateQuery]    = useState('');
  const [showQuick,     setShowQuick]     = useState(false);
  const [creatingQuick, setCreatingQuick] = useState(false);
  const [qNombre,       setQNombre]       = useState('');
  const [qCorreo,       setQCorreo]       = useState('');
  const [qContrasena,   setQContrasena]   = useState('');
  const [qTelefono,     setQTelefono]     = useState('');
  const [qCedula,       setQCedula]       = useState('');
  const [qDireccion,    setQDireccion]    = useState('');
  const [qMarca,        setQMarca]        = useState('');
  const [qModelo,       setQModelo]       = useState('');
  const [qTipoCarro,     setQTipoCarro]     = useState('Otro');
  const [nCarroAceite,   setNCarroAceite]   = useState<EstadoAceiteAPI | null>(null);

  /* ─── Editor de factura (mano de obra + repuestos) ─── */
  const [facturaTarget,  setFacturaTarget]  = useState<RegistroDetalle | null>(null);
  const [, setFacturaCompletar] = useState(false);

  /* ─── Historial cliente ─── */
  const [historyOpen,   setHistoryOpen]   = useState(false);
  const [historyName,   setHistoryName]   = useState('');
  const [clientHistory, setClientHistory] = useState<RegistroDetalle[]>([]);

  /* ─── Estado de impresión (evita doble clic y muestra feedback) ─── */
  const [printingId,     setPrintingId]     = useState<number | null>(null);

  /* ─── Expandir info de cliente ─── */
  const [expandedRecords, setExpandedRecords] = useState<number[]>([]);

  /* ─── Eliminación controlada de orden (solo Pendiente o En proceso) ─── */
  const [deleteTarget,  setDeleteTarget]  = useState<RegistroDetalle | null>(null);
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [deletingOrder, setDeletingOrder] = useState(false);

  const canDeleteOrder = useCallback(
    (r: RegistroDetalle) => isAdmin && (r.estado === 0 || r.estado === 1),
    [isAdmin],
  );

  const abrirModalEliminarOrden = (r: RegistroDetalle) => {
    if (!canDeleteOrder(r)) return;
    setDeleteConfirmed(false);
    setDeleteTarget(r);
  };

  const cerrarModalEliminarOrden = () => {
    if (deletingOrder) return;
    setDeleteTarget(null);
    setDeleteConfirmed(false);
  };

  const confirmarEliminarOrden = async () => {
    if (!deleteTarget || !isAdmin || !deleteConfirmed) return;
    setDeletingOrder(true);
    try {
      const targetId = deleteTarget.id_registro;
      await registrosApi.remove(targetId);
      setRegistros(prev => prev.filter(item => item.id_registro !== targetId));
      setDeleteTarget(null);
      setDeleteConfirmed(false);
      window.dispatchEvent(new CustomEvent('gm:notifications:refresh'));
      toast.success(`Orden #${targetId} eliminada correctamente`);
    } catch (err) {
      toast.error(getErrorMsg(err));
    } finally {
      setDeletingOrder(false);
    }
  };

  /* ─── Carga de datos (con reintento para Render cold start) ─── */
  const fetchData = useCallback(async (silent = false) => {
    if (silent) {
      try {
        const { data } = await registrosApi.summary();
        const resumen = data as RegistroDetalle[];
        setRegistros(prev => resumen.map(actual => ({
          ...prev.find(old => old.id_registro === actual.id_registro),
          ...actual,
        })));
      } catch { /* conserva los datos visibles si la red esta temporalmente lenta */ }
      return;
    }
    if (!silent) setLoading(true);
    for (let intento = 1; intento <= 3; intento++) {
      try {
        const [rRes, uRes, mRes, tRes, pRes] = await Promise.allSettled([
          registrosApi.list(),
          usuariosApi.list(),
          carrosApi.list(),
          tiposApi.list(),
          productosApi.list(),
        ]);
        if (rRes.status === 'fulfilled') setRegistros(rRes.value.data as RegistroDetalle[]);
        if (uRes.status === 'fulfilled') setUsuarios(uRes.value.data as Usuario[]);
        if (mRes.status === 'fulfilled') setTodasCarros(mRes.value.data as Carro[]);
        if (tRes.status === 'fulfilled') setTipos(tRes.value.data as Tipo[]);
        if (pRes.status === 'fulfilled') setProductos(pRes.value.data as Producto[]);
        // Si usuarios respondió (aunque sea vacío) → conexión OK, salir
        if (uRes.status === 'fulfilled' || intento === 3) break;
      } catch (err) {
        if (intento === 3 && !silent) toast.error(getErrorMsg(err));
      }
      // Esperar antes del siguiente reintento
      if (intento < 3) await new Promise(r => setTimeout(r, 3000 * intento));
    }
    if (!silent) setLoading(false);
  }, [toast]);

  useEffect(() => { fetchData(false); }, [fetchData]);

  /* Refresco silencioso: actualiza datos sin re-animar la UI */
  usePolling(() => fetchData(true), { intervalMs: 120_000 });

  /* Estado de aceite (nube) del vehículo seleccionado → sugerencia de cambio de aceite */
  const idCarroSeleccionado = nCarro?.id_vehiculo;
  useEffect(() => {
    if (!idCarroSeleccionado) { setNCarroAceite(null); return; }
    alertasApi.estadoCarro(idCarroSeleccionado)
      .then(({ data }) => {
        const st = Array.isArray(data) && data.length > 0 ? data[0] : null;
        setNCarroAceite(st);
      })
      .catch(() => setNCarroAceite(null));
  }, [idCarroSeleccionado]);

  /* Abrir modal de nueva orden o aplicar filtro de estado cuando llega desde accesos del panel */
  useEffect(() => {
    const nueva = searchParams.get('nueva');
    const estParam = searchParams.get('estado');
    if (estParam !== null && ['0', '1', '2', '3'].includes(estParam)) {
      setEstadoFlt(Number(estParam));
      setPage(1);
    }
    if (nueva === '1' && isAdmin) {
      setNewOrderOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('nueva');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, isAdmin]);

  /* ─── Avanzar estado ─── */
  const cambiarEstado = async (id: number, nuevoEstado: number) => {
    setUpdating(id);
    try {
      const { data } = await registrosApi.estado(id, nuevoEstado);
      setRegistros((prev) =>
        prev.map((r) => r.id_registro === id ? data as RegistroDetalle : r),
      );
      toast.success('Estado actualizado');
    } catch (err) { toast.error(getErrorMsg(err)); }
    finally { setUpdating(null); }
  };

  /* ─── Abrir editor de factura (agregar/editar repuestos en cualquier momento) ─── */
  const abrirFactura = (reg: RegistroDetalle, completar = false) => {
    setFacturaTarget(reg); setFacturaCompletar(completar);
  };

  /* ─── Tras guardar la factura ─── */
  const onFacturaGuardada = (total: number, completo: boolean) => {
    const id = facturaTarget?.id_registro;
    setRegistros(prev => prev.map(r =>
      r.id_registro === id
        ? { ...r, costo_total: total, estado: completo && r.estado < 2 ? 2 : r.estado }
        : r));
    setFacturaTarget(null); setFacturaCompletar(false);
    fetchData();   // refrescar stock/totales reales del backend
  };

  /* ─── Crear nueva orden ─── */
  const resetNewOrder = () => {
    setNCliente(null); setNCarro(null); setNTipo(null);
    setNKm(''); setNObs(''); setNPartes([]);
    setNFecha(isoDateOffset()); setNFechaEntrega(isoDateOffset(1));
    setNMecanicoId('');
    setPlateQuery(''); setShowQuick(false);
    setQNombre(''); setQCorreo(''); setQContrasena(''); setQTelefono(''); setQCedula(''); setQDireccion('');
    setQMarca(''); setQModelo(''); setQTipoCarro('Otro');
  };

  const togglePartes = (parte: string) =>
    setNPartes(prev => prev.includes(parte) ? prev.filter(p => p !== parte) : [...prev, parte]);

  /* Selecciona un carro por placa → fija carro + su propietario */
  const selectCarroByPlate = (m: Carro) => {
    setNCarro(m);
    setNKm(String(m.kilometraje ?? ''));
    setNCliente(usuarios.find(u => u.id_usuario === m.id_usuario) ?? null);
    setPlateQuery('');
    setShowQuick(false);
  };

  /* Tipo por defecto cuando no se elige uno (DB exige id_tipo): Diagnóstico/Revisión/primero */
  const tipoPorDefecto = (): Tipo | null => {
    if (!tipos.length) return null;
    const pref = ['diagn', 'revis', 'general', 'mantenim'];
    for (const p of pref) {
      const t = tipos.find(x => x.nombre.toLowerCase().includes(p));
      if (t) return t;
    }
    return tipos[0];
  };

  /* Crear cliente + vehículo */
  const crearRapido = async () => {
    const errPlaca = validarPlacaVehiculo(plateQuery);
    if (errPlaca) { toast.error(errPlaca); return; }
    const errNom = validarNombreYApellido(qNombre);
    if (errNom) { toast.error(errNom); return; }
    const errTel = validarCelular(qTelefono, true);
    if (errTel) { toast.error(errTel); return; }
    const errCed = validarCedulaRuc(qCedula, true);
    if (errCed) { toast.error(errCed); return; }
    if (!qDireccion.trim() || qDireccion.trim().length < 4) {
      toast.error('Ingresa una dirección válida (mínimo 4 caracteres)');
      return;
    }
    if (qCorreo.trim()) {
      const errCorreo = validarCorreo(qCorreo, true);
      if (errCorreo) { toast.error(errCorreo); return; }
    }
    if (!qMarca.trim() || qMarca.trim().length < 2 || !qModelo.trim()) {
      toast.error('Marca y modelo del vehículo son obligatorios');
      return;
    }
    const pwdEval = evaluarContrasenaFuerte(qContrasena);
    if (!qContrasena || !pwdEval.valida) {
      toast.error(pwdEval.mensajeError || 'Ingresa una contraseña segura (8+ caracteres, mayúscula, minúscula y número)');
      return;
    }
    setCreatingQuick(true);
    try {
      const base = generarUsuarioDesdeNombre(qNombre) || 'cliente';
      const correoReal = qCorreo.trim().toLowerCase();
      const correo = correoReal
        ? correoReal
        : `${base}.${plateQuery.trim().toLowerCase().replace(/[^a-z0-9]/gi, '')}@openmotors.ec`;
      const clienteRegistrado = (await usuariosApi.createClient({
        nombre_completo: qNombre.trim(),
        correo,
        contrasena: qContrasena,
        cedula: qCedula.trim(),
        telefono: qTelefono.trim(),
        direccion: qDireccion.trim(),
        ciudad: 'Ecuador',
      })).data;
      const nuevo = clienteRegistrado.usuario;
      // 3. Crear el carro a su nombre
      const { data: nuevoCarro } = await carrosApi.create({
        placa:       plateQuery.trim().toUpperCase(),
        marca:       qMarca.trim(),
        modelo:      qModelo.trim(),
        anio:        new Date().getFullYear(),
        tipo_vehiculo:   qTipoCarro,
        kilometraje: 0,
        id_usuario:  nuevo.id_usuario,
      });

      toast.success(`Cliente @${nuevo.nombre_usuario} y vehículo creados`);
      // Refrescar listas y seleccionar
      const [uRes, mRes] = await Promise.allSettled([usuariosApi.list(), carrosApi.list()]);
      if (uRes.status === 'fulfilled') setUsuarios(uRes.value.data as Usuario[]);
      if (mRes.status === 'fulfilled') setTodasCarros(mRes.value.data as Carro[]);
      setNCarro(nuevoCarro as Carro);
      setNCliente(nuevo);
      setNKm('0');
      setShowQuick(false);
      setPlateQuery('');
    } catch (err) { toast.error(getErrorMsg(err)); }
    finally { setCreatingQuick(false); }
  };

  const createOrder = async () => {
    if (!nCarro || nKm.trim() === '' || !me) {
      toast.error('Selecciona un vehículo (por placa) e ingresa el kilometraje');
      return;
    }
    const kmNum = Number(nKm);
    if (!Number.isInteger(kmNum) || kmNum < 0) {
      toast.error('Ingresa un kilometraje válido (número entero mayor o igual a 0)');
      return;
    }
    if (!nFecha || (nFechaEntrega && nFechaEntrega < nFecha)) {
      toast.error('La entrega estimada no puede ser anterior a la fecha de ingreso');
      return;
    }
    const cliente = nCliente ?? usuarios.find(u => u.id_usuario === nCarro.id_usuario);
    const tipo    = nTipo ?? tipoPorDefecto();
    if (!cliente || !tipo) {
      toast.error('Falta el propietario del vehículo o no hay tipos de servicio configurados');
      return;
    }
    setCreatingOrder(true);
    try {
      const recomendadosTxt = nPartes.length ? `Servicios sugeridos: ${nPartes.join(', ')}.` : '';
      const descripcionDetalle = nTipo ? tipo.nombre : 'Ingreso / diagnóstico';
      const obsFinal = [recomendadosTxt, nObs.trim()].filter(Boolean).join(' ')
        || 'Sin observaciones adicionales';

      const idEncargadoPayload = nMecanicoId
        ? Number(nMecanicoId)
        : (isAdmin ? null : me.id_usuario);

      const created = await registrosApi.create({
        flujo_integrado: true,
        idCliente:   cliente.id_usuario,
        idEncargado: idEncargadoPayload,
        id_vehiculo: nCarro.id_vehiculo,
        idTipo:      tipo.id_tipo,
        estado:      0, // pendiente hasta comenzar el trabajo
        fecha:        nFecha,
        fechaEntregaEstimada: nFechaEntrega || null,
        observaciones: obsFinal,
        kilometraje: kmNum,
        detalles: [{
          cantidad:        1,
          idProducto:      null,
          descripcion:     recomendadosTxt ? `${descripcionDetalle} (${nPartes.join(', ')})` : descripcionDetalle,
          precioUnitario:  0,
        }],
      });
      window.dispatchEvent(new CustomEvent('gm:notifications:refresh'));
      toast.success('Orden creada · Completa su recepción');
      navigate(`/ordenes/${created.data.id_registro}`);
      setNewOrderOpen(false);
      resetNewOrder();
      fetchData();
    } catch (err) { toast.error(getErrorMsg(err)); }
    finally { setCreatingOrder(false); }
  };

  /* ─── Nota de venta profesional ─── */
  const printOrder = async (r: RegistroDetalle) => {
    if (printingId !== null) return;            // evitar doble clic
    setPrintingId(r.id_registro);
    let deferredClear = false;
    try {
      const w = window.open('', '_blank', 'width=900,height=760');
      if (!w) {
        toast.error('Activa las ventanas emergentes para imprimir');
        return;
      }

      // Datos del cliente
      const cli  = usuarios.find(u => u.id_usuario === r.id_cliente)
        ?? usuarios.find(u => u.nombre_completo === r.nombre_cliente);
      const mec  = usuarios.find(u => u.nombre_completo === r.nombre_encargado);
      const ciCli = r.cliente_cedula || cli?.cedula || (cli ? extractCedula(cli.descripcion) : null);
      const telCli = r.cliente_telefono || cli?.telefono || (cli ? extractPhone(cli.descripcion) : null);
      const correoCli = r.cliente_correo || cli?.correo || null;
      const direccionCli = r.cliente_direccion || cli?.direccion || cli?.ciudad || null;

      // Cargar detalles para desglose mano/repuesto solo cuando existe factura asociada
      let detalles: Array<{descripcion:string|null;subtotal:number;idProducto?:number|null;cantidad?:number}> = [];
      if (r.id_factura != null) {
        try { const res = await registrosApi.detalles(r.id_factura); detalles = (res.data as typeof detalles) ?? []; } catch { /* sin desglose */ }
      }

      let manoRows = '', repRows = '', descRows = '', manoTotal = 0, repTotal = 0, descTotal = 0;
      for (const d of detalles) {
        const sub = Number(d.subtotal ?? 0);
        const desc = escapeHtml(cleanDescripcion(d.descripcion) || 'Detalle');
        const cant = Number(d.cantidad ?? 1);
        const kind = detalleKind(d);
        if (kind === 'descuento') {
          descTotal += sub;
          descRows += `<tr><td>${desc}</td><td class="num">${cant}</td><td class="num">${fmtMoney(sub/cant)}</td><td class="num"><b>${fmtMoney(sub)}</b></td></tr>`;
        } else if (kind === 'repuesto') {
          repTotal += sub;
          repRows += `<tr><td>${desc}</td><td class="num">${cant}</td><td class="num">${fmtMoney(sub/cant)}</td><td class="num"><b>${fmtMoney(sub)}</b></td></tr>`;
        } else {
          manoTotal += sub;
          manoRows += `<tr><td>${desc}</td><td class="num">${cant}</td><td class="num">${fmtMoney(sub/cant)}</td><td class="num"><b>${fmtMoney(sub)}</b></td></tr>`;
        }
      }
      const totalImpreso = detalles.length > 0
        ? manoTotal + repTotal + descTotal
        : Number(r.costo_total ?? 0);

      // Convertir logo a base64 data-URL para que funcione en APK (donde origin = https://localhost
      // y el print window es un WebView separado sin acceso al servidor Capacitor local).
      let logoUrl = `${window.location.origin}/brand/open-motor-logo.png`;
      try {
        const logoResp = await fetch(`${window.location.origin}/brand/open-motor-logo.png`);
        if (logoResp.ok) {
          const blob = await logoResp.blob();
          logoUrl = await new Promise<string>((res, rej) => {
            const fr = new FileReader();
            fr.onload  = () => res(fr.result as string);
            fr.onerror = rej;
            fr.readAsDataURL(blob);
          });
        }
      } catch { /* keep URL fallback */ }

      let carroFotoUrl = '';
      if (
        r.ruta_imagen_vehiculo &&
        r.ruta_imagen_vehiculo !== 'Desconocido' &&
        r.ruta_imagen_vehiculo.trim() !== ''
      ) {
        try {
          const { url } = await obtenerUrlArchivoFirmado(r.ruta_imagen_vehiculo);
          if (url && !esRutaArchivoPrivado(url)) {
            carroFotoUrl = url;
          }
        } catch {
          carroFotoUrl = '';
        }
      }

      if (w.closed) return;

      const estLabel = ESTADO_REGISTRO[r.estado]?.label ?? '—';
      const hasDesglose = manoRows || repRows || descRows;

      w.document.write(`<!DOCTYPE html><html lang="es"><head>
      <meta charset="UTF-8">
      <title>OpenMotors — Nota de Venta #${escapeHtml(r.id_registro)}</title>
      <link rel="preconnect" href="https://fonts.googleapis.com">
      <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700;900&family=Inter:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
      <style>
        *{box-sizing:border-box;margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        body{font-family:'Inter',sans-serif;background:#fff;color:#0F172A;max-width:800px;margin:0 auto;padding:28px 32px}
        /* ── BOTON CERRAR MÓVIL ── */
        .close-btn { position:fixed; top:16px; left:16px; background:rgba(12,12,16,0.9); color:#fff; border:none; padding:10px 16px; border-radius:12px; font-weight:800; font-size:13px; z-index:9999; display:flex; align-items:center; gap:6px; font-family:'Inter',sans-serif; cursor:pointer; box-shadow:0 8px 20px rgba(0,0,0,0.3); }
        .close-btn:active { transform:scale(0.95); }
        /* ── HEADER ── */
        .header{background:linear-gradient(135deg,#0C0C10 0%,#1A1A22 100%);border-radius:18px;padding:22px 28px;display:flex;justify-content:space-between;align-items:center;gap:16px;margin-top:20px;}
        .logo-wrap{display:flex;align-items:center;gap:16px}
        .logo-wrap img{width:70px;height:70px;object-fit:contain;filter:brightness(1.15) drop-shadow(0 0 12px rgba(225,20,40,0.5))}
        .brand-text{}
        .brand-name{font-family:'Playfair Display',serif;font-size:28px;font-weight:900;color:#fff;line-height:1}
        .brand-name em{color:#E11428;font-style:normal}
        .brand-sub{font-size:10px;letter-spacing:.25em;text-transform:uppercase;color:rgba(255,255,255,.35);margin-top:5px}
        .nota-badge{text-align:right}
        .nota-badge .nota-label{font-family:'Playfair Display',serif;font-size:13px;font-weight:700;color:#F59E0B;letter-spacing:.08em;text-transform:uppercase}
        .nota-badge .nota-num{font-size:26px;font-weight:900;color:#fff;line-height:1.1}
        .nota-badge .nota-date{font-size:10px;color:rgba(255,255,255,.4);margin-top:4px}
        /* ── ESTADO ── */
        .estado-bar{display:flex;align-items:center;justify-content:space-between;background:#F8FAFC;border:1px solid #EEF1F5;border-radius:10px;padding:10px 18px;margin:16px 0}
        .estado-chip{font-size:11px;font-weight:800;padding:4px 12px;border-radius:99px;background:rgba(16,185,129,.12);color:#059669;border:1px solid rgba(16,185,129,.2)}
        /* ── GRID INFO ── */
        .section-title{font-size:10px;font-weight:800;letter-spacing:.2em;text-transform:uppercase;color:#94A3B8;margin:18px 0 8px}
        .info-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px}
        .info-field{background:#F8FAFC;border:1px solid #EEF1F5;border-radius:10px;padding:11px 14px}
        .info-field label{font-size:9px;text-transform:uppercase;letter-spacing:.15em;color:#94A3B8;display:block;margin-bottom:4px;font-weight:700}
        .info-field span{font-size:14px;font-weight:800;color:#0F172A}
        .full{grid-column:1/-1}
        .plate{font-family:'Courier New',monospace;font-size:15px;font-weight:900;letter-spacing:2.5px;background:#0C0C10;color:#fff;padding:3px 10px;border-radius:5px;display:inline-block}
        /* ── TABLA SERVICIOS ── */
        .sec-header{display:flex;align-items:center;gap:8px;padding:8px 14px;border-radius:8px 8px 0 0;margin-top:14px}
        .sec-header.mo{background:linear-gradient(90deg,rgba(59,130,246,.15),rgba(59,130,246,.04))}
        .sec-header.rep{background:linear-gradient(90deg,rgba(245,158,11,.15),rgba(245,158,11,.04))}
        .sec-header.desc{background:linear-gradient(90deg,rgba(16,185,129,.15),rgba(16,185,129,.04))}
        .sec-icon{width:8px;height:20px;border-radius:3px}
        .sec-icon.mo{background:#3B82F6}
        .sec-icon.rep{background:#F59E0B}
        .sec-icon.desc{background:#10B981}
        .sec-label{font-size:10px;font-weight:900;letter-spacing:.18em;text-transform:uppercase}
        .sec-label.mo{color:#3B82F6}
        .sec-label.rep{color:#F59E0B}
        .sec-label.desc{color:#059669}
        .sec-sub{font-size:11px;font-weight:700;margin-left:auto}
        .sec-sub.mo{color:#3B82F6}
        .sec-sub.rep{color:#F59E0B}
        .sec-sub.desc{color:#059669}
        table{width:100%;border-collapse:collapse;font-size:12px}
        thead th{font-size:9px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#94A3B8;padding:6px 10px;text-align:left;border-bottom:1px solid #EEF1F5}
        thead th.num{text-align:right}
        tbody tr td{padding:7px 10px;border-bottom:1px dashed #F1F5F9;color:#0F172A}
        tbody tr:last-child td{border-bottom:none}
        .num{text-align:right}
        tbody tr.mo-row td:first-child{border-left:3px solid #3B82F6;padding-left:9px}
        tbody tr.rep-row td:first-child{border-left:3px solid #F59E0B;padding-left:9px}
        tbody tr.desc-row td:first-child{border-left:3px solid #10B981;padding-left:9px}
        /* ── TOTALES ── */
        .totals-wrap{margin-top:16px;display:grid;grid-template-columns:1fr 1fr 1.4fr;gap:10px}
        .total-box{border-radius:12px;padding:14px 16px}
        .total-box.mo{background:rgba(59,130,246,.07);border:1px solid rgba(59,130,246,.2)}
        .total-box.rep{background:rgba(245,158,11,.07);border:1px solid rgba(245,158,11,.2)}
        .total-box.grand{background:linear-gradient(135deg,#E11428,#B91C1C);border:none}
        .total-box .tlabel{font-size:9px;font-weight:800;letter-spacing:.15em;text-transform:uppercase;opacity:.65;color:#0F172A}
        .total-box.grand .tlabel{color:#fff}
        .total-box .tval{font-size:20px;font-weight:900;margin-top:4px}
        .total-box.mo .tval{color:#3B82F6}
        .total-box.rep .tval{color:#F59E0B}
        .total-box.grand .tval{color:#fff;font-size:26px}
        /* ── MECÁNICO ── */
        .mec-bar{display:flex;align-items:center;gap:12px;background:#F8FAFC;border:1px solid #EEF1F5;border-radius:10px;padding:11px 16px;margin-top:14px}
        .mec-avatar{width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg,#E11428,#B91C1C);display:flex;align-items:center;justify-content:center;color:#fff;font-size:15px;font-weight:900;flex-shrink:0}
        .mec-info{}
        .mec-role{font-size:9px;font-weight:800;letter-spacing:.15em;text-transform:uppercase;color:#94A3B8}
        .mec-name{font-size:14px;font-weight:800;color:#0F172A}
        .mec-email{font-size:11px;color:#64748B;margin-top:1px}
        /* ── THANKS ── */
        .thanks{margin-top:22px;text-align:center;padding:18px 20px;background:linear-gradient(135deg,#0C0C10,#1A1A22);border-radius:12px}
        .thanks-main{font-family:'Playfair Display',serif;font-size:17px;font-weight:700;color:#F59E0B;letter-spacing:.04em}
        .thanks-sub{font-size:11px;color:rgba(255,255,255,.4);margin-top:4px}
        /* ── FOOTER ── */
        .foot{display:flex;justify-content:space-between;align-items:center;margin-top:14px;padding-top:12px;border-top:1px solid #EEF1F5;font-size:10px;color:#CBD5E1}
      @media print{ body{padding:12px;margin-top:0} @page{margin:.5cm;size:A4} .no-print{display:none !important} .header{margin-top:0} }
      </style></head><body>

      <!-- BOTON CERRAR PARA APK -->
      <button class="close-btn no-print" onclick="window.close(); if(window.history.length>1) window.history.back();">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg> Volver
      </button>

      <!-- HEADER -->
      <div class="header">
        <div class="logo-wrap">
          <img src="${escapeHtml(logoUrl)}" alt="OpenMotors">
          <div class="brand-text">
            <div class="brand-name">Open <em>Motors</em></div>
            <div class="brand-sub">Cuenca · Ecuador · Est. 2022</div>
          </div>
        </div>
        <div class="nota-badge">
          <div class="nota-label">Nota de Venta</div>
          <div class="nota-num">#${escapeHtml(r.id_registro)}</div>
          <div class="nota-date">${escapeHtml(fmtDate(r.fecha))}</div>
        </div>
      </div>

      <!-- FOTO CARRO + PLACA -->
      ${carroFotoUrl ? `
      <div style="position:relative;border-radius:14px;overflow:hidden;height:140px;margin:14px 0;border:1px solid #EEF1F5">
        <img src="${escapeHtml(carroFotoUrl)}" alt="${escapeHtml(r.placa ?? 'Vehículo')}" style="width:100%;height:100%;object-fit:cover;display:block" onerror="this.parentElement.style.display='none'">
        <div style="position:absolute;inset:0;background:linear-gradient(to right,rgba(12,12,16,0.85) 0%,rgba(12,12,16,0.3) 60%,transparent 100%)"></div>
        <div style="position:absolute;inset:0;padding:16px 20px;display:flex;flex-direction:column;justify-content:flex-end">
          <span style="font-family:'Courier New',monospace;font-size:20px;font-weight:900;letter-spacing:3px;color:#fff;text-shadow:0 2px 8px rgba(0,0,0,0.5)">${escapeHtml(r.placa ?? '—')}</span>
          <span style="font-size:13px;font-weight:700;color:rgba(255,255,255,0.75);margin-top:3px">${escapeHtml(r.marca_vehiculo ?? '')} ${escapeHtml(r.modelo_vehiculo ?? '')} · ${escapeHtml(r.tipo_servicio ?? 'Servicio')}</span>
        </div>
        <span style="position:absolute;top:14px;right:14px;font-size:10px;font-weight:800;padding:4px 10px;border-radius:99px;background:rgba(12,12,16,0.6);color:rgba(255,255,255,0.75);letter-spacing:.1em;text-transform:uppercase;backdrop-filter:blur(4px)">${escapeHtml(estLabel)}</span>
      </div>
      ` : `
      <div class="estado-bar">
        <span style="font-size:12px;font-weight:700;color:#64748B">${escapeHtml(r.tipo_servicio ?? 'Servicio de taller')}</span>
        <span class="plate">${escapeHtml(r.placa ?? '—')}</span>
        <span class="estado-chip">${escapeHtml(estLabel)}</span>
      </div>`}

      <!-- DATOS CLIENTE -->
      <div class="section-title">Información del cliente</div>
      <div class="info-grid">
        <div class="info-field"><label>Cliente</label><span style="font-size:15px">${escapeHtml(r.nombre_cliente ?? '—')}</span></div>
        <div class="info-field"><label>Vehículo</label><span>${escapeHtml(r.marca_vehiculo ?? '')} ${escapeHtml(r.modelo_vehiculo ?? '')}</span></div>
        ${ciCli ? `<div class="info-field"><label>Cédula / RUC</label><span>${escapeHtml(ciCli)}</span></div>` : ''}
        ${telCli ? `<div class="info-field"><label>Teléfono</label><span>${escapeHtml(telCli)}</span></div>` : ''}
        ${correoCli ? `<div class="info-field full"><label>Correo</label><span style="font-size:12px;word-break:break-word">${escapeHtml(correoCli)}</span></div>` : ''}
        ${direccionCli ? `<div class="info-field full"><label>Dirección</label><span style="font-size:12px;line-height:1.5">${escapeHtml(direccionCli)}</span></div>` : ''}
        ${r.kilometraje ? `<div class="info-field"><label>Kilometraje</label><span>${escapeHtml(r.kilometraje.toLocaleString('es-EC'))} km</span></div>` : ''}
        <div class="info-field"><label>Fecha de ingreso</label><span>${escapeHtml(fmtDate(r.fecha))}</span></div>
        ${r.fecha_entrega_estimada ? `<div class="info-field"><label>Entrega estimada</label><span>${escapeHtml(fmtDate(r.fecha_entrega_estimada))}</span></div>` : ''}
        ${r.fecha_completado ? `<div class="info-field"><label>Finalizada</label><span>${escapeHtml(fmtDate(r.fecha_completado))}</span></div>` : ''}
        ${r.fecha_entregado ? `<div class="info-field"><label>Entregado</label><span>${escapeHtml(fmtDate(r.fecha_entregado))}</span></div>` : ''}
        ${r.fecha_facturado ? `<div class="info-field"><label>Facturado</label><span>${escapeHtml(fmtDate(r.fecha_facturado))}</span></div>` : ''}
        ${r.descripcion ? `<div class="info-field full"><label>Fallas reportadas</label><span style="font-weight:500;font-size:12px;line-height:1.5">${escapeHtml(r.descripcion)}</span></div>` : ''}
        ${r.observaciones && r.observaciones !== r.descripcion ? `<div class="info-field full"><label>Observaciones generales</label><span style="font-weight:500;font-size:12px;line-height:1.5">${escapeHtml(r.observaciones)}</span></div>` : ''}
      </div>

      <!-- DETALLE DE SERVICIOS -->
      ${hasDesglose ? `
      <div class="section-title">Detalle del servicio</div>
      ${manoRows ? `
      <div class="sec-header mo">
        <div class="sec-icon mo"></div>
        <span class="sec-label mo">Mano de obra</span>
        <span class="sec-sub mo">${escapeHtml(fmtMoney(manoTotal))}</span>
      </div>
      <table><thead><tr><th>Descripción</th><th class="num">Cant.</th><th class="num">P. Unit.</th><th class="num">Subtotal</th></tr></thead>
      <tbody>${manoRows.replace(/<tr>/g,'<tr class="mo-row">')}</tbody></table>` : ''}
      ${repRows ? `
      <div class="sec-header rep">
        <div class="sec-icon rep"></div>
        <span class="sec-label rep">Repuestos</span>
        <span class="sec-sub rep">${escapeHtml(fmtMoney(repTotal))}</span>
      </div>
      <table><thead><tr><th>Descripción</th><th class="num">Cant.</th><th class="num">P. Unit.</th><th class="num">Subtotal</th></tr></thead>
      <tbody>${repRows.replace(/<tr>/g,'<tr class="rep-row">')}</tbody></table>` : ''}
      ${descRows ? `
      <div class="sec-header desc">
        <div class="sec-icon desc"></div>
        <span class="sec-label desc">Descuento histórico</span>
        <span class="sec-sub desc">${escapeHtml(fmtMoney(descTotal))}</span>
      </div>
      <table><thead><tr><th>Descripción</th><th class="num">Cant.</th><th class="num">Valor</th><th class="num">Subtotal</th></tr></thead>
      <tbody>${descRows.replace(/<tr>/g,'<tr class="desc-row">')}</tbody></table>` : ''}
      <div class="totals-wrap">
        ${manoRows ? `<div class="total-box mo"><div class="tlabel">Mano de obra</div><div class="tval">${escapeHtml(fmtMoney(manoTotal))}</div></div>` : '<div></div>'}
        ${repRows  ? `<div class="total-box rep"><div class="tlabel">Repuestos</div><div class="tval">${escapeHtml(fmtMoney(repTotal))}</div></div>` : '<div></div>'}
        <div class="total-box grand"><div class="tlabel">Total del servicio</div><div class="tval">${escapeHtml(fmtMoney(totalImpreso))}</div></div>
      </div>
      ` : `
      <div style="margin-top:16px;background:linear-gradient(135deg,#E11428,#B91C1C);border-radius:14px;padding:18px 24px;display:flex;justify-content:space-between;align-items:center;color:#fff">
        <span style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;opacity:.85">Total del servicio</span>
        <span style="font-size:32px;font-weight:900;letter-spacing:-1px">${escapeHtml(fmtMoney(totalImpreso))}</span>
      </div>`}

      <!-- MECÁNICO -->
      ${r.nombre_encargado ? `
      <div class="mec-bar">
        <div class="mec-avatar">${escapeHtml((r.nombre_encargado ?? 'M').charAt(0).toUpperCase())}</div>
        <div class="mec-info">
          <div class="mec-role">Técnico responsable</div>
          <div class="mec-name">${escapeHtml(r.nombre_encargado)}</div>
          ${mec?.correo ? `<div class="mec-email">${escapeHtml(mec.correo)}</div>` : ''}
        </div>
      </div>` : ''}

      <!-- GRACIAS -->
      <div class="thanks">
        <div class="thanks-main">Gracias por su confianza, estimado/a ${escapeHtml(r.nombre_cliente?.split(' ')[0] ?? 'cliente')}.</div>
        <div class="thanks-sub">OpenMotors · ${escapeHtml(WORKSHOP_CONTACT.direccion)} · ${escapeHtml(WORKSHOP_CONTACT.telefono)} · ${escapeHtml(WORKSHOP_CONTACT.horario)}</div>
      </div>

      <div class="foot">
        <span>OpenMotors S.A.S. · ${escapeHtml(WORKSHOP_CONTACT.web)}</span>
        <span>${escapeHtml(WORKSHOP_CONTACT.email)}</span>
        <span>© ${new Date().getFullYear()}</span>
      </div>
    </body></html>`);
      w.document.close();
      if (!w.closed) w.focus();
      deferredClear = true;
      setTimeout(() => {
        try {
          if (!w.closed) w.print();
        } finally {
          setPrintingId(null);
        }
      }, 600);
    } catch (err) {
      toast.error(getErrorMsg(err) || 'No se pudo generar la nota de venta');
    } finally {
      if (!deferredClear) {
        setPrintingId(null);
      }
    }
  };

  /* ─── Historial cliente ─── */
  const openHistory = (nombre: string) => {
    const hist = registros.filter((r) => r.nombre_cliente === nombre);
    setHistoryName(nombre);
    setClientHistory(hist);
    setHistoryOpen(true);
  };

  const printClientHistory = () => {
    if (!clientHistory.length) return;
    const cli = usuarios.find(u => u.nombre_completo === historyName);
    const first = clientHistory[0];
    const cedula = first.cliente_cedula || cli?.cedula || extractCedula(cli?.descripcion ?? '') || 'No registrada';
    const telefono = first.cliente_telefono || cli?.telefono || extractPhone(cli?.descripcion ?? '') || 'No registrado';
    const correo = first.cliente_correo || cli?.correo || 'No registrado';
    const direccion = first.cliente_direccion || cli?.direccion || cli?.ciudad || 'No registrada';
    const total = clientHistory.reduce((sum, item) => sum + Number(item.costo_total || 0), 0);
    const rows = [...clientHistory]
      .sort((a, b) => toIsoStr(b.fecha).localeCompare(toIsoStr(a.fecha)))
      .map(item => {
        const detail = (item.detalles ?? []).map(d =>
          `<li>${escapeHtml(cleanDescripcion(d.descripcion) || 'Detalle')} (${escapeHtml(fmtMoney(Number(d.subtotal || 0)))})</li>`
        ).join('');
        return `<section>
          <div class="service-head"><strong>${escapeHtml(fmtDate(item.fecha))} · ${escapeHtml(item.placa)}</strong><strong>${escapeHtml(fmtMoney(item.costo_total || 0))}</strong></div>
          <div class="meta">${escapeHtml(item.marca_vehiculo || '')} ${escapeHtml(item.modelo_vehiculo || '')} · ${item.kilometraje?.toLocaleString('es-EC') || 'S/D'} km · ${escapeHtml(ESTADO_REGISTRO[item.estado]?.label || 'Registrado')}</div>
          <p><b>${escapeHtml(item.tipo_servicio || 'Servicio')}:</b> ${escapeHtml(item.observaciones || item.descripcion || 'Sin observaciones')}</p>
          ${item.fecha_entrega_estimada ? `<p><b>Entrega estimada:</b> ${escapeHtml(fmtDate(item.fecha_entrega_estimada))}</p>` : ''}
          ${detail ? `<ul>${detail}</ul>` : ''}
        </section>`;
      }).join('');
    const latestKm = Math.max(...clientHistory.map(item => Number(item.kilometraje || 0)));
    const w = window.open('', '_blank', 'width=900,height=760');
    if (!w) { toast.error('Activa las ventanas emergentes para imprimir'); return; }
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Historial ${escapeHtml(historyName)}</title><style>
      *{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#172033;margin:0;padding:28px;background:#eef1f5}
      main{max-width:820px;margin:auto;background:white;padding:34px;border-top:6px solid #e11428}
      h1{margin:0;font-size:28px}.sub{color:#64748b;margin:6px 0 24px}.client{display:grid;grid-template-columns:1fr 1fr;gap:8px 24px;padding:16px;background:#f8fafc;border:1px solid #e2e8f0}
      section{margin-top:16px;padding:16px;border:1px solid #e2e8f0;page-break-inside:avoid}.service-head{display:flex;justify-content:space-between;color:#b91c1c}.meta{font-size:12px;color:#64748b;margin:5px 0 12px}p,li{font-size:13px;line-height:1.5}ul{margin:8px 0 0;padding-left:20px}
      .summary{display:flex;justify-content:space-between;margin-top:22px;padding:18px;background:#172033;color:#fff}.summary b{font-size:24px}.recommend{margin-top:14px;padding:14px;border-left:4px solid #f59e0b;background:#fffbeb;font-size:13px}
      @media print{body{background:#fff;padding:0}main{max-width:none;padding:18px}.no-print{display:none}}
    </style></head><body><main>
      <h1>Historial general de vehículos</h1><p class="sub">OpenMotors · Emitido ${escapeHtml(fmtDate(isoDateOffset()))}</p>
      <div class="client"><span><b>Cliente:</b> ${escapeHtml(historyName)}</span><span><b>CI/RUC:</b> ${escapeHtml(cedula)}</span><span><b>Teléfono:</b> ${escapeHtml(telefono)}</span><span><b>Correo:</b> ${escapeHtml(correo)}</span><span style="grid-column:1/-1"><b>Dirección:</b> ${escapeHtml(direccion)}</span></div>
      ${rows}
      <div class="summary"><span>${clientHistory.length} servicios registrados</span><b>${fmtMoney(total)}</b></div>
      ${latestKm > 0 ? `<div class="recommend"><b>Seguimiento recomendado:</b> revisar el plan de mantenimiento al llegar aproximadamente a ${(latestKm + 1000).toLocaleString('es-EC')} km, ajustandolo segun el manual del vehículo.</div>` : ''}
    </main></body></html>`);
    w.document.close(); w.focus(); setTimeout(() => w.print(), 500);
  };

  const consultarReporte = useCallback(async () => {
    if (repInicio && repFin && repInicio > repFin) {
      setRepError('La fecha "Desde" no puede ser mayor a "Hasta".');
      return;
    }
    setRepError('');
    setRepLoading(true);
    try {
      const { data } = await registrosApi.reporteTrabajos({
        fecha_inicio: repInicio || undefined,
        fecha_fin: repFin || undefined,
        estado: repEstado !== '' ? Number(repEstado) : undefined,
        id_encargado: repMecanico !== '' ? Number(repMecanico) : undefined,
        id_tipo: repTipo !== '' ? Number(repTipo) : undefined,
      });
      setRepData(data);
    } catch (err) {
      const msg = getErrorMsg(err) || 'Error al generar reporte de trabajos';
      setRepError(msg);
      toast.error(msg);
    } finally {
      setRepLoading(false);
    }
  }, [repInicio, repFin, repEstado, repMecanico, repTipo, toast]);

  useEffect(() => {
    if (vista === 'reporte' && isAdmin) {
      void consultarReporte();
    }
  }, [vista, isAdmin, consultarReporte]);

  const exportarReporteExcel = async () => {
    if (!repData || !repData.items.length) {
      toast.error('No hay registros en el reporte para exportar');
      return;
    }
    const mod = await import('xlsx-js-style');
    const XLSX = (mod as unknown as { default?: typeof mod }).default ?? mod;
    const filas = repData.items.map(it => sanitizarFilaObjeto({
      'N° Orden': `ORD-${String(it.id_registro).padStart(6, '0')}`,
      'Fecha Ingreso': it.fecha,
      'Placa': it.placa,
      'Vehículo': `${it.marca_vehiculo} ${it.modelo_vehiculo}`.trim(),
      'Cliente': it.nombre_cliente,
      'Mecánico': it.nombre_encargado ?? 'Por asignar',
      'Servicio': it.tipo_servicio,
      'Estado': ESTADO_REGISTRO[it.estado]?.label ?? String(it.estado),
      'Horas': it.horas_trabajadas,
      'Total ($)': it.costo_total,
      'Cobrado ($)': it.monto_pagado ?? 0,
      'Pendiente ($)': it.saldo_pendiente ?? 0,
    }));
    const ws = XLSX.utils.json_to_sheet(filas);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Trabajos');
    XLSX.writeFile(wb, `reporte_trabajos_${repInicio || 'inicio'}_${repFin || 'hoy'}.xlsx`);
    toast.success('Reporte Excel descargado');
  };

  /* ─── Filtro de fecha rápido y paginación ─── */
  const [dateFlt, setDateFlt] = useState<'todo' | 'hoy' | 'semana' | 'mes'>('todo');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const dateRange = (() => {
    const hoy = new Date();
    const hoyStr = localDay(hoy);
    const mesStr = hoyStr.slice(0, 7);
    const d = hoy.getDay();
    const mon = new Date(hoy);
    mon.setDate(hoy.getDate() - (d === 0 ? 6 : d - 1));
    return { hoy: hoyStr, mes: mesStr, semana: localDay(mon) };
  })();

  const aplicarPeriodoReporte = (preset: 'hoy' | 'semana' | 'mes' | 'todo') => {
    const hoy = new Date();
    const hoyStr = localDay(hoy);
    if (preset === 'hoy') {
      setRepInicio(hoyStr);
      setRepFin(hoyStr);
    } else if (preset === 'semana') {
      setRepInicio(dateRange.semana);
      setRepFin(hoyStr);
    } else if (preset === 'mes') {
      const first = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
      setRepInicio(localDay(first));
      setRepFin(hoyStr);
    } else {
      setRepInicio('');
      setRepFin('');
    }
  };

  /* ─── Filtro + orden por estado (Pendiente → En proceso → Finalizada → Entregada al final) ─── */
  const filtered = registros
    .filter((r) => {
      const matchText = matchesSearch(search, [
        r.nombre_cliente,
        r.placa,
        r.tipo_servicio,
        r.marca_vehiculo,
        r.modelo_vehiculo,
        r.nombre_encargado,
        r.cliente_cedula,
        r.id_registro,
        `ORD-${String(r.id_registro).padStart(6, '0')}`,
      ]);
      const matchEstado = estadoFlt === -1 || r.estado === estadoFlt;
      const fecha = toIsoStr(r.fecha);
      const matchDate =
        dateFlt === 'todo' ? true :
        dateFlt === 'hoy' ? fecha === dateRange.hoy :
        dateFlt === 'semana' ? fecha >= dateRange.semana :
        dateFlt === 'mes' ? fecha.startsWith(dateRange.mes) : true;
      return matchText && matchEstado && matchDate;
    })
    .sort((a, b) =>
      a.estado - b.estado ||
      toIsoStr(b.fecha).localeCompare(toIsoStr(a.fecha)) ||
      b.id_registro - a.id_registro,
    );
  const paginated = paginateItems(filtered, page, pageSize);

  /* ─── Conteos ─── */
  const counts = {
    0: registros.filter((r) => r.estado === 0).length,
    1: registros.filter((r) => r.estado === 1).length,
    2: registros.filter((r) => r.estado === 2).length,
    3: registros.filter((r) => r.estado === 3).length,
  };

  const clientPhone = isAdmin && nCliente ? extractPhone(nCliente.descripcion) : null;

  const hasActiveFilters = hasMinSearch(search) || estadoFlt !== -1 || dateFlt !== 'todo';

  /* Carros que coinciden con la placa buscada (solo desde 3 caracteres) */
  const plateSearchActive = hasMinSearch(plateQuery);
  const plateMatches = plateSearchActive
    ? todasCarros.filter(m => matchesSearch(plateQuery, [m.placa])).slice(0, 6)
    : [];

  /* Recomendación de cambio de aceite (solo si está vencido o próximo) */
  const recomendaciones =
    nCarro && nCarroAceite && nCarroAceite.registrado && (nCarroAceite.estado === 'VENCIDO' || nCarroAceite.estado === 'PROXIMO')
      ? [{
          tipo: nCarroAceite.tipo,
          label: 'Cambio de aceite de motor',
          estado: nCarroAceite.estado,
          porcentajeDesgaste: nCarroAceite.porcentajeDesgaste,
          detalle: nCarroAceite.estado === 'VENCIDO'
            ? (nCarroAceite.kmExcedido > 0 ? `vencido por ${nCarroAceite.kmExcedido.toLocaleString('es-EC')} km` : 'toca cambio ahora')
            : `faltan ${nCarroAceite.kmRestante.toLocaleString('es-EC')} km`,
        }]
      : [];

  /* Resumen por estado servido desde ORDER_STATES */

  return (
    <div ref={pageRef} className="space-y-5 sm:space-y-6 pb-8 [&>header_p.max-w-2xl]:hidden sm:[&>header_p.max-w-2xl]:block">

      {/* ─── Cabecera ─── */}
      <PageHeader
        section="Trabajo diario · Órdenes"
        title="Órdenes de trabajo"
        description="Identifica vehículo, cliente, responsable, estado actual y el siguiente paso de cada servicio."
        meta={<Badge variant="default">{registros.length} total</Badge>}
        actions={
          isAdmin ? (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
              <div className="tab-nav w-full sm:w-auto grid grid-cols-2 sm:inline-flex">
                <button
                  type="button"
                  onClick={() => setVista('ordenes')}
                  className={`tab-btn min-h-[44px] sm:min-h-[38px] text-xs ${vista === 'ordenes' ? 'active' : ''}`}
                >
                  Órdenes
                </button>
                <button
                  type="button"
                  onClick={() => setVista('reporte')}
                  className={`tab-btn min-h-[44px] sm:min-h-[38px] text-xs ${vista === 'reporte' ? 'active' : ''}`}
                >
                  Reporte por período
                </button>
              </div>
              <Button
                icon={<Plus size={16} />}
                onClick={() => setNewOrderOpen(true)}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px]"
              >
                Crear orden
              </Button>
            </div>
          ) : undefined
        }
      />

      {vista === 'reporte' && isAdmin ? (
        <div className="space-y-4 sm:space-y-5">
          <div className="om-surface p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Período rápido
              </span>
              <div className="grid grid-cols-4 sm:inline-flex gap-1.5 w-full sm:w-auto">
                {([
                  { key: 'hoy', label: 'Hoy' },
                  { key: 'semana', label: 'Semana' },
                  { key: 'mes', label: 'Mes' },
                  { key: 'todo', label: 'Todo' },
                ] as const).map((p) => {
                  const hoyStr = dateRange.hoy;
                  const mesIni = localDay(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
                  const activo =
                    (p.key === 'hoy' && repInicio === hoyStr && repFin === hoyStr) ||
                    (p.key === 'semana' && repInicio === dateRange.semana && repFin === hoyStr) ||
                    (p.key === 'mes' && repInicio === mesIni && repFin === hoyStr) ||
                    (p.key === 'todo' && !repInicio && !repFin);
                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => aplicarPeriodoReporte(p.key)}
                      aria-pressed={activo}
                      className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        activo
                          ? 'bg-[#C81E2B] border-[#C81E2B] text-white'
                          : 'bg-slate-50 dark:bg-white/[0.04] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3">
              <label className="text-xs font-semibold block">
                <span className="flex items-center gap-1 mb-1 text-slate-600 dark:text-slate-300"><Calendar size={12} /> Desde</span>
                <input
                  type="date"
                  className="gm-input-d w-full min-h-[44px] sm:min-h-[38px]"
                  value={repInicio}
                  onChange={e => setRepInicio(e.target.value)}
                />
              </label>
              <label className="text-xs font-semibold block">
                <span className="flex items-center gap-1 mb-1 text-slate-600 dark:text-slate-300"><Calendar size={12} /> Hasta</span>
                <input
                  type="date"
                  className="gm-input-d w-full min-h-[44px] sm:min-h-[38px]"
                  value={repFin}
                  onChange={e => setRepFin(e.target.value)}
                />
              </label>
              <label className="text-xs font-semibold block">
                <span className="block mb-1 text-slate-600 dark:text-slate-300">Estado</span>
                <select className="gm-select-d w-full min-h-[44px] sm:min-h-[38px]" value={repEstado} onChange={e => setRepEstado(e.target.value)}>
                  <option value="">Todos</option>
                  <option value="0">Pendiente</option>
                  <option value="1">En proceso</option>
                  <option value="2">Finalizada</option>
                  <option value="3">Entregada</option>
                </select>
              </label>
              <label className="text-xs font-semibold block">
                <span className="block mb-1 text-slate-600 dark:text-slate-300">Responsable</span>
                <select className="gm-select-d w-full min-h-[44px] sm:min-h-[38px]" value={repMecanico} onChange={e => setRepMecanico(e.target.value)}>
                  <option value="">Todos</option>
                  {usuarios
                    .filter(u => u.activo !== false && u.roles?.some(ro => ro.estado === 1 && (ro.rol?.nombre === 'MECANICO' || ro.rol?.nombre === 'ADMIN')))
                    .map(m => (
                      <option key={m.id_usuario} value={m.id_usuario}>{m.nombre_completo}</option>
                    ))}
                </select>
              </label>
              <label className="text-xs font-semibold block col-span-2 lg:col-span-1">
                <span className="block mb-1 text-slate-600 dark:text-slate-300">Servicio</span>
                <select className="gm-select-d w-full min-h-[44px] sm:min-h-[38px]" value={repTipo} onChange={e => setRepTipo(e.target.value)}>
                  <option value="">Todos</option>
                  {tipos.map(t => (
                    <option key={t.id_tipo} value={t.id_tipo}>{t.nombre}</option>
                  ))}
                </select>
              </label>
            </div>

            {repError && (
              <p role="alert" className="text-xs font-semibold text-[#C81E2B] dark:text-red-400">
                {repError}
              </p>
            )}

            <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2">
              <Button
                variant="secondary"
                className="min-h-[44px] sm:min-h-[38px]"
                onClick={exportarReporteExcel}
                disabled={!repData?.items.length}
                icon={<Download size={14} />}
              >
                Exportar Excel
              </Button>
              <Button
                className="min-h-[44px] sm:min-h-[38px]"
                onClick={consultarReporte}
                loading={repLoading}
              >
                Actualizar reporte
              </Button>
            </div>
          </div>

          {repLoading && !repData ? (
            <StateBlock kind="loading" title="Generando reporte de órdenes…" />
          ) : repData && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
                <div className="om-surface p-3.5 sm:p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Órdenes</p>
                  <p className="text-xl font-black text-slate-900 dark:text-white tabular-nums mt-1">{repData.resumen.total_ordenes}</p>
                </div>
                <div className="om-surface p-3.5 sm:p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Facturado</p>
                  <p className="text-xl font-black text-blue-700 dark:text-blue-400 tabular-nums mt-1">{fmtMoney(repData.resumen.total_facturado)}</p>
                </div>
                <div className="om-surface p-3.5 sm:p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Cobrado</p>
                  <p className="text-xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">{fmtMoney(repData.resumen.total_cobrado)}</p>
                </div>
                <div className="om-surface p-3.5 sm:p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Deuda</p>
                  <p className="text-xl font-black text-amber-700 dark:text-amber-400 tabular-nums mt-1">{fmtMoney(repData.resumen.total_pendiente)}</p>
                </div>
                <div className="om-surface col-span-2 sm:col-span-1 p-3.5 sm:p-4 flex sm:block items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Horas taller</p>
                  <p className="text-xl font-black text-purple-700 dark:text-purple-400 tabular-nums sm:mt-1">{repData.resumen.horas_trabajadas_totales} h</p>
                </div>
              </div>

              {/* Vista móvil en tarjetas */}
              <div className="space-y-3 md:hidden">
                {repData.items.length === 0 ? (
                  <StateBlock
                    kind="empty"
                    icon={Calendar}
                    title="Sin trabajos en este período"
                    description="Prueba ampliando las fechas o cambiando los filtros seleccionados."
                  />
                ) : (
                  repData.items.map(it => (
                    <Link key={it.id_registro} to={`/ordenes/${it.id_registro}`} className="om-surface p-4 block space-y-2.5 hover:border-[#C81E2B]/40 transition-colors">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="plate-tag">{it.placa}</span>
                          <span className="text-xs font-bold text-slate-600 dark:text-slate-300">#{it.id_registro}</span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">{fmtDate(it.fecha)}</span>
                        </div>
                        <OrderStatusBadge estado={it.estado} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{it.nombre_cliente}</p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                          {it.tipo_servicio} · Resp: {it.nombre_encargado || 'Por asignar'}
                        </p>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-white/10 text-xs">
                        <span className="text-slate-500 dark:text-slate-400 tabular-nums">{it.horas_trabajadas} h trabajadas</span>
                        <strong className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
                          {fmtMoney(it.costo_total)}
                        </strong>
                      </div>
                    </Link>
                  ))
                )}
              </div>

              {/* Vista escritorio en tabla */}
              <div className="hidden md:block gm-card-d rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="gm-table-d">
                    <thead>
                      <tr>
                        <th>Orden</th><th>Fecha</th><th>Placa</th><th>Cliente</th><th>Mecánico</th><th>Servicio</th><th>Estado</th><th>Horas</th><th>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {repData.items.map(it => (
                        <tr key={it.id_registro}>
                          <td><Link to={`/ordenes/${it.id_registro}`} className="font-bold text-gm-red">#{it.id_registro}</Link></td>
                          <td className="text-xs">{fmtDate(it.fecha)}</td>
                          <td><span className="plate-tag">{it.placa}</span></td>
                          <td>{it.nombre_cliente}</td>
                          <td>{it.nombre_encargado}</td>
                          <td>{it.tipo_servicio}</td>
                          <td>{ESTADO_REGISTRO[it.estado]?.label ?? it.estado}</td>
                          <td>{it.horas_trabajadas} h</td>
                          <td className="font-bold">{fmtMoney(it.costo_total)}</td>
                        </tr>
                      ))}
                      {!repData.items.length && (
                        <tr><td colSpan={9} className="text-center py-8 opacity-50">No hay trabajos registrados en este período y filtros.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        <>

      {/* ─── Resumen y filtro por los 4 estados reales ─── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3" role="group" aria-label="Filtrar por estado">
        {ORDER_STATES.map((st) => {
          const Icon = st.icon;
          const isActive = estadoFlt === st.value;
          const totalSt = counts[st.value as keyof typeof counts] ?? 0;
          return (
            <button
              key={st.value}
              type="button"
              onClick={() => {
                setEstadoFlt(isActive ? -1 : st.value);
                setPage(1);
              }}
              aria-pressed={isActive}
              className={`om-surface p-3 sm:p-4 text-left transition-colors ${
                isActive
                  ? '!border-[#C81E2B] bg-[#FDF2F2]/60 dark:bg-[#C81E2B]/15'
                  : 'hover:border-slate-300 dark:hover:border-white/20'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                  <Icon size={15} className={isActive ? 'text-[#C81E2B] dark:text-red-400 shrink-0' : 'text-slate-500 shrink-0'} aria-hidden="true" />
                  <span className="truncate">{st.label}</span>
                </span>
                {isActive && (
                  <span className="text-[10px] font-bold text-[#C81E2B] dark:text-red-400 shrink-0">Activo</span>
                )}
              </div>
              <p className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-1.5 sm:mt-2">{totalSt}</p>
              <p className="hidden sm:block text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">{st.nextStep}</p>
            </button>
          );
        })}
      </div>

      {/* ─── Búsqueda + filtros claros ─── */}
      <div className="om-surface p-3.5 space-y-2.5 sm:space-y-0 sm:flex sm:flex-wrap sm:gap-3 sm:items-start sm:justify-between">
        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5 sm:items-start flex-1 min-w-0">
          <div className="w-full sm:flex-1 sm:max-w-md">
            <div className="search-d w-full">
              <Search size={15} />
              <input
                className="gm-input-d w-full"
                placeholder="Buscar cliente, placa, servicio o #orden..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              />
              {search && (
                <button type="button" onClick={() => { setSearch(''); setPage(1); }} aria-label="Limpiar búsqueda">
                  <X size={14} />
                </button>
              )}
            </div>
            <SearchMinHint query={search} />
          </div>

          <div className="tab-nav w-full sm:w-auto grid grid-cols-4 sm:inline-flex">
            {([
              { key: 'hoy',    label: 'Hoy'    },
              { key: 'semana', label: 'Semana' },
              { key: 'mes',    label: 'Mes'    },
              { key: 'todo',   label: 'Todas'  },
            ] as const).map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setDateFlt(key);
                  setPage(1);
                }}
                className={`tab-btn min-h-[40px] sm:min-h-[36px] !px-2 sm:!px-3 text-xs ${dateFlt === key ? 'active' : ''}`}
              >
                {label}
              </button>
            ))}
          </div>

          {estadoFlt !== -1 && (
            <button
              type="button"
              onClick={() => {
                setEstadoFlt(-1);
                setPage(1);
              }}
              className="filter-chip active self-start"
            >
              Estado: {getOrderStateMeta(estadoFlt).label} <X size={13} />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums pt-0.5 sm:pt-2.5">
          <span className="sm:hidden">Ordenadas por estado</span>
          <span>{filtered.length} {filtered.length === 1 ? 'orden' : 'órdenes'}</span>
        </div>
      </div>

      {/* ─── Vista móvil en tarjetas (sin tablas anchas) ─── */}
      <div className="space-y-3 md:hidden">
        {loading ? (
          <StateBlock kind="loading" title="Cargando órdenes del taller…" />
        ) : filtered.length === 0 ? (
          <StateBlock
            kind="empty"
            icon={Wrench}
            title={hasActiveFilters ? 'Sin órdenes con estos filtros' : 'Aún no hay órdenes registradas'}
            description={
              hasActiveFilters
                ? 'Prueba quitando algún filtro o busca por otra placa o cliente.'
                : 'Cuando ingrese un vehículo al taller, crea su orden para llevar el control completo.'
            }
            actionLabel={hasActiveFilters ? 'Limpiar filtros' : isAdmin ? 'Crear orden' : undefined}
            onAction={
              hasActiveFilters
                ? () => {
                    setSearch('');
                    setEstadoFlt(-1);
                    setDateFlt('todo');
                    setPage(1);
                  }
                : isAdmin
                  ? () => setNewOrderOpen(true)
                  : undefined
            }
          />
        ) : (
          paginated.items.map((r) => {
            const meta = getOrderStateMeta(r.estado);
            const nextEst = r.estado < 3 ? r.estado + 1 : null;
            const canPrint = r.estado >= 2;
            const cli = usuarios.find((u) => u.nombre_completo === r.nombre_cliente);
            const tel = r.cliente_telefono || cli?.telefono || (cli ? extractPhone(cli.descripcion) : null);
            const wa = buildOrderWhatsappUrl(r, tel);
            const entregada = r.estado === 3;
            const pagoTexto =
              r.costo_total > 0
                ? r.estado_pago === 'PAGADO'
                  ? 'Pagado'
                  : r.estado_pago === 'PARCIAL'
                    ? 'Abono'
                    : 'Pendiente'
                : null;

            return (
              <article
                key={r.id_registro}
                className={`om-surface p-3.5 space-y-2.5 transition-opacity ${
                  entregada ? 'opacity-85 bg-slate-50/70 dark:bg-white/[0.015]' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="plate-tag">{r.placa}</span>
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">#{r.id_registro}</span>
                  </div>
                  <OrderStatusBadge estado={r.estado} />
                </div>

                <div className="flex items-start gap-3">
                  {r.ruta_imagen_vehiculo ? (
                    <ArchivoPrivadoImg
                      src={r.ruta_imagen_vehiculo}
                      alt={`${r.marca_vehiculo} ${r.modelo_vehiculo}`}
                      className="w-11 h-11 rounded-lg object-cover border border-slate-200 dark:border-white/10 shrink-0"
                      fallback={(
                        <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-500 shrink-0">
                          <Car size={17} aria-hidden="true" />
                        </div>
                      )}
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-500 shrink-0">
                      <Car size={17} aria-hidden="true" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="font-bold text-sm text-slate-900 dark:text-white leading-snug truncate">
                      {r.marca_vehiculo} {r.modelo_vehiculo}
                    </p>
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
                      {r.nombre_cliente}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {r.tipo_servicio || 'Servicio general'}
                      {r.nombre_encargado ? ` · ${r.nombre_encargado}` : ''}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5 pt-0.5">
                  <div className="grid grid-cols-4 gap-1" aria-hidden="true">
                    {[0, 1, 2, 3].map((step) => (
                      <span
                        key={step}
                        className={`h-1.5 rounded-full transition-colors ${
                          step <= r.estado
                            ? entregada
                              ? 'bg-purple-500 dark:bg-purple-400'
                              : 'bg-[#C81E2B]'
                            : 'bg-slate-200 dark:bg-white/10'
                        }`}
                      />
                    ))}
                  </div>
                  <p className="text-[11.5px] text-slate-600 dark:text-slate-400 truncate">
                    <span className="font-medium">Siguiente:</span> {meta.nextStep}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-white/10 text-xs">
                  <span className="text-slate-500 dark:text-slate-400">
                    Ingreso: {fmtDate(r.fecha)}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {pagoTexto && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          r.estado_pago === 'PAGADO'
                            ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                            : r.estado_pago === 'PARCIAL'
                              ? 'bg-blue-500/12 text-blue-700 dark:text-blue-300'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {pagoTexto}
                      </span>
                    )}
                    <strong className="text-sm text-slate-900 dark:text-white tabular-nums">
                      {fmtMoney(r.costo_total ?? 0)}
                    </strong>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <Link
                    to={`/ordenes/${r.id_registro}`}
                    className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-lg bg-[#C81E2B] !text-white text-xs font-semibold hover:bg-[#A11520]"
                  >
                    Abrir orden <ChevronRight size={14} />
                  </Link>
                  {r.nombre_cliente && (
                    <button
                      type="button"
                      onClick={() => openHistory(r.nombre_cliente!)}
                      className="inline-flex items-center justify-center gap-1 min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1C2330] text-slate-700 dark:text-slate-200 text-xs font-semibold"
                      title="Ver historial del cliente"
                      aria-label={`Ver historial del cliente ${r.nombre_cliente}`}
                    >
                      <History size={15} />
                      <span>Historial</span>
                    </button>
                  )}
                  {wa && (
                    <a
                      href={wa}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30"
                      aria-label="Avisar por WhatsApp"
                    >
                      <MessageCircle size={17} />
                    </a>
                  )}
                  {canPrint && (
                    <button
                      type="button"
                      onClick={() => printOrder(r)}
                      disabled={printingId !== null}
                      className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1C2330] text-slate-700 dark:text-slate-200"
                      aria-label="Imprimir orden"
                    >
                      <Printer size={16} />
                    </button>
                  )}
                  {canDeleteOrder(r) && (
                    <button
                      type="button"
                      onClick={() => abrirModalEliminarOrden(r)}
                      className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300 dark:hover:bg-red-500/25 transition-colors"
                      title="Eliminar orden"
                      aria-label={`Eliminar orden #${r.id_registro}`}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>

                {!r.flujo_integrado && ((nextEst !== null && (isAdmin || nextEst !== 3)) || (isAdmin && r.estado >= 1)) && (
                  <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-slate-200/70 dark:border-white/10">
                    {nextEst !== null && (isAdmin || nextEst !== 3) && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="flex-1 min-h-[44px]"
                        loading={updating === r.id_registro}
                        onClick={() => cambiarEstado(r.id_registro, nextEst)}
                        iconRight={<ChevronRight size={13} />}
                      >
                        Pasar a {ESTADO_REGISTRO[nextEst]?.label}
                      </Button>
                    )}
                    {isAdmin && r.estado >= 1 && (
                      <button
                        type="button"
                        onClick={() => abrirFactura(r, false)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1C2330] text-slate-700 dark:text-slate-200 text-xs font-semibold"
                        title="Mano de obra y repuestos"
                        aria-label="Editar mano de obra y repuestos"
                      >
                        <Package size={15} /> Comprobante
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>

      {/* ─── Tabla (escritorio) ─── */}
      <div className="hidden md:block om-surface overflow-hidden">
        <div className="overflow-x-auto dark-scroll">
          <table className="gm-table-d">
            <thead>
              <tr>
                {['Vehículo', 'Cliente', 'Responsable', 'Servicio y avance', 'Total', 'Acciones'].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading
                ? Array.from({ length: 6 }).map((_, i) => <SkeletonRow key={i} />)
                : filtered.length === 0
                  ? (
                    <tr>
                      <td colSpan={6} className="!p-6">
                        <StateBlock
                          kind="empty"
                          icon={Wrench}
                          title={hasActiveFilters ? 'Sin órdenes con estos filtros' : 'No hay órdenes registradas'}
                          description={
                            hasActiveFilters
                              ? 'Limpia los filtros para ver todas las órdenes del taller.'
                              : 'Crea la primera orden de trabajo cuando recibas un vehículo.'
                          }
                          actionLabel={hasActiveFilters ? 'Limpiar filtros' : isAdmin ? 'Crear orden' : undefined}
                          onAction={
                            hasActiveFilters
                              ? () => {
                                  setSearch('');
                                  setEstadoFlt(-1);
                                  setDateFlt('todo');
                                  setPage(1);
                                }
                              : isAdmin
                                ? () => setNewOrderOpen(true)
                                : undefined
                          }
                        />
                      </td>
                    </tr>
                  )
                  : paginated.items.map((r) => {
                    const meta = getOrderStateMeta(r.estado);
                    const nextEst = r.estado < 3 ? r.estado + 1 : null;
                    const canPrint = r.estado >= 2;

                    return (
                      <tr key={r.id_registro}>
                        <td>
                          <div className="flex items-center gap-3 min-w-[200px]">
                            {r.ruta_imagen_vehiculo ? (
                              <ArchivoPrivadoImg
                                src={r.ruta_imagen_vehiculo}
                                alt={`${r.marca_vehiculo} ${r.modelo_vehiculo}`}
                                className="w-11 h-11 rounded-lg object-cover border border-slate-200 dark:border-white/10 shrink-0"
                                fallback={(
                                  <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-500 shrink-0">
                                    <Car size={16} aria-hidden="true" />
                                  </div>
                                )}
                              />
                            ) : (
                              <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-500 shrink-0">
                                <Car size={16} aria-hidden="true" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="plate-tag">{r.placa}</span>
                                <span className="text-xs text-slate-500">#{r.id_registro}</span>
                              </div>
                              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate mt-1">
                                {r.marca_vehiculo} {r.modelo_vehiculo}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {fmtDate(r.fecha)}
                                {r.kilometraje ? ` · ${r.kilometraje.toLocaleString('es-EC')} km` : ''}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td>
                          <button
                            type="button"
                            onClick={() => {
                              setExpandedRecords((prev) =>
                                prev.includes(r.id_registro)
                                  ? prev.filter((id) => id !== r.id_registro)
                                  : [...prev, r.id_registro],
                              );
                            }}
                            className="group flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white hover:text-[#C81E2B] transition-colors max-w-[180px] text-left"
                            title="Ver datos de contacto e historial"
                          >
                            <span className="truncate">{r.nombre_cliente}</span>
                            <ChevronRight
                              size={13}
                              className={`text-slate-400 shrink-0 transition-transform ${
                                expandedRecords.includes(r.id_registro) ? 'rotate-90' : ''
                              }`}
                            />
                          </button>
                          {expandedRecords.includes(r.id_registro) && (() => {
                            const cli = usuarios.find((u) => u.nombre_completo === r.nombre_cliente);
                            const tel = r.cliente_telefono || cli?.telefono || (cli ? extractPhone(cli.descripcion) : null);
                            const cedId = r.cliente_cedula || cli?.cedula || (cli ? extractCedula(cli.descripcion) : null);
                            return (
                              <div className="flex flex-col gap-1 mt-1.5 p-2 rounded-lg bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 text-[11px]">
                                {tel && (
                                  <div className="flex items-center gap-2.5 flex-wrap">
                                    <a
                                      href={`tel:${tel}`}
                                      className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200 hover:underline"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <Phone size={11} /> {tel}
                                    </a>
                                    {buildOrderWhatsappUrl(r, tel) && (
                                      <a
                                        href={buildOrderWhatsappUrl(r, tel)!}
                                        target="_blank"
                                        rel="noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                        className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                                      >
                                        <MessageCircle size={11} /> WhatsApp
                                      </a>
                                    )}
                                  </div>
                                )}
                                {cedId && (
                                  <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400">
                                    <CreditCard size={11} /> {cedId}
                                  </span>
                                )}
                                {(r.cliente_direccion || cli?.direccion) && (
                                  <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400">
                                    <MapPin size={11} /> {r.cliente_direccion || cli?.direccion}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openHistory(r.nombre_cliente!);
                                  }}
                                  className="inline-flex items-center gap-1 font-semibold text-[#C81E2B] dark:text-red-400 hover:underline mt-0.5 w-fit"
                                >
                                  <History size={11} /> Ver historial del cliente
                                </button>
                              </div>
                            );
                          })()}
                        </td>

                        <td>
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                            <User size={13} className="text-slate-400 shrink-0" aria-hidden="true" />
                            <span className="truncate max-w-[130px]">{r.nombre_encargado || 'Sin asignar'}</span>
                          </span>
                        </td>

                        <td>
                          <div className="space-y-1 max-w-[260px]">
                            <div className="flex items-center gap-2 flex-wrap">
                              <OrderStatusBadge estado={r.estado} />
                              <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                                {r.tipo_servicio || 'Servicio general'}
                              </span>
                            </div>
                            <p className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
                              {meta.nextStep}
                            </p>
                          </div>
                        </td>

                        <td className="font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                          {fmtMoney(r.costo_total ?? 0)}
                        </td>

                        <td>
                          <div className="flex items-center gap-1.5">
                            <Link
                              className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-lg text-xs font-semibold bg-[#FDF2F2] text-[#A11520] border border-[#F5C2C7] hover:bg-[#C81E2B] hover:!text-white hover:border-[#C81E2B] dark:bg-[#C81E2B]/15 dark:text-red-300 dark:border-[#C81E2B]/35 transition-colors whitespace-nowrap"
                              to={`/ordenes/${r.id_registro}`}
                            >
                              Abrir orden <ChevronRight size={13} />
                            </Link>
                            {!r.flujo_integrado && nextEst !== null && (isAdmin || nextEst !== 3) && (
                              <Button
                                size="sm"
                                variant="secondary"
                                loading={updating === r.id_registro}
                                onClick={() => cambiarEstado(r.id_registro, nextEst)}
                                iconRight={<ChevronRight size={12} />}
                              >
                                {ESTADO_REGISTRO[nextEst]?.label}
                              </Button>
                            )}
                            {isAdmin && !r.flujo_integrado && r.estado >= 1 && (
                              <button
                                type="button"
                                onClick={() => abrirFactura(r, false)}
                                className="icon-btn"
                                title="Mano de obra y repuestos"
                                aria-label="Editar mano de obra y repuestos"
                              >
                                <Package size={14} />
                              </button>
                            )}
                            {canPrint && (
                              <button
                                type="button"
                                onClick={() => printOrder(r)}
                                className="icon-btn"
                                title={printingId === r.id_registro ? 'Generando…' : 'Imprimir orden'}
                                aria-label="Imprimir nota de venta"
                                disabled={printingId !== null}
                              >
                                <Printer size={14} />
                              </button>
                            )}
                            {canDeleteOrder(r) && (
                              <button
                                type="button"
                                onClick={() => abrirModalEliminarOrden(r)}
                                className="icon-btn !text-red-600 hover:!bg-red-50 dark:!text-red-400 dark:hover:!bg-red-500/15"
                                title="Eliminar orden"
                                aria-label={`Eliminar orden #${r.id_registro}`}
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
              }
            </tbody>
          </table>
        </div>
      </div>

      {!loading && filtered.length > 0 && (
        <Pagination
          total={filtered.length}
          page={paginated.page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          pageSizeOptions={[10, 20, 50]}
          itemLabel="órdenes"
        />
      )}
        </>
      )}

      {/* ══════ MODAL NUEVA ORDEN ══════ */}
      <Modal
        open={newOrderOpen}
        onClose={() => { setNewOrderOpen(false); resetNewOrder(); }}
        title="Nueva orden de servicio"
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => { setNewOrderOpen(false); resetNewOrder(); }}>
              Cancelar
            </Button>
            <Button
              onClick={createOrder}
              loading={creatingOrder}
              disabled={!nCarro || !nKm}
            >
              <Plus size={14} /> Crear orden
            </Button>
          </>
        }
      >
        <div className="space-y-5 min-w-0">
          {/* 1 · Buscar vehículo por placa */}
          {!nCarro ? (
            <div className="min-w-0">
              <label className="text-xs font-semibold dark:text-white/50 text-slate-900/50 uppercase tracking-wider block mb-1.5">
                Placa del vehículo <span className="text-gm-red">*</span>
              </label>
              <div className="relative">
                <Gauge size={13} className="absolute left-3 top-1/2 -translate-y-1/2 dark:text-white/25 text-slate-900/25 pointer-events-none" />
                <input
                  className="gm-input-d w-full has-prefix !pl-9 uppercase"
                  placeholder="Ej. ABC-1234"
                  maxLength={10}
                  value={plateQuery}
                  onChange={(e) => { setPlateQuery(filtrarPlaca(e.target.value)); setShowQuick(false); }}
                  autoFocus
                />
              </div>
              <SearchMinHint query={plateQuery} />

              {/* Resultados por placa */}
              {plateSearchActive && (
                <div className="mt-2 space-y-2">
                  {plateMatches.length > 0 ? (
                    plateMatches.map((m) => {
                      const owner = usuarios.find(u => u.id_usuario === m.id_usuario);
                      return (
                        <button
                          key={m.id_vehiculo}
                          type="button"
                          onClick={() => selectCarroByPlate(m)}
                          className="w-full min-h-[44px] flex items-center gap-3 p-3 rounded-xl border text-left transition-all bg-slate-50/70 dark:bg-white/[0.02] border-slate-200 dark:border-white/10 hover:border-gm-red/40"
                        >
                          <span className="plate-tag text-[11px]">{m.placa}</span>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-bold text-slate-900 dark:text-white/90 truncate">{m.marca} {m.modelo}</p>
                            <p className="text-[11px] text-slate-600 dark:text-white/45 truncate">
                              {owner?.nombre_completo ?? 'Sin propietario'}
                            </p>
                          </div>
                          <ChevronRight size={15} className="text-slate-400 dark:text-white/30 shrink-0" />
                        </button>
                      );
                    })
                  ) : (
                    <div className="p-3 rounded-xl border border-dashed border-slate-300 dark:border-white/15 bg-slate-50/70 dark:bg-white/[0.02]">
                      <p className="text-[12px] text-slate-600 dark:text-white/55 mb-2">
                        No existe ningún vehículo con placa <strong className="text-slate-900 dark:text-white/85">{plateQuery.toUpperCase()}</strong>.
                      </p>
                      <button
                        type="button"
                        onClick={() => { setShowQuick(true); setQNombre(''); setQContrasena(''); }}
                        className="inline-flex items-center gap-2 min-h-[44px] text-xs font-bold px-3.5 py-2 rounded-lg bg-[#FDF2F2] dark:bg-[#E11428]/15 border border-[#F5C2C7] dark:border-[#E11428]/35 text-[#A11520] dark:text-red-300 hover:bg-[#C81E2B]/15 transition-colors"
                      >
                        <UserPlus size={13} /> Registrar vehículo y cliente
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Registro rápido */}
              {showQuick && (
                <div className="mt-3 p-4 rounded-xl space-y-3 bg-blue-50/70 dark:bg-blue-500/[0.06] border border-blue-200 dark:border-blue-500/25">
                  <p className="flex items-center gap-2 text-[12px] font-bold text-blue-700 dark:text-blue-300">
                    <Zap size={13} /> Nuevo cliente y vehículo · {plateQuery.toUpperCase()}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input className="gm-input-d min-h-[42px]" placeholder="Nombre y apellido *" value={qNombre} onChange={e => setQNombre(prepararNombrePersona(e.target.value))} />
                    <input className="gm-input-d min-h-[42px]" type="tel" maxLength={13} placeholder="Celular Ecuador (09...) *" value={qTelefono} onChange={e => setQTelefono(filtrarCelularEc(e.target.value))} />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input className="gm-input-d min-h-[42px]" inputMode="text" maxLength={20} placeholder="Cédula, RUC o pasaporte *" value={qCedula} onChange={e => setQCedula(prepararDocumentoIdentidad(e.target.value))} />
                    <input className="gm-input-d min-h-[42px]" placeholder="Dirección *" value={qDireccion} onChange={e => setQDireccion(e.target.value)} />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input className="gm-input-d min-h-[42px]" type="email" placeholder="Correo (ej. nombre@gmail.com)" value={qCorreo} onChange={e => setQCorreo(e.target.value)} />
                    <input className="gm-input-d min-h-[42px]" type="password" autoComplete="new-password" placeholder="Contraseña del cliente *" value={qContrasena} onChange={e => setQContrasena(e.target.value)} />
                  </div>
                  {qContrasena && <PasswordStrengthMeter password={qContrasena} />}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <select className="gm-select-d min-h-[42px]" value={qTipoCarro} onChange={e => setQTipoCarro(e.target.value)}>
                      {VEHICLE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                    <input className="gm-input-d min-h-[42px]" placeholder="Marca *" value={qMarca} onChange={e => setQMarca(e.target.value)} />
                    <input className="gm-input-d min-h-[42px]" placeholder="Modelo *" value={qModelo} onChange={e => setQModelo(e.target.value)} />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setShowQuick(false)}
                      className="min-h-[44px] text-xs font-semibold px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10">
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={crearRapido}
                      disabled={creatingQuick}
                      className="inline-flex items-center gap-2 min-h-[44px] text-xs font-semibold px-4 py-2 rounded-lg bg-[#C81E2B] !text-white hover:bg-[#A11520] disabled:opacity-60"
                    >
                      {creatingQuick
                        ? 'Creando…'
                        : <><Plus size={14} /> Crear y continuar</>}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Carro seleccionado — tarjeta de confirmación */
            <div className="flex items-center gap-3 p-3 rounded-xl bg-gm-red/[0.07] border border-gm-red/25">
              <span className="plate-tag text-[12px]">{nCarro.placa}</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-white/90 truncate">{nCarro.marca} {nCarro.modelo}</p>
                <p className="text-[11px] text-slate-600 dark:text-white/50 flex items-center gap-2">
                  <span>{nCliente?.nombre_completo ?? 'Sin propietario'}</span>
                  {isAdmin && clientPhone && <span className="flex items-center gap-1"><Phone size={9} /> {clientPhone}</span>}
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setNCarro(null); setNCliente(null); setNKm(''); setNPartes([]); }}
                className="min-h-[44px] px-3 inline-flex items-center gap-1 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/10 shrink-0"
              >
                <X size={13} /> Cambiar
              </button>
            </div>
          )}

          {/* Recomendaciones de mantenimiento según km (upsell) */}
          {nCarro && recomendaciones.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25">
              <p className="flex items-center gap-2 text-[12px] font-bold text-amber-900 dark:text-amber-300 mb-2">
                <AlertTriangle size={13} /> Recomendado para este vehículo ({nCarro.kilometraje.toLocaleString('es-EC')} km)
              </p>
              <div className="flex flex-wrap gap-2">
                {recomendaciones.map(r => {
                  const active = nPartes.includes(r.label);
                  return (
                    <button
                      key={r.tipo}
                      type="button"
                      onClick={() => togglePartes(r.label)}
                      className={`min-h-[44px] sm:min-h-[36px] text-xs font-bold px-3 py-1.5 rounded-lg border transition-all ${
                        active
                          ? 'bg-amber-200/80 dark:bg-amber-500/25 border-amber-400 dark:border-amber-400/60 text-amber-950 dark:text-amber-200'
                          : 'bg-white dark:bg-white/[0.04] border-amber-300/80 dark:border-amber-500/30 text-amber-900 dark:text-amber-300 hover:bg-amber-100/70 dark:hover:bg-amber-500/15'
                      }`}
                    >
                      {r.label} · {r.detalle}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-amber-800/80 dark:text-amber-200/70 mt-2">Toca para sumarlos al servicio sugerido al cliente.</p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
            <div className="min-w-0">
              <label className="text-xs font-semibold dark:text-white/50 text-slate-900/50 uppercase tracking-wider block mb-1.5">
                Fecha de ingreso <span className="text-gm-red">*</span>
              </label>
              <input type="date" className="gm-input-d w-full" value={nFecha}
                onChange={e => setNFecha(e.target.value)} required />
            </div>
            <div className="min-w-0">
              <label className="text-xs font-semibold dark:text-white/50 text-slate-900/50 uppercase tracking-wider block mb-1.5">
                Entrega estimada
              </label>
              <input type="date" className="gm-input-d w-full" value={nFechaEntrega}
                min={nFecha} onChange={e => setNFechaEntrega(e.target.value)} />
            </div>
          </div>

          {/* Tipo de mantenimiento — OPCIONAL (se puede definir después) */}
          <SearchDropdown
            label="Tipo de servicio (opcional — se define después)"
            placeholder="Buscar servicio..."
            items={tipos}
            selected={nTipo}
            onSelect={(t) => setNTipo(t)}
            getLabel={(t) => t.nombre}
            getSubLabel={(t) => t.descripcion}
          />

          {/* Mecánico asignado — opcional: si se deja vacío, la orden aparece y notifica a todos los mecánicos */}
          {isAdmin && (
            <div>
              <label className="text-xs font-semibold dark:text-white/50 text-slate-900/50 uppercase tracking-wider block mb-1.5">
                Mecánico asignado <span className="dark:text-white/25 text-slate-900/25 normal-case font-normal">(opcional)</span>
              </label>
              <select
                className="gm-select-d w-full"
                value={nMecanicoId}
                onChange={e => setNMecanicoId(e.target.value)}
              >
                <option value="">Sin asignar — visible y notificado para todos los mecánicos</option>
                {usuarios
                  .filter(
                    u =>
                      u.activo !== false &&
                      u.roles?.some(r => r.estado === 1 && r.rol?.nombre === 'MECANICO'),
                  )
                  .map(m => (
                    <option key={m.id_usuario} value={m.id_usuario}>
                      {m.nombre_completo}
                    </option>
                  ))}
              </select>
            </div>
          )}

          {/* Kilometraje — obligatorio */}
          <div>
            <label className="text-xs font-semibold dark:text-white/50 text-slate-900/50 uppercase tracking-wider block mb-1.5">
              Kilometraje actual <span className="text-gm-red">*</span>
              {nCarro && <span className="dark:text-white/25 text-slate-900/25 normal-case font-normal ml-2">(vehículo registrado: {nCarro.kilometraje.toLocaleString('es-EC')} km)</span>}
            </label>
            <div className="relative">
              <Gauge size={13} className="absolute left-3 top-1/2 -translate-y-1/2 dark:text-white/25 text-slate-900/25 pointer-events-none" />
              <input
                type="number"
                className="gm-input-d w-full has-prefix !pl-9"
                placeholder="Kilometraje al momento del ingreso"
                value={nKm}
                onChange={(e) => setNKm(e.target.value)}
                min={0}
                required
              />
            </div>
          </div>

          {/* Observaciones generales */}
          <div>
            <label className="text-xs font-semibold dark:text-white/50 text-slate-900/50 uppercase tracking-wider block mb-1.5">
              Observaciones generales <span className="dark:text-white/25 text-slate-900/25 normal-case font-normal">(opcional)</span>
            </label>
            <textarea
              className="gm-input-d w-full resize-none"
              rows={2}
              placeholder="Notas adicionales para el técnico..."
              value={nObs}
              onChange={(e) => setNObs(e.target.value)}
            />
          </div>

        </div>
      </Modal>

      {/* ══════ EDITOR DE FACTURA: MANO DE OBRA + REPUESTOS ══════ */}
      <FacturaEditor
        open={!!facturaTarget}
        registro={facturaTarget}
        productos={productos}
        usuarios={usuarios}
        registros={registros}
        carros={todasCarros}
        onClose={() => { setFacturaTarget(null); setFacturaCompletar(false); }}
        onSaved={onFacturaGuardada}
      />

      {/* ══════ MODAL HISTORIAL CLIENTE ══════ */}
      <Modal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title={`Historial: ${historyName}`}
        size="xl"
        footer={<>
          <Button variant="secondary" onClick={() => setHistoryOpen(false)}>Cerrar</Button>
          <Button onClick={printClientHistory}><Printer size={14} /> Imprimir historial completo</Button>
        </>}
      >
        {/* Tarjeta de datos del cliente */}
        {(() => {
          const cli = usuarios.find(u => u.nombre_completo === historyName);
          if (!cli) return null;
          const first = clientHistory[0];
          const tel = first?.cliente_telefono || cli.telefono || extractPhone(cli.descripcion);
          const ced = first?.cliente_cedula || cli.cedula || extractCedula(cli.descripcion);
          const totalGastado = clientHistory.reduce((s, r) => s + (r.costo_total ?? 0), 0);
          return (
            <div className="mb-4 p-4 rounded-2xl flex flex-wrap gap-4 items-center"
              style={{ background: isDark ? 'rgba(225,20,40,0.07)' : 'rgba(225,20,40,0.05)',
                       border: `1px solid ${isDark ? 'rgba(225,20,40,0.15)' : 'rgba(225,20,40,0.15)'}` }}>
              <div className="flex items-center justify-center w-12 h-12 rounded-full text-xl font-black text-gm-red"
                style={{ background: isDark ? 'rgba(225,20,40,0.12)' : 'rgba(225,20,40,0.08)' }}>
                {historyName.charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-black text-base" style={{ color: isDark ? 'rgba(255,255,255,0.9)' : '#15151B' }}>
                  {historyName}
                </p>
                <div className="flex flex-wrap gap-3 mt-1">
                  {ced && (
                    <span className="text-[11px] text-slate-600 dark:text-white/50">
                      CI: {ced}
                    </span>
                  )}
                  {tel && (
                    <a href={`tel:${tel}`} className="text-[11px] text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 font-medium hover:underline">
                      <Phone size={10}/> {tel}
                    </a>
                  )}
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-white/40">Total histórico</p>
                <p className="text-lg font-black text-gm-red">{fmtMoney(totalGastado)}</p>
                <p className="text-[10px] text-slate-500 dark:text-white/40">
                  {clientHistory.length} servicio(s)
                </p>
              </div>
            </div>
          );
        })()}
        <div className="space-y-2">
          {clientHistory.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-white/40 text-center py-8">Sin registros para este cliente</p>
          ) : (
            clientHistory.map((r) => {
              const est     = ESTADO_REGISTRO[r.estado] ?? ESTADO_REGISTRO[0];
              const variant = VARIANT_MAP[r.estado] ?? 'default';
              return (
                <div key={r.id_registro} className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 p-3.5 rounded-xl bg-slate-50/80 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
                  <div className="flex sm:block items-baseline gap-1.5 sm:text-center shrink-0 sm:w-14">
                    <p className="text-[11px] sm:text-[10px] text-slate-500 dark:text-white/40 uppercase tracking-wider">{new Date(toIsoStr(r.fecha)+'T00:00:00').toLocaleDateString('es-ES', { month: 'short' })}</p>
                    <p className="text-base sm:text-lg font-black text-slate-900 dark:text-white/85">{new Date(toIsoStr(r.fecha)+'T00:00:00').getDate()}</p>
                    <p className="text-[11px] sm:text-[10px] text-slate-500 dark:text-white/40">{new Date(toIsoStr(r.fecha)+'T00:00:00').getFullYear()}</p>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white/90">{r.tipo_servicio}</p>
                    <p className="text-xs text-slate-600 dark:text-white/50 truncate mt-0.5">
                      <span className="plate-tag text-[10px] py-0.5 px-1.5 mr-1">{r.placa}</span>
                      {r.descripcion}
                    </p>
                    {r.observaciones && r.observaciones !== r.descripcion && (
                      <p className="text-[11px] text-slate-600 dark:text-white/50 mt-1 leading-relaxed">{r.observaciones}</p>
                    )}
                    <div className="flex flex-wrap gap-3 mt-1 text-[10px] text-slate-500 dark:text-white/40">
                      {r.kilometraje != null && <span>{r.kilometraje.toLocaleString('es-EC')} km</span>}
                      {r.fecha_entrega_estimada && <span>Entrega: {fmtDate(r.fecha_entrega_estimada)}</span>}
                      {r.fecha_completado && <span>Completado: {fmtDate(r.fecha_completado)}</span>}
                    </div>
                    {r.detalles && r.detalles.length > 0 && (
                      <div className="mt-2 space-y-1">
                        {r.detalles.map((d, idx) => {
                          const kind = detalleKind(d);
                          const color = kind === 'descuento' ? 'text-emerald-700 dark:text-emerald-400' : kind === 'repuesto' ? 'text-amber-800 dark:text-amber-400' : 'text-blue-700 dark:text-blue-400';
                          return (
                            <div key={d.idDetalleFactura ?? d.id_detalle ?? idx} className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-white/60">
                              <span className={`font-black uppercase ${color}`}>{kind === 'descuento' ? 'Cupón' : kind === 'repuesto' ? 'Rep.' : 'MO'}</span>
                              <span className="flex-1 min-w-0 truncate">{cleanDescripcion(d.descripcion) || 'Detalle'}</span>
                              <span className="tabular-nums font-medium text-slate-800 dark:text-white/75">{fmtMoney(Number(d.subtotal ?? 0))}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200 dark:border-white/10 shrink-0">
                    <div className="text-left sm:text-right">
                      <p className="text-sm font-black text-slate-900 dark:text-white/90 tabular-nums">{fmtMoney(r.costo_total ?? 0)}</p>
                      <div className="mt-1">
                        <Badge variant={variant} dot>{est.label}</Badge>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => printOrder(r)}
                      className="icon-btn shrink-0 min-w-[44px] min-h-[44px]"
                      title={printingId === r.id_registro ? 'Generando…' : 'Imprimir'}
                      disabled={printingId !== null}
                      style={{ opacity: printingId === r.id_registro ? 0.5 : undefined }}
                    >
                      {printingId === r.id_registro
                        ? <span style={{ width: 13, height: 13, border: '2px solid currentColor', borderTopColor: 'transparent', borderRadius: '50%', display: 'inline-block', animation: 'spin .7s linear infinite' }} />
                        : <Printer size={14} />}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Modal>

      {/* ══════ MODAL CONFIRMAR ELIMINACIÓN DE ORDEN ══════ */}
      {isAdmin && (
      <Modal
        open={deleteTarget !== null}
        onClose={cerrarModalEliminarOrden}
        title={deleteTarget ? `Eliminar orden #${deleteTarget.id_registro}` : 'Eliminar orden'}
        description="Esta acción es irreversible y solo aplica a órdenes en estado Pendiente o En proceso."
        size="md"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              disabled={deletingOrder}
              onClick={cerrarModalEliminarOrden}
            >
              Cancelar
            </Button>
            <Button
              variant="danger"
              loading={deletingOrder}
              disabled={!deleteConfirmed || deletingOrder}
              icon={<Trash2 size={15} />}
              onClick={() => { void confirmarEliminarOrden(); }}
            >
              Confirmar eliminación
            </Button>
          </div>
        }
      >
        {deleteTarget && (
          <div className="space-y-3 text-sm">
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Vehículo</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {deleteTarget.placa} · {`${deleteTarget.marca_vehiculo} ${deleteTarget.modelo_vehiculo}`.trim()}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Cliente</span>
                <span className="text-slate-800 dark:text-slate-200">{deleteTarget.nombre_cliente}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Estado actual</span>
                <OrderStatusBadge estado={deleteTarget.estado} />
              </div>
            </div>
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-300/60 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <p>
                Se eliminará la orden junto con su recepción, diagnóstico y presupuestos asociados, y se liberarán las reservas activas de repuestos. No se permitirá eliminar si ya tiene pagos, movimientos de caja o salidas registradas en Kardex.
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
                Confirmo que deseo eliminar permanentemente la <strong>orden #{deleteTarget.id_registro}</strong>.
              </span>
            </label>
          </div>
        )}
      </Modal>
      )}

    </div>
  );
}
