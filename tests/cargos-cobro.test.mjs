import test from 'node:test';
import assert from 'node:assert/strict';
import { construirDesgloseCobroOrden } from '../src/lib/ordenFormHelpers.ts';
import { detalleKind } from '../src/lib/detalles.ts';

const cargo = { id: 1, descripcion: 'Servicio olvidado', monto: 10 };
const flow = {
  registro: { costo_total: 60, monto_pagado: 20, cargos_cobro: [cargo], detalles: [
    { descripcion: 'Servicio', cantidad: 1, subtotal: 50 },
    { descripcion: 'Servicio olvidado', cantidad: 1, subtotal: 10, tipo_item: 'CARGO_ADICIONAL' },
  ] },
  presupuestos: [{ estado: 'APROBADO_TOTAL', descuento: 0, total_aprobado: 50,
    items: [{ id_item: 1, tipo_item: 'MANO_OBRA', descripcion: 'Servicio', cantidad: 1, subtotal: 50, estado_aprobacion: 'APROBADO' }] }],
  danos: [],
};

test('el cargo se suma una sola vez al desglose de un presupuesto aprobado', () => {
  const result = construirDesgloseCobroOrden(flow);
  assert.equal(result.totalCalculado, 60);
  assert.equal(result.subtotalCargos, 10);
  assert.equal(result.lineas.filter(l => l.key === 'cargo-1').length, 1);
  assert.equal(flow.registro.monto_pagado, 20);
});

test('las órdenes antiguas incluyen el cargo sin duplicar el detalle del comprobante', () => {
  const result = construirDesgloseCobroOrden({ ...flow, presupuestos: [] });
  assert.equal(result.totalCalculado, 60);
  assert.equal(result.subtotalManoObra, 50);
  assert.equal(result.subtotalCargos, 10);
  assert.equal(result.lineas.length, 2);
});

test('los descuentos y diagnósticos históricos conservan el total al añadir cargos', () => {
  const conDescuento = construirDesgloseCobroOrden({ ...flow, presupuestos: [{ ...flow.presupuestos[0], descuento: 10 }] });
  assert.equal(conDescuento.totalCalculado, 50);
  const rechazado = construirDesgloseCobroOrden({ ...flow, presupuestos: [{ estado: 'RECHAZADO', total_aprobado: 7 }] });
  assert.equal(rechazado.totalCalculado, 17);
});

test('el desglose sin cargos conserva el comportamiento anterior', () => {
  const result = construirDesgloseCobroOrden({ ...flow, registro: { ...flow.registro, cargos_cobro: [] } });
  assert.equal(result.totalCalculado, 50);
  assert.equal(result.subtotalCargos, 0);
});

test('un repuesto externo conserva su clasificación en los detalles del comprobante', () => {
  assert.equal(detalleKind({ tipo_item: 'REPUESTO', descripcion: 'Repuesto externo', subtotal: 10 }), 'repuesto');
  assert.equal(detalleKind({ tipo_item: 'CARGO_ADICIONAL', descripcion: 'Servicio extra', subtotal: 10 }), 'mano');
});
