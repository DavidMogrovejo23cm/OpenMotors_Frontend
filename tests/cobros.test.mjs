import test from 'node:test';
import assert from 'node:assert/strict';
import { distribuirCobro } from '../src/lib/cobros.ts';

test('el desglose de dos mitades concilia con el total descontado y sus costos', () => {
  const detalles = [
    { descripcion: '[MANO] Servicio', subtotal: 40 },
    { idProducto: 1, cantidad: 1, subtotal: 80 },
    { descripcion: '[DESC] Descuento', subtotal: -20 },
  ];
  const mitad = distribuirCobro(50, 100, detalles, () => 30);
  assert.equal(mitad.mano + mitad.repuestos, 50);
  assert.equal(mitad.costoRepuestos, 15);
  assert.equal(2 * (mitad.mano + mitad.repuestos), 100);
});

test('las órdenes antiguas sin detalles conservan su ingreso real', () => {
  assert.deepEqual(distribuirCobro(50, 100, []), { mano: 50, repuestos: 0, costoRepuestos: 0 });
});
