import { Link, useSearchParams } from 'react-router-dom';
/* ─────────────────────────────────────────────
   OpenMotors — Inventario
   Dark redesign, tabla completa, GSAP entrance
   ───────────────────────────────────────────── */

import { useEffect, useState, useCallback, useRef, type Dispatch, type SetStateAction } from 'react';
import { Plus, Search, Pencil, Trash2, Package, AlertTriangle, ShoppingCart, Tags, FolderPlus, Minus, UserCheck, Mail, Camera, ImagePlus, Power, PackagePlus, ScanBarcode, CheckCircle2, XCircle, X, ChevronDown, MoreVertical, FileText } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import gsap from 'gsap';
import { productosApi, categoriasApi, usuariosApi, carrosApi, proveedorContactosApi } from '../../lib/api';
import { useArchivoPrivadoUrl } from '../../hooks/useArchivoPrivadoUrl';
import { kardexApi, type Movimiento } from '../../lib/tallerApi';
import { isNativeApp } from '../../lib/platform';
import { useTheme } from '../../lib/theme';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { extractCedula, extractPhone, fmtDate, fmtMoney, getErrorMsg, nextProductCode } from '../../lib/utils';
import { matchesSearch } from '../../lib/search';
import { paginateItems } from '../../lib/pagination';
import Pagination from '../../components/ui/Pagination';
import {
  filtrarCelularEc,
  prepararDocumentoIdentidad,
  prepararNombrePersona,
  validarCedulaRuc,
  validarCelular,
} from '../../lib/validaciones';
import { comprimirImagen } from '../../lib/fotos';
import type { Producto, Categoria, Usuario, Carro } from '../../types';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import Modal from '../../components/ui/Modal';
import BarcodeCamera from '../../components/inventory/BarcodeCamera';
import FacturaProveedorInput from '../../components/inventory/FacturaProveedorInput';
import FacturaComprobanteModal from '../../components/inventory/FacturaComprobanteModal';
import { PageHeader, StateBlock } from '../../components/ui/WorkshopUI';
import {
  esStockBajoMinimo,
  getStockDisponible,
  isComprobanteEnviadoOEncolado,
  itemsVentaParaApi,
  mergeVentaItems,
  METODOS_PAGO_VENTA,
  parseCantidadEnteraPositiva,
  totalItemsVenta,
  validarCantidadesVentaFormulario,
  validarFacturaProveedorIngreso,
  validarItemsVenta,
  type MetodoPagoVenta,
  type VentaItemLinea,
} from '../../lib/inventarioHelpers';

const schema = z.object({
  nombre:            z.string().min(1, 'Requerido'),
  descripcion:       z.string().nullish().transform(v => v || ''),
  codigo_proveedor:  z.string().nullish().transform(v => v || ''),
  codigo_distribuidor: z.string().nullish().transform(v => v || ''),
  codigo_barras: z.string().nullish().transform(v => v || ''),
  unidad_medida: z.string().nullish().transform(v => (v || 'UNIDAD').toUpperCase()),
  stock_minimo: z.coerce.number().int().min(0),
  codigo_personal:   z.string().nullish().transform(v => v || ''),
  costo:             z.coerce.number({ error: 'El costo debe ser un número válido' }).min(0, 'Inválido'),
  pvp:               z.coerce.number({ error: 'El PVP debe ser un número válido' }).min(0, 'Inválido'),
  stock:             z.coerce.number({ error: 'El stock debe ser un número válido' }).int('El stock debe ser entero').min(0, 'Inválido'),
  id_categoria:      z.coerce.number({ error: 'Selecciona una categoría válida' }).min(1, 'Selecciona categoría'),
  fecha_registro:    z.any().transform(v => {
    if (typeof v === 'string' && v.length >= 10) return v.slice(0, 10);
    if (Array.isArray(v) && v.length >= 3) return `${v[0]}-${String(v[1]).padStart(2, '0')}-${String(v[2]).padStart(2, '0')}`;
    return new Date().toISOString().slice(0, 10);
  }),
  fecha_modificacion:z.any().transform(v => {
    if (typeof v === 'string' && v.length >= 10) return v.slice(0, 10);
    if (Array.isArray(v) && v.length >= 3) return `${v[0]}-${String(v[1]).padStart(2, '0')}-${String(v[2]).padStart(2, '0')}`;
    return new Date().toISOString().slice(0, 10);
  }),
});
type Form = z.infer<typeof schema>;

type VentaExtra = VentaItemLinea;

interface ClienteVenta {
  tipo: 'consumidor_final' | 'puntual' | 'registrado';
  nombre: string;
  cedula: string;
  telefono: string;
  correo: string;
  direccion: string;
}

function ProductoThumb({ ruta, nombre }: { ruta?: string | null; nombre: string }) {
  const { urlFirmada } = useArchivoPrivadoUrl(ruta);
  if (!ruta || !urlFirmada) {
    return (
      <div className="w-10 h-10 rounded-xl shrink-0 flex items-center justify-center"
        style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
        <Package size={16} className="dark:text-white/20 text-slate-900/20" />
      </div>
    );
  }
  return (
    <img
      src={urlFirmada}
      alt={nombre}
      className="w-10 h-10 rounded-xl object-cover shrink-0"
      style={{ border: '1px solid rgba(255,255,255,0.08)' }}
    />
  );
}

function SkeletonRow() {
  return (
    <tr>
      {[140, 60, 80, 80, 55, 60, 60, 50].map((w, i) => (
        <td key={i} className="px-4 py-3.5">
          <div className="skeleton-d h-3.5 rounded-md" style={{ width: w }} />
        </td>
      ))}
    </tr>
  );
}

const FACTURAS_PAGE_SIZE = 15;

