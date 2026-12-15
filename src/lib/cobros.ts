import { detalleCostoManual, detalleKind, splitTotales, type DetalleLike } from './detalles.ts';

/** Distribuye lo efectivamente cobrado, incluyendo descuentos y abonos. */
export function distribuirCobro(
  monto: number,
  totalOrden: number,
  detalles: DetalleLike[],
  costoProducto: (id: number) => number = () => 0,
) {
  const redondear = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  const { mano, repuestos } = splitTotales(detalles);
  const bruto = mano + repuestos;
  const rep = bruto > 0 ? redondear(monto * repuestos / bruto) : 0;
  const costoTotal = detalles.reduce((s, d) => {
    if (detalleKind(d) !== 'repuesto') return s;
    const id = d.idProducto ?? d.id_producto;
    return s + (id == null ? detalleCostoManual(d.descripcion) : costoProducto(id)) * (d.cantidad ?? 1);
  }, 0);
  return {
    mano: redondear(monto - rep),
    repuestos: rep,
    costoRepuestos: totalOrden > 0 ? redondear(costoTotal * monto / totalOrden) : 0,
  };
}
