import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { consumeNavBack, getPreviousNavTarget, getRouteTitle } from '../../lib/navigation';
import {
  Camera,
  CheckCircle2,
  Download,
  PackagePlus,
  ShoppingCart,
  Wrench,
  RotateCcw,
  SlidersHorizontal,
  AlertTriangle,
  Plus,
  Minus,
  Trash2,
  Mail,
  Link2,
  ArrowLeft,
  BookmarkCheck,
  Search,
  X,
  FileText,
} from 'lucide-react';
import { kardexApi, tallerApi, type Movimiento, type Reserva } from '../../lib/tallerApi';
import { productosApi, registrosApi, usuariosApi } from '../../lib/api';
import type { Producto, RegistroDetalle, Usuario } from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { getErrorMsg, fmtDate, fmtMoney } from '../../lib/utils';
import { matchesSearch } from '../../lib/search';
import {
  filtrarCelularEc,
  prepararDocumentoIdentidad,
  prepararNombrePersona,
} from '../../lib/validaciones';
import Button from '../../components/ui/Button';
import Pagination from '../../components/ui/Pagination';
import BarcodeCamera from '../../components/inventory/BarcodeCamera';
import FacturaProveedorInput from '../../components/inventory/FacturaProveedorInput';
import FacturaComprobanteModal from '../../components/inventory/FacturaComprobanteModal';
import { limpiarCodigoEscaneado, validarFormatoCodigoBarras } from '../../lib/barcodeScanner';
import {
  getStockDisponible,
  itemsVentaParaApi,
  labelMetodoPago,
  METODOS_PAGO_VENTA,
  ORIGEN_MOVIMIENTO_LABEL,
  TIPO_MOVIMIENTO_LABEL,
  totalItemsVenta,
  validarFacturaProveedorIngreso,
  validarItemsVenta,
  type MetodoPagoVenta,
  type VentaItemLinea,
} from '../../lib/inventarioHelpers';

const DEFAULT_MOV_PAGE_SIZE = 10;

type ModoEscaneo = 'entrada' | 'venta' | 'salida' | 'devolucion' | 'ajuste';
type TipoEntrada = 'COMPRA_PROVEEDOR' | 'SALDO_INICIAL' | 'DEVOLUCION_PROVEEDOR';
type AccionOrden = 'consumo' | 'reservar';
type TipoClienteVenta = 'consumidor_final' | 'puntual' | 'registrado';

type CarritoItem = VentaItemLinea;

interface ResultadoGuardado {
  titulo: string;
  detalle: string;
  producto?: string;
  cantidad?: string;
  destino?: string;
  existencias?: string;
  facturaId?: number | null;
  correoComprobante?: string;
  correoEnviado?: boolean | null;
  comprobantePayload?: {
    correo: string;
    nombreCliente: string;
    items: Array<{ idProducto: number; cantidad: number; nombreProducto: string; pvp: number; subtotal: number }>;
    total: number;
    fecha: string;
    idFactura: number | null;
    referencia?: string;
    cliente: Record<string, string>;
  };
}

const getDisponible = getStockDisponible;
const ORIGEN_LABEL = ORIGEN_MOVIMIENTO_LABEL;
const TIPO_LABEL = TIPO_MOVIMIENTO_LABEL;