function HistorialFacturasModal({
  open,
  onClose,
  productoFiltro,
  onClearProductoFiltro,
}: {
  open: boolean;
  onClose: () => void;
  productoFiltro: Producto | null;
  onClearProductoFiltro: () => void;
}) {
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [items, setItems] = useState<Movimiento[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [comprobanteTarget, setComprobanteTarget] = useState<Movimiento | null>(null);
  const seqRef = useRef(0);

  useEffect(() => {
    if (!open) {
      setSearch('');
      setOffset(0);
      setError('');
      setComprobanteTarget(null);
    }
  }, [open]);

  const cargar = useCallback(async (currentOffset: number, currentSearch: string) => {
    const seq = ++seqRef.current;
    setLoading(true);
    setError('');
    try {
      const { data } = await kardexApi.movimientosPaginado({
        solo_con_factura: true,
        id_producto: productoFiltro?.id_producto,
        codigo: currentSearch.trim() || undefined,
        offset: currentOffset,
        limit: FACTURAS_PAGE_SIZE,
      });
      if (seq !== seqRef.current) return;
      setItems(data.items ?? []);
      setTotal(data.total ?? 0);
    } catch (err) {
      if (seq !== seqRef.current) return;
      setError(getErrorMsg(err));
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, [productoFiltro?.id_producto]);

  useEffect(() => {
    if (!open) return;
    const delay = search.trim() ? 220 : 0;
    const tid = window.setTimeout(() => {
      void cargar(offset, search);
    }, delay);
    return () => window.clearTimeout(tid);
  }, [open, offset, search, cargar]);

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        dismissible={!comprobanteTarget}
        title="Historial de facturas de proveedor"
        description={
          productoFiltro
            ? `Ingresos con factura registrados para ${productoFiltro.nombre}`
            : 'Consulta facturas adjuntas de compras e ingresos de mercadería.'
        }
        size="4xl"
        footer={
          <Button variant="secondary" className="min-h-[44px]" onClick={onClose}>
            Cerrar
          </Button>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="search-d flex-1 min-w-0 w-full sm:min-w-[240px]">
              <Search size={15} />
              <input
                className="gm-input-d w-full min-h-[44px]"
                placeholder="Buscar por producto, código, N.º factura o proveedor..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setOffset(0);
                }}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setOffset(0);
                  }}
                  aria-label="Limpiar búsqueda de facturas"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {productoFiltro && (
              <button
                type="button"
                onClick={() => {
                  setOffset(0);
                  onClearProductoFiltro();
                }}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 rounded-lg border border-[#C81E2B]/30 bg-[#C81E2B]/10 text-xs font-semibold text-[#C81E2B] dark:text-red-300 hover:bg-[#C81E2B]/15 transition-colors"
              >
                <span className="truncate max-w-[200px]">Producto: {productoFiltro.nombre}</span>
                <X size={13} />
              </button>
            )}
          </div>

          {loading ? (
            <StateBlock kind="loading" title="Cargando facturas de proveedor..." />
          ) : error ? (
            <StateBlock
              kind="error"
              title="No se pudo cargar el historial de facturas"
              description={error}
              actionLabel="Reintentar"
              onAction={() => void cargar(offset, search)}
            />
          ) : items.length === 0 ? (
            <StateBlock
              kind="empty"
              icon={FileText}
              title="Sin facturas registradas"
              description={
                search.trim() || productoFiltro
                  ? 'No se encontraron facturas con los filtros aplicados.'
                  : 'Cuando ingreses mercadería con factura y foto/PDF aparecerán aquí.'
              }
              actionLabel={search.trim() || productoFiltro ? 'Limpiar filtros' : undefined}
              onAction={
                search.trim() || productoFiltro
                  ? () => {
                      setSearch('');
                      setOffset(0);
                      if (productoFiltro) onClearProductoFiltro();
                    }
                  : undefined
              }
            />
          ) : (
            <>
              {/* Tarjetas en móvil */}
              <div className="space-y-3 md:hidden">
                {items.map((m) => (
                  <article
                    key={m.id_movimiento}
                    className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-slate-900 dark:text-white leading-snug break-words">
                          {m.producto_nombre}
                        </p>
                        {(m.codigo_personal || m.codigo_barras) && (
                          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {m.codigo_personal || m.codigo_barras}
                          </p>
                        )}
                      </div>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/25 shrink-0 tabular-nums">
                        +{m.cantidad} u.
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/70 dark:border-white/10 text-xs">
                      <div className="min-w-0">
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">N.º factura</span>
                        <strong className="font-mono text-slate-900 dark:text-white break-all">
                          {m.numero_factura_proveedor || '—'}
                        </strong>
                      </div>
                      <div className="text-right min-w-0">
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">Fecha</span>
                        <span className="text-slate-700 dark:text-slate-200">{fmtDate(m.fecha)}</span>
                      </div>
                      <div className="min-w-0">
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">Costo unit.</span>
                        <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                          {m.costo_unitario != null ? fmtMoney(m.costo_unitario) : '—'}
                        </span>
                      </div>
                      <div className="text-right min-w-0">
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">Proveedor</span>
                        <span className="text-slate-700 dark:text-slate-200 truncate block">
                          {m.proveedor || '—'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/60 dark:border-white/[0.06]">
                      <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        Resp.: <strong className="text-slate-700 dark:text-slate-200">{m.nombre_usuario || '—'}</strong>
                      </span>
                      {m.comprobante_url ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          icon={<FileText size={14} />}
                          className="min-h-[44px] shrink-0"
                          onClick={() => setComprobanteTarget(m)}
                        >
                          Ver factura
                        </Button>
                      ) : (
                        <span className="text-[11px] text-slate-400">Sin archivo</span>
                      )}
                    </div>
                  </article>
                ))}
              </div>

              {/* Tabla en escritorio */}
              <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
                <table className="gm-table-d">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Producto</th>
                      <th>Cant.</th>
                      <th>Costo</th>
                      <th>Proveedor</th>
                      <th>N.º factura</th>
                      <th>Responsable</th>
                      <th>Comprobante</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((m) => (
                      <tr key={m.id_movimiento}>
                        <td className="whitespace-nowrap text-xs text-slate-600 dark:text-slate-400">
                          {fmtDate(m.fecha)}
                        </td>
                        <td>
                          <p className="font-semibold text-slate-900 dark:text-white">{m.producto_nombre}</p>
                          {(m.codigo_personal || m.codigo_barras) && (
                            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {m.codigo_personal || m.codigo_barras}
                            </p>
                          )}
                        </td>
                        <td className="font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                          +{m.cantidad}
                        </td>
                        <td className="tabular-nums text-xs text-slate-700 dark:text-slate-300">
                          {m.costo_unitario != null ? fmtMoney(m.costo_unitario) : '—'}
                        </td>
                        <td className="text-xs text-slate-700 dark:text-slate-300 max-w-[160px] truncate">
                          {m.proveedor || '—'}
                        </td>
                        <td className="font-mono text-xs font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                          {m.numero_factura_proveedor || '—'}
                        </td>
                        <td className="text-xs text-slate-600 dark:text-slate-300">
                          {m.nombre_usuario || '—'}
                        </td>
                        <td>
                          {m.comprobante_url ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              icon={<FileText size={14} />}
                              className="min-h-[44px]"
                              onClick={() => setComprobanteTarget(m)}
                            >
                              Ver factura
                            </Button>
                          ) : (
                            <span className="text-xs text-slate-400">Sin archivo</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <Pagination
                total={total}
                page={Math.floor(offset / FACTURAS_PAGE_SIZE) + 1}
                pageSize={FACTURAS_PAGE_SIZE}
                onPageChange={(nextPage) => setOffset((nextPage - 1) * FACTURAS_PAGE_SIZE)}
                itemLabel="facturas"
              />
            </>
          )}
        </div>
      </Modal>

      <FacturaComprobanteModal
        open={!!comprobanteTarget}
        onClose={() => setComprobanteTarget(null)}
        comprobanteUrl={comprobanteTarget?.comprobante_url}
        numeroFactura={comprobanteTarget?.numero_factura_proveedor}
        proveedor={comprobanteTarget?.proveedor}
        productoNombre={comprobanteTarget?.producto_nombre}
      />
    </>
  );
}

export default function InventoryPage() {
  const [searchParams] = useSearchParams();
  const pendingBarcode = useRef(searchParams.get('codigo'));
  const pageRef = useRef<HTMLDivElement>(null);
  const toast   = useToast();
  const [theme] = useTheme();
  const isDark  = theme === 'dark';
  const navigate = useNavigate();
  const { user, isAdmin } = useAuth();
  const canEdit = isAdmin || (user?.permisos?.includes("inventario_entradas") ?? false);

  // Estados principales
  const [productos,    setProductos]    = useState<Producto[]>([]);
  const [categorias,   setCategorias]   = useState<Categoria[]>([]);
  const [proveedores,  setProveedores]  = useState<{id?: string | number, codigo: string, nombre: string}[]>([]);
  const [loading,      setLoading]      = useState(true);
  const [loadError,    setLoadError]    = useState('');
  const [saving,       setSaving]       = useState(false);
  const [search,       setSearch]       = useState('');
  const [catFilter,    setCatFilter]    = useState(0);
  const [page,         setPage]         = useState(1);
  const [pageSize,     setPageSize]     = useState(10);
  const [barcodeCameraOpen, setBarcodeCameraOpen] = useState(false);
  const [modalOpen,      setModalOpen]      = useState(false);
  const [editTarget,     setEditTarget]     = useState<Producto | null>(null);
  const [deleteTarget,   setDeleteTarget]   = useState<Producto | null>(null);
  const [deletingProduct, setDeletingProduct] = useState(false);
  const [togglingIds,    setTogglingIds]    = useState<Record<number, boolean>>({});
  const [deletingCatId,  setDeletingCatId]  = useState<number | null>(null);
  const [stockView,      setStockView]      = useState<'all' | 'ok' | 'low' | 'out' | 'inactive'>(() => {
    const s = searchParams.get('stock');
    if (s === 'low' || s === 'out' || s === 'ok' || s === 'inactive') return s;
    return 'all';
  });

  const [catModalOpen,  setCatModalOpen]  = useState(false);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement>(null);
  const [rowMenu, setRowMenu] = useState<{ producto: Producto; top: number; right: number; openUp: boolean } | null>(null);
  const rowMenuRef = useRef<HTMLDivElement>(null);
  const [newCatName,    setNewCatName]    = useState('');
  const [newCatDesc,    setNewCatDesc]    = useState('');
  const [editingCat,    setEditingCat]    = useState<Categoria | null>(null);
  const [savingCat,     setSavingCat]     = useState(false);

  /* Proveedor Modal (Crear rápido) */
  const [provModalOpen, setProvModalOpen] = useState(false);
  const [newProvCodigo, setNewProvCodigo] = useState('');
  const [newProvNombre, setNewProvNombre] = useState('');
  const [savingProv,    setSavingProv]    = useState(false);

  /* Venta directa (consumidor final — solo baja stock, sin orden) */
  const [sellTarget,    setSellTarget]    = useState<Producto | null>(null);
  const [sellQty,       setSellQty]       = useState('1');
  const [selling,       setSelling]       = useState(false);
  const [sellExtras,    setSellExtras]    = useState<VentaExtra[]>([]);
  const [sellMetodoPago, setSellMetodoPago] = useState<MetodoPagoVenta>('EFECTIVO');
  const [sellCliente,   setSellCliente]   = useState<ClienteVenta>({
    tipo: 'consumidor_final',
    nombre: 'Consumidor final',
    cedula: '9999999999',
    telefono: '',
    correo: '',
    direccion: '',
  });

  /* Fotos de producto */
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [photoTarget, setPhotoTarget]   = useState<Producto | null>(null);
  const [photoUploading, setPhotoUploading] = useState<Record<number, boolean>>({});
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  /* Venta Normal — con cliente registrado, busca por email o placa */
  const [vnTarget,      setVnTarget]      = useState<Producto | null>(null);
  const [vnStep,        setVnStep]        = useState<'search' | 'confirm'>('search');
  const [vnMode]                          = useState<'email' | 'placa'>('email');
  const [vnQuery,       setVnQuery]       = useState('');
  const [, setVnSearching]                = useState(false);
  const [vnCliente,     setVnCliente]     = useState<{ nombre: string; correo: string; id_usuario: number; cedula?: string | null; telefono?: string | null; direccion?: string | null; cedulaOriginal?: string | null } | null>(null);
  const [vnErrors,      setVnErrors]      = useState<{ cedula?: string; telefono?: string }>({});
  const [, setVnNotFound]                 = useState(false);
  const [vnQty,         setVnQty]         = useState('1');
  const [vnSending,     setVnSending]     = useState(false);
  const [sellEmail,     setSellEmail]     = useState('');
  const [vnUsuarios,    setVnUsuarios]    = useState<Usuario[]>([]);
  const [vnExtras,      setVnExtras]      = useState<VentaExtra[]>([]);
  const [vnMetodoPago,  setVnMetodoPago]  = useState<MetodoPagoVenta>('EFECTIVO');

  const [addStockOpen,  setAddStockOpen]  = useState(false);
  const [addStockTarget, setAddStockTarget] = useState<Producto | null>(null);
  const [addStockVals,  setAddStockVals]  = useState<{
    cant: number;
    costo: number;
    pvp: number;
    motivo: string;
    registrar_gasto: boolean;
    id_proveedor?: string;
    numero_factura_proveedor: string;
    comprobante_url: string;
  }>({
    cant: 1,
    costo: 0,
    pvp: 0,
    motivo: 'Reposición de inventario',
    registrar_gasto: false,
    numero_factura_proveedor: '',
    comprobante_url: '',
  });
  const [addStockFacturaError, setAddStockFacturaError] = useState<string | null>(null);
  const [addStockFacturaUploading, setAddStockFacturaUploading] = useState(false);
  const [addingStock,   setAddingStock]   = useState(false);

  const [createNumeroFactura, setCreateNumeroFactura] = useState('');
  const [createComprobanteUrl, setCreateComprobanteUrl] = useState('');
  const [createFacturaError, setCreateFacturaError] = useState<string | null>(null);
  const [createFacturaUploading, setCreateFacturaUploading] = useState(false);

  const [historialFacturasOpen, setHistorialFacturasOpen] = useState(false);
  const [historialProductoFiltro, setHistorialProductoFiltro] = useState<Producto | null>(null);

  const sellOpKey = useRef(crypto.randomUUID());
  const vnOpKey   = useRef(crypto.randomUUID());
  const addStockOpKey = useRef(crypto.randomUUID());
  const [reenvioPendiente, setReenvioPendiente] = useState<{
    facturaId: number | null;
    correo: string;
    payload: Parameters<typeof productosApi.enviarComprobante>[0];
  } | null>(null);
  const [reenviandoComp, setReenviandoComp] = useState(false);

  const getDisponible = getStockDisponible;
  const isBajoMinimo = esStockBajoMinimo;

  const { register, handleSubmit, reset, getValues, setValue, watch, formState: { errors } } = useForm<Form>({
    resolver: zodResolver(schema) as Resolver<Form>,
  });

  const fetchData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    const [p, c, pr] = await Promise.allSettled([
      productosApi.list(canEdit ? { incluir_inactivos: true } : undefined),
      categoriasApi.list(),
      canEdit ? proveedorContactosApi.list() : Promise.resolve({ data: [] })
    ]);

    const fetchedProds = p.status === 'fulfilled' ? (p.value.data as Producto[]) : [];
    const fetchedContactos = pr.status === 'fulfilled'
      ? (pr.value.data as {id?: string | number, codigo: string, nombre: string}[])
      : [];

    if (p.status === 'fulfilled') {
      setProductos(fetchedProds);
    } else {
      setLoadError(getErrorMsg(p.reason) || 'No se pudo cargar el inventario. Verifica tu conexión e intenta nuevamente.');
    }
    if (c.status === 'fulfilled') setCategorias(c.value.data as Categoria[]);
    
    const provMap = new Map<string, {codigo: string, nombre: string}>();
    fetchedContactos.forEach(ct => provMap.set(ct.codigo, ct));
    fetchedProds.forEach(prod => {
      if (prod.codigo_proveedor && !provMap.has(prod.codigo_proveedor)) {
        provMap.set(prod.codigo_proveedor, { codigo: prod.codigo_proveedor, nombre: `Proveedor ${prod.codigo_proveedor}` });
      }
    });
    setProveedores(Array.from(provMap.values()));
    
    setLoading(false);
  }, [canEdit]);

  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    if (!headerMenuOpen && !rowMenu) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (headerMenuOpen && headerMenuRef.current && !headerMenuRef.current.contains(target)) {
        setHeaderMenuOpen(false);
      }
      if (rowMenu && rowMenuRef.current && !rowMenuRef.current.contains(target)) {
        setRowMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHeaderMenuOpen(false);
        setRowMenu(null);
      }
    };
    const onScroll = () => setRowMenu(null);
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [headerMenuOpen, rowMenu]);

  const openRowMenu = (producto: Producto, btn: HTMLButtonElement) => {
    if (rowMenu?.producto.id_producto === producto.id_producto) {
      setRowMenu(null);
      return;
    }
    const rect = btn.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 360;
    setRowMenu({
      producto,
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      right: Math.max(12, window.innerWidth - rect.right),
      openUp,
    });
  };

  useEffect(() => {
    if (vnTarget) {
      usuariosApi.list().then(res => setVnUsuarios(res.data as Usuario[])).catch(() => {});
    } else {
      setVnUsuarios([]);
    }
  }, [vnTarget]);

  /* Animación de entrada — solo cuando termina de cargar */
  useEffect(() => {
    if (loading) return;
    const ctx = gsap.context(() => {
      const headers  = gsap.utils.toArray<HTMLElement>('.header-enter');
      const cards    = gsap.utils.toArray<HTMLElement>('.card-enter');
      const sections = gsap.utils.toArray<HTMLElement>('.section-enter');
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
      if (headers.length)  tl.fromTo(headers,  { y: -16, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, stagger: 0.05 });
      if (cards.length)    tl.fromTo(cards,    { y: 32, opacity: 0, scale: 0.96 }, { y: 0, opacity: 1, scale: 1, stagger: 0.08, duration: 0.6, clearProps: 'transform' }, '-=0.3');
      if (sections.length) tl.fromTo(sections, { y: 22, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5 }, '-=0.3');
    }, pageRef);
    return () => ctx.revert();
  }, [loading]);

  const resetCreateFactura = useCallback(() => {
    setCreateNumeroFactura('');
    setCreateComprobanteUrl('');
    setCreateFacturaError(null);
    setCreateFacturaUploading(false);
  }, []);

  const closeProductModal = useCallback(() => {
    setBarcodeCameraOpen(false);
    setModalOpen(false);
    setImageFile(null);
    setPreviewUrl(null);
    resetCreateFactura();
  }, [resetCreateFactura]);

  const openAddStock = useCallback((
    p: Producto,
    overrides?: { costo?: number; pvp?: number; id_proveedor?: string },
  ) => {
    addStockOpKey.current = crypto.randomUUID();
    setAddStockTarget(p);
    setAddStockFacturaError(null);
    setAddStockFacturaUploading(false);
    setAddStockVals({
      cant: 1,
      costo: overrides?.costo ?? Number(p.costo || 0),
      pvp: overrides?.pvp ?? Number(p.pvp || 0),
      motivo: 'Reposición de inventario',
      registrar_gasto: false,
      id_proveedor: overrides?.id_proveedor ?? (p.codigo_proveedor || ''),
      numero_factura_proveedor: '',
      comprobante_url: '',
    });
    setAddStockOpen(true);
  }, []);

  const closeAddStock = useCallback(() => {
    setAddStockOpen(false);
    setAddStockTarget(null);
    setAddStockFacturaError(null);
    setAddStockFacturaUploading(false);
    setAddStockVals((v) => ({
      ...v,
      numero_factura_proveedor: '',
      comprobante_url: '',
    }));
  }, []);

  const openHistorialFacturas = useCallback((producto?: Producto | null) => {
    setHistorialProductoFiltro(producto ?? null);
    setHistorialFacturasOpen(true);
  }, []);

  const openCreate = useCallback(() => {
    setImageFile(null);
    setPreviewUrl(null);
    setEditTarget(null);
    resetCreateFactura();
    reset({
      codigo_barras: '', unidad_medida: 'UNIDAD', stock_minimo: 2,
      nombre: '', descripcion: '', codigo_proveedor: '', costo: 0, pvp: 0, stock: 0, id_categoria: undefined,
      fecha_registro:     new Date().toISOString().slice(0, 10),
      fecha_modificacion: new Date().toISOString().slice(0, 10),
      codigo_personal:    nextProductCode(productos.map((p) => p.codigo_personal)),
      codigo_distribuidor: '',
    });
    setBarcodeCameraOpen(false);
    setModalOpen(true);
  }, [productos, reset, resetCreateFactura]);

  useEffect(() => {
    if (loading || !canEdit || !pendingBarcode.current) return;
    const code = pendingBarcode.current;
    pendingBarcode.current = null;
    openCreate();
    setValue('codigo_barras', code, { shouldDirty: true, shouldValidate: true });
  }, [loading, canEdit, openCreate, setValue]);

  const openEdit = (p: Producto) => {
    setImageFile(null);
    setPreviewUrl(null);
    setEditTarget(p);
    resetCreateFactura();
    reset({
      codigo_barras: p.codigo_barras || '', unidad_medida: p.unidad_medida || 'UNIDAD', stock_minimo: p.stock_minimo ?? 2,
      nombre: p.nombre || '', descripcion: p.descripcion || '',
      codigo_proveedor: p.codigo_proveedor || '', codigo_personal: p.codigo_personal || '',
      codigo_distribuidor: p.codigo_distribuidor || '',
      costo: p.costo || 0, pvp: p.pvp || 0, stock: p.stock || 0, id_categoria: p.id_categoria,
      fecha_registro: p.fecha_registro || new Date().toISOString().slice(0, 10),
      fecha_modificacion: new Date().toISOString().slice(0, 10),
    });
    setBarcodeCameraOpen(false);
    setModalOpen(true);
  };

  const onSubmit = async (data: Form) => {
    const stockInicial = Number(data.stock || 0);
    if (!editTarget && stockInicial > 0) {
      if (createFacturaUploading) {
        toast.warning('Espera a que termine de subir la factura del proveedor.');
        return;
      }
      const errFactura = validarFacturaProveedorIngreso({
        requerido: true,
        numeroFactura: createNumeroFactura,
        comprobanteUrl: createComprobanteUrl,
      });
      if (errFactura) {
        setCreateFacturaError(errFactura);
        toast.error(errFactura);
        return;
      }
    }

    setSaving(true);
    try {
      let finalUrl: string | undefined = undefined;
      if (imageFile) {
        const base64 = await comprimirImagen(imageFile);
        const resBlob = await fetch(base64).then(r => r.blob());
        const compFile = new File([resBlob], imageFile.name || 'foto.jpg', { type: 'image/jpeg' });
        const fd = new FormData();
        fd.append('archivo', compFile);
        const { data: uploadRes } = await productosApi.upload(fd);
        finalUrl = uploadRes.url;
      }

      const submissionData: Record<string, unknown> = { ...data, ...(finalUrl ? { ruta_imagenproductos: finalUrl } : {}) };
      const provSeleccionado = proveedores.find((pr) => pr.codigo === data.codigo_proveedor);
      if (provSeleccionado) {
        submissionData.proveedor = `${provSeleccionado.nombre} (${provSeleccionado.codigo})`;
      }
      // HU-27: Nunca alterar stock directamente desde PUT /productos/{id}; usar Kardex entrada/salida/ajuste
      if (editTarget) {
        delete submissionData.stock;
      } else if (stockInicial > 0) {
        submissionData.exigir_factura = true;
        submissionData.numero_factura_proveedor = createNumeroFactura.trim();
        submissionData.comprobante_url = createComprobanteUrl.trim();
      }

      if (editTarget) {
        await productosApi.update(editTarget.id_producto, submissionData);
        toast.success('Producto actualizado');
      } else {
        await productosApi.create(submissionData);
        toast.success('Producto creado');
      }
      closeProductModal();
      fetchData();
    } catch (err) { toast.error(getErrorMsg(err)); }
    finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deletingProduct) return;
    setDeletingProduct(true);
    try {
      await productosApi.remove(deleteTarget.id_producto);
      toast.success('Producto eliminado');
      setDeleteTarget(null);
      fetchData();
    } catch (err) { toast.error(getErrorMsg(err)); }
    finally { setDeletingProduct(false); }
  };

  /* ─── Categorías ─── */
  const saveCategoria = async () => {
    if (!newCatName.trim()) { toast.error('Escribe el nombre de la categoría'); return; }
    setSavingCat(true);
    try {
      if (editingCat) {
        await categoriasApi.update(editingCat.id_categoria, { nombre: newCatName.trim(), descripcion: newCatDesc.trim() });
        toast.success('Categoría actualizada');
      } else {
        await categoriasApi.create({ nombre: newCatName.trim(), descripcion: newCatDesc.trim() });
        toast.success('Categoría creada');
      }
      setNewCatName(''); setNewCatDesc(''); setEditingCat(null);
      fetchData();
    } catch (err) { toast.error(getErrorMsg(err)); }
    finally { setSavingCat(false); }
  };

  const editCategoria = (c: Categoria) => {
    setEditingCat(c); setNewCatName(c.nombre); setNewCatDesc(c.descripcion ?? '');
  };

  const deleteCategoria = async (c: Categoria) => {
    if (deletingCatId !== null) return;
    const enUso = productos.some(p => p.id_categoria === c.id_categoria);
    if (enUso) { toast.error(`No se puede eliminar "${c.nombre}": tiene productos asignados`); return; }
    if (!window.confirm('¿Eliminar esta categoría?')) return;
    setDeletingCatId(c.id_categoria);
    try {
      await categoriasApi.remove(c.id_categoria);
      toast.success('Categoría eliminada');
      if (editingCat?.id_categoria === c.id_categoria) { setEditingCat(null); setNewCatName(''); setNewCatDesc(''); }
      fetchData();
    } catch (err) { toast.error(getErrorMsg(err)); }
    finally { setDeletingCatId(null); }
  };

  /* ─── Proveedor Rápido ─── */
  const saveProveedor = async () => {
    if (!newProvCodigo.trim() || !newProvNombre.trim()) { 
      toast.error('Llena código y nombre'); 
      return; 
    }
    setSavingProv(true);
    try {
      await proveedorContactosApi.guardar(newProvCodigo.trim().toUpperCase(), {
        nombre: newProvNombre.trim(),
        telefono: '', email: '', producto: ''
      });
      toast.success('Proveedor creado');
      setValue('codigo_proveedor', newProvCodigo.trim().toUpperCase());
      setProvModalOpen(false);
      setNewProvCodigo(''); setNewProvNombre('');
      fetchData();
    } catch (err) { toast.error(getErrorMsg(err)); }
    finally { setSavingProv(false); }
  };

  const itemsParaApi = itemsVentaParaApi;
  const totalItems = totalItemsVenta;

  const addExtra = (
    idProducto: number,
    setter: Dispatch<SetStateAction<VentaExtra[]>>,
    excludedId?: number,
    opKeyRef?: { current: string },
  ) => {
    const producto = productos.find(p => p.id_producto === idProducto);
    if (!producto || producto.id_producto === excludedId || producto.activo === false || getDisponible(producto) <= 0) return;
    setter(prev => prev.some(x => x.producto.id_producto === producto.id_producto)
      ? prev
      : [...prev, { producto, cantidad: 1 }]);
    if (opKeyRef) opKeyRef.current = crypto.randomUUID();
  };

  const closeSellModal = useCallback(() => {
    setSellTarget(null);
    setSellQty('1');
    setSellEmail('');
    setSellExtras([]);
    setSellMetodoPago('EFECTIVO');
    setSellCliente({
      tipo: 'consumidor_final',
      nombre: 'Consumidor final',
      cedula: '9999999999',
      telefono: '',
      correo: '',
      direccion: '',
    });
    sellOpKey.current = crypto.randomUUID();
  }, []);

  const closeVnModal = useCallback(() => {
    setVnTarget(null);
    setVnStep('search');
    setVnQuery('');
    setVnCliente(null);
    setVnNotFound(false);
    setVnQty('1');
    setVnExtras([]);
    setVnMetodoPago('EFECTIVO');
    setVnErrors({});
    vnOpKey.current = crypto.randomUUID();
  }, []);

  /* ─── Venta directa: baja stock sin crear orden ─── */
  const confirmSell = async () => {
    if (!sellTarget || selling) return;
    const qtyError = validarCantidadesVentaFormulario(sellTarget, sellQty, sellExtras);
    if (qtyError) { toast.error(qtyError); return; }
    const qty = parseCantidadEnteraPositiva(sellQty)!;
    const items = mergeVentaItems(sellTarget, qty, sellExtras);
    const itemError = validarItemsVenta(items);
    if (itemError) { toast.error(itemError); return; }
    if (sellCliente.tipo === 'puntual') {
      const nombreLimpio = sellCliente.nombre.trim();
      if (!nombreLimpio) {
        toast.error('Ingresa el nombre del cliente o cambia a Consumidor final.');
        return;
      }
      const cedulaLimpia = sellCliente.cedula.trim();
      if (cedulaLimpia) {
        const errCed = validarCedulaRuc(cedulaLimpia, false, true);
        if (errCed) { toast.error(errCed); return; }
      }
      const telLimpio = sellCliente.telefono.trim();
      if (telLimpio) {
        const errTel = validarCelular(telLimpio, false, true);
        if (errTel) { toast.error(errTel); return; }
      }
    }
    if (!user?.id_usuario) { toast.error('No se pudo identificar el usuario que registra la venta'); return; }
    setSelling(true);
    try {
      const total = totalItems(items);
      const cliente = {
        ...sellCliente,
        correo: sellEmail.trim() || sellCliente.correo.trim(),
        nombre: sellCliente.tipo === 'consumidor_final' ? 'Consumidor final' : sellCliente.nombre.trim(),
        cedula: sellCliente.tipo === 'consumidor_final' ? '9999999999' : sellCliente.cedula.trim(),
        telefono: sellCliente.telefono.trim(),
        direccion: sellCliente.direccion.trim(),
      };
      const ventaRes = await productosApi.ventaDirecta({
        items:      itemsParaApi(items),
        idUsuario:  user.id_usuario,
        cliente,
        metodo_pago: sellMetodoPago,
        id_operacion: sellOpKey.current,
      });
      sellOpKey.current = crypto.randomUUID();
      const venta = ventaRes.data as { idFactura?: number; id_factura?: number };
      const facturaId = venta.idFactura ?? venta.id_factura ?? null;
      let emailOk: boolean | null = null;
      if ((cliente.correo ?? '').trim()) {
        const fecha = new Date().toLocaleDateString('es-ES', { day: '2-digit', month: 'long', year: 'numeric' });
        try {
          const comprobante = await productosApi.enviarComprobante({
            correo:         cliente.correo,
            nombreCliente:  cliente.nombre || 'Consumidor final',
            items:          itemsParaApi(items),
            total,
            fecha,
            idFactura:      facturaId,
            referencia:     facturaId ? `FAC-${String(facturaId).padStart(5, '0')}` : undefined,
            cliente,
          });
          emailOk = isComprobanteEnviadoOEncolado(
            comprobante.data as { sent?: boolean; queued?: boolean } | undefined,
          );
        } catch {
          emailOk = false;
        }
      }
      toast.success(`Venta registrada · ${qty} u. de ${sellTarget.nombre}`);
      closeSellModal();
      fetchData();
      if (emailOk === false && (cliente.correo ?? '').trim()) {
        const fecha = new Date().toLocaleDateString('es-ES', { day: '2-digit', month: 'long', year: 'numeric' });
        setReenvioPendiente({
          facturaId,
          correo: cliente.correo,
          payload: {
            correo: cliente.correo,
            nombreCliente: cliente.nombre || 'Consumidor final',
            items: itemsParaApi(items),
            total,
            fecha,
            idFactura: facturaId,
            referencia: facturaId ? `FAC-${String(facturaId).padStart(5, '0')}` : undefined,
            cliente,
          },
        });
        toast.warning('La venta quedó guardada, pero el correo falló. Puedes reenviar el comprobante sin repetir la venta.');
      } else if (facturaId) {
        navigate(`/invoice/f_${facturaId}`);
      }
    } catch (err) { toast.error(getErrorMsg(err)); }
    finally { setSelling(false); }
  };

  /* ─── Venta Normal: buscar cliente ─── */
  /* Búsqueda de cliente para "Venta Normal" — función lista, pendiente de cablear a la UI */
  const _buscarCliente = async () => {
    const q = vnQuery.trim();
    if (!q) { toast.error('Ingresa un ' + (vnMode === 'email' ? 'correo' : 'número de placa')); return; }
    setVnSearching(true);
    setVnCliente(null);
    setVnNotFound(false);
    try {
      if (vnMode === 'email') {
        const { data: usuarios } = await usuariosApi.list();
        const found = (usuarios as Usuario[]).find(
          (u) => u.correo.toLowerCase() === q.toLowerCase()
        );
        if (found) {
          setVnCliente({
            nombre: found.nombre_completo,
            correo: found.correo,
            id_usuario: found.id_usuario,
            cedula: found.cedula ?? extractCedula(found.descripcion),
            telefono: found.telefono ?? extractPhone(found.descripcion),
            direccion: found.direccion ?? found.ciudad ?? '',
          });
          setVnStep('confirm');
        } else {
          setVnNotFound(true);
        }
      } else {
        const [{ data: carros }, { data: usuarios }] = await Promise.all([
          carrosApi.list(),
          usuariosApi.list(),
        ]);
        const carro = (carros as Carro[]).find(
          (m) => m.placa.toUpperCase() === q.toUpperCase()
        );
        if (!carro) { setVnNotFound(true); return; }
        const usuario = (usuarios as Usuario[]).find((u) => u.id_usuario === carro.id_usuario);
        if (usuario) {
          setVnCliente({
            nombre: usuario.nombre_completo,
            correo: usuario.correo,
            id_usuario: usuario.id_usuario,
            cedula: usuario.cedula ?? extractCedula(usuario.descripcion),
            telefono: usuario.telefono ?? extractPhone(usuario.descripcion),
            direccion: usuario.direccion ?? usuario.ciudad ?? '',
          });
          setVnStep('confirm');
        } else {
          setVnNotFound(true);
        }
      }
    } catch { toast.error('Error buscando cliente'); }
    finally { setVnSearching(false); }
  };

  const seleccionarCliente = (usuario: Usuario) => {
    const cedulaRec = (usuario.cedula ?? extractCedula(usuario.descripcion) ?? '').trim();
    const telRec = (usuario.telefono ?? extractPhone(usuario.descripcion) ?? '').trim();
    const dirRec = (usuario.direccion ?? usuario.ciudad ?? '').trim();
    const errTel = telRec ? (validarCelular(telRec, false, true) ?? undefined) : undefined;
    const errCed = cedulaRec ? (validarCedulaRuc(cedulaRec, false, true) ?? undefined) : undefined;
    setVnCliente({
      nombre: usuario.nombre_completo,
      correo: usuario.correo,
      id_usuario: usuario.id_usuario,
      cedula: cedulaRec,
      telefono: telRec,
      direccion: dirRec,
      cedulaOriginal: cedulaRec || null,
    });
    setVnErrors({
      ...(errCed ? { cedula: errCed } : {}),
      ...(errTel ? { telefono: errTel } : {}),
    });
    setVnStep('confirm');
    setVnQuery('');
  };

  /* ─── Venta Normal: confirmar venta ─── */
  const confirmVentaNormal = async () => {
    if (!vnTarget || !vnCliente || vnSending) return;
    const qtyError = validarCantidadesVentaFormulario(vnTarget, vnQty, vnExtras);
    if (qtyError) { toast.error(qtyError); return; }
    const qty = parseCantidadEnteraPositiva(vnQty)!;
    const items = mergeVentaItems(vnTarget, qty, vnExtras);
    const itemError = validarItemsVenta(items);
    if (itemError) { toast.error(itemError); return; }

    const cedulaLimpia = (vnCliente.cedula ?? '').trim();
    const telLimpio = (vnCliente.telefono ?? '').trim();
    const dirLimpia = (vnCliente.direccion ?? '').trim();

    const errCed = validarCedulaRuc(cedulaLimpia, true, true);
    const errTel = telLimpio ? validarCelular(telLimpio, false, true) : null;
    if (errCed || errTel) {
      setVnErrors({
        ...(errCed ? { cedula: errCed } : {}),
        ...(errTel ? { telefono: errTel } : {}),
      });
      toast.error(errCed || errTel || 'Revisa los datos del cliente');
      return;
    }
    setVnErrors({});

    const cliente = {
      tipo: 'registrado',
      nombre: vnCliente.nombre,
      cedula: cedulaLimpia,
      telefono: telLimpio,
      correo: vnCliente.correo,
      direccion: dirLimpia,
    };
    setVnSending(true);
    try {
      const total = totalItems(items);
      const ventaRes = await productosApi.ventaDirecta({
        items: itemsParaApi(items),
        idUsuario: vnCliente.id_usuario,
        cliente,
        metodo_pago: vnMetodoPago,
        id_operacion: vnOpKey.current,
      });
      vnOpKey.current = crypto.randomUUID();
      // Si el cliente no tenía cédula en su ficha y se completó aquí, guardarla en su perfil
      if (!vnCliente.cedulaOriginal && cedulaLimpia && isAdmin) {
        usuariosApi.update(vnCliente.id_usuario, {
          cedula: cedulaLimpia,
          ...(telLimpio ? { telefono: telLimpio } : {}),
          ...(dirLimpia ? { direccion: dirLimpia } : {}),
        }).catch(() => {});
      }
      const venta = ventaRes.data as { idFactura?: number; id_factura?: number };
      const facturaId = venta.idFactura ?? venta.id_factura ?? null;
      let emailOk: boolean | null = null;
      if (vnCliente.correo) {
        const fecha = new Date().toLocaleDateString('es-ES', { day: '2-digit', month: 'long', year: 'numeric' });
        try {
          const comprobante = await productosApi.enviarComprobante({
            correo: vnCliente.correo,
            nombreCliente: vnCliente.nombre,
            items: itemsParaApi(items),
            total,
            fecha,
            idFactura: facturaId,
            referencia: facturaId ? `FAC-${String(facturaId).padStart(5, '0')}` : undefined,
            cliente,
          });
          emailOk = isComprobanteEnviadoOEncolado(
            comprobante.data as { sent?: boolean; queued?: boolean } | undefined,
          );
        } catch {
          emailOk = false;
        }
      }
      toast.success(`Venta registrada · ${items.length} producto${items.length === 1 ? '' : 's'} → ${vnCliente.nombre}`);
      if (!facturaId) {
        toast.warning('La venta se registró, pero no se pudo abrir el comprobante porque no se creó la factura.');
      }
      setVnSending(false);
      closeVnModal();
      fetchData();
      if (emailOk === false && vnCliente.correo) {
        const fecha = new Date().toLocaleDateString('es-ES', { day: '2-digit', month: 'long', year: 'numeric' });
        setReenvioPendiente({
          facturaId,
          correo: vnCliente.correo,
          payload: {
            correo: vnCliente.correo,
            nombreCliente: vnCliente.nombre,
            items: itemsParaApi(items),
            total,
            fecha,
            idFactura: facturaId,
            referencia: facturaId ? `FAC-${String(facturaId).padStart(5, '0')}` : undefined,
            cliente,
          },
        });
        toast.warning('La venta quedó guardada, pero el correo falló. Puedes reenviar el comprobante sin repetir la venta.');
      } else if (facturaId) {
        navigate(`/invoice/f_${facturaId}`);
      }
    } catch (err) {
      toast.error(getErrorMsg(err));
      setVnSending(false);
    }
  };

  /* ─── Activar / Desactivar producto (HU-27) ─── */
  const toggleProductoActivo = async (p: Producto) => {
    if (togglingIds[p.id_producto]) return;
    setTogglingIds(prev => ({ ...prev, [p.id_producto]: true }));
    try {
      const next = p.activo === false;
      await productosApi.cambiarEstado(p.id_producto, next);
      toast.success(next ? `Producto "${p.nombre}" reactivado` : `Producto "${p.nombre}" desactivado`);
      fetchData();
    } catch (err) {
      toast.error(getErrorMsg(err));
    } finally {
      setTogglingIds(prev => {
        const next = { ...prev };
        delete next[p.id_producto];
        return next;
      });
    }
  };

  /* ─── Fotos ─── */
  const handlePhotoClick = (p: Producto) => {
    setPhotoTarget(p);
    photoInputRef.current?.click();
  };

  const handlePhotoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !photoTarget) return;
    const id = photoTarget.id_producto;
    setPhotoUploading(prev => ({ ...prev, [id]: true }));
    try {
      const base64 = await comprimirImagen(file);
      const resBlob = await fetch(base64).then(r => r.blob());
      const compFile = new File([resBlob], file.name || 'foto.jpg', { type: 'image/jpeg' });
      const fd = new FormData();
      fd.append('archivo', compFile);
      const { data: uploadRes } = await productosApi.upload(fd);
      await productosApi.update(id, {
        ruta_imagenproductos: uploadRes.url,
      });
      toast.success('Foto de producto actualizada');
      fetchData();
    } catch (err) {
      toast.error(getErrorMsg(err));
    } finally {
      setPhotoUploading(prev => ({ ...prev, [id]: false }));
      setPhotoTarget(null);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const catName = (id: number) =>
    categorias.find((c) => c.id_categoria === id)?.nombre ?? '—';

  const filtered = productos.filter((p) => {
    const provName = proveedores.find(pr => pr.codigo === p.codigo_proveedor)?.nombre || '';
    const matchQ = matchesSearch(search, [
      p.nombre,
      p.descripcion,
      p.codigo_barras,
      p.codigo_personal,
      p.codigo_distribuidor,
      p.codigo_proveedor,
      provName,
      catName(p.id_categoria),
    ]);
    const matchCat = catFilter === 0 || p.id_categoria === catFilter;
    const matchStock =
      stockView === 'inactive' ? p.activo === false :
      stockView === 'all' ? p.activo !== false :
      p.activo !== false && (
        stockView === 'out' ? p.stock === 0 :
        stockView === 'low' ? isBajoMinimo(p) :
        /* ok */              p.stock > (p.stock_minimo ?? 2)
      );
    return matchQ && matchCat && matchStock;
  });
  const paginated = paginateItems(filtered, page, pageSize);

  /* KPI cards (unificados con stock_minimo real del producto) */
  const activosCount = productos.filter((p) => p.activo !== false).length;
  const inactiveCount = productos.filter((p) => p.activo === false).length;
  const lowStock  = productos.filter((p) => p.activo !== false && isBajoMinimo(p)).length;
  const outStock  = productos.filter((p) => p.activo !== false && p.stock === 0).length;

  const stockVariant = (p: Producto): 'success' | 'warning' | 'danger' => {
    if (p.stock === 0) return 'danger';
    if (isBajoMinimo(p)) return 'warning';
    return 'success';
  };

  return (
    <div ref={pageRef} className="space-y-6 pb-8">

      {/* ─── Cabecera ─── */}
      <PageHeader
        section="Bodega · Inventario"
        title="Inventario de repuestos"
        description="Consulta existencias disponibles, detecta stock bajo y registra entradas, ventas o salidas a orden."
        meta={<Badge variant="default">{productos.length} registrados</Badge>}
        actions={
          <>
            {(isAdmin || canEdit) && (
              <div className="relative" ref={headerMenuRef}>
                <Button
                  type="button"
                  variant="secondary"
                  aria-haspopup="menu"
                  aria-expanded={headerMenuOpen}
                  onClick={() => setHeaderMenuOpen((v) => !v)}
                >
                  <span>Acciones</span>
                  <ChevronDown
                    size={15}
                    className={`transition-transform duration-150 ${headerMenuOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </Button>

                {headerMenuOpen && (
                  <div
                    role="menu"
                    className="absolute left-0 sm:left-auto sm:right-0 top-full mt-2 w-60 max-w-[calc(100vw-2rem)] rounded-xl bg-white dark:bg-[#161B24] border border-slate-200 dark:border-white/10 shadow-modal py-1.5 z-40"
                  >
                    {isAdmin && (
                      <>
                        <p className="px-3 pt-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                          Movimientos por código
                        </p>
                        <Link
                          role="menuitem"
                          to="/inventario/escaneo?tipo=entrada"
                          onClick={() => setHeaderMenuOpen(false)}
                          className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
                        >
                          <PackagePlus size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span>Recibir en bodega</span>
                        </Link>
                        <Link
                          role="menuitem"
                          to="/inventario/escaneo?tipo=venta"
                          onClick={() => setHeaderMenuOpen(false)}
                          className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
                        >
                          <ShoppingCart size={15} className="text-[#C81E2B] shrink-0" />
                          <span>Vender por código</span>
                        </Link>
                        <Link
                          role="menuitem"
                          to="/inventario/escaneo?tipo=salida"
                          onClick={() => setHeaderMenuOpen(false)}
                          className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
                        >
                          <ScanBarcode size={15} className="text-amber-600 dark:text-amber-400 shrink-0" />
                          <span>Usar en orden</span>
                        </Link>
                      </>
                    )}
                    {isAdmin && canEdit && (
                      <div className="my-1.5 border-t border-slate-100 dark:border-white/10" />
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setHeaderMenuOpen(false);
                          setCatModalOpen(true);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors text-left"
                      >
                        <Tags size={15} className="text-slate-500 dark:text-slate-400 shrink-0" />
                        <span>Gestionar categorías</span>
                      </button>
                    )}
                    {(isAdmin || canEdit) && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setHeaderMenuOpen(false);
                          openHistorialFacturas();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors text-left"
                      >
                        <FileText size={15} className="text-slate-500 dark:text-slate-400 shrink-0" />
                        <span>Historial de facturas</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
            {canEdit && (
              <Button icon={<Plus size={16} />} onClick={openCreate}>
                Agregar repuesto
              </Button>
            )}
          </>
        }
      />

      {/* Banner de reenvío seguro de comprobante si falló el correo tras guardar la venta */}
      {reenvioPendiente && (
        <div role="status" className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm">
            <p className="font-bold">
              Venta guardada{reenvioPendiente.facturaId ? ` (#FAC-${String(reenvioPendiente.facturaId).padStart(5, '0')})` : ''}, pero el envío del correo a <strong>{reenvioPendiente.correo}</strong> falló.
            </p>
            <p className="text-xs opacity-80">Puedes reenviar el comprobante sin volver a registrar la venta ni descontar existencias.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              loading={reenviandoComp}
              icon={<Mail size={14} />}
              onClick={async () => {
                setReenviandoComp(true);
                try {
                  const r = (await productosApi.enviarComprobante(reenvioPendiente.payload)).data as { sent?: boolean; queued?: boolean };
                  if (isComprobanteEnviadoOEncolado(r)) {
                    toast.success(
                      r.queued
                        ? `Comprobante programado para envío a ${reenvioPendiente.correo}`
                        : `Comprobante reenviado a ${reenvioPendiente.correo}`,
                    );
                    setReenvioPendiente(null);
                  } else {
                    toast.warning('El correo volvió a fallar; la venta sigue guardada y puedes imprimirla.');
                  }
                } catch (err) {
                  toast.error(getErrorMsg(err));
                } finally {
                  setReenviandoComp(false);
                }
              }}
            >
              Reenviar comprobante
            </Button>
            {reenvioPendiente.facturaId && (
              <Button type="button" variant="secondary" onClick={() => navigate(`/invoice/f_${reenvioPendiente.facturaId}`)}>
                Ver comprobante
              </Button>
            )}
            <button type="button" className="inline-flex items-center min-h-[44px] px-2 text-xs underline opacity-80 hover:opacity-100" onClick={() => setReenvioPendiente(null)}>
              Cerrar
            </button>
          </div>
        </div>
      )}

      {/* Error visible de carga con reintento */}
      {loadError && (
        <div role="alert" className="rounded-2xl border border-red-300 dark:border-red-500/35 bg-red-50 dark:bg-red-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle size={18} className="text-[#C81E2B] dark:text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-white">No se pudo cargar el inventario</p>
              <p className="text-xs text-slate-700 dark:text-slate-300">{loadError}</p>
            </div>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={() => void fetchData()}>
            Reintentar
          </Button>
        </div>
      )}

      {/* ─── Resumen interactivo de existencias ─── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3" role="group" aria-label="Filtrar por estado de existencias">
        {([
          { view: 'all', label: 'Todos los repuestos', value: activosCount, icon: Package, tone: 'text-slate-600 dark:text-slate-300', hint: 'Catálogo activo' },
          { view: 'ok',  label: 'Disponibles', value: productos.filter(p => p.activo !== false && p.stock > (p.stock_minimo ?? 2)).length, icon: CheckCircle2, tone: 'text-emerald-700 dark:text-emerald-400', hint: 'Sobre el mínimo' },
          { view: 'low', label: 'Stock bajo', value: lowStock, icon: AlertTriangle, tone: 'text-amber-700 dark:text-amber-400', hint: 'Requiere reposición' },
          { view: 'out', label: 'Agotados', value: outStock, icon: XCircle, tone: 'text-[#C81E2B] dark:text-red-400', hint: 'Sin unidades en bodega' },
        ] as const).map(({ view, label, value, icon: Icon, tone, hint }) => {
          const isActive = stockView === view;
          return (
            <button
              key={view}
              type="button"
              onClick={() => { setStockView(isActive ? 'all' : view); setPage(1); }}
              aria-pressed={isActive}
              className={`om-surface p-4 text-left transition-colors ${
                isActive
                  ? '!border-[#C81E2B] bg-[#FDF2F2]/60 dark:bg-[#C81E2B]/15'
                  : 'hover:border-slate-300 dark:hover:border-white/20'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <Icon size={15} className={tone} aria-hidden="true" />
                  {label}
                </span>
                {isActive && <span className="text-[11px] font-bold text-[#C81E2B] dark:text-red-400">Activo</span>}
              </div>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-2">{value}</p>
              <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5">{hint}</p>
            </button>
          );
        })}
      </div>

      {/* ─── Filtros y búsqueda ─── */}
      <div className="om-surface p-3.5 flex flex-wrap gap-3 items-center justify-between">
        <div className="flex flex-wrap gap-2.5 items-center flex-1 min-w-0">
          <div className="search-d w-full sm:flex-1 sm:max-w-md">
            <Search size={15} />
            <input
              className="gm-input-d w-full"
              placeholder="Buscar por nombre, código o proveedor..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            />
            {search && (
              <button type="button" onClick={() => { setSearch(''); setPage(1); }} aria-label="Limpiar búsqueda">
                <X size={14} />
              </button>
            )}
          </div>
          <select
            value={catFilter}
            onChange={(e) => { setCatFilter(Number(e.target.value)); setPage(1); }}
            className="gm-select-d w-full sm:w-52"
            aria-label="Filtrar por categoría"
          >
            <option value={0}>Todas las categorías</option>
            {categorias.map((c) => (
              <option key={c.id_categoria} value={c.id_categoria}>{c.nombre}</option>
            ))}
          </select>
          {inactiveCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setStockView(stockView === 'inactive' ? 'all' : 'inactive');
                setPage(1);
              }}
              aria-pressed={stockView === 'inactive'}
              className={`filter-chip ${stockView === 'inactive' ? 'active' : ''}`}
            >
              Inactivos ({inactiveCount})
            </button>
          )}
          {stockView !== 'all' && stockView !== 'inactive' && (
            <button type="button" onClick={() => { setStockView('all'); setPage(1); }} className="filter-chip active">
              {stockView === 'out' ? 'Agotados' : stockView === 'low' ? 'Stock bajo' : 'Disponibles'} <X size={13} />
            </button>
          )}
        </div>
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
          {filtered.length} {filtered.length === 1 ? 'repuesto' : 'repuestos'}
        </span>
      </div>

      {/* ─── Vista móvil en tarjetas (sin tablas anchas) ─── */}
      <div className="space-y-3 md:hidden">
        {loading ? (
          <StateBlock kind="loading" title="Cargando inventario…" />
        ) : loadError && productos.length === 0 ? (
          <StateBlock
            kind="error"
            title="No pudimos cargar el inventario"
            description={loadError}
            actionLabel="Reintentar"
            onAction={() => void fetchData()}
          />
        ) : filtered.length === 0 ? (
          <StateBlock
            kind="empty"
            icon={Package}
            title={search || catFilter !== 0 || stockView !== 'all' ? 'Sin repuestos con estos filtros' : 'Tu inventario está vacío'}
            description={
              search || catFilter !== 0 || stockView !== 'all'
                ? 'Prueba quitando algún filtro o busca por otro código.'
                : 'Agrega tu primer repuesto o insumo para llevar el control de bodega.'
            }
            actionLabel={search || catFilter !== 0 || stockView !== 'all' ? 'Limpiar filtros' : canEdit ? 'Agregar repuesto' : undefined}
            onAction={
              search || catFilter !== 0 || stockView !== 'all'
                ? () => { setSearch(''); setCatFilter(0); setStockView('all'); setPage(1); }
                : canEdit ? openCreate : undefined
            }
          />
        ) : (
          paginated.items.map((p) => {
            const disp = getDisponible(p);
            const stVar = stockVariant(p);
            const stLabel = p.stock === 0 ? 'Agotado' : isBajoMinimo(p) ? 'Stock bajo' : 'Disponible';
            const StIcon = p.stock === 0 ? XCircle : isBajoMinimo(p) ? AlertTriangle : CheckCircle2;
            return (
              <article key={p.id_producto} className="om-surface p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <ProductoThumb ruta={p.ruta_imagenproductos} nombre={p.nombre} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-bold text-slate-900 dark:text-white leading-snug min-w-0 break-words flex items-center gap-1.5 flex-wrap">
                        <span>{p.nombre}</span>
                        {p.activo === false && <Badge variant="default">Inactivo</Badge>}
                      </p>
                      <Badge variant={stVar} icon={<StIcon size={12} />} className="shrink-0">{stLabel}</Badge>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">{p.codigo_personal || '—'}</span>
                      {' · '}{catName(p.id_categoria)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-white/10 text-xs">
                  <div className="min-w-0">
                    <span className="block text-slate-500 dark:text-slate-400 truncate">En bodega</span>
                    <strong className="text-slate-900 dark:text-white tabular-nums">{p.stock} {p.unidad_medida === 'LITRO' ? 'L' : 'u.'}</strong>
                  </div>
                  <div className="min-w-0">
                    <span className="block text-slate-500 dark:text-slate-400 truncate">Disponible</span>
                    <strong className="text-slate-900 dark:text-white tabular-nums">{disp}</strong>
                  </div>
                  <div className="text-right min-w-0">
                    <span className="block text-slate-500 dark:text-slate-400 truncate">PVP</span>
                    <strong className="text-slate-900 dark:text-white tabular-nums">{fmtMoney(p.pvp)}</strong>
                  </div>
                </div>

                {(isAdmin || canEdit) && (
                  <div className="flex items-center gap-2 pt-1">
                    {p.activo === false && canEdit ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={!!togglingIds[p.id_producto]}
                        disabled={!!togglingIds[p.id_producto]}
                        icon={<Power size={14} />}
                        onClick={() => void toggleProductoActivo(p)}
                        className="flex-1 min-h-[44px]"
                      >
                        Reactivar
                      </Button>
                    ) : isAdmin ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={p.activo === false || disp <= 0}
                        icon={<ShoppingCart size={14} />}
                        onClick={() => { sellOpKey.current = crypto.randomUUID(); setSellTarget(p); setSellQty('1'); }}
                        className="flex-1 min-h-[44px]"
                      >
                        Venta rápida
                      </Button>
                    ) : canEdit ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<Pencil size={14} />}
                        onClick={() => openEdit(p)}
                        className="flex-1 min-h-[44px]"
                      >
                        Editar
                      </Button>
                    ) : null}
                    <button
                      type="button"
                      onClick={(e) => openRowMenu(p, e.currentTarget)}
                      className="icon-btn !w-11 !h-11 !min-w-[44px] !min-h-[44px] shrink-0"
                      aria-label={`Más acciones para ${p.nombre}`}
                      aria-haspopup="menu"
                      aria-expanded={rowMenu?.producto.id_producto === p.id_producto}
                      title="Más acciones"
                    >
                      <MoreVertical size={18} />
                    </button>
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
                {['Repuesto','Código','Proveedor','Categoría','Existencias','Costo','PVP','Acciones'].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading
                ? Array.from({ length: 7 }).map((_, i) => <SkeletonRow key={i} />)
                : loadError && productos.length === 0
                  ? (
                    <tr>
                      <td colSpan={8} className="!p-6">
                        <StateBlock
                          kind="error"
                          title="No pudimos cargar el inventario"
                          description={loadError}
                          actionLabel="Reintentar"
                          onAction={() => void fetchData()}
                        />
                      </td>
                    </tr>
                  )
                : filtered.length === 0
                  ? (
                    <tr>
                      <td colSpan={8} className="!p-6">
                        <StateBlock
                          kind="empty"
                          icon={Package}
                          title={search || catFilter !== 0 || stockView !== 'all' ? 'Sin repuestos con estos filtros' : 'Inventario vacío'}
                          description={
                            search || catFilter !== 0 || stockView !== 'all'
                              ? 'Prueba quitando filtros o cambiando el texto de búsqueda.'
                              : 'Agrega tu primer repuesto o insumo para iniciar el control de bodega.'
                          }
                          actionLabel={search || catFilter !== 0 || stockView !== 'all' ? 'Limpiar filtros' : canEdit ? 'Agregar repuesto' : undefined}
                          onAction={
                            search || catFilter !== 0 || stockView !== 'all'
                              ? () => { setSearch(''); setCatFilter(0); setStockView('all'); setPage(1); }
                              : canEdit ? openCreate : undefined
                          }
                        />
                      </td>
                    </tr>
                  )
                  : paginated.items.map((p) => {
                    const StIcon = p.stock === 0 ? XCircle : isBajoMinimo(p) ? AlertTriangle : CheckCircle2;
                    const stText = p.stock === 0 ? 'Agotado' : isBajoMinimo(p) ? 'Stock bajo' : 'Disponible';
                    return (
                    <tr key={p.id_producto}>
                      <td>
                        <div className="flex items-center gap-3">
                          <ProductoThumb ruta={p.ruta_imagenproductos} nombre={p.nombre} />
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                              {p.nombre}
                              {p.activo === false && <Badge variant="default">Inactivo</Badge>}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[190px] mt-0.5">
                              {p.unidad_medida || 'UNIDAD'}{p.descripcion ? ` · ${p.descripcion}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="flex flex-col gap-1">
                          <span className="plate-tag w-max">
                            {p.codigo_personal || '—'}
                          </span>
                          {p.codigo_distribuidor && (
                            <span className="text-[11px] text-slate-600 dark:text-slate-400 font-mono">
                              Prov: {p.codigo_distribuidor}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        {p.codigo_proveedor ? (
                          <div className="flex flex-col">
                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                              {proveedores.find(pr => pr.codigo === p.codigo_proveedor)?.nombre || p.codigo_proveedor}
                            </span>
                            <span className="text-[11px] text-slate-500 font-mono">{p.codigo_proveedor}</span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td>
                        <Badge>{catName(p.id_categoria)}</Badge>
                      </td>
                      <td>
                        <div className="flex flex-col gap-1">
                          <Badge variant={stockVariant(p)} icon={<StIcon size={12} />} className="w-max">
                            {stText}: {p.stock} {p.unidad_medida === 'LITRO' ? 'L' : 'u.'}
                          </Badge>
                          <span className="text-xs text-slate-600 dark:text-slate-400">
                            Disp: <strong>{getDisponible(p)}</strong>{(p.stock_reservado ?? 0) > 0 ? ` · Apartado: ${p.stock_reservado}` : ''} · Mín: {p.stock_minimo ?? 2}
                          </span>
                        </div>
                      </td>
                      <td className="text-slate-600 dark:text-slate-400 tabular-nums">{fmtMoney(p.costo)}</td>
                      <td className="font-bold text-slate-900 dark:text-white tabular-nums">{fmtMoney(p.pvp)}</td>
                      <td>
                        <div className="flex items-center justify-end gap-1.5">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEdit(p)}
                              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.04] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 transition-colors"
                            >
                              <Pencil size={13} aria-hidden="true" />
                              <span>Editar</span>
                            </button>
                          )}
                          {(isAdmin || canEdit) && (
                            <button
                              type="button"
                              onClick={(e) => openRowMenu(p, e.currentTarget)}
                              className="icon-btn"
                              aria-label={`Más acciones para ${p.nombre}`}
                              aria-haspopup="menu"
                              aria-expanded={rowMenu?.producto.id_producto === p.id_producto}
                              title="Más acciones"
                            >
                              <MoreVertical size={15} />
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
          itemLabel="repuestos"
        />
      )}

      {/* ─── Dropdown flotante de acciones por fila (evita recorte en tabla) ─── */}
      {rowMenu && (() => {
        const p = rowMenu.producto;
        const canSell = p.activo !== false && getDisponible(p) > 0;
        return (
          <div
            ref={rowMenuRef}
            role="menu"
            className="fixed z-50 w-52 rounded-xl bg-white dark:bg-[#161B24] border border-slate-200 dark:border-white/10 shadow-modal py-1.5"
            style={{
              top: rowMenu.top,
              right: rowMenu.right,
              transform: rowMenu.openUp ? 'translateY(-100%)' : undefined,
            }}
          >
            {isAdmin && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!canSell}
                  onClick={() => {
                    setRowMenu(null);
                    sellOpKey.current = crypto.randomUUID();
                    setSellTarget(p);
                    setSellQty('1');
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-left"
                >
                  <ShoppingCart size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Venta rápida</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!canSell}
                  onClick={() => {
                    setRowMenu(null);
                    vnOpKey.current = crypto.randomUUID();
                    setVnTarget(p);
                    setVnStep('search');
                    setVnQuery('');
                    setVnCliente(null);
                    setVnNotFound(false);
                    setVnQty('1');
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-left"
                >
                  <UserCheck size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>Venta con cliente</span>
                </button>
              </>
            )}
            {canEdit && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  disabled={p.activo === false}
                  onClick={() => {
                    setRowMenu(null);
                    openAddStock(p);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-left"
                >
                  <PackagePlus size={14} className="shrink-0" />
                  <span>Ingresar stock / factura</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setRowMenu(null);
                    openEdit(p);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors text-left"
                >
                  <Pencil size={14} className="text-slate-500 dark:text-slate-400 shrink-0" />
                  <span>Editar repuesto</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!!photoUploading[p.id_producto]}
                  onClick={() => {
                    setRowMenu(null);
                    handlePhotoClick(p);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-40 transition-colors text-left"
                >
                  <Camera size={14} className="text-slate-500 dark:text-slate-400 shrink-0" />
                  <span>{p.ruta_imagenproductos ? 'Cambiar foto' : 'Subir foto'}</span>
                </button>
              </>
            )}
            {(isAdmin || canEdit) && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setRowMenu(null);
                  openHistorialFacturas(p);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors text-left"
              >
                <FileText size={14} className="text-slate-500 dark:text-slate-400 shrink-0" />
                <span>Historial de facturas</span>
              </button>
            )}
            {(canEdit || isAdmin) && (
              <div className="my-1.5 border-t border-slate-100 dark:border-white/10" />
            )}
            {canEdit && (
              <button
                type="button"
                role="menuitem"
                disabled={!!togglingIds[p.id_producto]}
                onClick={() => {
                  setRowMenu(null);
                  void toggleProductoActivo(p);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-500/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-left"
              >
                <Power size={14} className="shrink-0" />
                <span>{p.activo === false ? 'Reactivar repuesto' : 'Desactivar repuesto'}</span>
              </button>
            )}
            {isAdmin && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setRowMenu(null);
                  setDeleteTarget(p);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15 transition-colors text-left"
              >
                <Trash2 size={14} className="shrink-0" />
                <span>Eliminar repuesto</span>
              </button>
            )}
          </div>
        );
      })()}

      {/* ─── Modal crear/editar ─── */}
      <Modal
        open={modalOpen}
        onClose={closeProductModal}
        dismissible={!addStockOpen && !provModalOpen}
        title={editTarget ? 'Editar producto' : 'Nuevo producto'}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={closeProductModal}>Cancelar</Button>
            <Button form="product-form" type="submit" loading={saving} disabled={createFacturaUploading}>
              {editTarget ? 'Guardar cambios' : 'Crear producto'}
            </Button>
          </>
        }
      >
        <form id="product-form" onSubmit={handleSubmit(onSubmit, (errs) => {
          console.error("Errores de validación Zod:", errs);
          const entries = Object.entries(errs);
          if (entries.length > 0) {
            const [field, error] = entries[0];
            toast.error(`Error en ${field}: ${error.message}`);
          } else {
            toast.error('Revisa los campos del formulario');
          }
        })} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Nombre del producto *" placeholder="Ej. Filtro de aceite" error={errors.nombre?.message} {...register('nombre')} />
            <div>
              <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">Categoría *</label>
              <select className="gm-select-d w-full" {...register('id_categoria')}>
                <option value="">Seleccionar categoría</option>
                {categorias.map((c) => (
                  <option key={c.id_categoria} value={c.id_categoria}>{c.nombre}</option>
                ))}
              </select>
              {errors.id_categoria && <p className="text-xs text-gm-red mt-1">{errors.id_categoria.message}</p>}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Input label="Código de barras" placeholder="Escanea o escribe el código único" error={errors.codigo_barras?.message} {...register('codigo_barras')} />
              <Button type="button" variant="secondary" icon={<Camera size={16} />} disabled={saving || barcodeCameraOpen} onClick={() => setBarcodeCameraOpen(true)}>Leer etiqueta con cámara</Button>
            </div>
            <Input label="Código interno *" placeholder="COD-001" error={errors.codigo_personal?.message} {...register('codigo_personal')} />
          </div>
          {modalOpen && barcodeCameraOpen && <BarcodeCamera onClose={() => setBarcodeCameraOpen(false)} onRead={code => { setValue('codigo_barras', code, { shouldDirty: true, shouldValidate: true }); setBarcodeCameraOpen(false); toast.success('Código leído. Guarda el producto para asociar su etiqueta.'); }} />}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input label="Costo ($)" type="number" step="0.01" placeholder="0.00" error={errors.costo?.message} {...register('costo')} />
            <Input label="Precio de venta ($)" type="number" step="0.01" placeholder="0.00" error={errors.pvp?.message} {...register('pvp')} />
            <div>
              <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5 flex justify-between items-center">
                <span>{editTarget ? 'En bodega' : 'Existencia inicial'}</span>
                {editTarget && (
                  <button type="button" onClick={() => {
                    openAddStock(editTarget, {
                      costo: Number(getValues('costo') || 0),
                      pvp: Number(getValues('pvp') || 0),
                      id_proveedor: getValues('codigo_proveedor') || '',
                    });
                  }} className="inline-flex items-center min-h-[44px] px-1 text-[11px] text-gm-red hover:underline font-bold bg-transparent border-none cursor-pointer transition-transform hover:scale-105">
                    + Recibir unidades
                  </button>
                )}
              </label>
              <input 
                type="number" 
                placeholder="0"
                disabled={!!editTarget}
                title={editTarget ? 'Para sumar o restar unidades usa "+ Recibir unidades" o "Movimientos y ventas por código"' : undefined}
                className="gm-input-d w-full disabled:opacity-60"
                {...register('stock')} 
              />
              {editTarget && <p className="text-[10px] dark:text-white/35 text-slate-500 mt-1">Se modifica mediante entradas, ventas o ajustes con registro</p>}
              {errors.stock && <p className="text-xs text-gm-red mt-1">{errors.stock.message}</p>}
            </div>
          </div>
          {!editTarget && Number(watch('stock') || 0) > 0 && (
            <FacturaProveedorInput
              numeroFactura={createNumeroFactura}
              onNumeroFacturaChange={(value) => {
                setCreateNumeroFactura(value);
                setCreateFacturaError(null);
              }}
              comprobanteUrl={createComprobanteUrl}
              onComprobanteUrlChange={(url) => {
                setCreateComprobanteUrl(url);
                setCreateFacturaError(null);
              }}
              requerido
              disabled={saving}
              onUploadingChange={setCreateFacturaUploading}
              error={createFacturaError}
            />
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Alerta cuando queden menos de" type="number" min={0} step={1} error={errors.stock_minimo?.message} {...register('stock_minimo')} />
            <div>
              <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">Presentación / unidad</label>
              <select className="gm-input-d w-full" {...register('unidad_medida')}>
                {['UNIDAD', 'JUEGO', 'KIT', 'LITRO', 'GALON', 'METRO', 'CAJA', 'PAR'].map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </div>
          </div>
          <details className="rounded-xl border dark:border-white/10 border-slate-200 p-3 space-y-3">
            <summary className="text-xs font-bold cursor-pointer dark:text-white/75 text-slate-700">
              Opciones adicionales (proveedor, código distribuidor, descripción y foto)
            </summary>
            <div className="space-y-4 pt-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input label="Código del distribuidor" placeholder="Ej. MT09" error={errors.codigo_distribuidor?.message} {...register('codigo_distribuidor')} />
                <div>
                  <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5 flex justify-between items-center">
                    <span>Proveedor</span>
                    <button type="button" onClick={() => setProvModalOpen(true)} className="inline-flex items-center min-h-[44px] px-1 text-[11px] text-gm-red hover:underline font-bold bg-transparent border-none cursor-pointer transition-transform hover:scale-105">
                      + Crear proveedor
                    </button>
                  </label>
                  <select
                    className="gm-input-d w-full"
                    {...register('codigo_proveedor')}
                  >
                    <option value="" className="dark:bg-[#131318] dark:text-white bg-white text-black">-- Sin proveedor --</option>
                    {proveedores.map(pr => (
                      <option key={pr.codigo} value={pr.codigo} className="dark:bg-[#131318] dark:text-white bg-white text-black">
                        {pr.nombre} (RUC/Prov. {pr.codigo})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <Input label="Descripción" placeholder="Describe el producto (opcional)" error={errors.descripcion?.message} {...register('descripcion')} />
              <div>
                <label className="text-sm font-medium block mb-1.5" style={{ color: isDark ? 'rgba(255,255,255,0.7)' : 'rgba(21,21,27,0.6)' }}>Foto del producto (opcional)</label>
                <div className="flex gap-2 mb-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (isNativeApp) {
                        import('@capacitor/camera').then(({ Camera: CapCamera, CameraResultType, CameraSource }) => {
                          CapCamera.getPhoto({ quality: 70, width: 720, resultType: CameraResultType.DataUrl, source: CameraSource.Camera })
                            .then(photo => {
                              if (photo.dataUrl) {
                                setPreviewUrl(photo.dataUrl);
                                fetch(photo.dataUrl).then(r => r.blob()).then(blob => {
                                  setImageFile(new File([blob], 'camera.jpg', { type: 'image/jpeg' }));
                                });
                              }
                            }).catch(() => {});
                        }).catch(() => {
                          const inp = document.createElement('input');
                          inp.type = 'file'; inp.accept = 'image/*'; inp.capture = 'environment';
                          inp.onchange = () => { const f = inp.files?.[0]; if (f) { setImageFile(f); setPreviewUrl(URL.createObjectURL(f)); } };
                          inp.click();
                        });
                      } else {
                        const inp = document.createElement('input');
                        inp.type = 'file'; inp.accept = 'image/*'; inp.capture = 'environment';
                        inp.onchange = () => { const f = inp.files?.[0]; if (f) { setImageFile(f); setPreviewUrl(URL.createObjectURL(f)); } };
                        inp.click();
                      }
                    }}
                    className="flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold transition-all hover:scale-105"
                    style={{ background: '#E11428', color: '#fff' }}
                  >
                    <Camera size={14} /> Cámara
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (isNativeApp) {
                        import('@capacitor/camera').then(({ Camera: CapCamera, CameraResultType, CameraSource }) => {
                          CapCamera.getPhoto({ quality: 70, width: 720, resultType: CameraResultType.DataUrl, source: CameraSource.Photos })
                            .then(photo => {
                              if (photo.dataUrl) {
                                setPreviewUrl(photo.dataUrl);
                                fetch(photo.dataUrl).then(r => r.blob()).then(blob => {
                                  setImageFile(new File([blob], 'gallery.jpg', { type: 'image/jpeg' }));
                                });
                              }
                            }).catch(() => {});
                        }).catch(() => {
                          const inp = document.createElement('input');
                          inp.type = 'file'; inp.accept = 'image/*';
                          inp.onchange = () => { const f = inp.files?.[0]; if (f) { setImageFile(f); setPreviewUrl(URL.createObjectURL(f)); } };
                          inp.click();
                        });
                      } else {
                        const inp = document.createElement('input');
                        inp.type = 'file'; inp.accept = 'image/*';
                        inp.onchange = () => { const f = inp.files?.[0]; if (f) { setImageFile(f); setPreviewUrl(URL.createObjectURL(f)); } };
                        inp.click();
                      }
                    }}
                    className="flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold transition-all hover:scale-105"
                    style={{ background: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)', color: isDark ? '#fff' : '#333', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #ddd' }}
                  >
                    <ImagePlus size={14} /> Galería
                  </button>
                </div>
                {previewUrl && (
                  <div className="relative inline-block">
                    <img src={previewUrl} alt="Vista previa" className="h-20 rounded-lg object-cover border border-slate-200 dark:border-white/15" />
                    <button
                      type="button"
                      onClick={() => { if (!window.confirm('¿Quitar la vista previa?')) return; setPreviewUrl(null); setImageFile(null); }}
                      aria-label="Quitar vista previa"
                      className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full flex items-center justify-center bg-[#C81E2B] !text-white text-xs font-bold"
                    >
                      <Trash2 size={15} className="md:hidden" /><span className="hidden md:inline">×</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </details>
        </form>
      </Modal>

      {/* ─── Modal gestionar categorías ─── */}
      <Modal
        open={catModalOpen}
        onClose={() => { setCatModalOpen(false); setEditingCat(null); setNewCatName(''); setNewCatDesc(''); }}
        title="Gestionar categorías"
        size="md"
      >
        <div className="space-y-5">
          {/* Form crear/editar */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
            <p className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100 mb-3">
              <FolderPlus size={14} className="text-[#C81E2B]" /> {editingCat ? `Editando: ${editingCat.nombre}` : 'Nueva categoría'}
            </p>
            <div className="space-y-3">
              <input className="gm-input-d w-full" placeholder="Nombre (ej. Lubricantes)" value={newCatName} onChange={e => setNewCatName(e.target.value)} />
              <input className="gm-input-d w-full" placeholder="Descripción (opcional)" value={newCatDesc} onChange={e => setNewCatDesc(e.target.value)} />
              <div className="flex justify-end gap-2">
                {editingCat && (
                  <Button variant="secondary" size="sm" onClick={() => { setEditingCat(null); setNewCatName(''); setNewCatDesc(''); }}>
                    Cancelar edición
                  </Button>
                )}
                <Button size="sm" onClick={saveCategoria} loading={savingCat} icon={<Plus size={14} />}>
                  {editingCat ? 'Guardar' : 'Crear categoría'}
                </Button>
              </div>
            </div>
          </div>

          {/* Lista de categorías */}
          <div className="space-y-2">
            <p className="text-[10px] tracking-[0.2em] uppercase font-black dark:text-white/25 text-slate-900/25">Categorías existentes ({categorias.length})</p>
            {categorias.length === 0 ? (
              <p className="text-[12px] dark:text-white/30 text-slate-900/30 text-center py-4">Aún no hay categorías</p>
            ) : categorias.map(c => {
              const count = productos.filter(p => p.id_categoria === c.id_categoria).length;
              return (
                <div key={c.id_categoria} className="flex flex-wrap md:flex-nowrap items-center gap-3 p-3 rounded-xl" style={{ background: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.03)', border: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #E4E7EC' }}>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-bold dark:text-white/85 text-slate-900/85 truncate">{c.nombre}</p>
                    <p className="text-[11px] dark:text-white/35 text-slate-900/35 truncate">{c.descripcion || 'Sin descripción'} · {count} producto{count !== 1 ? 's' : ''}</p>
                  </div>
                  <button type="button" onClick={() => editCategoria(c)} disabled={deletingCatId !== null} className="icon-btn disabled:opacity-40" title="Editar"><Pencil size={12} /></button>
                  {isAdmin && (<button type="button" onClick={() => void deleteCategoria(c)} disabled={deletingCatId !== null} className="icon-btn danger disabled:opacity-40" title="Eliminar"><Trash2 size={12} /></button>)}
                </div>
              );
            })}
          </div>
        </div>
      </Modal>

      {/* ─── Modal venta directa ─── */}
      <Modal
        open={!!sellTarget}
        onClose={closeSellModal}
        title="Venta directa (mostrador)"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={closeSellModal}>Cancelar</Button>
            <Button onClick={confirmSell} loading={selling}>
              <ShoppingCart size={14} /> Registrar venta
            </Button>
          </>
        }
      >
        {sellTarget && (
          <div className="space-y-4">
            <p className="text-[12px] dark:text-white/45 text-slate-900/45 leading-relaxed">
              Venta a consumidor final — <strong className="dark:text-white/70 text-slate-900/70">solo descuenta el stock</strong>, sin crear orden de servicio.
              <br />
              <span className="dark:text-white/55 text-slate-900/55">Tambien queda registrada para contabilidad.</span>
            </p>
            <div className="p-3 rounded-xl" style={{ background: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.03)', border: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #E4E7EC' }}>
              <p className="text-[14px] font-bold dark:text-white/90 text-slate-900/90">{sellTarget.nombre}</p>
              <p className="text-[11px] dark:text-white/40 text-slate-900/40 mt-0.5">
                En bodega: <strong>{sellTarget.stock} u.</strong> · Apartado: <strong>{sellTarget.stock_reservado ?? 0} u.</strong> · Disponible: <strong style={{ color: '#10B981' }}>{getDisponible(sellTarget)} u.</strong> · Precio {fmtMoney(sellTarget.pvp)}
              </p>
            </div>
            <div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
                <select
                  className="gm-select-d sm:col-span-2"
                  value={sellCliente.tipo}
                  onChange={e => {
                    const nextTipo = e.target.value as ClienteVenta['tipo'];
                    setSellCliente(v => ({
                      ...v,
                      tipo: nextTipo,
                      nombre: nextTipo === 'consumidor_final' ? 'Consumidor final' : '',
                      cedula: nextTipo === 'consumidor_final' ? '9999999999' : '',
                      telefono: nextTipo === 'consumidor_final' ? '' : v.telefono,
                      correo: nextTipo === 'consumidor_final' ? '' : v.correo,
                      direccion: nextTipo === 'consumidor_final' ? '' : v.direccion,
                    }));
                    if (nextTipo === 'consumidor_final') {
                      setSellEmail('');
                    }
                    sellOpKey.current = crypto.randomUUID();
                  }}
                >
                  <option value="consumidor_final">Consumidor final</option>
                  <option value="puntual">Cliente puntual</option>
                </select>
                {sellCliente.tipo === 'puntual' && (
                  <>
                    <input className="gm-input-d" placeholder="Nombre cliente" value={sellCliente.nombre} onChange={e => setSellCliente(v => ({ ...v, nombre: prepararNombrePersona(e.target.value) }))} />
                    <input className="gm-input-d" inputMode="text" maxLength={20} placeholder="Cédula / RUC / pasaporte" value={sellCliente.cedula} onChange={e => setSellCliente(v => ({ ...v, cedula: prepararDocumentoIdentidad(e.target.value) }))} />
                    <input className="gm-input-d" type="tel" maxLength={13} placeholder="Celular (09...)" value={sellCliente.telefono} onChange={e => setSellCliente(v => ({ ...v, telefono: filtrarCelularEc(e.target.value) }))} />
                    <input className="gm-input-d" placeholder="Dirección" value={sellCliente.direccion} onChange={e => setSellCliente(v => ({ ...v, direccion: e.target.value }))} />
                  </>
                )}
              </div>
              <label className="text-xs font-semibold dark:text-white/50 text-slate-900/50 uppercase tracking-wider block mb-1.5">Cantidad vendida</label>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => { setSellQty(q => String(Math.max(1, parseInt(q || '1', 10) - 1))); sellOpKey.current = crypto.randomUUID(); }} className="icon-btn"><Minus size={14} /></button>
                <input type="number" min={1} max={Math.max(1, getDisponible(sellTarget))} value={sellQty} onChange={e => { setSellQty(e.target.value); sellOpKey.current = crypto.randomUUID(); }}
                  className="gm-input-d text-center" style={{ width: 90 }} />
                <button type="button" onClick={() => { setSellQty(q => String(Math.min(getDisponible(sellTarget), parseInt(q || '1', 10) + 1))); sellOpKey.current = crypto.randomUUID(); }} className="icon-btn"><Plus size={14} /></button>
                <span className="text-[13px] dark:text-white/40 text-slate-900/40 sm:ml-2">
                  Total: <strong className="text-emerald-500 dark:text-emerald-400">{fmtMoney(totalItems(mergeVentaItems(sellTarget, parseInt(sellQty || '0', 10), sellExtras)))}</strong>
                </span>
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold dark:text-white/50 text-slate-900/50 uppercase tracking-wider block mb-1.5">Forma de pago</label>
              <select
                className="gm-select-d w-full mb-3"
                value={sellMetodoPago}
                onChange={e => { setSellMetodoPago(e.target.value as MetodoPagoVenta); sellOpKey.current = crypto.randomUUID(); }}
              >
                {METODOS_PAGO_VENTA.map(m => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
              <div className="space-y-2 mb-3">
                <label className="text-xs font-semibold dark:text-white/50 text-slate-900/50 uppercase tracking-wider block">Agregar otro producto</label>
                <select className="gm-select-d w-full" defaultValue="" onChange={e => { addExtra(Number(e.target.value), setSellExtras, sellTarget.id_producto, sellOpKey); e.currentTarget.value = ''; }}>
                  <option value="">Seleccionar producto...</option>
                  {productos.filter(p => p.id_producto !== sellTarget.id_producto && p.activo !== false && getDisponible(p) > 0).map(p => (
                    <option key={p.id_producto} value={p.id_producto}>{p.nombre} - Disp. {getDisponible(p)} u. - {fmtMoney(p.pvp)}</option>
                  ))}
                </select>
                {sellExtras.map((it, index) => (
                  <div key={it.producto.id_producto} className="flex items-center gap-2">
                    <span className="flex-1 text-[12px] dark:text-white/70 text-slate-900/70 truncate">{it.producto.nombre}</span>
                    <input className="gm-input-d text-center" style={{ width: 74 }} type="number" min={1} max={Math.max(1, getDisponible(it.producto))} value={it.cantidad}
                      onChange={e => { setSellExtras(prev => prev.map((x, i) => i === index ? { ...x, cantidad: Number(e.target.value) } : x)); sellOpKey.current = crypto.randomUUID(); }} />
                    <button type="button" className="icon-btn danger" onClick={() => { if (!window.confirm('¿Quitar este ítem?')) return; setSellExtras(prev => prev.filter((_, i) => i !== index)); sellOpKey.current = crypto.randomUUID(); }}><Trash2 size={12} /></button>
                  </div>
                ))}
              </div>
              <label className="text-xs font-semibold dark:text-white/50 text-slate-900/50 uppercase tracking-wider block mb-1.5">
                Email del cliente <span className="dark:text-white/25 text-slate-900/25 font-normal normal-case tracking-normal">(opcional — envía comprobante)</span>
              </label>
              <div className="relative">
                <Mail size={13} className="absolute left-3 top-1/2 -translate-y-1/2 dark:text-white/30 text-slate-900/30 pointer-events-none" />
                <input
                  type="email"
                  className="gm-input-d w-full has-prefix !pl-9"
                  placeholder="cliente@correo.com"
                  value={sellEmail}
                  onChange={e => setSellEmail(e.target.value)}
                />
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* ─── Modal eliminar ─── */}
      <Modal
        open={!!deleteTarget}
        onClose={() => { if (!deletingProduct) setDeleteTarget(null); }}
        dismissible={!deletingProduct}
        title="Eliminar producto"
        size="sm"
        footer={
          <>
            <Button variant="secondary" disabled={deletingProduct} onClick={() => setDeleteTarget(null)}>Cancelar</Button>
            <Button variant="danger" loading={deletingProduct} disabled={deletingProduct} onClick={() => void confirmDelete()}>Eliminar</Button>
          </>
        }
      >
        <p className="text-sm dark:text-white/60 text-slate-900/60">
          ¿Estás seguro de eliminar{' '}
          <strong className="dark:text-white/90 text-slate-900/90">{deleteTarget?.nombre}</strong>?
          <br />
          <span className="dark:text-white/30 text-slate-900/30 text-xs mt-1 block">Esta acción no se puede deshacer.</span>
        </p>
      </Modal>

      {/* Input oculto para subir fotos de productos */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handlePhotoFile}
      />

      {/* ─── Modal Venta Normal (con cliente registrado) ─── */}
      <Modal
        open={!!vnTarget}
        onClose={closeVnModal}
        title="Venta Normal — cliente registrado"
        size="lg"
        footer={
          vnStep === 'search' ? (
            <>
              <Button variant="secondary" onClick={closeVnModal}>Cancelar</Button>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={() => { setVnStep('search'); setVnCliente(null); }}>
                Cambiar cliente
              </Button>
              <Button onClick={confirmVentaNormal} loading={vnSending}>
                <UserCheck size={14} /> Registrar venta
              </Button>
            </>
          )
        }
      >
        {vnTarget && vnStep === 'search' && (
          <div className="grid grid-cols-1 md:grid-cols-5 gap-5">

            {/* ── Columna izquierda: producto + instrucción ── */}
            <div className="md:col-span-2 space-y-4">
              <div className="p-4 rounded-xl h-full" style={{ background: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.03)', border: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #E4E7EC' }}>
                <p className="text-[10px] dark:text-white/30 text-slate-900/30 uppercase tracking-widest font-bold mb-2">Producto</p>
                <p className="text-[15px] font-black dark:text-white/90 text-slate-900/90 leading-tight">{vnTarget.nombre}</p>
                <p className="text-[11px] dark:text-white/40 text-slate-900/40 mt-1">Código interno: {vnTarget.codigo_personal}</p>
                <div className="mt-3 pt-3" style={{ borderTop: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #E4E7EC' }}>
                  <p className="text-[11px] dark:text-white/35 text-slate-900/35">Disponible para vender</p>
                  <p className="text-[22px] font-black" style={{ color: '#10B981' }}>{getDisponible(vnTarget)} u.</p>
                  <p className="text-[10px] dark:text-white/40 text-slate-500">En bodega: {vnTarget.stock} · Apartado: {vnTarget.stock_reservado ?? 0}</p>
                </div>
                <div className="mt-2">
                  <p className="text-[11px] dark:text-white/35 text-slate-900/35">PVP unitario</p>
                  <p className="text-[18px] font-black dark:text-white/80 text-slate-900/80">{fmtMoney(vnTarget.pvp)}</p>
                </div>
              </div>
            </div>

            {/* ── Columna derecha: búsqueda + lista de clientes ── */}
            <div className="md:col-span-3 space-y-3">
              <div>
                <label className="text-xs font-semibold dark:text-white/50 text-slate-900/50 uppercase tracking-wider block mb-1.5">
                  Seleccionar cliente
                  <span className="ml-2 dark:text-white/25 text-slate-900/25 font-normal normal-case tracking-normal">
                    {vnUsuarios.length > 0 ? `${vnUsuarios.length} registrados` : 'cargando...'}
                  </span>
                </label>
                <div className="search-d w-full">
                  <Search size={14} />
                  <input
                    className="gm-input-d w-full"
                    placeholder="Nombre, cédula, teléfono o correo..."
                    value={vnQuery}
                    onChange={(e) => setVnQuery(e.target.value)}
                    autoFocus
                  />
                  {vnQuery && (
                    <button type="button" onClick={() => setVnQuery('')} aria-label="Limpiar búsqueda">
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>

              {/* Lista inline de todos los clientes */}
              <div className="rounded-xl overflow-hidden" style={{ border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #E4E7EC' }}>
                <div className="overflow-y-auto dark-scroll" style={{ maxHeight: 290 }}>
                  {(() => {
                    const lista = vnUsuarios
                      .filter(u => matchesSearch(vnQuery, [
                        u.nombre_completo,
                        u.correo,
                        u.nombre_usuario,
                        u.cedula,
                        extractCedula(u.descripcion),
                        u.telefono,
                        extractPhone(u.descripcion),
                      ]))
                      .slice(0, 25);
                    if (vnUsuarios.length === 0) return (
                      <div className="flex items-center justify-center py-12">
                        <p className="text-[12px] dark:text-white/25 text-slate-900/25">Cargando clientes...</p>
                      </div>
                    );
                    if (lista.length === 0) return (
                      <div className="flex items-center justify-center py-12">
                        <p className="text-[12px] dark:text-white/25 text-slate-900/25">Sin coincidencias</p>
                      </div>
                    );
                    return lista.map((u, i) => {
                      const ced = u.cedula ?? extractCedula(u.descripcion);
                      return (
                      <button
                        key={u.id_usuario}
                        type="button"
                        onClick={() => seleccionarCliente(u)}
                        className="w-full text-left px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-white/5 flex items-center gap-3"
                        style={{ borderBottom: i < lista.length - 1 ? (isDark ? '1px solid rgba(255,255,255,0.04)' : '1px solid #E4E7EC') : 'none' }}
                      >
                        <div className="w-8 h-8 rounded-full flex items-center justify-center text-[12px] font-black dark:text-white text-slate-900 shrink-0"
                             style={{ background: 'rgba(225,20,40,0.12)', border: '1px solid rgba(225,20,40,0.25)' }}>
                          {u.nombre_completo?.charAt(0)?.toUpperCase() ?? '?'}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-[13px] font-semibold dark:text-white/85 text-slate-900/85 truncate">{u.nombre_completo}</p>
                          <p className="text-[11px] dark:text-white/45 text-slate-500 truncate">
                            {ced ? `C.I. ${ced} · ` : 'Sin cédula · '}
                            {u.correo}
                          </p>
                        </div>
                        <UserCheck size={13} className="dark:text-white/20 text-slate-400 shrink-0" />
                      </button>
                      );
                    });
                  })()}
                </div>
              </div>
            </div>

          </div>
        )}

        {vnTarget && vnStep === 'confirm' && vnCliente && (
          <div className="grid grid-cols-1 md:grid-cols-5 gap-5">

            {/* ── Izquierda: cliente + datos de facturación + producto ── */}
            <div className="md:col-span-2 space-y-3">
              <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25">
                <p className="text-[10px] text-emerald-700 dark:text-emerald-400 font-bold uppercase tracking-wider mb-2">Cliente seleccionado</p>
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg flex items-center justify-center text-xs font-bold bg-white dark:bg-white/10 text-slate-800 dark:text-white border border-emerald-200/80 dark:border-white/10 shrink-0">
                    {vnCliente.nombre?.charAt(0)?.toUpperCase() ?? '?'}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{vnCliente.nombre}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{vnCliente.correo}</p>
                  </div>
                </div>
              </div>

              {/* Datos del cliente recuperados y editables para el comprobante */}
              <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10 space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Datos para comprobante
                </p>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Cédula / RUC / Pasaporte <span className="text-[#C81E2B]">*</span>
                  </label>
                  <input
                    className={`gm-input-d w-full font-mono ${vnErrors.cedula ? '!border-red-500' : ''}`}
                    inputMode="text"
                    maxLength={20}
                    placeholder="Ej. 0107308587"
                    value={vnCliente.cedula ?? ''}
                    onChange={e => {
                      const val = prepararDocumentoIdentidad(e.target.value);
                      setVnCliente(prev => (prev ? { ...prev, cedula: val } : prev));
                      setVnErrors(prev => ({ ...prev, cedula: undefined }));
                      vnOpKey.current = crypto.randomUUID();
                    }}
                  />
                  {vnErrors.cedula ? (
                    <p role="alert" className="text-[11px] font-medium text-red-600 dark:text-red-400 mt-1">{vnErrors.cedula}</p>
                  ) : (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      {vnCliente.cedulaOriginal
                        ? 'Recuperada de la ficha del cliente.'
                        : 'Este cliente no tiene cédula registrada; al guardar se agregará a su ficha.'}
                    </p>
                  )}
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Teléfono / Celular
                  </label>
                  <input
                    className={`gm-input-d w-full font-mono ${vnErrors.telefono ? '!border-red-500' : ''}`}
                    type="tel"
                    maxLength={13}
                    placeholder="0991234567"
                    value={vnCliente.telefono ?? ''}
                    onChange={e => {
                      const val = filtrarCelularEc(e.target.value);
                      setVnCliente(prev => (prev ? { ...prev, telefono: val } : prev));
                      setVnErrors(prev => ({ ...prev, telefono: undefined }));
                      vnOpKey.current = crypto.randomUUID();
                    }}
                  />
                  {vnErrors.telefono && (
                    <p role="alert" className="text-[11px] font-medium text-red-600 dark:text-red-400 mt-1">
                      {vnErrors.telefono} (corrígelo o déjalo vacío).
                    </p>
                  )}
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Dirección (opcional)
                  </label>
                  <input
                    className="gm-input-d w-full"
                    placeholder="Ciudad o dirección"
                    value={vnCliente.direccion ?? ''}
                    onChange={e => {
                      const val = e.target.value;
                      setVnCliente(prev => (prev ? { ...prev, direccion: val } : prev));
                      vnOpKey.current = crypto.randomUUID();
                    }}
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10">
                <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-wider font-bold mb-1">Producto</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white">{vnTarget.nombre}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Precio: {fmtMoney(vnTarget.pvp)} · Disponible: {getDisponible(vnTarget)} u.
                </p>
              </div>
            </div>

            {/* ── Derecha: cantidad + pago + total ── */}
            <div className="md:col-span-3 flex flex-col justify-between space-y-4">
              <div className="space-y-4">
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider block mb-2">Cantidad a vender</label>
                  <div className="flex items-center gap-3">
                    <button type="button" onClick={() => { setVnQty(q => String(Math.max(1, parseInt(q || '1', 10) - 1))); vnOpKey.current = crypto.randomUUID(); }} className="icon-btn !w-11 !h-11 sm:!w-10 sm:!h-10"><Minus size={16} /></button>
                    <input
                      type="number" min={1} max={Math.max(1, getDisponible(vnTarget))} value={vnQty}
                      onChange={e => { setVnQty(e.target.value); vnOpKey.current = crypto.randomUUID(); }}
                      className="gm-input-d text-center text-lg font-bold" style={{ width: 100 }}
                    />
                    <button type="button" onClick={() => { setVnQty(q => String(Math.min(getDisponible(vnTarget), parseInt(q || '1', 10) + 1))); vnOpKey.current = crypto.randomUUID(); }} className="icon-btn !w-11 !h-11 sm:!w-10 sm:!h-10"><Plus size={16} /></button>
                  </div>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider block mb-1.5">Forma de pago</label>
                  <select
                    className="gm-select-d w-full"
                    value={vnMetodoPago}
                    onChange={e => { setVnMetodoPago(e.target.value as MetodoPagoVenta); vnOpKey.current = crypto.randomUUID(); }}
                  >
                    {METODOS_PAGO_VENTA.map(m => (
                      <option key={m.value} value={m.value}>{m.label}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider block">Agregar otro producto</label>
                  <select className="gm-select-d w-full" defaultValue="" onChange={e => { addExtra(Number(e.target.value), setVnExtras, vnTarget.id_producto, vnOpKey); e.currentTarget.value = ''; }}>
                    <option value="">Seleccionar producto...</option>
                    {productos.filter(p => p.id_producto !== vnTarget.id_producto && p.activo !== false && getDisponible(p) > 0).map(p => (
                      <option key={p.id_producto} value={p.id_producto}>{p.nombre} - Disp. {getDisponible(p)} u. - {fmtMoney(p.pvp)}</option>
                    ))}
                  </select>
                  {vnExtras.map((it, index) => (
                    <div key={it.producto.id_producto} className="flex items-center gap-2">
                      <span className="flex-1 text-xs text-slate-700 dark:text-slate-200 truncate">{it.producto.nombre}</span>
                      <input className="gm-input-d text-center" style={{ width: 74 }} type="number" min={1} max={Math.max(1, getDisponible(it.producto))} value={it.cantidad}
                        onChange={e => { setVnExtras(prev => prev.map((x, i) => i === index ? { ...x, cantidad: Number(e.target.value) } : x)); vnOpKey.current = crypto.randomUUID(); }} />
                      <button type="button" className="icon-btn danger" onClick={() => { if (!window.confirm('¿Quitar este ítem?')) return; setVnExtras(prev => prev.filter((_, i) => i !== index)); vnOpKey.current = crypto.randomUUID(); }}><Trash2 size={12} /></button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Total de la venta</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {vnQty || 0} u. × {fmtMoney(vnTarget.pvp)}{vnExtras.length > 0 ? ` + ${vnExtras.length} extra(s)` : ''}
                    </p>
                  </div>
                  <p className="text-3xl font-extrabold text-[#C81E2B] dark:text-red-400 tabular-nums leading-none">
                    {fmtMoney(totalItems(mergeVentaItems(vnTarget, parseInt(vnQty || '0', 10), vnExtras)))}
                  </p>
                </div>

                {vnCliente.correo && (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/20 text-xs text-emerald-800 dark:text-emerald-300">
                    <Mail size={13} className="shrink-0" />
                    <span className="truncate">Comprobante a <strong>{vnCliente.correo}</strong></span>
                  </div>
                )}
              </div>
            </div>

          </div>
        )}
      </Modal>

      {/* ─── Modal Ingresar stock con factura (entrada registrada) ─── */}
      <Modal
        open={addStockOpen}
        onClose={closeAddStock}
        dismissible={!provModalOpen}
        title="Ingresar stock con factura"
        description={addStockTarget ? `Producto: ${addStockTarget.nombre} (en bodega: ${addStockTarget.stock})` : undefined}
        size="md"
        footer={
          <>
            <Button variant="secondary" className="min-h-[44px]" onClick={closeAddStock}>Cancelar</Button>
            <Button
              className="min-h-[44px]"
              loading={addingStock}
              disabled={addStockFacturaUploading}
              onClick={async () => {
                if (!addStockTarget) return;
                if (!addStockVals.cant || addStockVals.cant <= 0) { toast.error('La cantidad debe ser mayor a 0'); return; }
                if (!addStockVals.motivo.trim() || addStockVals.motivo.trim().length < 2) { toast.error('Indica el motivo del ingreso'); return; }
                if (addStockFacturaUploading) { toast.warning('Espera a que termine de subir la factura del proveedor.'); return; }
                const errFactura = validarFacturaProveedorIngreso({
                  requerido: true,
                  numeroFactura: addStockVals.numero_factura_proveedor,
                  comprobanteUrl: addStockVals.comprobante_url,
                });
                if (errFactura) {
                  setAddStockFacturaError(errFactura);
                  toast.error(errFactura);
                  return;
                }
                setAddingStock(true);
                try {
                  const codigo = addStockTarget.codigo_barras || addStockTarget.codigo_personal;
                  const provSel = proveedores.find(p => p.codigo === addStockVals.id_proveedor);
                  const proveedorLabel = provSel
                    ? `${provSel.nombre} (${provSel.codigo})`
                    : (addStockVals.id_proveedor?.trim() || undefined);
                  await kardexApi.mover(true, {
                    codigo_barras: codigo,
                    cantidad: Number(addStockVals.cant),
                    origen: 'COMPRA_PROVEEDOR',
                    costo_unitario: Number(addStockVals.costo),
                    precio_venta: Number(addStockVals.pvp),
                    motivo: addStockVals.motivo.trim(),
                    proveedor: proveedorLabel,
                    exigir_factura: true,
                    numero_factura_proveedor: addStockVals.numero_factura_proveedor.trim(),
                    comprobante_url: addStockVals.comprobante_url.trim(),
                    registrar_gasto: addStockVals.registrar_gasto,
                    id_operacion: addStockOpKey.current,
                  });
                  if (editTarget && editTarget.id_producto === addStockTarget.id_producto) {
                    const nuevoStock = Number(getValues('stock') || 0) + Number(addStockVals.cant);
                    setValue('stock', nuevoStock);
                    setValue('costo', Number(addStockVals.costo));
                    setValue('pvp', Number(addStockVals.pvp));
                  }
                  toast.success(`Entrada guardada (+${addStockVals.cant} u.) en ${addStockTarget.nombre}`);
                  addStockOpKey.current = crypto.randomUUID();
                  closeAddStock();
                  fetchData();
                } catch (err) {
                  toast.error(getErrorMsg(err));
                } finally {
                  setAddingStock(false);
                }
              }}
            >
              Confirmar entrada de {addStockVals.cant || 0} u.
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <FacturaProveedorInput
            numeroFactura={addStockVals.numero_factura_proveedor}
            onNumeroFacturaChange={(value) => {
              setAddStockVals((v) => ({ ...v, numero_factura_proveedor: value }));
              setAddStockFacturaError(null);
              addStockOpKey.current = crypto.randomUUID();
            }}
            comprobanteUrl={addStockVals.comprobante_url}
            onComprobanteUrlChange={(url) => {
              setAddStockVals((v) => ({ ...v, comprobante_url: url }));
              setAddStockFacturaError(null);
              addStockOpKey.current = crypto.randomUUID();
            }}
            requerido
            disabled={addingStock}
            onUploadingChange={setAddStockFacturaUploading}
            error={addStockFacturaError}
          />
          <div>
            <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">Cantidad a ingresar</label>
            <input 
              type="number" min={1} 
              className="gm-input-d w-full min-h-[44px]" 
              value={addStockVals.cant} 
              onChange={e => { setAddStockVals(v => ({ ...v, cant: parseInt(e.target.value || '0', 10) })); addStockOpKey.current = crypto.randomUUID(); }} 
            />
          </div>
          <div>
            <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">Motivo (obligatorio)</label>
            <input 
              type="text" required
              className="gm-input-d w-full min-h-[44px]" 
              placeholder="Ej. Compra factura proveedor #001-234"
              value={addStockVals.motivo} 
              onChange={e => { setAddStockVals(v => ({ ...v, motivo: e.target.value })); addStockOpKey.current = crypto.randomUUID(); }} 
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">Costo unitario ($)</label>
              <input 
                type="number" step="0.01" min={0}
                className="gm-input-d w-full min-h-[44px]" 
                value={addStockVals.costo} 
                onChange={e => { setAddStockVals(v => ({ ...v, costo: parseFloat(e.target.value || '0') })); addStockOpKey.current = crypto.randomUUID(); }} 
              />
            </div>
            <div>
              <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">PVP ($)</label>
              <input 
                type="number" step="0.01" min={0}
                className="gm-input-d w-full min-h-[44px]" 
                value={addStockVals.pvp} 
                onChange={e => { setAddStockVals(v => ({ ...v, pvp: parseFloat(e.target.value || '0') })); addStockOpKey.current = crypto.randomUUID(); }} 
              />
            </div>
          </div>
          <div>
            <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">Proveedor</label>
            <div className="flex gap-2">
              <select className="gm-input-d flex-1 min-w-0 min-h-[44px]" value={addStockVals.id_proveedor || ''} onChange={e => { setAddStockVals(v => ({ ...v, id_proveedor: e.target.value })); addStockOpKey.current = crypto.randomUUID(); }}>
                <option value="">Seleccionar proveedor...</option>
                {proveedores.map(p => <option key={p.codigo} value={p.codigo}>{p.nombre} ({p.codigo})</option>)}
              </select>
              <Button className="min-h-[44px]" variant="secondary" onClick={() => setProvModalOpen(true)}>+</Button>
            </div>
          </div>
          {isAdmin && (
            <label className="flex items-center gap-2 text-xs dark:text-white/70 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={addStockVals.registrar_gasto}
                onChange={e => { setAddStockVals(v => ({ ...v, registrar_gasto: e.target.checked })); addStockOpKey.current = crypto.randomUUID(); }}
              />
              Registrar también como egreso de compra de inventario en Finanzas
            </label>
          )}
        </div>
      </Modal>

      {/* ─── Modal Historial de facturas de proveedor ─── */}
      <HistorialFacturasModal
        open={historialFacturasOpen}
        onClose={() => {
          setHistorialFacturasOpen(false);
          setHistorialProductoFiltro(null);
        }}
        productoFiltro={historialProductoFiltro}
        onClearProductoFiltro={() => setHistorialProductoFiltro(null)}
      />

      {/* ══ MODAL CREAR PROVEEDOR RÁPIDO ══ */}
      <Modal
        open={provModalOpen}
        onClose={() => setProvModalOpen(false)}
        title="Crear Proveedor"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setProvModalOpen(false)}>Cancelar</Button>
            <Button onClick={saveProveedor} loading={savingProv}>Guardar</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input 
            label="RUC / código proveedor (único)" 
            placeholder="Ej. IMMER, MOTUL" 
            value={newProvCodigo} 
            onChange={e => setNewProvCodigo(e.target.value.toUpperCase())} 
          />
          <Input 
            label="Nombre" 
            placeholder="Distribuidora XYZ" 
            value={newProvNombre} 
            onChange={e => setNewProvNombre(e.target.value)} 
          />
        </div>
      </Modal>

    </div>
  );
}
