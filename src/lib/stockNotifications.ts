import type { Producto } from '../types';

export interface StockNotificationItem {
  id: string;
  type: 'low_stock';
  priority: 'high';
  title: string;
  message: string;
  link: string;
  read: boolean;
  createdAt: string;
  severity: 'out' | 'low';
  productId: number;
}

/**
 * Construye alertas de notificación para productos activos que estén
 * sin stock (disponible o físico <= 0) o en/por debajo de su stock mínimo.
 */
export function buildStockNotifications(
  productos: Producto[],
  nowIso: string = new Date().toISOString(),
): StockNotificationItem[] {
  const dateKey = nowIso.slice(0, 10);
  const items: StockNotificationItem[] = [];

  for (const p of productos) {
    if (p.activo === false) continue;

    const stockFisico = Math.max(0, Number(p.stock ?? 0));
    const reservado = Math.max(0, Number(p.stock_reservado ?? 0));
    const disponible =
      p.stock_disponible != null
        ? Math.max(0, Number(p.stock_disponible))
        : Math.max(0, stockFisico - reservado);
    const minimo = Math.max(0, Number(p.stock_minimo ?? 2));
    const codigo = p.codigo_personal ? ` · Cód: ${p.codigo_personal}` : '';

    if (stockFisico <= 0 || disponible <= 0) {
      const detalleFisico = reservado > 0 ? ` (${stockFisico} físico, ${reservado} reservado)` : '';
      items.push({
        id: `stock_out_${p.id_producto}_${dateKey}`,
        type: 'low_stock',
        priority: 'high',
        title: `Sin stock: ${p.nombre}`,
        message: `0 disponibles${detalleFisico} · Mínimo: ${minimo}${codigo}`,
        link: '/inventario',
        read: false,
        createdAt: nowIso,
        severity: 'out',
        productId: p.id_producto,
      });
      continue;
    }

    if (stockFisico <= minimo || disponible <= minimo || p.alerta_stock_minimo === true) {
      const detalleFisico = reservado > 0 ? ` (${stockFisico} físico)` : '';
      items.push({
        id: `stock_low_${p.id_producto}_${dateKey}`,
        type: 'low_stock',
        priority: 'high',
        title: `Stock bajo mínimo: ${p.nombre}`,
        message: `Quedan ${disponible} u. disponibles${detalleFisico} · Mínimo: ${minimo}${codigo}`,
        link: '/inventario',
        read: false,
        createdAt: nowIso,
        severity: 'low',
        productId: p.id_producto,
      });
    }
  }

  return items;
}
