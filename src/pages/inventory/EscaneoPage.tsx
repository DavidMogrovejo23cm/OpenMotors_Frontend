import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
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
} from 'lucide-react';
import { kardexApi, tallerApi, type Movimiento, type Reserva } from '../../lib/tallerApi';
import { productosApi, registrosApi, usuariosApi } from '../../lib/api';
import type { Producto, RegistroDetalle, Usuario } from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { getErrorMsg, fmtDate, fmtMoney } from '../../lib/utils';
import {
  filtrarCelularEc,
  prepararDocumentoIdentidad,
  prepararNombrePersona,
} from '../../lib/validaciones';
import Button from '../../components/ui/Button';
import BarcodeCamera from '../../components/inventory/BarcodeCamera';
import { limpiarCodigoEscaneado, validarFormatoCodigoBarras } from '../../lib/barcodeScanner';
import {
  getStockDisponible,
  itemsVentaParaApi,
  labelMetodoPago,
  METODOS_PAGO_VENTA,
  ORIGEN_MOVIMIENTO_LABEL,
  TIPO_MOVIMIENTO_LABEL,
  totalItemsVenta,
  validarItemsVenta,
  type MetodoPagoVenta,
  type VentaItemLinea,
} from '../../lib/inventarioHelpers';

const PAGE_SIZE = 50;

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
  const { user, isAdmin } = useAuth();
  const toast = useToast();
  const [params] = useSearchParams();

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
  const [proveedorEntrada, setProveedorEntrada] = useState('');
  const [costoEntrada, setCostoEntrada] = useState('');
  const [precioEntrada, setPrecioEntrada] = useState('');
  const [registrarGasto, setRegistrarGasto] = useState(false);
  const [nuevoStockAjuste, setNuevoStockAjuste] = useState(0);

  // Flujo de orden de trabajo
  const [orden, setOrden] = useState(ordenInicialParam);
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
  const [reenviandoCorreo, setReenviandoCorreo] = useState(false);
  const [error, setError] = useState('');
  const [resultado, setResultado] = useState<ResultadoGuardado | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);

  // Historial de movimientos paginado
  const [movimientos, setMovimientos] = useState<Movimiento[]>([]);
  const [totalMovs, setTotalMovs] = useState(0);
  const [offset, setOffset] = useState(0);
  const [filtroTipo, setFiltroTipo] = useState('');
  const [filtroCodigo, setFiltroCodigo] = useState('');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [ordenes, setOrdenes] = useState<RegistroDetalle[]>([]);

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

  useEffect(() => {
    if (!busy && !cameraOpen && (!producto || tipo === 'venta')) {
      codeInput.current?.focus();
    }
  }, [busy, producto, cameraOpen, tipo]);

  const load = useCallback(async (pageOffset = offset) => {
    try {
      const [regs, movs] = await Promise.all([
        registrosApi.list(),
        (puedeEntrada || puedeSalida)
          ? kardexApi.movimientosPaginado({
              limit: PAGE_SIZE,
              offset: pageOffset,
              tipo_movimiento: filtroTipo || undefined,
              codigo: filtroCodigo.trim() || undefined,
              fecha_inicio: fechaInicio || undefined,
              fecha_fin: fechaFin || undefined,
            })
          : Promise.resolve({ data: { items: [], total: 0, offset: 0, limit: PAGE_SIZE } }),
      ]);
      setOrdenes(regs.data);
      setMovimientos(movs.data.items ?? []);
      setTotalMovs(movs.data.total ?? 0);
    } catch (e) {
      setError(getErrorMsg(e));
    }
  }, [puedeEntrada, puedeSalida, offset, filtroTipo, filtroCodigo, fechaInicio, fechaFin]);

  useEffect(() => { void load(offset); }, [load, offset]);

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
      setNuevoStockAjuste(prod.stock);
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

  const cambiarTipo = (next: ModoEscaneo) => {
    if (requestLock.current) return;
    if (bloqueoOrden && next !== 'salida' && next !== 'devolucion') {
      toast.warning('Estás trabajando en una orden específica. Pulsa "Salir del modo orden" para cambiar a otra operación.');
      return;
    }
    setCameraOpen(false);
    searchSeqRef.current += 1;
    setTipo(next);
    setCodigo('');
    setProducto(null);
    setProductoDesactivado(false);
    setCantidad(1);
    setMotivo('');
    setReferenciaFactura('');
    setProveedorEntrada('');
    setRegistrarGasto(false);
    setUnknownCode('');
    setMostrarAsociar(false);
    setError('');
    opKey.current = crypto.randomUUID();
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
    const disp = getDisponible(producto);
    if (tipo === 'salida' && accionOrden === 'consumo' && cantidad > disp) {
      setError(`No hay suficientes unidades disponibles. Puedes usar ${disp}.`);
      return;
    }
    if (tipo === 'salida' && accionOrden === 'reservar' && cantidad > disp) {
      setError(`No hay suficientes unidades disponibles para apartar. Puedes apartar ${disp}.`);
      return;
    }

    requestLock.current = true;
    setBusy(true);
    setError('');
    try {
      if (tipo === 'ajuste') {
        const res = (await kardexApi.ajuste({
          id_producto: producto.id_producto,
          nuevo_stock: Number(nuevoStockAjuste),
          motivo: motivo.trim(),
          id_operacion: opKey.current,
        })).data as { stock_anterior?: number; stock_nuevo?: number };
        setResultado({
          titulo: 'Corrección de conteo guardada',
          detalle: motivo.trim(),
          producto: producto.nombre,
          cantidad: `${res.stock_anterior ?? producto.stock} → ${res.stock_nuevo ?? nuevoStockAjuste} u.`,
          destino: 'Conteo físico en bodega',
          existencias: `En bodega ahora: ${res.stock_nuevo ?? nuevoStockAjuste} u.`,
        });
        toast.success(`Conteo corregido en ${producto.nombre}`);
      } else if (tipo === 'salida' && accionOrden === 'reservar') {
        const idOrdenNum = Number(orden);
        if (!idOrdenNum) {
          setError('Selecciona una orden de trabajo antes de apartar repuestos.');
          return;
        }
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
          numero_factura_proveedor: tipo === 'entrada' && referenciaFactura.trim() ? referenciaFactura.trim() : undefined,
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
      setRegistrarGasto(false);
      opKey.current = crypto.randomUUID();
      await load(0);
      setOffset(0);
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
      await Promise.all([load(0), cargarReservasOrden(orden)]);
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
      await Promise.all([load(0), cargarReservasOrden(orden)]);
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
          const comp = (await productosApi.enviarComprobante(compPayload)).data as { sent?: boolean };
          correoOk = Boolean(comp.sent);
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
              ? `Venta guardada (${metodoFinal}) y comprobante enviado a ${clienteObj.correo}.`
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
      setCarrito([]);
      setCodigo('');
      setProducto(null);
      setClienteCorreo('');
      setReferenciaPagoVenta('');
      opKey.current = crypto.randomUUID();
      await load(0);
      setOffset(0);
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
      const comp = (await productosApi.enviarComprobante(resultado.comprobantePayload)).data as { sent?: boolean; mensaje?: string };
      const ok = Boolean(comp.sent);
      setResultado(prev => prev ? {
        ...prev,
        correoEnviado: ok,
        detalle: ok
          ? `Comprobante reenviado a ${prev.correoComprobante}.`
          : (comp.mensaje || 'El envío de correo volvió a fallar. La venta sigue guardada y puedes imprimir el comprobante.'),
      } : prev);
      if (ok) toast.success('Comprobante enviado');
      else toast.warning('No se pudo enviar el correo; la venta sigue guardada.');
    } catch (err) {
      toast.error(getErrorMsg(err));
    } finally {
      setReenviandoCorreo(false);
    }
  };

  const exportarCsv = async () => {
    try {
      const url = kardexApi.exportarCsvUrl({
        tipo_movimiento: filtroTipo || undefined,
        codigo: filtroCodigo.trim() || undefined,
        fecha_inicio: fechaInicio || undefined,
        fecha_fin: fechaFin || undefined,
      });
      const token = localStorage.getItem('gm_token');
      const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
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
    }
  };

  const clientesFiltrados = useMemo(() => {
    const q = busquedaCliente.trim().toLowerCase();
    return usuarios
      .filter(u => !q || u.nombre_completo.toLowerCase().includes(q) || u.correo.toLowerCase().includes(q))
      .slice(0, 12);
  }, [usuarios, busquedaCliente]);

  return (
    <div className="space-y-6 pb-10 max-w-5xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/inventario" className="inline-flex items-center gap-1.5 text-sm font-semibold text-gm-red hover:underline">
            <ArrowLeft size={15} /> Volver al inventario
          </Link>
          <h1 className="text-2xl sm:text-3xl font-black mt-1">Movimientos y ventas por código</h1>
          <p className="text-sm opacity-70 mt-1">
            Elige qué quieres hacer y escanea o escribe el código del producto. Leer el código solo identifica el producto y no cambia las existencias.
          </p>
        </div>
      </div>

      {/* Banner visible si llegó desde una orden de trabajo */}
      {bloqueoOrden && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3" role="status">
          <div className="space-y-0.5">
            <p className="text-sm font-bold flex items-center gap-2">
              <Wrench size={16} className="text-amber-500" />
              Trabajando en la orden #{orden}
              {ordenSeleccionada ? ` · Placa ${ordenSeleccionada.placa} · ${ordenSeleccionada.nombre_cliente}` : ''}
            </p>
            <p className="text-xs opacity-80">
              Para evitar errores, esta pantalla abrió en modo de uso/devolución para esta orden y bloquea entradas accidentales.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link to={`/ordenes/${orden}`} className="text-xs font-bold underline">Volver a la orden</Link>
            <Button type="button" variant="secondary" onClick={() => setBloqueoOrden(false)}>
              Cambiar a otra operación
            </Button>
          </div>
        </div>
      )}

      {/* Paso 1: Elegir tarea principal */}
      <section aria-label="Elegir qué operación realizar">
        <p className="text-xs font-bold uppercase tracking-wider opacity-60 mb-2">1. ¿Qué deseas hacer?</p>
        <nav className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3" aria-label="Operaciones de inventario">
          {puedeEntrada && !bloqueoOrden && (
            <button
              type="button"
              disabled={busy || cameraOpen}
              aria-pressed={tipo === 'entrada'}
              onClick={() => cambiarTipo('entrada')}
              className={`rounded-2xl border p-4 text-left transition-all min-h-[76px] ${
                tipo === 'entrada' ? 'border-emerald-500 bg-emerald-500/15 ring-2 ring-emerald-500/30' : 'gm-card-d hover:border-emerald-500/40'
              }`}
            >
              <strong className="flex items-center gap-2 text-base">
                <PackagePlus size={18} className="text-emerald-500 shrink-0" />
                Recibir productos
              </strong>
              <span className="text-xs opacity-75 mt-1 block">Sumar compras o mercadería nueva a la bodega.</span>
            </button>
          )}
          {puedeVenta && !bloqueoOrden && (
            <button
              type="button"
              disabled={busy || cameraOpen}
              aria-pressed={tipo === 'venta'}
              onClick={() => cambiarTipo('venta')}
              className={`rounded-2xl border p-4 text-left transition-all min-h-[76px] ${
                tipo === 'venta' ? 'border-gm-red bg-red-500/15 ring-2 ring-red-500/30' : 'gm-card-d hover:border-red-500/40'
              }`}
            >
              <strong className="flex items-center gap-2 text-base">
                <ShoppingCart size={18} className="text-gm-red shrink-0" />
                Vender productos
              </strong>
              <span className="text-xs opacity-75 mt-1 block">Venta directa en mostrador sin crear orden de taller.</span>
            </button>
          )}
          {puedeSalida && (
            <button
              type="button"
              disabled={busy || cameraOpen}
              aria-pressed={tipo === 'salida'}
              onClick={() => cambiarTipo('salida')}
              className={`rounded-2xl border p-4 text-left transition-all min-h-[76px] ${
                tipo === 'salida' ? 'border-orange-500 bg-orange-500/15 ring-2 ring-orange-500/30' : 'gm-card-d hover:border-orange-500/40'
              }`}
            >
              <strong className="flex items-center gap-2 text-base">
                <Wrench size={18} className="text-orange-500 shrink-0" />
                Usar en una orden
              </strong>
              <span className="text-xs opacity-75 mt-1 block">Apartar, retirar reserva o registrar consumo en un vehículo.</span>
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              disabled={busy || cameraOpen}
              aria-pressed={tipo === 'devolucion'}
              onClick={() => cambiarTipo('devolucion')}
              className={`rounded-2xl border p-4 text-left transition-all min-h-[76px] ${
                tipo === 'devolucion' ? 'border-sky-500 bg-sky-500/15 ring-2 ring-sky-500/30' : 'gm-card-d hover:border-sky-500/40'
              }`}
            >
              <strong className="flex items-center gap-2 text-base">
                <RotateCcw size={18} className="text-sky-500 shrink-0" />
                Devolver productos
              </strong>
              <span className="text-xs opacity-75 mt-1 block">Regresar a bodega un repuesto que no se usó en una orden.</span>
            </button>
          )}
          {isAdmin && !bloqueoOrden && (
            <button
              type="button"
              disabled={busy || cameraOpen}
              aria-pressed={tipo === 'ajuste'}
              onClick={() => cambiarTipo('ajuste')}
              className={`rounded-2xl border p-4 text-left transition-all min-h-[76px] ${
                tipo === 'ajuste' ? 'border-violet-500 bg-violet-500/15 ring-2 ring-violet-500/30' : 'gm-card-d hover:border-violet-500/40'
              }`}
            >
              <strong className="flex items-center gap-2 text-base">
                <SlidersHorizontal size={18} className="text-violet-500 shrink-0" />
                Corregir conteo físico
              </strong>
              <span className="text-xs opacity-75 mt-1 block">Ajustar existencias tras contar la bodega con motivo registrado.</span>
            </button>
          )}
        </nav>
      </section>

      {/* Resultado visible después de guardar */}
      {resultado && (
        <section
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5 space-y-2"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="text-base font-black flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 size={20} /> {resultado.titulo}
            </h2>
            <button
              type="button"
              className="text-xs underline opacity-75"
              onClick={() => setResultado(null)}
            >
              Ocultar aviso
            </button>
          </div>
          {resultado.producto && <p className="text-sm"><strong>Producto:</strong> {resultado.producto}</p>}
          {resultado.cantidad && <p className="text-sm"><strong>Cantidad / total:</strong> {resultado.cantidad}</p>}
          {resultado.destino && <p className="text-sm"><strong>Destino:</strong> {resultado.destino}</p>}
          {resultado.existencias && <p className="text-sm"><strong>Existencias:</strong> {resultado.existencias}</p>}
          <p className="text-xs opacity-80">{resultado.detalle}</p>
          <div className="flex flex-wrap gap-2 pt-2">
            {resultado.facturaId && (
              <Link
                to={`/invoice/f_${resultado.facturaId}`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gm-red text-white text-sm font-bold hover:opacity-90"
              >
                Ver e imprimir comprobante
              </Link>
            )}
            {resultado.correoEnviado === false && resultado.comprobantePayload && (
              <Button type="button" variant="secondary" loading={reenviandoCorreo} icon={<Mail size={15} />} onClick={reenviarComprobante}>
                Reenviar comprobante
              </Button>
            )}
          </div>
        </section>
      )}

      {/* Paso 2: Identificar producto por código de barras */}
      <section className="gm-card-d rounded-2xl p-5 space-y-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider opacity-60">
            2. {tipo === 'venta' ? 'Escanea los productos a vender' : 'Identifica el producto'}
          </p>
          <h2 className="text-lg font-black mt-0.5">
            {tipo === 'entrada' && 'Recibir productos en bodega'}
            {tipo === 'venta' && 'Vender productos por código de barras'}
            {tipo === 'salida' && 'Usar producto en una orden de trabajo'}
            {tipo === 'devolucion' && 'Devolver producto de una orden a bodega'}
            {tipo === 'ajuste' && 'Corregir conteo físico en bodega'}
          </h2>
        </div>

        {/* Selector de orden visible antes de escanear en salida/devolución */}
        {(tipo === 'salida' || tipo === 'devolucion') && (
          <div className="space-y-1">
            <label htmlFor="select-orden-escaneo" className="block text-sm font-semibold">
              Orden de trabajo destino
            </label>
            <select
              id="select-orden-escaneo"
              required
              disabled={busy}
              className="gm-input-d block w-full"
              value={orden}
              onChange={e => { setOrden(e.target.value); opKey.current = crypto.randomUUID(); }}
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

        <form className="flex flex-wrap gap-3 items-end" onSubmit={e => { e.preventDefault(); void buscar(); }}>
          <div className="flex-1 min-w-[220px]">
            <label htmlFor="input-codigo-barras" className="block text-sm font-semibold mb-1">
              Código de barras o código interno
            </label>
            <input
              id="input-codigo-barras"
              ref={codeInput}
              autoFocus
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
          <Button type="submit" loading={busy} disabled={cameraOpen} icon={<Search size={16} />}>
            {tipo === 'venta' ? 'Buscar y agregar' : 'Buscar producto'}
          </Button>
          <Button
            type="button"
            variant="secondary"
            icon={<Camera size={16} />}
            disabled={busy || cameraOpen}
            onClick={() => { setError(''); setUnknownCode(''); setCameraOpen(true); }}
          >
            Escanear con cámara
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
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gm-red text-white text-sm font-bold hover:opacity-90"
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
                        className="gm-input-d flex-1 min-w-[220px]"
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
                onClick={() => { setProducto(null); setProductoDesactivado(false); setCodigo(''); setError(''); }}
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
                        <input
                          id="input-nuevo-stock"
                          className="gm-input-d block w-44 min-h-[44px]"
                          type="number"
                          required
                          min={producto.stock_reservado ?? 0}
                          max={1000000}
                          step={1}
                          value={nuevoStockAjuste}
                          onChange={e => { setNuevoStockAjuste(Number(e.target.value)); opKey.current = crypto.randomUUID(); }}
                        />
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

                    {/* Opciones secundarias plegables para entradas (Formularios breves) */}
                    {tipo === 'entrada' && (
                      <details className="rounded-xl border p-3 text-sm">
                        <summary className="cursor-pointer font-semibold">
                          Opciones adicionales (factura de proveedor, actualizar precio o registrar gasto)
                        </summary>
                        <div className="grid sm:grid-cols-2 gap-3 mt-3">
                          <label className="block text-xs font-semibold">
                            N.º de factura / referencia
                            <input
                              className="gm-input-d block w-full mt-1"
                              placeholder="Ej. FAC-001-00234"
                              value={referenciaFactura}
                              onChange={e => { setReferenciaFactura(e.target.value); opKey.current = crypto.randomUUID(); }}
                            />
                          </label>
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
                        <>En bodega ahora: {producto.stock} → Quedarán: {nuevoStockAjuste} unidad(es)</>
                      )}
                      {tipo === 'salida' && accionOrden === 'reservar' && (
                        <>En bodega sigue en {producto.stock} · Apartadas: {producto.stock_reservado ?? 0} → {(producto.stock_reservado ?? 0) + cantidad} · Disponibles: {getDisponible(producto)} → {Math.max(0, getDisponible(producto) - cantidad)}</>
                      )}
                      {tipo !== 'ajuste' && !(tipo === 'salida' && accionOrden === 'reservar') && (
                        <>En bodega ahora: {producto.stock} → Después de confirmar: {producto.stock + (tipo === 'salida' ? -cantidad : cantidad)}</>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" loading={busy}>
                        {tipo === 'entrada' && `Confirmar entrada de ${cantidad} unidad${cantidad === 1 ? '' : 'es'}`}
                        {tipo === 'devolucion' && `Confirmar devolución de ${cantidad} unidad${cantidad === 1 ? '' : 'es'}`}
                        {tipo === 'ajuste' && `Confirmar conteo de ${nuevoStockAjuste} unidad${nuevoStockAjuste === 1 ? '' : 'es'}`}
                        {tipo === 'salida' && accionOrden === 'reservar' && `Apartar ${cantidad} unidad${cantidad === 1 ? '' : 'es'} para orden #${orden || '?'}`}
                        {tipo === 'salida' && accionOrden === 'consumo' && `Registrar consumo de ${cantidad} unidad${cantidad === 1 ? '' : 'es'} en orden`}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => { setProducto(null); setCodigo(''); setMotivo(''); setError(''); }}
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
                    className="text-xs text-red-500 underline"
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
                      <div key={item.producto.id_producto} className="rounded-xl border p-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-[180px] flex-1">
                          <p className="font-bold text-sm">{item.producto.nombre}</p>
                          <p className="text-xs opacity-70">
                            Precio: {fmtMoney(item.producto.pvp)} · Disponible: {disp} · Apartado: {item.producto.stock_reservado ?? 0}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="secondary"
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
                            className="gm-input-d w-20 text-center font-bold"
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
                            aria-label={`Sumar ${item.producto.nombre}`}
                            onClick={() => {
                              opKey.current = crypto.randomUUID();
                              setCarrito(prev => prev.map((x, i) => (i === idx ? { ...x, cantidad: Math.min(disp, x.cantidad + 1) } : x)));
                            }}
                          >
                            <Plus size={14} />
                          </Button>
                          <span className="font-bold text-sm w-20 text-right">{fmtMoney(item.cantidad * item.producto.pvp)}</span>
                          <button
                            type="button"
                            className="icon-btn danger"
                            title="Quitar de la venta"
                            onClick={() => {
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
                      setClienteTipo(val);
                      if (val === 'consumidor_final') {
                        setClienteNombre('Consumidor final');
                        setClienteCedula('');
                        setClienteUsuarioId(null);
                      } else if (val === 'puntual') {
                        setClienteNombre('');
                        setClienteUsuarioId(null);
                      }
                      opKey.current = crypto.randomUUID();
                    }}
                    className={`px-3.5 py-2 rounded-xl border text-sm font-semibold ${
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
                  <input
                    className="gm-input-d w-full"
                    placeholder="Buscar cliente registrado por nombre o correo..."
                    value={busquedaCliente}
                    onChange={e => setBusquedaCliente(e.target.value)}
                  />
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
                        className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between ${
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
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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
                    className={`px-3 py-2.5 rounded-xl border text-sm font-semibold ${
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
                    placeholder="Ej. Transferencia #45821 o voucher tarjeta"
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
      </section>

      {/* Paso 3: Ver movimientos recientes */}
      {(puedeEntrada || puedeSalida) && (
        <section className="space-y-3" aria-label="Ver movimientos recientes">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black">Ver movimientos ({totalMovs})</h2>
              <p className="text-xs opacity-70">Historial completo de entradas, salidas, ventas, devoluciones y correcciones.</p>
            </div>
            <Button variant="secondary" icon={<Download size={14} />} onClick={exportarCsv}>Descargar CSV</Button>
          </div>
          <div className="flex flex-wrap gap-3 items-end">
            <label className="text-xs font-semibold">
              Buscar producto o código
              <input className="gm-input-d block mt-1" value={filtroCodigo} onChange={e => { setFiltroCodigo(e.target.value); setOffset(0); }} placeholder="Código o nombre" />
            </label>
            <label className="text-xs font-semibold">
              Tipo
              <select className="gm-input-d block mt-1" value={filtroTipo} onChange={e => { setFiltroTipo(e.target.value); setOffset(0); }}>
                <option value="">Todos</option>
                <option value="ENTRADA">Entradas</option>
                <option value="SALIDA">Salidas</option>
                <option value="AJUSTE">Correcciones</option>
              </select>
            </label>
            <label className="text-xs font-semibold">
              Desde
              <input type="date" className="gm-input-d block mt-1" value={fechaInicio} onChange={e => { setFechaInicio(e.target.value); setOffset(0); }} />
            </label>
            <label className="text-xs font-semibold">
              Hasta
              <input type="date" className="gm-input-d block mt-1" value={fechaFin} onChange={e => { setFechaFin(e.target.value); setOffset(0); }} />
            </label>
          </div>

          <div className="gm-card-d rounded-2xl overflow-x-auto">
            <table className="gm-table-d">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Producto</th>
                  <th>Tipo</th>
                  <th>Concepto</th>
                  <th>Cantidad</th>
                  <th>Antes → después</th>
                  <th>Orden / responsable</th>
                  <th>Motivo</th>
                </tr>
              </thead>
              <tbody>
                {movimientos.map(m => (
                  <tr key={m.id_movimiento}>
                    <td>{fmtDate(m.fecha)}</td>
                    <td className="font-semibold">{m.producto_nombre}</td>
                    <td>{TIPO_LABEL[m.tipo_movimiento] ?? m.tipo_movimiento}</td>
                    <td className="text-xs opacity-80">{(m.origen && ORIGEN_LABEL[m.origen]) || m.origen || '—'}</td>
                    <td className="font-bold">{m.cantidad}</td>
                    <td>{m.stock_anterior} → {m.stock_nuevo}</td>
                    <td>{m.id_registro ? `Orden #${m.id_registro}` : '—'} · {m.nombre_usuario ?? '—'}</td>
                    <td>{m.motivo}</td>
                  </tr>
                ))}
                {!movimientos.length && (
                  <tr><td colSpan={8} className="text-center py-6 opacity-65">No hay movimientos para los filtros seleccionados.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          {totalMovs > PAGE_SIZE && (
            <div className="flex items-center justify-between text-sm">
              <span>Mostrando {offset + 1}–{Math.min(offset + PAGE_SIZE, totalMovs)} de {totalMovs}</span>
              <div className="flex gap-2">
                <Button variant="secondary" disabled={offset === 0} onClick={() => setOffset(o => Math.max(0, o - PAGE_SIZE))}>Anterior</Button>
                <Button variant="secondary" disabled={offset + PAGE_SIZE >= totalMovs} onClick={() => setOffset(o => o + PAGE_SIZE)}>Siguiente</Button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
