/* ─────────────────────────────────────────────
   OpenMotors — Módulo de Proveedores
   Directorio de proveedores, estado de reposición y catálogo asociado
   ───────────────────────────────────────────── */

import { useEffect, useState, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Truck, Package, Phone, Mail, X, Edit2,
  Save, MessageCircle, Plus, Search, HelpCircle, Trash2,
} from 'lucide-react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import { StateBlock } from '../../components/ui/WorkshopUI';
import { productosApi, proveedorContactosApi } from '../../lib/api';
import { fmtMoney, getErrorMsg } from '../../lib/utils';
import { hasMinSearch, matchesSearch } from '../../lib/search';
import SearchMinHint from '../../components/ui/SearchMinHint';
import { filtrarCelularEc, validarCelular, validarCorreo } from '../../lib/validaciones';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../contexts/AuthContext';
import type { Producto } from '../../types';

interface Contacto {
  nombre:   string;
  telefono: string;
  email:    string;
  producto: string;
}

/* ── Utilidades de stock y WhatsApp ── */
function isLowStockProduct(p: Producto): boolean {
  return p.alerta_stock_minimo ?? (p.stock <= (p.stock_minimo ?? 2));
}

function stockLevel(p: Producto): 'out' | 'low' | 'ok' {
  if (p.stock === 0) return 'out';
  if (isLowStockProduct(p)) return 'low';
  return 'ok';
}

function buildProveedorWhatsappUrl(telefono: string | undefined, productos: Producto[]): string | null {
  if (!telefono) return null;
  const raw = telefono.replace(/\D/g, '');
  let intl = raw.startsWith('0') ? `593${raw.slice(1)}` : raw.startsWith('593') ? raw : `593${raw}`;
  intl = intl.replace(/^5930/, '593');
  if (!/^593\d{9}$/.test(intl)) return null;
  const items = productos.filter(p => isLowStockProduct(p)).map(p => `• ${p.nombre} (${p.stock} u.)`).join('\n');
  const msg = encodeURIComponent(`Hola! Soy OpenMotors\n\nNecesitamos reponer:\n${items}\n\nGracias.`);
  return `https://wa.me/${intl}?text=${msg}`;
}