export default function EscaneoPage() {
  const { user, isAdmin, isCliente } = useAuth();
  const toast = useToast();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const prevTarget = getPreviousNavTarget(location.pathname, location.search, isCliente);
  const prevTitle = getRouteTitle(prevTarget);

  const puedeEntrada = isAdmin || !!user?.permisos?.includes('inventario_entradas');
  const puedeSalida = isAdmin || !!user?.permisos?.includes('inventario_consumos');
  const puedeVenta = isAdmin;

  const ordenInicialParam = params.get('orden') ?? '';
  const modoDesdeOrden = Boolean(ordenInicialParam);

  const initialTipo: ModoEscaneo = (() => {
    const t = params.get('tipo');
    if (t === 'venta' && puedeVenta) return 'venta';
    if (t === 'salida' && puedeSalida) return 'salida';
    if (t === 'devolucion' && isAdmin) return 'devolucion';
    if (t === 'ajuste' && isAdmin) return 'ajuste';
    if (modoDesdeOrden && puedeSalida) return 'salida';
    if (puedeEntrada) return 'entrada';
    if (puedeSalida) return 'salida';
    return 'entrada';
  })();

  const [tipo, setTipo] = useState<ModoEscaneo>(initialTipo);
  const [bloqueoOrden, setBloqueoOrden] = useState(modoDesdeOrden);
  const [codigo, setCodigo] = useState('');
  const [producto, setProducto] = useState<Producto | null>(null);
  const [productoDesactivado, setProductoDesactivado] = useState(false);

  // Campos comunes de entrada / orden / devolución / ajuste
  const [cantidad, setCantidad] = useState(1);
  const [tipoEntrada, setTipoEntrada] = useState<TipoEntrada>('COMPRA_PROVEEDOR');
  const [motivo, setMotivo] = useState('');
  const [referenciaFactura, setReferenciaFactura] = useState('');
  const [comprobanteFacturaUrl, setComprobanteFacturaUrl] = useState('');
  const [facturaError, setFacturaError] = useState<string | null>(null);
  const [facturaUploading, setFacturaUploading] = useState(false);
  const [proveedorEntrada, setProveedorEntrada] = useState('');
  const [costoEntrada, setCostoEntrada] = useState('');
  const [precioEntrada, setPrecioEntrada] = useState('');
  const [registrarGasto, setRegistrarGasto] = useState(false);
  const [nuevoStockAjuste, setNuevoStockAjuste] = useState('0');

  // Flujo de orden de trabajo
  const [orden, setOrden] = useState(ordenInicialParam);
  const [avisoOrden, setAvisoOrden] = useState('');
  const [ordenesCargadas, setOrdenesCargadas] = useState(false);
  const [accionOrden, setAccionOrden] = useState<AccionOrden>('consumo');
  const [reservasOrden, setReservasOrden] = useState<Reserva[]>([]);

  // Flujo de venta directa con código de barras
  const [carrito, setCarrito] = useState<CarritoItem[]>([]);
  const [metodoPagoVenta, setMetodoPagoVenta] = useState<MetodoPagoVenta>('EFECTIVO');
  const [referenciaPagoVenta, setReferenciaPagoVenta] = useState('');
  const [clienteTipo, setClienteTipo] = useState<TipoClienteVenta>('consumidor_final');
  const [clienteNombre, setClienteNombre] = useState('Consumidor final');
  const [clienteCedula, setClienteCedula] = useState('');
  const [clienteCorreo, setClienteCorreo] = useState('');
  const [clienteTelefono, setClienteTelefono] = useState('');
  const [clienteUsuarioId, setClienteUsuarioId] = useState<number | null>(null);
  const [busquedaCliente, setBusquedaCliente] = useState('');
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);

  // Asociar código desconocido a un producto existente (separado de confirmar entrada)
  const [unknownCode, setUnknownCode] = useState('');
  const [mostrarAsociar, setMostrarAsociar] = useState(false);
  const [productosCatalogo, setProductosCatalogo] = useState<Producto[]>([]);
  const [productoAAsociar, setProductoAAsociar] = useState('');
  const [asociando, setAsociando] = useState(false);

  // Estado de red, confirmación y resultado visible
  const [busy, setBusy] = useState(false);
  const [exportandoCsv, setExportandoCsv] = useState(false);
  const [reenviandoCorreo, setReenviandoCorreo] = useState(false);
  const [error, setError] = useState('');
  const [resultado, setResultado] = useState<ResultadoGuardado | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);

  // Historial de movimientos paginado
  const [movimientos, setMovimientos] = useState<Movimiento[]>([]);
  const [totalMovs, setTotalMovs] = useState(0);
  const [offset, setOffset] = useState(0);
  const [movPageSize, setMovPageSize] = useState(DEFAULT_MOV_PAGE_SIZE);
  const [filtroTipo, setFiltroTipo] = useState('');
  const [filtroCodigo, setFiltroCodigo] = useState('');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [ordenes, setOrdenes] = useState<RegistroDetalle[]>([]);
  const [comprobanteModalMov, setComprobanteModalMov] = useState<Movimiento | null>(null);

  const requestLock = useRef(false);
  const searchSeqRef = useRef(0);
  const lastReadRef = useRef<{ code: string; ts: number }>({ code: '', ts: 0 });
  const opKey = useRef(crypto.randomUUID());
  const codeInput = useRef<HTMLInputElement>(null);

  const ordenSeleccionada = useMemo(
    () => ordenes.find(r => String(r.id_registro) === String(orden)) ?? null,
    [ordenes, orden],
  );

  const ordenesAbiertas = useMemo(
    () => ordenes.filter(r => r.estado !== 3),
    [ordenes],
  );

  const reservasDelProducto = useMemo(
    () =>
      producto
        ? reservasOrden.filter(r => r.id_producto === producto.id_producto && r.estado === 'RESERVADO')
        : [],
    [reservasOrden, producto],
  );

  const canDesktopAutoFocus = () =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  useEffect(() => {
    if (canDesktopAutoFocus() && !busy && !cameraOpen && (!producto || tipo === 'venta')) {
      codeInput.current?.focus();
    }
  }, [busy, producto, cameraOpen, tipo]);

  const loadSeq = useRef(0);
  const load = useCallback(async (pageOffset = offset) => {
    const seq = ++loadSeq.current;
    try {
      const [regs, movs] = await Promise.all([
        registrosApi.list(),
        (puedeEntrada || puedeSalida)
          ? kardexApi.movimientosPaginado({
              limit: movPageSize,
              offset: pageOffset,
              tipo_movimiento: filtroTipo || undefined,
              codigo: filtroCodigo.trim() || undefined,
              fecha_inicio: fechaInicio || undefined,
              fecha_fin: fechaFin || undefined,
            })
          : Promise.resolve({ data: { items: [], total: 0, offset: 0, limit: movPageSize } }),
      ]);
      if (seq !== loadSeq.current) return;
      setOrdenes(regs.data);
      setOrdenesCargadas(true);
      setMovimientos(movs.data.items ?? []);
      setTotalMovs(movs.data.total ?? 0);
    } catch (e) {
      if (seq !== loadSeq.current) return;
      setError(getErrorMsg(e));
    }
  }, [puedeEntrada, puedeSalida, offset, movPageSize, filtroTipo, filtroCodigo, fechaInicio, fechaFin]);

  useEffect(() => {
    const delay = filtroCodigo.trim() ? 220 : 0;
    const tid = window.setTimeout(() => { void load(offset); }, delay);
    return () => window.clearTimeout(tid);
  }, [load, offset, filtroCodigo]);

  const cargarReservasOrden = useCallback(async (idOrden: string) => {
    const num = Number(idOrden);
    if (!Number.isInteger(num) || num <= 0) {
      setReservasOrden([]);
      return;
    }
    try {
      const res = await tallerApi.reservasOrden(num);
      setReservasOrden(res.data ?? []);
    } catch {
      setReservasOrden([]);
    }
  }, []);

  useEffect(() => {
    if (!ordenesCargadas || !orden) return;
    const estaAbierta = ordenesAbiertas.some(r => String(r.id_registro) === String(orden));
    if (!estaAbierta) {
      const encontrada = ordenes.find(r => String(r.id_registro) === String(orden));
      setAvisoOrden(
        encontrada
          ? `La orden #${orden} (Placa ${encontrada.placa}) ya está entregada y no acepta movimientos. Selecciona una orden abierta.`
          : `La orden #${orden} no existe o no está abierta. Selecciona una orden abierta.`,
      );
      setOrden('');
      setBloqueoOrden(false);
      setReservasOrden([]);
    }
  }, [ordenesCargadas, ordenes, ordenesAbiertas, orden]);

  useEffect(() => {
    if ((tipo === 'salida' || tipo === 'devolucion') && orden) {
      void cargarReservasOrden(orden);
    } else {
      setReservasOrden([]);
    }
  }, [tipo, orden, cargarReservasOrden]);

  useEffect(() => {
    if (tipo === 'venta' && isAdmin && usuarios.length === 0) {
      usuariosApi.list().then(r => setUsuarios(r.data as Usuario[])).catch(() => {});
    }
  }, [tipo, isAdmin, usuarios.length]);

  useEffect(() => {
    if (mostrarAsociar && productosCatalogo.length === 0) {
      productosApi.list().then(r => setProductosCatalogo(r.data as Producto[])).catch(() => {});
    }
  }, [mostrarAsociar, productosCatalogo.length]);

  const agregarAlCarrito = useCallback((prod: Producto) => {
    const disp = getDisponible(prod);
    if (prod.activo === false) {
      setError(`"${prod.nombre}" está desactivado y no puede venderse.`);
      return;
    }
    if (disp <= 0) {
      setError(`No hay unidades disponibles de "${prod.nombre}" para vender (en bodega: ${prod.stock}, apartadas: ${prod.stock_reservado ?? 0}).`);
      return;
    }
    setCarrito(prev => {
      const idx = prev.findIndex(x => x.producto.id_producto === prod.id_producto);
      if (idx >= 0) {
        const nextQty = prev[idx].cantidad + 1;
        if (nextQty > disp) {
          setError(`No hay suficientes unidades disponibles de "${prod.nombre}". Puedes vender máximo ${disp}.`);
          return prev;
        }
        return prev.map((x, i) => (i === idx ? { ...x, producto: prod, cantidad: nextQty } : x));
      }
      return [...prev, { producto: prod, cantidad: 1 }];
    });
    opKey.current = crypto.randomUUID();
    setCodigo('');
    setProducto(null);
    toast.success(`Agregado a la venta: ${prod.nombre}`);
  }, [toast]);

  const buscar = async (scannedCode = codigo) => {
    if (requestLock.current) return;
    const validacion = validarFormatoCodigoBarras(scannedCode);
    if (!validacion.valido) {
      setError(validacion.error || 'Escribe o escanea un código de barras válido antes de buscar.');
      return;
    }
    const code = validacion.normalizado;
    if (validacion.advertencia) toast.warning(validacion.advertencia);
    const seq = ++searchSeqRef.current;
    requestLock.current = true;
    setBusy(true);
    setError('');
    setUnknownCode('');
    setMostrarAsociar(false);
    setProducto(null);
    setProductoDesactivado(false);
    try {
      const result = (await kardexApi.buscar(code)).data;
      if (seq !== searchSeqRef.current) return;
      if (!result.encontrado || !result.producto) {
        if (result.codigo_generico_bloqueado) {
          setError(result.mensaje || 'Ese código es genérico de proveedor y no identifica un producto único.');
          return;
        }
        setUnknownCode(code);
        setError(result.mensaje || `No existe ningún producto con el código "${code}".`);
        return;
      }
      const prod = result.producto;
      const inactivo = Boolean(result.desactivado || prod.activo === false);
      setProducto(prod);
      setProductoDesactivado(inactivo);
      setNuevoStockAjuste(String(prod.stock));
      setCostoEntrada(String(prod.costo ?? 0));
      setPrecioEntrada(String(prod.pvp ?? 0));
      opKey.current = crypto.randomUUID();
      if (inactivo) {
        setError(`El producto "${prod.nombre}" está desactivado. Reactívalo en Inventario antes de mover existencias.`);
        return;
      }
      if (tipo === 'venta') {
        agregarAlCarrito(prod);
      }
    } catch (e) {
      if (seq !== searchSeqRef.current) return;
      setError(getErrorMsg(e));
    } finally {
      if (seq === searchSeqRef.current) {
        requestLock.current = false;
        setBusy(false);
      }
    }
  };

  const resetVentaEstado = useCallback(() => {
    setCarrito([]);
    setCodigo('');
    setProducto(null);
    setProductoDesactivado(false);
    setMetodoPagoVenta('EFECTIVO');
    setReferenciaPagoVenta('');
    setClienteTipo('consumidor_final');
    setClienteNombre('Consumidor final');
    setClienteCedula('');
    setClienteCorreo('');
    setClienteTelefono('');
    setClienteUsuarioId(null);
    setBusquedaCliente('');
    opKey.current = crypto.randomUUID();
  }, []);

  const cambiarTipo = (next: ModoEscaneo) => {
    if (requestLock.current) return;
    if (bloqueoOrden && next !== 'salida' && next !== 'devolucion') {
      toast.warning('Estás trabajando en una orden específica. Pulsa "Salir del modo orden" para cambiar a otra operación.');
      return;
    }
    setCameraOpen(false);
    searchSeqRef.current += 1;
    setTipo(next);
    resetVentaEstado();
    setCantidad(1);
    setMotivo('');
    setReferenciaFactura('');
    setComprobanteFacturaUrl('');
    setFacturaError(null);
    setFacturaUploading(false);
    setProveedorEntrada('');
    setRegistrarGasto(false);
    setUnknownCode('');
    setMostrarAsociar(false);
    setError('');
  };

  const asociarCodigoExistente = async () => {
    const pid = Number(productoAAsociar);
    if (!pid || !unknownCode.trim()) {
      setError('Selecciona el producto al que deseas asignar este código.');
      return;
    }
    setAsociando(true);
    setError('');
    try {
      await productosApi.update(pid, { codigo_barras: unknownCode.trim() });
      toast.success(`Código "${unknownCode.trim()}" asociado correctamente. Ahora puedes usarlo en tus movimientos.`);
      setMostrarAsociar(false);
      setProductoAAsociar('');
      const buscado = unknownCode.trim();
      setUnknownCode('');
      await buscar(buscado);
    } catch (err) {
      setError(getErrorMsg(err));
    } finally {
      setAsociando(false);
    }
  };

  const confirmarMovimientoSimple = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!producto || requestLock.current) return;
    if (productoDesactivado) {
      setError('Este producto está desactivado y no puede moverse.');
      return;
    }
    if (tipo === 'salida' || tipo === 'devolucion') {
      const idOrdenNum = Number(orden);
      if (!Number.isInteger(idOrdenNum) || idOrdenNum <= 0) {
        setError(
          tipo === 'devolucion'
            ? 'Selecciona una orden de trabajo antes de registrar la devolución.'
            : accionOrden === 'reservar'
              ? 'Selecciona una orden de trabajo antes de apartar repuestos.'
              : 'Selecciona una orden de trabajo antes de registrar el consumo.',
        );
        return;
      }
    }
    const disp = getDisponible(producto);
    if (tipo === 'salida' && accionOrden === 'consumo' && cantidad > disp) {
      setError(`No hay suficientes unidades disponibles. Puedes usar ${disp}.`);
      return;
    }
    if (tipo === 'salida' && accionOrden === 'reservar' && cantidad > disp) {
      setError(`No hay suficientes unidades disponibles para apartar. Puedes apartar ${disp}.`);
      return;
    }
    let nuevoStockNum = 0;
    if (tipo === 'ajuste') {
      const stockTrim = nuevoStockAjuste.trim();
      nuevoStockNum = Number(stockTrim);
      const minStock = producto.stock_reservado ?? 0;
      if (
        stockTrim === '' ||
        !Number.isFinite(nuevoStockNum) ||
        !Number.isInteger(nuevoStockNum) ||
        nuevoStockNum < minStock ||
        nuevoStockNum > 1000000
      ) {
        setError(`Ingresa una cantidad entera válida entre ${minStock} y 1000000.`);
        return;
      }
    }
    if (tipo === 'entrada') {
      if (facturaUploading) {
        setError('Espera a que termine de subir la factura del proveedor.');
        return;
      }
      const errFactura = validarFacturaProveedorIngreso({
        requerido: tipoEntrada !== 'SALDO_INICIAL',
        numeroFactura: referenciaFactura,
        comprobanteUrl: comprobanteFacturaUrl,
      });
      if (errFactura) {
        setFacturaError(errFactura);
        setError(errFactura);
        return;
      }
    }

    requestLock.current = true;
    setBusy(true);
    setError('');
    try {
      if (tipo === 'ajuste') {
        const res = (await kardexApi.ajuste({
          id_producto: producto.id_producto,
          nuevo_stock: nuevoStockNum,
          motivo: motivo.trim(),
          id_operacion: opKey.current,
        })).data as { stock_anterior?: number; stock_nuevo?: number };
        setResultado({
          titulo: 'Corrección de conteo guardada',
          detalle: motivo.trim(),
          producto: producto.nombre,
          cantidad: `${res.stock_anterior ?? producto.stock} → ${res.stock_nuevo ?? nuevoStockNum} u.`,
          destino: 'Conteo físico en bodega',
          existencias: `En bodega ahora: ${res.stock_nuevo ?? nuevoStockNum} u.`,
        });
        toast.success(`Conteo corregido en ${producto.nombre}`);
      } else if (tipo === 'salida' && accionOrden === 'reservar') {
        const idOrdenNum = Number(orden);
        await tallerApi.reservarItem({
          id_registro: idOrdenNum,
          id_producto: producto.id_producto,
          cantidad,
          id_operacion: opKey.current,
        });
        setResultado({
          titulo: 'Repuesto apartado para la orden',
          detalle: 'El stock físico sigue en bodega, pero estas unidades quedan apartadas para la orden.',
          producto: producto.nombre,
          cantidad: `${cantidad} unidad(es) apartadas`,
          destino: ordenSeleccionada ? `Orden #${ordenSeleccionada.id_registro} · ${ordenSeleccionada.placa}` : `Orden #${idOrdenNum}`,
          existencias: `Disponibles ahora: ${Math.max(0, disp - cantidad)} u.`,
        });
        toast.success(`Apartadas ${cantidad} u. de ${producto.nombre} para orden #${idOrdenNum}`);
        await cargarReservasOrden(String(idOrdenNum));
      } else {
        const esEntrada = tipo === 'entrada' || tipo === 'devolucion';
        const origenMov =
          tipo === 'devolucion'
            ? 'DEVOLUCION_TALLER'
            : tipo === 'entrada'
              ? tipoEntrada
              : 'TALLER_ORDEN';
        const motivoFinal = motivo.trim() || (
          tipo === 'entrada'
            ? (tipoEntrada === 'SALDO_INICIAL' ? 'Existencia inicial en bodega' : 'Recepción de mercadería')
            : tipo === 'devolucion'
              ? 'Devolución de repuesto no utilizado'
              : 'Consumo de repuesto en orden'
        );
        const res = (await kardexApi.mover(esEntrada, {
          codigo_barras: (producto.codigo_barras || producto.codigo_personal || codigo).trim(),
          cantidad,
          id_registro: (tipo === 'salida' || tipo === 'devolucion') ? Number(orden) : undefined,
          origen: origenMov,
          motivo: motivoFinal,
          exigir_factura: tipo === 'entrada' ? tipoEntrada !== 'SALDO_INICIAL' : undefined,
          numero_factura_proveedor: tipo === 'entrada' && referenciaFactura.trim() ? referenciaFactura.trim() : undefined,
          comprobante_url: tipo === 'entrada' && comprobanteFacturaUrl.trim() ? comprobanteFacturaUrl.trim() : undefined,
          proveedor: tipo === 'entrada' && proveedorEntrada.trim() ? proveedorEntrada.trim() : undefined,
          costo_unitario: tipo === 'entrada' && costoEntrada !== '' ? Number(costoEntrada) : undefined,
          precio_venta: tipo === 'entrada' && precioEntrada !== '' ? Number(precioEntrada) : undefined,
          registrar_gasto: tipo === 'entrada' && tipoEntrada === 'COMPRA_PROVEEDOR' ? registrarGasto : false,
          id_operacion: opKey.current,
        })).data as { stock_anterior?: number; stock_nuevo?: number };

        const destinoTxt =
          tipo === 'entrada'
            ? (ORIGEN_LABEL[tipoEntrada] || 'Bodega')
            : ordenSeleccionada
              ? `Orden #${ordenSeleccionada.id_registro} · ${ordenSeleccionada.placa} (${ordenSeleccionada.nombre_cliente})`
              : `Orden #${orden}`;

        setResultado({
          titulo:
            tipo === 'entrada'
              ? 'Entrada guardada correctamente'
              : tipo === 'devolucion'
                ? 'Devolución guardada correctamente'
                : 'Consumo registrado en la orden',
          detalle: motivoFinal,
          producto: producto.nombre,
          cantidad: `${tipo === 'salida' ? '−' : '+'}${cantidad} ${producto.unidad_medida || 'unidad(es)'}`,
          destino: destinoTxt,
          existencias: `En bodega: ${res.stock_anterior ?? producto.stock} → ${res.stock_nuevo ?? producto.stock}`,
        });
        toast.success(`Movimiento guardado en ${producto.nombre}`);
      }

      // Limpiar solo cuando el servidor confirmó el guardado (si falla, los datos y opKey se conservan!)
      setProducto(null);
      setProductoDesactivado(false);
      setCodigo('');
      setCantidad(1);
      setMotivo('');
      setReferenciaFactura('');
      setComprobanteFacturaUrl('');
      setFacturaError(null);
      setRegistrarGasto(false);
      opKey.current = crypto.randomUUID();
      if (offset !== 0) setOffset(0);
      else await load(0);
      if (orden) await cargarReservasOrden(orden);
    } catch (err) {
      // Conservar formulario y misma clave opKey.current para reintentar seguro sin duplicar
      setError(getErrorMsg(err));
    } finally {
      requestLock.current = false;
      setBusy(false);
    }
  };

  const retirarReservaDesdeEscaneo = async (reserva: Reserva) => {
    if (requestLock.current) return;
    requestLock.current = true;
    setBusy(true);
    setError('');
    try {
      await tallerApi.retirar(reserva.id_reserva, opKey.current);
      setResultado({
        titulo: 'Reserva retirada para instalación',
        detalle: 'Se confirmó el retiro del repuesto ya apartado (sin doble descuento).',
        producto: reserva.producto_nombre || reserva.nombre_producto || producto?.nombre || `Producto #${reserva.id_producto}`,
        cantidad: `−${reserva.cantidad} unidad(es)`,
        destino: ordenSeleccionada ? `Orden #${ordenSeleccionada.id_registro} · ${ordenSeleccionada.placa}` : `Orden #${orden}`,
        existencias: 'Stock apartado liberado y consumo registrado en la orden.',
      });
      toast.success('Repuesto retirado para instalación');
      opKey.current = crypto.randomUUID();
      setProducto(null);
      setCodigo('');
      await Promise.all([
        offset !== 0 ? (setOffset(0), Promise.resolve()) : load(0),
        cargarReservasOrden(orden),
      ]);
    } catch (err) {
      setError(getErrorMsg(err));
    } finally {
      requestLock.current = false;
      setBusy(false);
    }
  };

  const liberarReservaDesdeEscaneo = async (reserva: Reserva) => {
    if (requestLock.current) return;
    requestLock.current = true;
    setBusy(true);
    setError('');
    try {
      await tallerApi.liberar(reserva.id_reserva, 'Reserva liberada porque dejó de necesitarse');
      setResultado({
        titulo: 'Reserva liberada',
        detalle: 'Las unidades volvieron a estar disponibles para otras órdenes o ventas.',
        producto: reserva.producto_nombre || reserva.nombre_producto || producto?.nombre || `Producto #${reserva.id_producto}`,
        cantidad: `${reserva.cantidad} unidad(es) liberadas`,
        destino: ordenSeleccionada ? `Orden #${ordenSeleccionada.id_registro}` : `Orden #${orden}`,
      });
      toast.success('Reserva liberada');
      await Promise.all([
        offset !== 0 ? (setOffset(0), Promise.resolve()) : load(0),
        cargarReservasOrden(orden),
      ]);
      if (producto) {
        const refreshed = (await kardexApi.buscar(producto.codigo_barras || producto.codigo_personal)).data;
        if (refreshed.producto) setProducto(refreshed.producto);
      }
    } catch (err) {
      setError(getErrorMsg(err));
    } finally {
      requestLock.current = false;
      setBusy(false);
    }
  };

  const totalCarrito = useMemo(
    () => totalItemsVenta(carrito),
    [carrito],
  );

  const confirmarVentaPorCodigo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (requestLock.current) return;
    if (carrito.length === 0) {
      setError('Escanea o busca al menos un producto para vender.');
      return;
    }
    const errCarrito = validarItemsVenta(carrito);
    if (errCarrito) {
      setError(errCarrito);
      return;
    }
    if (clienteTipo === 'puntual' && !clienteNombre.trim()) {
      setError('Escribe el nombre del cliente o elige Consumidor final.');
      return;
    }
    if (clienteTipo === 'registrado' && !clienteUsuarioId) {
      setError('Selecciona un cliente registrado de la lista.');
      return;
    }

    requestLock.current = true;
    setBusy(true);
    setError('');
    try {
      const itemsApi = itemsVentaParaApi(carrito);
      const clienteObj = {
        tipo: clienteTipo,
        nombre: clienteTipo === 'consumidor_final' ? 'Consumidor final' : clienteNombre.trim(),
        cedula: clienteTipo === 'consumidor_final' ? '9999999999' : clienteCedula.trim(),
        telefono: clienteTelefono.trim(),
        correo: clienteCorreo.trim(),
        direccion: '',
      };

      const res = (await productosApi.ventaDirecta({
        items: itemsApi,
        idUsuario: clienteTipo === 'registrado' && clienteUsuarioId ? clienteUsuarioId : user?.id_usuario,
        cliente: clienteObj,
        metodo_pago: metodoPagoVenta,
        referencia_pago: referenciaPagoVenta.trim() || undefined,
        id_operacion: opKey.current,
      })).data as { id_factura?: number; idFactura?: number; total?: number; metodo_pago?: string | null };

      const facturaId = res.idFactura ?? res.id_factura ?? null;
      const totalFinal = res.total ?? totalCarrito;
      const metodoFinal = labelMetodoPago(res.metodo_pago ?? metodoPagoVenta);
      let correoOk: boolean | null = null;
      let correoEnCola = false;
      let compPayload: ResultadoGuardado['comprobantePayload'];

      if (clienteObj.correo) {
        compPayload = {
          correo: clienteObj.correo,
          nombreCliente: clienteObj.nombre,
          items: itemsApi,
          total: totalFinal,
          fecha: new Date().toLocaleDateString('es-EC', { day: '2-digit', month: 'long', year: 'numeric' }),
          idFactura: facturaId,
          referencia: facturaId ? `FAC-${String(facturaId).padStart(5, '0')}` : undefined,
          cliente: clienteObj,
        };
        try {
          const comp = (await productosApi.enviarComprobante(compPayload)).data as { sent?: boolean; queued?: boolean };
          correoEnCola = Boolean(comp.queued);
          correoOk = Boolean(comp.sent || comp.queued);
        } catch {
          correoOk = false;
        }
      }

      setResultado({
        titulo: `Venta guardada · Comprobante #FAC-${String(facturaId ?? 0).padStart(5, '0')}`,
        detalle:
          correoOk === false
            ? 'La venta quedó guardada y el stock se descontó, pero no se pudo enviar el correo. Puedes reintentar el envío abajo sin repetir la venta.'
            : correoOk === true
              ? `Venta guardada (${metodoFinal}) y comprobante ${correoEnCola ? 'programado para envío' : 'enviado'} a ${clienteObj.correo}.`
              : `Venta guardada (${metodoFinal}) y existencias actualizadas correctamente.`,
        producto: carrito.map(i => `${i.cantidad} × ${i.producto.nombre}`).join(', '),
        cantidad: `Total cobrado: ${fmtMoney(totalFinal)} · ${metodoFinal}`,
        destino: clienteObj.nombre,
        facturaId,
        correoComprobante: clienteObj.correo || undefined,
        correoEnviado: correoOk,
        comprobantePayload: compPayload,
      });

      toast.success(`Venta registrada por ${fmtMoney(totalFinal)}`);
      resetVentaEstado();
      if (offset !== 0) setOffset(0);
      else await load(0);
    } catch (err) {
      // Conserva carrito, cliente, forma de pago y opKey.current para reintentar seguro
      setError(getErrorMsg(err));
    } finally {
      requestLock.current = false;
      setBusy(false);
    }
  };

  const reenviarComprobante = async () => {
    if (!resultado?.comprobantePayload || reenviandoCorreo) return;
    setReenviandoCorreo(true);
    try {
      const comp = (await productosApi.enviarComprobante(resultado.comprobantePayload)).data as { sent?: boolean; queued?: boolean; mensaje?: string };
      const ok = Boolean(comp.sent || comp.queued);
      setResultado(prev => prev ? {
        ...prev,
        correoEnviado: ok,
        detalle: ok
          ? (comp.queued ? `Comprobante programado para envío a ${prev.correoComprobante}.` : `Comprobante reenviado a ${prev.correoComprobante}.`)
          : (comp.mensaje || 'El envío de correo volvió a fallar. La venta sigue guardada y puedes imprimir el comprobante.'),
      } : prev);
      if (ok) toast.success(comp.queued ? 'Comprobante programado para envío' : 'Comprobante enviado');
      else toast.warning('No se pudo enviar el correo; la venta sigue guardada.');
    } catch (err) {
      toast.error(getErrorMsg(err));
    } finally {
      setReenviandoCorreo(false);
    }
  };

  const exportarCsv = async () => {
    if (exportandoCsv) return;
    setExportandoCsv(true);
    try {
      const url = kardexApi.exportarCsvUrl({
        tipo_movimiento: filtroTipo || undefined,
        codigo: filtroCodigo.trim() || undefined,
        fecha_inicio: fechaInicio || undefined,
        fecha_fin: fechaFin || undefined,
      });
      const token = localStorage.getItem('gm_token');
      const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (res.status === 401) {
        localStorage.removeItem('gm_token');
        localStorage.removeItem('gm_user');
        window.dispatchEvent(new Event('gm:unauthorized'));
        return;
      }
      if (!res.ok) throw new Error('No se pudo descargar el historial');
      const blob = await res.blob();
      const dl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dl;
      a.download = `movimientos_inventario_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(dl);
    } catch (err) {
      toast.error(getErrorMsg(err));
    } finally {
      setExportandoCsv(false);
    }
  };

  const clientesFiltrados = useMemo(() => {
    return usuarios
      .filter(u => matchesSearch(busquedaCliente, [
        u.nombre_completo,
        u.correo,
        u.nombre_usuario,
        u.cedula,
        u.telefono,
      ]))
      .slice(0, 12);
  }, [usuarios, busquedaCliente]);

  const descripcionOperacion: Record<typeof tipo, string> = {
    entrada: 'Suma compras o mercadería nueva a la bodega.',
    venta: 'Venta directa en mostrador sin crear orden de taller.',
    salida: 'Aparta, retira reserva o registra consumo en una orden.',
    devolucion: 'Regresa a bodega un repuesto que no se usó en una orden.',
    ajuste: 'Ajusta existencias tras conteo físico dejando motivo registrado.',
  };

  const compactCardClass = (active: boolean, accent: string) =>
    `group rounded-xl border px-3 py-2.5 text-left transition-all flex items-start gap-2.5 ${
      active
        ? `${accent} shadow-sm`
        : 'bg-white dark:bg-[#161B24] border-slate-200/90 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20'
    }`;

  return (
    <div className="space-y-6 pb-12 max-w-6xl mx-auto">
      {/* Cabecera despejada */}
      <div className="space-y-1">
        <button
          type="button"
          onClick={() => navigate(consumeNavBack(location.pathname, location.search, isCliente))}
          className="hidden md:inline-flex items-center gap-1.5 text-xs font-semibold text-[#C81E2B] hover:underline"
        >
          <ArrowLeft size={14} /> Volver a {prevTitle}
        </button>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Movimientos y ventas por código
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Elige la operación y escanea o escribe el código. Leer el código solo identifica el producto sin alterar existencias.
        </p>
      </div>

      {/* Banner visible si llegó desde una orden de trabajo */}
      {bloqueoOrden && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50/80 dark:bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3" role="status">
          <div className="space-y-0.5">
            <p className="text-sm font-bold flex items-center gap-2 text-amber-900 dark:text-amber-200">
              <Wrench size={16} className="text-amber-600 dark:text-amber-400" />
              Trabajando en la orden #{orden}
              {ordenSeleccionada ? ` · Placa ${ordenSeleccionada.placa} · ${ordenSeleccionada.nombre_cliente}` : ''}
            </p>
            <p className="text-xs text-amber-800/80 dark:text-amber-200/80">
              Esta pantalla abrió en modo uso/devolución para esta orden y bloquea entradas accidentales.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link to={`/ordenes/${orden}`} className="text-xs font-bold text-amber-900 dark:text-amber-200 underline">
              Ir a orden #{orden}
            </Link>
            <Button type="button" variant="secondary" size="sm" onClick={() => setBloqueoOrden(false)}>
              Cambiar operación
            </Button>
          </div>
        </div>
      )}

      {/* Cards compactas de operación (una sola fila en escritorio) */}
      <nav
        aria-label="Operaciones de inventario"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5"
      >
        {puedeEntrada && !bloqueoOrden && (
          <button
            type="button"
            disabled={busy || cameraOpen}
            aria-pressed={tipo === 'entrada'}
            onClick={() => cambiarTipo('entrada')}
            className={compactCardClass(
              tipo === 'entrada',
              'border-emerald-500 bg-emerald-50/80 dark:bg-emerald-500/15 ring-1 ring-emerald-500/30',
            )}
          >
            <span className="w-7 h-7 rounded-lg bg-emerald-100/80 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
              <PackagePlus size={15} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <strong className="block text-xs font-bold text-slate-900 dark:text-white leading-snug">
                Recibir productos
              </strong>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                Entradas a bodega
              </span>
            </span>
          </button>
        )}
        {puedeVenta && !bloqueoOrden && (
          <button
            type="button"
            disabled={busy || cameraOpen}
            aria-pressed={tipo === 'venta'}
            onClick={() => cambiarTipo('venta')}
            className={compactCardClass(
              tipo === 'venta',
              'border-[#C81E2B] bg-red-50/80 dark:bg-red-500/15 ring-1 ring-[#C81E2B]/30',
            )}
          >
            <span className="w-7 h-7 rounded-lg bg-red-100/80 dark:bg-red-500/20 text-[#C81E2B] dark:text-red-300 flex items-center justify-center shrink-0 mt-0.5">
              <ShoppingCart size={15} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <strong className="block text-xs font-bold text-slate-900 dark:text-white leading-snug">
                Vender productos
              </strong>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                Venta mostrador
              </span>
            </span>
          </button>
        )}
        {puedeSalida && (
          <button
            type="button"
            disabled={busy || cameraOpen}
            aria-pressed={tipo === 'salida'}
            onClick={() => cambiarTipo('salida')}
            className={compactCardClass(
              tipo === 'salida',
              'border-amber-500 bg-amber-50/80 dark:bg-amber-500/15 ring-1 ring-amber-500/30',
            )}
          >
            <span className="w-7 h-7 rounded-lg bg-amber-100/80 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
              <Wrench size={15} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <strong className="block text-xs font-bold text-slate-900 dark:text-white leading-snug">
                Usar en una orden
              </strong>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                Apartar o consumir
              </span>
            </span>
          </button>
        )}
        {isAdmin && (
          <button
            type="button"
            disabled={busy || cameraOpen}
            aria-pressed={tipo === 'devolucion'}
            onClick={() => cambiarTipo('devolucion')}
            className={compactCardClass(
              tipo === 'devolucion',
              'border-sky-500 bg-sky-50/80 dark:bg-sky-500/15 ring-1 ring-sky-500/30',
            )}
          >
            <span className="w-7 h-7 rounded-lg bg-sky-100/80 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0 mt-0.5">
              <RotateCcw size={15} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <strong className="block text-xs font-bold text-slate-900 dark:text-white leading-snug">
                Devolver productos
              </strong>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                Retorno de orden
              </span>
            </span>
          </button>
        )}
        {isAdmin && !bloqueoOrden && (
          <button
            type="button"
            disabled={busy || cameraOpen}
            aria-pressed={tipo === 'ajuste'}
            onClick={() => cambiarTipo('ajuste')}
            className={compactCardClass(
              tipo === 'ajuste',
              'border-violet-500 bg-violet-50/80 dark:bg-violet-500/15 ring-1 ring-violet-500/30',
            )}
          >
            <span className="w-7 h-7 rounded-lg bg-violet-100/80 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0 mt-0.5">
              <SlidersHorizontal size={15} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <strong className="block text-xs font-bold text-slate-900 dark:text-white leading-snug">
                Corregir conteo físico
              </strong>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                Ajuste con motivo
              </span>
            </span>
          </button>
        )}
      </nav>

      {/* Panel de escaneo */}
      <section className="bg-white dark:bg-[#161B24] border border-slate-200/90 dark:border-white/10 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="p-5 sm:p-6 space-y-5">
          {/* Resultado visible después de guardar */}
          {resultado && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border border-emerald-200 dark:border-emerald-500/35 bg-emerald-50/70 dark:bg-emerald-500/10 p-4 space-y-1.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="text-sm font-bold flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 size={18} /> {resultado.titulo}
                </h2>
                <button
                  type="button"
                  className="min-h-[44px] inline-flex items-center px-2.5 text-xs font-medium text-emerald-700/80 dark:text-emerald-300/80 hover:underline"
                  onClick={() => setResultado(null)}
                >
                  Ocultar
                </button>
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-700 dark:text-slate-200">
                {resultado.producto && <span><strong>Producto:</strong> {resultado.producto}</span>}
                {resultado.cantidad && <span><strong>Cantidad / total:</strong> {resultado.cantidad}</span>}
                {resultado.destino && <span><strong>Destino:</strong> {resultado.destino}</span>}
                {resultado.existencias && <span><strong>Existencias:</strong> {resultado.existencias}</span>}
              </div>
              {resultado.detalle && <p className="text-xs text-slate-600 dark:text-slate-300">{resultado.detalle}</p>}
              {(resultado.facturaId || (resultado.correoEnviado === false && resultado.comprobantePayload)) && (
                <div className="flex flex-wrap gap-2 pt-1.5">
                  {resultado.facturaId && (
                    <Link
                      to={`/invoice/f_${resultado.facturaId}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#C81E2B] text-white text-xs font-semibold hover:bg-[#A61722]"
                    >
                      Ver e imprimir comprobante
                    </Link>
                  )}
                  {resultado.correoEnviado === false && resultado.comprobantePayload && (
                    <Button type="button" variant="secondary" size="sm" loading={reenviandoCorreo} icon={<Mail size={14} />} onClick={reenviarComprobante}>
                      Reenviar comprobante
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}

          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {tipo === 'entrada' && 'Recibir productos en bodega'}
              {tipo === 'venta' && 'Vender productos por código de barras'}
              {tipo === 'salida' && 'Usar producto en una orden de trabajo'}
              {tipo === 'devolucion' && 'Devolver producto de una orden a bodega'}
              {tipo === 'ajuste' && 'Corregir conteo físico en bodega'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {descripcionOperacion[tipo]}
            </p>
          </div>

        {/* Selector de orden visible antes de escanear en salida/devolución */}
        {(tipo === 'salida' || tipo === 'devolucion') && (
          <div className="space-y-2">
            {avisoOrden && (
              <div role="alert" className="rounded-xl border border-amber-400/60 bg-amber-50/90 dark:bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-200 flex items-start justify-between gap-2">
                <span>{avisoOrden}</span>
                <button
                  type="button"
                  onClick={() => setAvisoOrden('')}
                  className="shrink-0 text-amber-700 dark:text-amber-300 hover:opacity-75"
                  aria-label="Cerrar aviso de orden"
                >
                  <X size={14} />
                </button>
              </div>
            )}
            <label htmlFor="select-orden-escaneo" className="block text-sm font-semibold">
              Orden de trabajo destino
            </label>
            <select
              id="select-orden-escaneo"
              required
              disabled={busy}
              className="gm-input-d block w-full"
              value={orden}
              onChange={e => {
                setOrden(e.target.value);
                setAvisoOrden('');
                setError('');
                opKey.current = crypto.randomUUID();
              }}
            >
              <option value="">Selecciona una orden abierta (placa y cliente)</option>
              {ordenesAbiertas.map(r => (
                <option key={r.id_registro} value={r.id_registro}>
                  Orden #{r.id_registro} · Placa {r.placa} · {r.nombre_cliente}
                </option>
              ))}
            </select>
          </div>
        )}

        <form className="flex flex-col sm:flex-row sm:flex-wrap gap-3 sm:items-end" onSubmit={e => { e.preventDefault(); void buscar(); }}>
          <Button
            type="button"
            variant="secondary"
            icon={<Camera size={16} />}
            disabled={busy || cameraOpen}
            className="order-first sm:order-last w-full sm:w-auto min-h-[44px]"
            onClick={() => { setError(''); setUnknownCode(''); setCameraOpen(true); }}
          >
            Escanear con cámara
          </Button>
          <div className="flex-1 min-w-0 w-full sm:w-auto sm:min-w-[220px]">
            <label htmlFor="input-codigo-barras" className="block text-sm font-semibold mb-1">
              Código de barras o código interno
            </label>
            <input
              id="input-codigo-barras"
              ref={codeInput}
              autoFocus={canDesktopAutoFocus()}
              disabled={busy || cameraOpen}
              autoComplete="off"
              spellCheck={false}
              placeholder="Escanea con lector USB o escribe el código y presiona Enter"
              className="gm-input-d block w-full min-h-[44px]"
              value={codigo}
              onKeyDown={e => {
                // Algunos lectores USB terminan con Tab en lugar de Enter: solo identifica el producto, nunca confirma movimiento.
                if (e.key === 'Tab' && !e.shiftKey && limpiarCodigoEscaneado(codigo)) {
                  e.preventDefault();
                  void buscar(codigo);
                }
              }}
              onPaste={e => {
                const pegado = limpiarCodigoEscaneado(e.clipboardData.getData('text'));
                if (pegado) {
                  e.preventDefault();
                  setCodigo(pegado);
                  setUnknownCode('');
                  setError('');
                  if (tipo !== 'venta') {
                    setProducto(null);
                    setProductoDesactivado(false);
                  }
                }
              }}
              onChange={e => {
                setCodigo(e.target.value);
                setUnknownCode('');
                setError('');
                if (tipo !== 'venta') {
                  setProducto(null);
                  setProductoDesactivado(false);
                }
              }}
            />
          </div>
          <Button type="submit" loading={busy} disabled={cameraOpen} icon={<Search size={16} />} className="w-full sm:w-auto min-h-[44px]">
            {tipo === 'venta' ? 'Buscar y agregar' : 'Buscar producto'}
          </Button>
        </form>

        {cameraOpen && (
          <BarcodeCamera
            onClose={() => setCameraOpen(false)}
            onRead={code => {
              const limpio = limpiarCodigoEscaneado(code);
              const ahora = Date.now();
              if (limpio && lastReadRef.current.code === limpio && ahora - lastReadRef.current.ts < 1200) {
                setCameraOpen(false);
                return;
              }
              lastReadRef.current = { code: limpio, ts: ahora };
              setCameraOpen(false);
              setCodigo(limpio);
              void buscar(limpio);
            }}
          />
        )}

        {error && (
          <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-600 dark:text-red-400 flex items-start gap-2">
            <AlertTriangle size={18} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Código desconocido: acciones separadas de confirmar una entrada, solo usuarios autorizados */}
        {unknownCode && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-3">
            <p className="text-sm font-semibold">
              El código <code className="font-mono px-1.5 py-0.5 rounded bg-black/10 dark:bg-white/10">{unknownCode}</code> no está registrado. No se creó ningún producto automáticamente.
            </p>
            {puedeEntrada ? (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <Link
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl bg-gm-red text-white text-sm font-bold hover:opacity-90"
                    to={`/inventario?codigo=${encodeURIComponent(unknownCode)}`}
                  >
                    <Plus size={15} /> Registrar producto nuevo con este código
                  </Link>
                  <Button
                    type="button"
                    variant="secondary"
                    icon={<Link2 size={15} />}
                    onClick={() => setMostrarAsociar(v => !v)}
                  >
                    Asociar código a un producto existente
                  </Button>
                </div>
                {mostrarAsociar && (
                  <div className="rounded-xl border p-3 space-y-2 bg-white/60 dark:bg-black/20">
                    <p className="text-xs opacity-80">
                      Este paso solo guarda el código en la ficha del producto elegido; no suma ni resta existencias.
                    </p>
                    <div className="flex flex-wrap gap-2 items-center">
                      <select
                        aria-label="Seleccionar producto existente"
                        className="gm-input-d flex-1 min-w-0 w-full sm:w-auto sm:min-w-[220px]"
                        value={productoAAsociar}
                        onChange={e => setProductoAAsociar(e.target.value)}
                      >
                        <option value="">Selecciona un producto...</option>
                        {productosCatalogo
                          .filter(p => p.activo !== false)
                          .map(p => (
                            <option key={p.id_producto} value={p.id_producto}>
                              {p.nombre} ({p.codigo_personal}){p.codigo_barras ? ` · Actual: ${p.codigo_barras}` : ' · Sin código de barras'}
                            </option>
                          ))}
                      </select>
                      <Button type="button" loading={asociando} onClick={asociarCodigoExistente}>
                        Guardar asociación
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs opacity-80">
                Pide al administrador o responsable de bodega que registre este producto en Inventario.
              </p>
            )}
          </div>
        )}

        {/* Tarjeta del producto identificado (Entrada / Orden / Devolución / Ajuste) */}
        {producto && tipo !== 'venta' && (
          <div className="rounded-2xl border p-5 space-y-4 bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-xl font-black">{producto.nombre}</h3>
                <p className="text-xs opacity-75 mt-0.5">
                  Presentación: <strong>{producto.unidad_medida || 'UNIDAD'}</strong> · Código de barras: <strong className="font-mono">{producto.codigo_barras || 'Sin registrar'}</strong> · Código interno: <strong className="font-mono">{producto.codigo_personal}</strong>
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setProducto(null);
                  setProductoDesactivado(false);
                  setCodigo('');
                  setReferenciaFactura('');
                  setComprobanteFacturaUrl('');
                  setFacturaError(null);
                  setError('');
                }}
              >
                Cambiar producto
              </Button>
            </div>

            {/* 3 cifras claras de existencias */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border p-3">
                <p className="text-xs opacity-70">En bodega</p>
                <p className="text-2xl font-black">{producto.stock}</p>
              </div>
              <div className="rounded-xl border p-3">
                <p className="text-xs opacity-70">Apartado para órdenes</p>
                <p className="text-2xl font-black text-amber-500">{producto.stock_reservado ?? 0}</p>
              </div>
              <div className="rounded-xl border p-3">
                <p className="text-xs opacity-70">Disponible para usar o vender</p>
                <p className="text-2xl font-black text-emerald-500">{getDisponible(producto)}</p>
              </div>
            </div>

            {productoDesactivado ? (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm space-y-2">
                <p className="font-bold">Producto desactivado</p>
                <p>No se pueden registrar entradas, salidas ni ventas mientras esté desactivado.</p>
                {puedeEntrada && (
                  <Link to="/inventario" className="inline-block underline font-semibold text-gm-red">
                    Ir a Inventario para reactivarlo
                  </Link>
                )}
              </div>
            ) : (
              <>
                {/* Si estamos en "Usar en una orden" y existen reservas activas de este producto */}
                {tipo === 'salida' && reservasDelProducto.length > 0 && (
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-2">
                    <p className="text-sm font-bold flex items-center gap-2">
                      <BookmarkCheck size={16} className="text-emerald-500" />
                      Este producto ya tiene unidades apartadas en la orden #{orden}
                    </p>
                    <p className="text-xs opacity-80">
                      Usa "Retirar reserva para instalar" para descontar estas unidades una sola vez, o libérala si ya no se necesita.
                    </p>
                    {reservasDelProducto.map(res => (
                      <div key={res.id_reserva} className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-500/20">
                        <span className="text-sm font-semibold">
                          Reserva #{res.id_reserva}: {res.cantidad} unidad(es) apartada(s)
                        </span>
                        <div className="flex flex-wrap gap-2">
                          <Button type="button" loading={busy} onClick={() => retirarReservaDesdeEscaneo(res)}>
                            Retirar reserva ({res.cantidad} u.) para instalar
                          </Button>
                          {isAdmin && (
                            <Button type="button" variant="secondary" disabled={busy} onClick={() => liberarReservaDesdeEscaneo(res)}>
                              Liberar reserva
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <form className="space-y-4" onSubmit={confirmarMovimientoSimple}>
                  <fieldset disabled={busy} className="space-y-4">
                    {/* Tipo de acción clara dentro de "Usar en una orden" */}
                    {tipo === 'salida' && (
                      <div className="space-y-2">
                        <p className="text-sm font-semibold">¿Qué acción deseas hacer en esta orden?</p>
                        <div className="grid sm:grid-cols-2 gap-2">
                          <button
                            type="button"
                            aria-pressed={accionOrden === 'consumo'}
                            onClick={() => { setAccionOrden('consumo'); opKey.current = crypto.randomUUID(); }}
                            className={`rounded-xl border p-3 text-left text-sm ${
                              accionOrden === 'consumo' ? 'border-orange-500 bg-orange-500/15 font-bold' : 'gm-card-d'
                            }`}
                          >
                            <span className="block">Registrar consumo inmediato</span>
                            <span className="text-xs font-normal opacity-75">Descuenta el repuesto de bodega y lo carga a la orden.</span>
                          </button>
                          <button
                            type="button"
                            aria-pressed={accionOrden === 'reservar'}
                            onClick={() => { setAccionOrden('reservar'); opKey.current = crypto.randomUUID(); }}
                            className={`rounded-xl border p-3 text-left text-sm ${
                              accionOrden === 'reservar' ? 'border-amber-500 bg-amber-500/15 font-bold' : 'gm-card-d'
                            }`}
                          >
                            <span className="block">Apartar (reservar) para la orden</span>
                            <span className="text-xs font-normal opacity-75">Separa las unidades sin descontarlas todavía hasta instalar.</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Tipo de entrada explícito para distinguir compra / inicial / devolución */}
                    {tipo === 'entrada' && (
                      <div className="space-y-1">
                        <label htmlFor="select-tipo-entrada" className="block text-sm font-semibold">
                          Tipo de entrada
                        </label>
                        <select
                          id="select-tipo-entrada"
                          className="gm-input-d block w-full"
                          value={tipoEntrada}
                          onChange={e => {
                            const val = e.target.value as TipoEntrada;
                            setTipoEntrada(val);
                            if (val !== 'COMPRA_PROVEEDOR') setRegistrarGasto(false);
                            opKey.current = crypto.randomUUID();
                          }}
                        >
                          <option value="COMPRA_PROVEEDOR">Compra a proveedor</option>
                          <option value="SALDO_INICIAL">Existencia inicial en bodega</option>
                          <option value="DEVOLUCION_PROVEEDOR">Reposición / devolución de proveedor</option>
                        </select>
                      </div>
                    )}

                    {/* Cantidad / Nuevo conteo */}
                    {tipo === 'ajuste' ? (
                      <div>
                        <label htmlFor="input-nuevo-stock" className="block text-sm font-semibold mb-1">
                          Cantidad real contada en bodega (mínimo {producto.stock_reservado ?? 0} por unidades apartadas)
                        </label>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            className="min-w-[44px] min-h-[44px] w-11 h-11 !px-0"
                            aria-label="Restar una unidad al conteo"
                            onClick={() => {
                              setNuevoStockAjuste(v => {
                                const min = producto.stock_reservado ?? 0;
                                const curr = v.trim() === '' ? min : Number(v);
                                return String(Math.max(min, (Number.isFinite(curr) ? curr : min) - 1));
                              });
                              opKey.current = crypto.randomUUID();
                            }}
                          >
                            <Minus size={16} />
                          </Button>
                          <input
                            id="input-nuevo-stock"
                            className="gm-input-d block w-28 sm:w-36 text-center font-bold min-h-[44px]"
                            type="number"
                            required
                            min={producto.stock_reservado ?? 0}
                            max={1000000}
                            step={1}
                            value={nuevoStockAjuste}
                            onChange={e => { setNuevoStockAjuste(e.target.value); opKey.current = crypto.randomUUID(); }}
                          />
                          <Button
                            type="button"
                            variant="secondary"
                            className="min-w-[44px] min-h-[44px] w-11 h-11 !px-0"
                            aria-label="Sumar una unidad al conteo"
                            onClick={() => {
                              setNuevoStockAjuste(v => {
                                const min = producto.stock_reservado ?? 0;
                                const curr = v.trim() === '' ? min : Number(v);
                                return String(Math.min(1000000, (Number.isFinite(curr) ? curr : min) + 1));
                              });
                              opKey.current = crypto.randomUUID();
                            }}
                          >
                            <Plus size={16} />
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label htmlFor="input-cantidad-mov" className="block text-sm font-semibold mb-1">
                          Cantidad ({producto.unidad_medida || 'UNIDAD'})
                        </label>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            className="min-w-[44px] min-h-[44px] w-11 h-11 !px-0"
                            aria-label="Restar una unidad"
                            onClick={() => {
                              setCantidad(c => Math.max(1, c - 1));
                              opKey.current = crypto.randomUUID();
                            }}
                          >
                            <Minus size={16} />
                          </Button>
                          <input
                            id="input-cantidad-mov"
                            className="gm-input-d text-center font-bold w-28 min-h-[44px]"
                            type="number"
                            required
                            min={1}
                            max={tipo === 'salida' ? Math.max(1, getDisponible(producto)) : 100000}
                            step={1}
                            value={cantidad}
                            onChange={e => { setCantidad(Math.max(1, Number(e.target.value) || 1)); opKey.current = crypto.randomUUID(); }}
                          />
                          <Button
                            type="button"
                            variant="secondary"
                            className="min-w-[44px] min-h-[44px] w-11 h-11 !px-0"
                            aria-label="Sumar una unidad"
                            onClick={() => {
                              setCantidad(c => c + 1);
                              opKey.current = crypto.randomUUID();
                            }}
                          >
                            <Plus size={16} />
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* Motivo obligatorio (excepto en reservar donde es opcional) */}
                    {!(tipo === 'salida' && accionOrden === 'reservar') && (
                      <div>
                        <label htmlFor="input-motivo-mov" className="block text-sm font-semibold mb-1">
                          Motivo (obligatorio)
                        </label>
                        <input
                          id="input-motivo-mov"
                          className="gm-input-d block w-full min-h-[44px]"
                          required
                          minLength={3}
                          maxLength={500}
                          placeholder={
                            tipo === 'entrada'
                              ? 'Ej. Compra factura proveedor #001-234'
                              : tipo === 'devolucion'
                                ? 'Ej. Repuesto no utilizado en la reparación'
                                : tipo === 'ajuste'
                                  ? 'Ej. Conteo físico mensual de bodega'
                                  : 'Ej. Instalación en mantenimiento de frenos'
                          }
                          value={motivo}
                          onChange={e => { setMotivo(e.target.value); opKey.current = crypto.randomUUID(); }}
                        />
                      </div>
                    )}

                    {/* Factura del proveedor directamente visible en entradas */}
                    {tipo === 'entrada' && (
                      <FacturaProveedorInput
                        numeroFactura={referenciaFactura}
                        onNumeroFacturaChange={(value) => {
                          setReferenciaFactura(value);
                          setFacturaError(null);
                          setError('');
                          opKey.current = crypto.randomUUID();
                        }}
                        comprobanteUrl={comprobanteFacturaUrl}
                        onComprobanteUrlChange={(url) => {
                          setComprobanteFacturaUrl(url);
                          setFacturaError(null);
                          setError('');
                          opKey.current = crypto.randomUUID();
                        }}
                        requerido={tipoEntrada !== 'SALDO_INICIAL'}
                        disabled={busy}
                        onUploadingChange={setFacturaUploading}
                        error={facturaError}
                      />
                    )}

                    {/* Opciones secundarias plegables para entradas (Formularios breves) */}
                    {tipo === 'entrada' && (
                      <details className="rounded-xl border p-3 text-sm">
                        <summary className="cursor-pointer font-semibold min-h-[44px] flex items-center">
                          Opciones adicionales (proveedor, actualizar precio o registrar gasto)
                        </summary>
                        <div className="grid sm:grid-cols-3 gap-3 mt-3">
                          <label className="block text-xs font-semibold">
                            Proveedor
                            <input
                              className="gm-input-d block w-full mt-1"
                              placeholder="Nombre del proveedor"
                              value={proveedorEntrada}
                              onChange={e => { setProveedorEntrada(e.target.value); opKey.current = crypto.randomUUID(); }}
                            />
                          </label>
                          <label className="block text-xs font-semibold">
                            Costo unitario ($)
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              className="gm-input-d block w-full mt-1"
                              value={costoEntrada}
                              onChange={e => { setCostoEntrada(e.target.value); opKey.current = crypto.randomUUID(); }}
                            />
                          </label>
                          <label className="block text-xs font-semibold">
                            Precio de venta ($)
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              className="gm-input-d block w-full mt-1"
                              value={precioEntrada}
                              onChange={e => { setPrecioEntrada(e.target.value); opKey.current = crypto.randomUUID(); }}
                            />
                          </label>
                        </div>
                        {isAdmin && tipoEntrada === 'COMPRA_PROVEEDOR' && (
                          <label className="flex items-center gap-2 text-xs mt-3 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={registrarGasto}
                              onChange={e => { setRegistrarGasto(e.target.checked); opKey.current = crypto.randomUUID(); }}
                            />
                            Registrar esta compra pagada también como gasto en Finanzas
                          </label>
                        )}
                      </details>
                    )}

                    {/* Vista previa clara de lo que ocurrirá al confirmar */}
                    <div className="rounded-xl border p-3 text-sm font-semibold bg-white/50 dark:bg-black/20">
                      {tipo === 'ajuste' && (
                        <>En bodega ahora: {producto.stock} → Quedarán: {nuevoStockAjuste.trim() === '' ? '—' : nuevoStockAjuste} unidad(es)</>
                      )}
                      {tipo === 'salida' && accionOrden === 'reservar' && (
                        <>En bodega sigue en {producto.stock} · Apartadas: {producto.stock_reservado ?? 0} → {(producto.stock_reservado ?? 0) + cantidad} · Disponibles: {getDisponible(producto)} → {Math.max(0, getDisponible(producto) - cantidad)}</>
                      )}
                      {tipo !== 'ajuste' && !(tipo === 'salida' && accionOrden === 'reservar') && (
                        <>En bodega ahora: {producto.stock} → Después de confirmar: {producto.stock + (tipo === 'salida' ? -cantidad : cantidad)}</>
                      )}
                    </div>

                    {(tipo === 'salida' || tipo === 'devolucion') && !orden && (
                      <p role="alert" className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                        Selecciona una orden de trabajo arriba para poder confirmar esta operación.
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="submit"
                        loading={busy}
                        disabled={
                          (tipo === 'entrada' && facturaUploading) ||
                          ((tipo === 'salida' || tipo === 'devolucion') && !orden)
                        }
                      >
                        {tipo === 'entrada' && `Confirmar entrada de ${cantidad} unidad${cantidad === 1 ? '' : 'es'}`}
                        {tipo === 'devolucion' && `Confirmar devolución de ${cantidad} unidad${cantidad === 1 ? '' : 'es'}`}
                        {tipo === 'ajuste' && (
                          nuevoStockAjuste.trim() === ''
                            ? 'Confirmar conteo físico'
                            : `Confirmar conteo de ${nuevoStockAjuste} unidad${Number(nuevoStockAjuste) === 1 ? '' : 'es'}`
                        )}
                        {tipo === 'salida' && accionOrden === 'reservar' && (
                          orden
                            ? `Apartar ${cantidad} unidad${cantidad === 1 ? '' : 'es'} para orden #${orden}`
                            : `Apartar ${cantidad} unidad${cantidad === 1 ? '' : 'es'} para orden`
                        )}
                        {tipo === 'salida' && accionOrden === 'consumo' && `Registrar consumo de ${cantidad} unidad${cantidad === 1 ? '' : 'es'} en orden`}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setProducto(null);
                          setCodigo('');
                          setMotivo('');
                          setReferenciaFactura('');
                          setComprobanteFacturaUrl('');
                          setFacturaError(null);
                          setError('');
                        }}
                      >
                        Cancelar
                      </Button>
                    </div>
                  </fieldset>
                </form>
              </>
            )}
          </div>
        )}

        {/* Carrito de Venta Directa por Código de Barras */}
        {tipo === 'venta' && (
          <form className="space-y-4 pt-2 border-t" onSubmit={confirmarVentaPorCodigo}>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">Productos en esta venta ({carrito.length})</h3>
                {carrito.length > 0 && (
                  <button
                    type="button"
                    className="min-h-[44px] inline-flex items-center px-2.5 text-xs font-semibold text-red-600 dark:text-red-400 underline"
                    onClick={() => { setCarrito([]); opKey.current = crypto.randomUUID(); }}
                  >
                    Vaciar venta
                  </button>
                )}
              </div>

              {carrito.length === 0 ? (
                <p className="text-sm opacity-65 py-4 text-center rounded-xl border border-dashed">
                  Escanea o escribe el código de un producto arriba para agregarlo a la venta.
                </p>
              ) : (
                <div className="space-y-2">
                  {carrito.map((item, idx) => {
                    const disp = getDisponible(item.producto);
                    return (
                      <div key={item.producto.id_producto} className="rounded-xl border border-slate-200 dark:border-white/10 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                        <div className="flex items-start justify-between gap-2 min-w-0 flex-1">
                          <div className="min-w-0 flex-1">
                            <p className="font-bold text-sm text-slate-900 dark:text-white break-words">{item.producto.nombre}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                              Precio: {fmtMoney(item.producto.pvp)} · Disponible: {disp} · Apartado: {item.producto.stock_reservado ?? 0}
                            </p>
                          </div>
                          <button
                            type="button"
                            className="icon-btn danger sm:hidden shrink-0 min-w-[44px] min-h-[44px]"
                            title="Quitar de la venta"
                            aria-label={`Quitar ${item.producto.nombre} de la venta`}
                            onClick={() => {
                              if (!window.confirm('¿Quitar este producto de la venta?')) return;
                              opKey.current = crypto.randomUUID();
                              setCarrito(prev => prev.filter((_, i) => i !== idx));
                            }}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                        <div className="flex items-center justify-between sm:justify-end gap-2">
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="secondary"
                              className="min-w-[44px] min-h-[44px] w-11 h-11 !px-0"
                              aria-label={`Restar ${item.producto.nombre}`}
                              onClick={() => {
                                opKey.current = crypto.randomUUID();
                                setCarrito(prev => prev.map((x, i) => (i === idx ? { ...x, cantidad: Math.max(1, x.cantidad - 1) } : x)));
                              }}
                            >
                              <Minus size={14} />
                            </Button>
                            <input
                              aria-label={`Cantidad de ${item.producto.nombre}`}
                              type="number"
                              min={1}
                              max={disp}
                              className="gm-input-d w-16 sm:w-20 text-center font-bold min-h-[44px]"
                              value={item.cantidad}
                              onChange={e => {
                                const val = Math.max(1, Number(e.target.value) || 1);
                                opKey.current = crypto.randomUUID();
                                setCarrito(prev => prev.map((x, i) => (i === idx ? { ...x, cantidad: val } : x)));
                              }}
                            />
                            <Button
                              type="button"
                              variant="secondary"
                              className="min-w-[44px] min-h-[44px] w-11 h-11 !px-0"
                              aria-label={`Sumar ${item.producto.nombre}`}
                              onClick={() => {
                                opKey.current = crypto.randomUUID();
                                setCarrito(prev => prev.map((x, i) => (i === idx ? { ...x, cantidad: Math.min(disp, x.cantidad + 1) } : x)));
                              }}
                            >
                              <Plus size={14} />
                            </Button>
                          </div>
                          <span className="font-bold text-sm min-w-[72px] text-right tabular-nums shrink-0">{fmtMoney(item.cantidad * item.producto.pvp)}</span>
                          <button
                            type="button"
                            className="icon-btn danger hidden sm:inline-flex shrink-0"
                            title="Quitar de la venta"
                            aria-label={`Quitar ${item.producto.nombre} de la venta`}
                            onClick={() => {
                              if (!window.confirm('¿Quitar este producto de la venta?')) return;
                              opKey.current = crypto.randomUUID();
                              setCarrito(prev => prev.filter((_, i) => i !== idx));
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Datos del cliente */}
            <div className="rounded-xl border p-4 space-y-3">
              <p className="text-sm font-bold">¿A quién se realiza la venta?</p>
              <div className="flex flex-wrap gap-2">
                {([
                  ['consumidor_final', 'Consumidor final'],
                  ['puntual', 'Cliente con datos'],
                  ['registrado', 'Cliente registrado'],
                ] as const).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={clienteTipo === val}
                    onClick={() => {
                      if (clienteTipo === val) return;
                      setClienteTipo(val);
                      setClienteCorreo('');
                      setClienteTelefono('');
                      setClienteCedula('');
                      setClienteUsuarioId(null);
                      setBusquedaCliente('');
                      if (val === 'consumidor_final') {
                        setClienteNombre('Consumidor final');
                      } else {
                        setClienteNombre('');
                      }
                      opKey.current = crypto.randomUUID();
                    }}
                    className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-sm font-semibold ${
                      clienteTipo === val ? 'border-gm-red bg-red-500/15 text-gm-red' : 'gm-card-d'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {clienteTipo === 'puntual' && (
                <div className="grid sm:grid-cols-2 gap-3">
                  <input className="gm-input-d" placeholder="Nombre del cliente *" value={clienteNombre} onChange={e => { setClienteNombre(prepararNombrePersona(e.target.value)); opKey.current = crypto.randomUUID(); }} required />
                  <input className="gm-input-d" inputMode="text" maxLength={20} placeholder="Cédula / RUC / pasaporte (opcional)" value={clienteCedula} onChange={e => { setClienteCedula(prepararDocumentoIdentidad(e.target.value)); opKey.current = crypto.randomUUID(); }} />
                  <input className="gm-input-d" type="tel" maxLength={13} placeholder="Celular (09...)" value={clienteTelefono} onChange={e => { setClienteTelefono(filtrarCelularEc(e.target.value)); opKey.current = crypto.randomUUID(); }} />
                </div>
              )}

              {clienteTipo === 'registrado' && (
                <div className="space-y-2">
                  <div className="search-d w-full">
                    <Search size={14} />
                    <input
                      className="gm-input-d w-full"
                      placeholder="Buscar cliente por nombre, cédula, teléfono o correo..."
                      value={busquedaCliente}
                      onChange={e => setBusquedaCliente(e.target.value)}
                    />
                    {busquedaCliente && (
                      <button type="button" onClick={() => setBusquedaCliente('')} aria-label="Limpiar búsqueda">
                        <X size={14} />
                      </button>
                    )}
                  </div>
                  <div className="max-h-36 overflow-y-auto rounded-xl border divide-y">
                    {clientesFiltrados.map(u => (
                      <button
                        key={u.id_usuario}
                        type="button"
                        onClick={() => {
                          setClienteUsuarioId(u.id_usuario);
                          setClienteNombre(u.nombre_completo);
                          setClienteCedula(u.cedula ?? '');
                          setClienteCorreo(u.correo ?? '');
                          setClienteTelefono(u.telefono ?? '');
                          opKey.current = crypto.randomUUID();
                        }}
                        className={`w-full min-h-[44px] text-left px-3 py-2 text-sm flex items-center justify-between ${
                          clienteUsuarioId === u.id_usuario ? 'bg-emerald-500/15 font-bold' : 'hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                      >
                        <span>{u.nombre_completo} · <span className="opacity-70">{u.correo}</span></span>
                        {clienteUsuarioId === u.id_usuario && <CheckCircle2 size={15} className="text-emerald-500" />}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="input-correo-comprobante" className="block text-xs font-semibold opacity-80 mb-1">
                  Correo para enviar comprobante (opcional)
                </label>
                <input
                  id="input-correo-comprobante"
                  type="email"
                  className="gm-input-d w-full"
                  placeholder="cliente@correo.com"
                  value={clienteCorreo}
                  onChange={e => setClienteCorreo(e.target.value)}
                />
              </div>
            </div>

            {/* Forma de pago explícita para conciliación financiera */}
            <div className="rounded-xl border p-4 space-y-3">
              <p className="text-sm font-bold">Forma de pago</p>
              <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-2">
                {METODOS_PAGO_VENTA.map(opt => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={metodoPagoVenta === opt.value}
                    onClick={() => {
                      setMetodoPagoVenta(opt.value);
                      if (opt.value === 'EFECTIVO') setReferenciaPagoVenta('');
                      opKey.current = crypto.randomUUID();
                    }}
                    className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-sm font-semibold ${
                      metodoPagoVenta === opt.value ? 'border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'gm-card-d'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {metodoPagoVenta !== 'EFECTIVO' && (
                <div>
                  <label htmlFor="input-ref-pago-venta" className="block text-xs font-semibold opacity-80 mb-1">
                    Referencia o comprobante de pago (opcional)
                  </label>
                  <input
                    id="input-ref-pago-venta"
                    className="gm-input-d w-full"
                    placeholder="Ej. Transferencia #45821"
                    value={referenciaPagoVenta}
                    onChange={e => { setReferenciaPagoVenta(e.target.value); opKey.current = crypto.randomUUID(); }}
                  />
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 bg-emerald-500/5">
              <div>
                <p className="text-xs opacity-70">Total a cobrar</p>
                <p className="text-2xl font-black text-emerald-500">{fmtMoney(totalCarrito)}</p>
              </div>
              <Button type="submit" loading={busy} disabled={carrito.length === 0}>
                Confirmar venta ({fmtMoney(totalCarrito)})
              </Button>
            </div>
          </form>
        )}
        </div>
      </section>

      {/* Historial de movimientos */}
      {(puedeEntrada || puedeSalida) && (
        <section className="space-y-4" aria-label="Ver movimientos recientes">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Ver movimientos ({totalMovs})</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Historial de entradas, salidas, ventas, devoluciones y correcciones.</p>
            </div>
            <Button variant="secondary" size="sm" loading={exportandoCsv} disabled={exportandoCsv} icon={<Download size={14} />} onClick={exportarCsv}>Descargar CSV</Button>
          </div>

          <div className="bg-white dark:bg-[#161B24] border border-slate-200/90 dark:border-white/10 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="p-3.5 border-b border-slate-200/80 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02] flex flex-wrap gap-3 items-end">
              <div className="flex flex-col gap-1 flex-1 min-w-0 w-full sm:w-auto sm:min-w-[220px] sm:max-w-md">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Buscar producto o código</span>
                <div className="search-d w-full">
                  <Search size={14} />
                  <input
                    className="gm-input-d w-full"
                    value={filtroCodigo}
                    onChange={e => { setFiltroCodigo(e.target.value); setOffset(0); }}
                    placeholder="Nombre, código o motivo..."
                  />
                  {filtroCodigo && (
                    <button
                      type="button"
                      onClick={() => { setFiltroCodigo(''); setOffset(0); }}
                      aria-label="Limpiar búsqueda de movimientos"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>
              <label className="flex flex-col gap-1 w-full sm:w-auto text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <span>Tipo</span>
                <select className="gm-select-d w-full sm:w-36" value={filtroTipo} onChange={e => { setFiltroTipo(e.target.value); setOffset(0); }}>
                  <option value="">Todos</option>
                  <option value="ENTRADA">Entradas</option>
                  <option value="SALIDA">Salidas</option>
                  <option value="AJUSTE">Correcciones</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 w-full sm:w-auto min-w-0 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <span>Desde</span>
                <input type="date" className="gm-input-d w-full sm:w-40" value={fechaInicio} onChange={e => { setFechaInicio(e.target.value); setOffset(0); }} />
              </label>
              <label className="flex flex-col gap-1 w-full sm:w-auto min-w-0 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <span>Hasta</span>
                <input type="date" className="gm-input-d w-full sm:w-40" value={fechaFin} onChange={e => { setFechaFin(e.target.value); setOffset(0); }} />
              </label>
              {(filtroCodigo || filtroTipo || fechaInicio || fechaFin) && (
                <button
                  type="button"
                  onClick={() => { setFiltroCodigo(''); setFiltroTipo(''); setFechaInicio(''); setFechaFin(''); setOffset(0); }}
                  className="min-h-[44px] px-3 text-xs font-semibold text-[#C81E2B] hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg transition-colors"
                >
                  Limpiar
                </button>
              )}
            </div>

            {/* Vista móvil en tarjetas */}
            <div className="space-y-3 p-3.5 md:hidden">
              {movimientos.length === 0 ? (
                <div className="text-center py-8 text-sm text-slate-500 dark:text-slate-400">
                  {filtroCodigo || filtroTipo || fechaInicio || fechaFin ? (
                    <div className="space-y-2">
                      <p>No se encontraron movimientos para este filtro.</p>
                      <button
                        type="button"
                        onClick={() => { setFiltroCodigo(''); setFiltroTipo(''); setFechaInicio(''); setFechaFin(''); setOffset(0); }}
                        className="text-xs font-semibold text-[#C81E2B] hover:underline"
                      >
                        Limpiar filtros
                      </button>
                    </div>
                  ) : (
                    'Sin movimientos registrados todavía.'
                  )}
                </div>
              ) : movimientos.map(m => {
                const tipoStyle =
                  m.tipo_movimiento === 'ENTRADA'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/25'
                    : m.tipo_movimiento === 'SALIDA'
                      ? 'bg-red-50 text-[#C81E2B] border-red-200/80 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/25'
                      : 'bg-violet-50 text-violet-700 border-violet-200/80 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/25';
                return (
                  <article key={m.id_movimiento} className="rounded-xl border border-slate-200/90 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02] p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-slate-900 dark:text-white leading-snug">{m.producto_nombre}</p>
                        {(m.codigo_personal || m.codigo_barras) && (
                          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                            {m.codigo_personal || m.codigo_barras}
                          </p>
                        )}
                      </div>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border shrink-0 ${tipoStyle}`}>
                        {TIPO_LABEL[m.tipo_movimiento] ?? m.tipo_movimiento}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/70 dark:border-white/10 text-xs">
                      <div className="min-w-0">
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">Cant.</span>
                        <strong className="text-slate-900 dark:text-white tabular-nums">{m.cantidad}</strong>
                      </div>
                      <div className="min-w-0">
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">Existencias</span>
                        <span className="text-slate-700 dark:text-slate-200 tabular-nums">{m.stock_anterior} → <strong>{m.stock_nuevo}</strong></span>
                      </div>
                      <div className="text-right min-w-0">
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">Fecha</span>
                        <span className="text-slate-600 dark:text-slate-300">{fmtDate(m.fecha)}</span>
                      </div>
                    </div>

                    <div className="text-xs text-slate-600 dark:text-slate-400 space-y-0.5 pt-1 border-t border-slate-200/60 dark:border-white/[0.06]">
                      <p className="truncate">
                        <strong className="text-slate-700 dark:text-slate-300">Concepto:</strong> {(m.origen && ORIGEN_LABEL[m.origen]) || m.origen || '—'}
                      </p>
                      <p className="truncate">
                        <strong className="text-slate-700 dark:text-slate-300">Resp.:</strong> {m.id_registro ? `Orden #${m.id_registro}` : 'Mostrador'} · {m.nombre_usuario ?? '—'}
                      </p>
                      {m.numero_factura_proveedor && (
                        <p className="truncate">
                          <strong className="text-slate-700 dark:text-slate-300">N.º factura:</strong>{' '}
                          <span className="font-mono">{m.numero_factura_proveedor}</span>
                        </p>
                      )}
                      {m.motivo && (
                        <p className="line-clamp-2">
                          <strong className="text-slate-700 dark:text-slate-300">Motivo:</strong> {m.motivo}
                        </p>
                      )}
                    </div>
                    {m.comprobante_url && (
                      <div className="pt-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          icon={<FileText size={14} />}
                          className="w-full min-h-[44px]"
                          onClick={() => setComprobanteModalMov(m)}
                        >
                          Ver factura
                        </Button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="gm-table-d">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Producto</th>
                    <th>Tipo</th>
                    <th>Concepto</th>
                    <th>Cant.</th>
                    <th>Existencias</th>
                    <th>Responsable</th>
                    <th>Factura</th>
                    <th>Motivo</th>
                  </tr>
                </thead>
                <tbody>
                  {movimientos.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-10 text-sm text-slate-500 dark:text-slate-400">
                        {filtroCodigo || filtroTipo || fechaInicio || fechaFin ? (
                          <div className="space-y-2">
                            <p>No se encontraron movimientos para este filtro.</p>
                            <button
                              type="button"
                              onClick={() => { setFiltroCodigo(''); setFiltroTipo(''); setFechaInicio(''); setFechaFin(''); setOffset(0); }}
                              className="text-xs font-semibold text-[#C81E2B] hover:underline"
                            >
                              Limpiar filtros
                            </button>
                          </div>
                        ) : (
                          'Sin movimientos registrados todavía.'
                        )}
                      </td>
                    </tr>
                  ) : movimientos.map(m => {
                    const tipoStyle =
                      m.tipo_movimiento === 'ENTRADA'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/25'
                        : m.tipo_movimiento === 'SALIDA'
                          ? 'bg-red-50 text-[#C81E2B] border-red-200/80 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/25'
                          : 'bg-violet-50 text-violet-700 border-violet-200/80 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/25';
                    return (
                      <tr key={m.id_movimiento}>
                        <td className="whitespace-nowrap text-xs text-slate-600 dark:text-slate-400">{fmtDate(m.fecha)}</td>
                        <td>
                          <p className="font-semibold text-slate-900 dark:text-white">{m.producto_nombre}</p>
                          {(m.codigo_personal || m.codigo_barras) && (
                            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {m.codigo_personal || m.codigo_barras}
                            </p>
                          )}
                        </td>
                        <td>
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${tipoStyle}`}>
                            {TIPO_LABEL[m.tipo_movimiento] ?? m.tipo_movimiento}
                          </span>
                        </td>
                        <td className="text-xs text-slate-600 dark:text-slate-300">{(m.origen && ORIGEN_LABEL[m.origen]) || m.origen || '—'}</td>
                        <td className="font-bold tabular-nums">{m.cantidad}</td>
                        <td className="tabular-nums whitespace-nowrap text-xs text-slate-700 dark:text-slate-300">{m.stock_anterior} → <strong>{m.stock_nuevo}</strong></td>
                        <td className="text-xs text-slate-600 dark:text-slate-300">{m.id_registro ? `Orden #${m.id_registro}` : 'Mostrador'} · {m.nombre_usuario ?? '—'}</td>
                        <td className="text-xs text-slate-700 dark:text-slate-300">
                          {m.numero_factura_proveedor || m.comprobante_url ? (
                            <div className="flex flex-col items-start gap-1">
                              {m.numero_factura_proveedor && (
                                <span className="font-mono font-semibold whitespace-nowrap">
                                  {m.numero_factura_proveedor}
                                </span>
                              )}
                              {m.comprobante_url && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="secondary"
                                  icon={<FileText size={13} />}
                                  className="min-h-[44px]"
                                  onClick={() => setComprobanteModalMov(m)}
                                >
                                  Ver factura
                                </Button>
                              )}
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="text-xs text-slate-600 dark:text-slate-400 max-w-[240px]">{m.motivo || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <Pagination
            total={totalMovs}
            page={Math.floor(offset / movPageSize) + 1}
            pageSize={movPageSize}
            onPageChange={(nextPage) => setOffset((nextPage - 1) * movPageSize)}
            onPageSizeChange={(nextSize) => {
              setMovPageSize(nextSize);
              setOffset(0);
            }}
            pageSizeOptions={[10, 20, 50]}
            itemLabel="movimientos"
          />
        </section>
      )}

      <FacturaComprobanteModal
        open={!!comprobanteModalMov}
        onClose={() => setComprobanteModalMov(null)}
        comprobanteUrl={comprobanteModalMov?.comprobante_url}
        numeroFactura={comprobanteModalMov?.numero_factura_proveedor}
        proveedor={comprobanteModalMov?.proveedor}
        productoNombre={comprobanteModalMov?.producto_nombre}
      />
    </div>
  );
}
