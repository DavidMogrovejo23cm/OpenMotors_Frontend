/**
 * Utilidades compartidas de inventario y ventas de mostrador.
 * Reutilizadas por InventoryPage y EscaneoPage para mantener una única regla
 * de stock disponible, validación de ítems, totales y etiquetas claras.
 */
import type { Producto } from '../types';

export type MetodoPagoVenta = 'EFECTIVO' | 'TRANSFERENCIA' | 'OTRO';

export const METODOS_PAGO_VENTA: ReadonlyArray<{ value: MetodoPagoVenta; label: string }> = [
  { value: 'EFECTIVO', label: 'Efectivo' },
  { value: 'TRANSFERENCIA', label: 'Transferencia' },
  { value: 'OTRO', label: 'Otro método' },
];

export const ORIGEN_MOVIMIENTO_LABEL: Record<string, string> = {
  COMPRA_PROVEEDOR: 'Compra a proveedor',
  SALDO_INICIAL: 'Existencia inicial',
  DEVOLUCION_PROVEEDOR: 'Reposición / proveedor',
  VENTA_MOSTRADOR: 'Venta directa',
  TALLER_ORDEN: 'Uso en orden',
  RETIRO_INSTALACION_TALLER: 'Retiro de reserva',
  DEVOLUCION_TALLER: 'Devolución de orden',
  AJUSTE_AUDITADO: 'Corrección de conteo',
  ANULACION_FACTURA: 'Venta anulada',
  ANULACION_DETALLE_ORDEN: 'Ajuste de comprobante',
};

export const TIPO_MOVIMIENTO_LABEL: Record<string, string> = {
  ENTRADA: 'Entrada',
  SALIDA: 'Salida',
  AJUSTE: 'Corrección',
};

export interface VentaItemLinea {
  producto: Producto;
  cantidad: number;
}

export function getStockDisponible(p: Pick<Producto, 'stock' | 'stock_reservado' | 'stock_disponible'>): number {
  return p.stock_disponible ?? Math.max(0, (p.stock ?? 0) - (p.stock_reservado ?? 0));
}

export function esStockBajoMinimo(
  p: Pick<Producto, 'stock' | 'stock_minimo' | 'alerta_stock_minimo'>,
): boolean {
  return p.stock > 0 && (p.alerta_stock_minimo ?? p.stock <= (p.stock_minimo ?? 2));
}

export function parseCantidadEnteraPositiva(raw: string | number): number | null {
  const str = String(raw ?? '').trim();
  if (!/^\d+$/.test(str)) return null;
  const n = Number(str);
  return Number.isSafeInteger(n) && n >= 1 ? n : null;
}

export function validarCantidadesVentaFormulario(
  base: Producto,
  rawQty: string | number,
  extras: VentaItemLinea[],
): string | null {
  if (parseCantidadEnteraPositiva(rawQty) === null) {
    return `Cantidad inválida para ${base.nombre}: ingresa un entero mayor o igual a 1.`;
  }
  for (const extra of extras) {
    if (!Number.isInteger(extra.cantidad) || extra.cantidad < 1) {
      return `Cantidad inválida para ${extra.producto.nombre}: ingresa un entero mayor o igual a 1.`;
    }
  }
  return null;
}

export function mergeVentaItems(
  base: Producto,
  qty: number,
  extras: VentaItemLinea[],
): VentaItemLinea[] {
  const map = new Map<number, VentaItemLinea>();
  const baseQty = Number.isFinite(Number(qty)) ? Math.max(0, Number(qty)) : 0;
  map.set(base.id_producto, { producto: base, cantidad: baseQty });
  for (const { producto, cantidad } of extras) {
    const prev = map.get(producto.id_producto);
    map.set(producto.id_producto, {
      producto,
      cantidad: (prev?.cantidad ?? 0) + Math.max(0, Number(cantidad) || 0),
    });
  }
  return Array.from(map.values()).filter((i) => i.cantidad > 0);
}

export function validarItemsVenta(items: VentaItemLinea[]): string | null {
  if (items.length === 0) return 'Agrega al menos un producto';
  for (const item of items) {
    const disp = getStockDisponible(item.producto);
    if (item.producto.activo === false) return `El producto ${item.producto.nombre} está desactivado`;
    if (!Number.isInteger(item.cantidad) || item.cantidad <= 0) return `Cantidad inválida: ${item.producto.nombre}`;
    if (item.cantidad > disp) return `Solo hay ${disp} unidad(es) disponible(s) de ${item.producto.nombre}`;
  }
  return null;
}

export function itemsVentaParaApi(items: VentaItemLinea[]) {
  return items.map(({ producto, cantidad }) => ({
    idProducto: producto.id_producto,
    cantidad,
    nombreProducto: producto.nombre,
    codigoProducto: producto.codigo_personal,
    codigoDistribuidor: producto.codigo_distribuidor,
    pvp: producto.pvp,
    subtotal: Number((cantidad * producto.pvp).toFixed(2)),
  }));
}

export function totalItemsVenta(items: VentaItemLinea[]): number {
  return Number(items.reduce((sum, item) => sum + item.cantidad * item.producto.pvp, 0).toFixed(2));
}

export function labelMetodoPago(metodo?: string | null): string {
  if (!metodo) return 'Sin clasificar';
  const found = METODOS_PAGO_VENTA.find((m) => m.value === metodo.toUpperCase());
  return found ? found.label : metodo;
}

export function validarFacturaProveedorIngreso({
  requerido,
  numeroFactura,
  comprobanteUrl,
}: {
  requerido: boolean;
  numeroFactura?: string | null;
  comprobanteUrl?: string | null;
}): string | null {
  if (!requerido) return null;
  const num = (numeroFactura ?? '').trim();
  const url = (comprobanteUrl ?? '').trim();
  if (num.length < 2) {
    return 'Ingresa el N.º de factura del proveedor (mínimo 2 caracteres).';
  }
  if (!url) {
    return 'Adjunta la foto o PDF de la factura del proveedor.';
  }
  return null;
}

export function isComprobanteEnviadoOEncolado(
  data?: { sent?: boolean; queued?: boolean } | null,
): boolean {
  return Boolean(data?.sent || data?.queued);
}