/* ── Modal de contacto ─────────────────────────────────────────────────────── */
function ContactoModal({ codigo, contacto, isNew = false, existingCodigos = [], onSave, onClose, onDelete }: {
  codigo:          string;
  contacto:        Contacto | null;
  isNew?:          boolean;
  existingCodigos?: string[];
  onSave:          (codigo: string, data: Contacto) => Promise<boolean> | void;
  onClose:         () => void;
  onDelete?:       () => void;
}) {
  const [codigoState, setCodigoState] = useState(codigo);
  const [nombre,   setNombre]   = useState(contacto?.nombre   ?? '');
  const [telefono, setTelefono] = useState(contacto?.telefono ?? '');
  const [email,    setEmail]    = useState(contacto?.email    ?? '');
  const [producto, setProducto] = useState(contacto?.producto ?? '');
  const [formErr,  setFormErr]  = useState('');
  const [saving,   setSaving]   = useState(false);

  const save = async () => {
    if (saving) return;
    setFormErr('');
    // Al editar se conserva la clave existente; al crear se normaliza a mayúsculas.
    const cod = isNew ? codigoState.trim().toUpperCase() : codigo;
    if (!cod) { setFormErr('El RUC o código del proveedor es obligatorio'); return; }
    if (isNew && existingCodigos.some(c => c.trim().toUpperCase() === cod)) {
      setFormErr(`Ya existe un proveedor con el código "${cod}". Edítalo desde la lista.`);
      return;
    }
    if (!nombre.trim()) { setFormErr('El nombre o empresa es obligatorio'); return; }
    const errTel = validarCelular(telefono, false, true);
    if (errTel) { setFormErr(errTel); return; }
    const errEmail = validarCorreo(email, false);
    if (errEmail) { setFormErr(errEmail); return; }
    setSaving(true);
    try {
      await onSave(cod, {
        nombre: nombre.trim(),
        telefono: telefono.trim(),
        email: email.trim().toLowerCase(),
        producto: producto.trim(),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={true}
      onClose={() => { if (!saving) onClose(); }}
      dismissible={!saving}
      title={isNew ? 'Nuevo proveedor' : 'Datos de contacto'}
      description={!isNew ? `Código: ${codigo}` : undefined}
      size="md"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div>
            {!isNew && onDelete && (
              <Button variant="danger" size="sm" disabled={saving} icon={<Trash2 size={13} />} onClick={onDelete}>
                Eliminar
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" disabled={saving} onClick={onClose}>
              Cancelar
            </Button>
            <Button
              onClick={() => void save()}
              loading={saving}
              icon={<Save size={14} />}
              disabled={saving || (isNew ? !codigoState.trim() || !nombre.trim() : !nombre.trim())}
            >
              Guardar
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-3.5">
        {formErr && (
          <p role="alert" className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/30 rounded-lg px-3 py-2">
            {formErr}
          </p>
        )}
        {isNew && (
          <div>
            <label htmlFor="prov-codigo" className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
              RUC / código proveedor *
            </label>
            <input
              id="prov-codigo"
              className="gm-input-d w-full font-mono uppercase"
              placeholder="Ej. MOTUL, NGK, PROV-001"
              value={codigoState}
              disabled={saving}
              onChange={e => { setCodigoState(e.target.value); setFormErr(''); }}
              autoFocus
            />
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Usa este mismo código en Inventario para agrupar sus productos aquí.
            </p>
          </div>
        )}

        {[
          { id: 'prov-nombre',   label: 'Nombre / Empresa *', value: nombre,   set: setNombre,   ph: 'Distribuidora XYZ', type: 'text' },
          { id: 'prov-telefono', label: 'Teléfono / Celular', value: telefono, set: (v: string) => setTelefono(filtrarCelularEc(v)), ph: '0991234567 o +593991234567', type: 'tel' },
          { id: 'prov-email',    label: 'Correo electrónico', value: email,    set: setEmail,    ph: 'ventas@gmail.com', type: 'email' },
          { id: 'prov-producto', label: 'Producto principal', value: producto, set: setProducto, ph: 'Aceite 20W-50, filtros...', type: 'text' },
        ].map(({ id, label, value, set, ph, type }) => (
          <div key={id}>
            <label htmlFor={id} className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
              {label}
            </label>
            <input
              id={id}
              type={type}
              className="gm-input-d w-full"
              placeholder={ph}
              value={value}
              onChange={e => { set(e.target.value); setFormErr(''); }}
            />
          </div>
        ))}
      </div>
    </Modal>
  );
}

/* ── Página principal ──────────────────────────────────────────────────────── */
export default function ProveedoresPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { isAdmin } = useAuth();

  const [productos,     setProductos]     = useState<Producto[]>([]);
  const [loading,       setLoading]       = useState(true);
  const [loadError,     setLoadError]     = useState('');
  const [contactos,     setContactos]     = useState<Record<string, Contacto>>({});
  const [editCodigo,    setEditCodigo]    = useState<string | null>(null);
  const [viewCodigo,    setViewCodigo]    = useState<string | null>(null);
  const [creatingNew,   setCreatingNew]   = useState(false);
  const [search,        setSearch]        = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [filterAlert,   setFilterAlert]   = useState(false);
  const [showHelp,      setShowHelp]      = useState(false);

  const cargarContactos = () => {
    proveedorContactosApi.list()
      .then(({ data }) => {
        const map: Record<string, Contacto> = {};
        (data as Array<{ codigo: string; nombre: string; telefono: string; email: string; producto: string }>)
          .forEach(c => { map[c.codigo] = { nombre: c.nombre, telefono: c.telefono, email: c.email, producto: c.producto }; });
        setContactos(map);
      })
      .catch(() => { /* sin contactos */ });
  };

  const fetchData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { data } = await productosApi.list();
      setProductos(Array.isArray(data) ? data : []);
    } catch (err) {
      setLoadError(getErrorMsg(err) || 'No se pudieron cargar los proveedores. Revisa tu conexión e intenta nuevamente.');
    }
    finally { setLoading(false); }
    cargarContactos();
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  /* Agrupar por codigo_proveedor (incluye proveedores guardados sin productos) */
  const grupos = useMemo(() => {
    const map: Record<string, Producto[]> = {};
    productos.forEach(p => {
      const key = p.codigo_proveedor || 'SIN-CODIGO';
      if (!map[key]) map[key] = [];
      map[key].push(p);
    });
    Object.keys(contactos).forEach(cod => {
      if (!map[cod]) map[cod] = [];
    });
    return Object.entries(map).sort(([, a], [, b]) => {
      const aOut = a.some(p => p.stock === 0) ? 0 : a.some(p => isLowStockProduct(p)) ? 1 : 2;
      const bOut = b.some(p => p.stock === 0) ? 0 : b.some(p => isLowStockProduct(p)) ? 1 : 2;
      return aOut - bOut;
    });
  }, [productos, contactos]);

  const hasActiveFilters = hasMinSearch(search) || filterAlert;

  const gruposFiltrados = useMemo(() => {
    return grupos.filter(([codigo, ps]) => {
      if (filterAlert && !ps.some(p => isLowStockProduct(p))) return false;
      if (!hasMinSearch(search)) return true;
      const contacto = contactos[codigo];
      return matchesSearch(search, [
        codigo,
        contacto?.nombre,
        contacto?.telefono,
        contacto?.email,
        contacto?.producto,
        ...ps.flatMap(p => [p.nombre, p.codigo_personal, p.codigo_distribuidor, p.codigo_barras]),
      ]);
    });
  }, [grupos, search, filterAlert, contactos]);

  const totalAlertas = useMemo(
    () => grupos.filter(([, ps]) => ps.some(p => isLowStockProduct(p))).length,
    [grupos]
  );

  const totalSinStock = useMemo(
    () => productos.filter(p => p.stock === 0).length,
    [productos]
  );

  const valorInventarioTotal = useMemo(
    () => productos.reduce((sum, p) => sum + (p.pvp * p.stock), 0),
    [productos]
  );

  const productosDelProveedor = useMemo(() => {
    if (viewCodigo === null) return [];
    return productos.filter(p => (p.codigo_proveedor || 'SIN-CODIGO') === viewCodigo);
  }, [productos, viewCodigo]);

  const productosModalFiltrados = useMemo(() => {
    if (!hasMinSearch(productSearch)) return productosDelProveedor;
    return productosDelProveedor.filter(p =>
      matchesSearch(productSearch, [
        p.nombre,
        p.descripcion,
        p.codigo_personal,
        p.codigo_distribuidor,
        p.codigo_barras,
      ])
    );
  }, [productosDelProveedor, productSearch]);

  const handleSave = async (codigo: string, data: Contacto): Promise<boolean> => {
    try {
      await proveedorContactosApi.guardar(codigo, data as unknown as Record<string, unknown>);
      setContactos(prev => ({ ...prev, [codigo]: data }));
      toast.success('Proveedor guardado');
      setEditCodigo(null);
      setCreatingNew(false);
      return true;
    } catch (err) {
      toast.error(getErrorMsg(err));
      return false;
    }
  };

  const handleDelete = async (codigo: string) => {
    const confirmMsg = '¿Eliminar los datos de contacto de este proveedor? Los productos del inventario se conservarán intactos.';
    if (!window.confirm(confirmMsg)) return;

    setEditCodigo(null);
    const prevContacto = contactos[codigo];
    setContactos(prev => { const n = { ...prev }; delete n[codigo]; return n; });

    try {
      await proveedorContactosApi.borrar(codigo);
      toast.success('Contacto de proveedor eliminado (productos preservados)');
    } catch (err) {
      toast.error(getErrorMsg(err));
      if (prevContacto) setContactos(prev => ({ ...prev, [codigo]: prevContacto }));
      fetchData();
    }
  };

  return (
    <div className="space-y-4 pb-10">

      {/* ─── Cabecera sobria ─── */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              Proveedores
            </h1>
            <button
              type="button"
              onClick={() => setShowHelp(v => !v)}
              aria-expanded={showHelp}
              className="inline-flex items-center justify-center gap-1 min-h-[44px] min-w-[44px] px-2.5 py-1 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors"
              title="Cómo se agrupan los proveedores"
              aria-label="Cómo se agrupan los proveedores"
            >
              <HelpCircle size={15} aria-hidden="true" />
              <span className="hidden sm:inline">Ayuda</span>
            </button>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Contactos y reposición de repuestos por código de proveedor.
          </p>
        </div>

        <Button
          variant="primary"
          size="md"
          icon={<Plus size={16} />}
          onClick={() => setCreatingNew(true)}
          className="self-start sm:self-auto"
        >
          Nuevo proveedor
        </Button>
      </header>

      {/* Nota breve solo bajo demanda */}
      {showHelp && (
        <div className="om-surface px-4 py-3 flex items-start justify-between gap-3 text-sm text-slate-700 dark:text-slate-300">
          <p className="leading-relaxed">
            Al registrar un producto en <strong className="font-semibold text-slate-900 dark:text-white">Inventario</strong>, asígnale un <strong className="font-semibold text-slate-900 dark:text-white">RUC o código de proveedor</strong> (por ejemplo MOTUL, NGK o PROV-001). Los productos con el mismo código se agrupan automáticamente en una fila aquí para que puedas ver faltantes y contactar al proveedor.
          </p>
          <button
            type="button"
            onClick={() => setShowHelp(false)}
            className="text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white p-1 shrink-0"
            aria-label="Cerrar ayuda"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* ─── Panel principal unificado: filtros, resumen numérico y listado ─── */}
      <div className="om-surface overflow-hidden">

        {/* Barra de pestañas y cifras en una sola línea limpia */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Filtrar proveedores">
            <button
              type="button"
              role="tab"
              aria-selected={!filterAlert}
              onClick={() => setFilterAlert(false)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                !filterAlert
                  ? 'bg-slate-900 !text-white dark:bg-white dark:!text-slate-900'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10'
              }`}
            >
              Todos ({grupos.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filterAlert}
              onClick={() => setFilterAlert(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                filterAlert
                  ? 'bg-slate-900 !text-white dark:bg-white dark:!text-slate-900'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10'
              }`}
            >
              {totalAlertas > 0 && (
                <span className="w-2 h-2 rounded-full bg-red-600 dark:bg-red-400" aria-hidden="true" />
              )}
              Con alerta ({totalAlertas})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            <span>
              Productos: <strong className="font-semibold text-slate-900 dark:text-white">{productos.length}</strong>
            </span>
            <span>
              Sin stock:{' '}
              <strong className={`font-semibold ${totalSinStock > 0 ? 'text-red-700 dark:text-red-400' : 'text-slate-900 dark:text-white'}`}>
                {totalSinStock}
              </strong>
            </span>
            <span>
              Inventario: <strong className="font-semibold text-slate-900 dark:text-white">{fmtMoney(valorInventarioTotal)}</strong>
            </span>
          </div>
        </div>

        {/* Buscador */}
        <div className="px-4 py-3 bg-slate-50/70 dark:bg-white/[0.02] border-b border-slate-200 dark:border-white/10 flex flex-wrap items-start justify-between gap-3">
          <div className="w-full sm:max-w-sm">
            <div className="search-d w-full">
              <Search size={14} aria-hidden="true" />
              <input
                className="gm-input-d w-full"
                placeholder="Buscar proveedor, código o producto…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                aria-label="Buscar proveedor, código o producto"
              />
              {search && (
                <button type="button" onClick={() => setSearch('')} aria-label="Limpiar búsqueda">
                  <X size={14} />
                </button>
              )}
            </div>
            <SearchMinHint query={search} />
          </div>
          {hasActiveFilters && (
            <span className="text-xs text-slate-600 dark:text-slate-400 tabular-nums sm:pt-2.5">
              {gruposFiltrados.length} de {grupos.length} proveedores
            </span>
          )}
        </div>

        {/* Contenido */}
        {loading ? (
          <div className="p-6 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="skeleton-d h-12 rounded-lg" />
            ))}
          </div>
        ) : loadError && productos.length === 0 ? (
          <div className="p-6">
            <StateBlock
              kind="error"
              title="No se pudieron cargar los proveedores"
              description={loadError}
              actionLabel="Reintentar"
              onAction={() => void fetchData()}
            />
          </div>
        ) : gruposFiltrados.length === 0 ? (
          <div className="p-6">
            <StateBlock
              kind="empty"
              icon={Truck}
              title={hasActiveFilters ? 'No hay proveedores que coincidan' : 'Todavía no hay proveedores'}
              description={
                hasActiveFilters
                  ? 'Prueba con otro término o muestra todos los proveedores.'
                  : 'Registra un proveedor o asigna un código de proveedor a tus productos en Inventario.'
              }
              actionLabel={hasActiveFilters ? 'Ver todos' : 'Nuevo proveedor'}
              onAction={hasActiveFilters ? () => { setSearch(''); setFilterAlert(false); } : () => setCreatingNew(true)}
            />
          </div>
        ) : (
          <>
            {/* ─── Tabla escritorio ─── */}
            <div className="hidden md:block overflow-x-auto">
              <table className="gm-table-d">
                <thead>
                  <tr>
                    <th>Proveedor</th>
                    <th>Contacto</th>
                    <th>Estado de stock</th>
                    <th className="text-right">Productos</th>
                    <th className="text-right">Valor inventario</th>
                    <th className="text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {gruposFiltrados.map(([codigo, ps]) => {
                    const isSinCodigo = codigo === 'SIN-CODIGO';
                    const contacto = contactos[codigo] ?? null;
                    const sinStock = ps.filter(p => p.stock === 0).length;
                    const bajo     = ps.filter(p => p.stock > 0 && isLowStockProduct(p)).length;
                    const ok       = ps.filter(p => p.stock > 0 && !isLowStockProduct(p)).length;
                    const totalVal = ps.reduce((s, p) => s + (p.pvp * p.stock), 0);
                    const waUrl    = (sinStock > 0 || bajo > 0) ? buildProveedorWhatsappUrl(contacto?.telefono, ps) : null;

                    return (
                      <tr key={codigo}>
                        <td>
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {isSinCodigo ? 'Productos sin proveedor asignado' : (contacto?.nombre || `Proveedor ${codigo}`)}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            Código: <span className="font-mono text-slate-700 dark:text-slate-300">{codigo}</span>
                            {contacto?.producto ? ` — ${contacto.producto}` : ''}
                          </div>
                        </td>

                        <td>
                          {contacto?.telefono || contacto?.email ? (
                            <div className="space-y-0.5 text-xs text-slate-700 dark:text-slate-300">
                              {contacto.telefono && (
                                <div className="flex items-center gap-1.5 tabular-nums">
                                  <Phone size={12} className="text-slate-400 shrink-0" aria-hidden="true" />
                                  <span>{contacto.telefono}</span>
                                </div>
                              )}
                              {contacto.email && (
                                <div className="flex items-center gap-1.5">
                                  <Mail size={12} className="text-slate-400 shrink-0" aria-hidden="true" />
                                  <span className="truncate max-w-[220px]">{contacto.email}</span>
                                </div>
                              )}
                            </div>
                          ) : isSinCodigo ? (
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              Asigna código en Inventario
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setEditCodigo(codigo)}
                              className="text-xs font-medium text-[#C81E2B] dark:text-[#F87171] hover:underline"
                            >
                              Agregar contacto
                            </button>
                          )}
                        </td>

                        <td>
                          {ps.length === 0 ? (
                            <span className="text-xs text-slate-500 dark:text-slate-400">Sin productos</span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold tabular-nums">
                              {sinStock > 0 && (
                                <span className="inline-flex items-center gap-1.5 text-red-700 dark:text-red-400">
                                  <span className="w-2 h-2 rounded-full bg-red-600 dark:bg-red-400" aria-hidden="true" />
                                  {sinStock} sin stock
                                </span>
                              )}
                              {bajo > 0 && (
                                <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                                  <span className="w-2 h-2 rounded-full bg-amber-500" aria-hidden="true" />
                                  {bajo} stock bajo
                                </span>
                              )}
                              {ok > 0 && (
                                <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                                  <span className="w-2 h-2 rounded-full bg-emerald-600 dark:bg-emerald-400" aria-hidden="true" />
                                  {ok} disponible{ok !== 1 ? 's' : ''}
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="text-right tabular-nums font-medium text-slate-800 dark:text-slate-200">
                          {ps.length}
                        </td>

                        <td className="text-right tabular-nums font-semibold text-slate-900 dark:text-white">
                          {fmtMoney(totalVal)}
                        </td>

                        <td>
                          <div className="flex items-center justify-end gap-2">
                            {waUrl && (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 !text-white transition-colors"
                                title="Solicitar reposición por WhatsApp"
                              >
                                <MessageCircle size={13} aria-hidden="true" /> WhatsApp
                              </a>
                            )}
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => { setProductSearch(''); setViewCodigo(codigo); }}
                            >
                              Ver productos
                            </Button>
                            {!isSinCodigo && (
                              <button
                                type="button"
                                onClick={() => setEditCodigo(codigo)}
                                className="icon-btn"
                                title="Editar contacto"
                                aria-label={`Editar contacto de ${contacto?.nombre || codigo}`}
                              >
                                <Edit2 size={14} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* ─── Lista compacta móvil ─── */}
            <div className="md:hidden divide-y divide-slate-200 dark:divide-white/10">
              {gruposFiltrados.map(([codigo, ps]) => {
                const isSinCodigo = codigo === 'SIN-CODIGO';
                const contacto = contactos[codigo] ?? null;
                const sinStock = ps.filter(p => p.stock === 0).length;
                const bajo     = ps.filter(p => p.stock > 0 && isLowStockProduct(p)).length;
                const ok       = ps.filter(p => p.stock > 0 && !isLowStockProduct(p)).length;
                const totalVal = ps.reduce((s, p) => s + (p.pvp * p.stock), 0);
                const waUrl    = (sinStock > 0 || bajo > 0) ? buildProveedorWhatsappUrl(contacto?.telefono, ps) : null;

                return (
                  <div key={codigo} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {isSinCodigo ? 'Productos sin proveedor asignado' : (contacto?.nombre || `Proveedor ${codigo}`)}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Código: <span className="font-mono text-slate-700 dark:text-slate-300">{codigo}</span>
                        </p>
                      </div>
                      <span className="text-sm font-bold text-slate-900 dark:text-white tabular-nums shrink-0">
                        {fmtMoney(totalVal)}
                      </span>
                    </div>

                    {(contacto?.telefono || contacto?.email) && (
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700 dark:text-slate-300">
                        {contacto.telefono && (
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Phone size={12} className="text-slate-400" aria-hidden="true" /> {contacto.telefono}
                          </span>
                        )}
                        {contacto.email && (
                          <span className="inline-flex items-center gap-1 min-w-0 max-w-full">
                            <Mail size={12} className="text-slate-400 shrink-0" aria-hidden="true" />
                            <span className="truncate">{contacto.email}</span>
                          </span>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold tabular-nums">
                      {sinStock > 0 && (
                        <span className="inline-flex items-center gap-1.5 text-red-700 dark:text-red-400">
                          <span className="w-2 h-2 rounded-full bg-red-600" aria-hidden="true" />
                          {sinStock} sin stock
                        </span>
                      )}
                      {bajo > 0 && (
                        <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                          <span className="w-2 h-2 rounded-full bg-amber-500" aria-hidden="true" />
                          {bajo} stock bajo
                        </span>
                      )}
                      {ok > 0 && (
                        <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                          <span className="w-2 h-2 rounded-full bg-emerald-600" aria-hidden="true" />
                          {ok} disponible{ok !== 1 ? 's' : ''}
                        </span>
                      )}
                      {ps.length === 0 && (
                        <span className="font-normal text-slate-500 dark:text-slate-400">Sin productos asociados</span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="flex-1"
                        onClick={() => { setProductSearch(''); setViewCodigo(codigo); }}
                      >
                        Ver {ps.length} producto{ps.length !== 1 ? 's' : ''}
                      </Button>
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 !text-white text-xs font-semibold"
                          aria-label="Contactar por WhatsApp"
                        >
                          <MessageCircle size={16} />
                        </a>
                      )}
                      {!isSinCodigo && (
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={<Edit2 size={13} />}
                          onClick={() => setEditCodigo(codigo)}
                        >
                          Editar
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* ─── Modal de contacto (editar) ─── */}
      {editCodigo !== null && (
        <ContactoModal
          key={editCodigo}
          codigo={editCodigo}
          contacto={contactos[editCodigo] ?? null}
          onSave={handleSave}
          onClose={() => setEditCodigo(null)}
          onDelete={isAdmin ? () => handleDelete(editCodigo) : undefined}
        />
      )}

      {/* ─── Modal nuevo proveedor ─── */}
      {creatingNew && (
        <ContactoModal
          codigo=""
          contacto={null}
          isNew
          existingCodigos={Object.keys(contactos)}
          onSave={handleSave}
          onClose={() => setCreatingNew(false)}
        />
      )}

      {/* ─── Modal de productos del proveedor ─── */}
      {viewCodigo !== null && (
        <Modal
          open={viewCodigo !== null}
          onClose={() => setViewCodigo(null)}
          title={`Productos de ${contactos[viewCodigo]?.nombre || `Proveedor ${viewCodigo}`}`}
          description={`${productosDelProveedor.length} producto${productosDelProveedor.length !== 1 ? 's' : ''} asociado${productosDelProveedor.length !== 1 ? 's' : ''}`}
          size="3xl"
        >
          <div className="space-y-4">
            <div>
              <div className="search-d w-full">
                <Search size={14} aria-hidden="true" />
                <input
                  className="gm-input-d w-full"
                  placeholder="Buscar producto, código interno o distribuidor..."
                  value={productSearch}
                  onChange={e => setProductSearch(e.target.value)}
                />
                {productSearch && (
                  <button type="button" onClick={() => setProductSearch('')} aria-label="Limpiar búsqueda">
                    <X size={14} />
                  </button>
                )}
              </div>
              <SearchMinHint query={productSearch} />
            </div>

            {productosModalFiltrados.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-600 dark:text-slate-400">
                <Package size={24} className="mx-auto mb-2 text-slate-400" aria-hidden="true" />
                {hasMinSearch(productSearch) ? 'Ningún producto coincide con tu búsqueda.' : 'Este proveedor aún no tiene productos en Inventario.'}
              </div>
            ) : (
              <>
                {/* Vista móvil en tarjetas */}
                <div className="md:hidden divide-y divide-slate-200 dark:divide-white/10 border border-slate-200 dark:border-white/10 rounded-xl overflow-hidden">
                  {productosModalFiltrados.map(p => {
                    const lvl = stockLevel(p);
                    const stockClass =
                      lvl === 'out'
                        ? 'text-red-700 dark:text-red-400'
                        : lvl === 'low'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400';
                    const stockLabel =
                      lvl === 'out' ? 'Sin stock' : lvl === 'low' ? 'Bajo' : 'OK';

                    return (
                      <div key={p.id_producto} className="p-3.5 space-y-2.5 bg-white dark:bg-transparent">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-slate-900 dark:text-white break-words">
                              {p.nombre}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5 break-all">
                              {p.codigo_personal || 'SIN CÓD.'}
                              {p.codigo_distribuidor ? ` · Dist: ${p.codigo_distribuidor}` : ''}
                            </div>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            <span className={`text-sm font-bold ${stockClass}`}>{p.stock} u.</span>
                            <span className={`block text-[11px] font-medium ${stockClass}`}>{stockLabel}</span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-white/10">
                          <div className="flex items-center gap-3 text-xs tabular-nums">
                            <span className="text-slate-500 dark:text-slate-400">
                              Costo: <strong className="text-slate-800 dark:text-slate-200">{fmtMoney(p.costo)}</strong>
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              PVP: <strong className="text-slate-900 dark:text-white">{fmtMoney(p.pvp)}</strong>
                            </span>
                          </div>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setViewCodigo(null);
                              navigate('/inventario');
                            }}
                          >
                            Inventario
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Vista escritorio en tabla */}
                <div className="hidden md:block border border-slate-200 dark:border-white/10 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="gm-table-d">
                      <thead>
                        <tr>
                          <th>Producto</th>
                          <th className="text-right">Costo</th>
                          <th className="text-right">PVP</th>
                          <th className="text-right">Stock</th>
                          <th className="text-right">Acción</th>
                        </tr>
                      </thead>
                      <tbody>
                        {productosModalFiltrados.map(p => {
                          const lvl = stockLevel(p);
                          const stockClass =
                            lvl === 'out'
                              ? 'text-red-700 dark:text-red-400'
                              : lvl === 'low'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-emerald-700 dark:text-emerald-400';
                          const stockLabel =
                            lvl === 'out' ? 'Sin stock' : lvl === 'low' ? 'Bajo' : 'OK';

                          return (
                            <tr key={p.id_producto}>
                              <td>
                                <div className="font-semibold text-slate-900 dark:text-white">
                                  {p.nombre}
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                                  {p.codigo_personal || 'SIN CÓD.'}
                                  {p.codigo_distribuidor ? ` · Dist: ${p.codigo_distribuidor}` : ''}
                                </div>
                              </td>
                              <td className="text-right tabular-nums text-slate-700 dark:text-slate-300">
                                {fmtMoney(p.costo)}
                              </td>
                              <td className="text-right tabular-nums font-semibold text-slate-900 dark:text-white">
                                {fmtMoney(p.pvp)}
                              </td>
                              <td className="text-right tabular-nums">
                                <span className={`font-bold ${stockClass}`}>
                                  {p.stock} u.
                                </span>
                                <span className={`block text-[11px] font-medium ${stockClass}`}>
                                  {stockLabel}
                                </span>
                              </td>
                              <td className="text-right">
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => {
                                    setViewCodigo(null);
                                    navigate('/inventario');
                                  }}
                                >
                                  Inventario
                                </Button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
