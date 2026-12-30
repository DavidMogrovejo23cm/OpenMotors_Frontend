import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cobrosDeOrdenes, compararMovimientosCronologicoDesc, ESTADO_REGISTRO, canAccessModulo, fmtDateTime, formatMetodoPago, normalizeMetodoPago } from '../src/lib/utils.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const readSrc = (relPath) => readFileSync(resolve(__dirname, '..', relPath), 'utf8');

test('solo existen los cuatro estados de trabajo', () => {
  assert.deepEqual(Object.keys(ESTADO_REGISTRO), ['0', '1', '2', '3']);
});
test('los ingresos proceden de abonos y su fecha, no del estado de trabajo', () => {
  const orden = { id_registro: 1, estado: 1, estado_pago: 'PARCIAL', costo_total: 100, monto_pagado: 30, fecha: '2026-01-01', pagos: [{ id_pago: 1, monto: 30, fecha: '2026-11-17', metodo: 'EFECTIVO' }] };
  const cobros = cobrosDeOrdenes([orden, { id_registro: 2, estado: 3, costo_total: 200, monto_pagado: 0 }]);
  assert.equal(cobros.length, 1);
  assert.equal(cobros[0].costo_total, 30);
  assert.equal(cobros[0].fecha, '2026-11-17');
  assert.equal(cobros[0].metodo_pago, 'EFECTIVO');
  assert.equal(orden.costo_total, 100);
});
test('dos pagos completan el total una sola vez', () => {
  const cobros = cobrosDeOrdenes([{ costo_total: 100, monto_pagado: 100, pagos: [{ monto: 30, fecha: '2026-11-01' }, { monto: 70, fecha: '2026-11-17' }] }]);
  assert.equal(cobros.reduce((sum, r) => sum + r.costo_total, 0), 100);
});
test('un cobro histórico no inventa movimientos ni suma su total pendiente', () => {
  const cobros = cobrosDeOrdenes([{ costo_total: 100, monto_pagado: 40, fecha: '2026-01-01', fecha_facturado: '2026-02-01' }]);
  assert.equal(cobros[0].costo_total, 40);
  assert.equal(cobros[0].fecha, '2026-02-01');
});

test('un abono nuevo no hace desaparecer lo cobrado antes de existir el historial', () => {
  const orden = { costo_total: 100, monto_pagado: 100, fecha: '2020-01-10', fecha_facturado: '2026-12-15', pagos: [{ monto: 50, fecha: '2026-12-15', metodo: 'TRANSFERENCIA' }] };
  const cobros = cobrosDeOrdenes([orden]);
  assert.equal(cobros.reduce((s, r) => s + r.costo_total, 0), 100);
  assert.equal(cobros.find(r => r.fecha === '2020-01-10').costo_total, 50);
  assert.equal(orden.pagos.length, 1);
});

test('el mecánico conserva sus módulos técnicos, puede ver su contabilidad y respeta permisos de bodega', () => {
  assert.equal(canAccessModulo([], 'registros', false, true), true);
  assert.equal(canAccessModulo([], 'inventario', false, true), true);
  assert.equal(canAccessModulo([], 'proveedores', false, true), false);
  assert.equal(canAccessModulo(['inventario_entradas'], 'proveedores', false, true), true);
  assert.equal(canAccessModulo([], 'escaneo', false, true), false);
  assert.equal(canAccessModulo(['inventario_consumos'], 'escaneo', false, true), true);
  assert.equal(canAccessModulo(['recepcion', 'inventario_entradas', 'inventario_consumos'], 'contabilidad', false, true), true);
  assert.equal(canAccessModulo([], 'usuarios', false, true), false);
  assert.equal(canAccessModulo([], 'contabilidad', true, false), true);
  assert.equal(canAccessModulo(['inventario_entradas'], 'inventario', false, false), false);
});

test('formatMetodoPago y normalizeMetodoPago clasifican efectivo, transferencia, tarjeta y sin especificar', () => {
  assert.equal(normalizeMetodoPago('efectivo'), 'EFECTIVO');
  assert.equal(formatMetodoPago('EFECTIVO'), 'Efectivo');
  assert.equal(formatMetodoPago('transferencia'), 'Transferencia');
  assert.equal(formatMetodoPago('TARJETA'), 'Tarjeta');
  assert.equal(formatMetodoPago('OTRO'), 'Otro');
  assert.equal(formatMetodoPago(null), 'Sin especificar');
});

test('compararMovimientosCronologicoDesc ordena ingresos y gastos del mismo día en el orden exacto en que suceden', () => {
  const movs = [
    { id: 10, ordenTie: 1, fecha: '2026-12-23T09:10:00.000000' },
    { id: 2, ordenTie: 5, fecha: '2026-12-23T10:25:00.000000' },
    { id: 3, ordenTie: 4, fecha: '2026-12-23T10:15:30.000000' },
    { id: 9, ordenTie: 9, fecha: '2026-12-23' },
  ];
  const ordenados = [...movs].sort(compararMovimientosCronologicoDesc);
  assert.deepEqual(ordenados.map(m => m.id), [2, 3, 10, 9]);
  assert.equal(fmtDateTime('2026-12-23T10:25:00').endsWith('10:25'), true);
});

test('ContabilidadPage, CajaPanel, PagosPage e InvoicePage cumplen contratos de filtros, exportación y modales', () => {
  const contab = readSrc('src/pages/contabilidad/ContabilidadPage.tsx');
  assert.doesNotMatch(contab, /<option value="TARJETA">/);
  assert.match(contab, /<option value="OTRO">Otros<\/option>/);
  assert.match(contab, /finally \{\s*setExportLoading\(false\);\s*\}/);
  assert.match(contab, /deletingGastoId/);
  assert.match(contab, /categoriasFiltroOpciones/);
  assert.match(contab, /if \(savingGasto\) return;/);
  assert.match(contab, /dismissible=\{!savingGasto\}/);
  assert.match(contab, /text-emerald-700 dark:text-emerald-400/);
  assert.match(contab, /text-red-700 dark:text-red-400/);
  assert.match(contab, /esCompraInventario/);
  assert.doesNotMatch(contab, /CONCEPTOS_GASTO = \[[^\]]*'Compra inventario'/);
  assert.doesNotMatch(contab, /Desglose del período/);
  assert.doesNotMatch(contab, /Rentabilidad y márgenes/);

  const caja = readSrc('src/components/contabilidad/CajaPanel.tsx');
  assert.equal((caja.match(/dismissible=\{!saving\}/g) ?? []).length, 3);
  assert.match(caja, /limpiarFiltros/);

  const pagos = readSrc('src/pages/pagos/PagosPage.tsx');
  assert.match(pagos, /dismissible=\{!saving\}/);
  assert.match(pagos, /No hay órdenes para estos filtros\.[\s\S]*Limpiar filtros/);

  const inv = readSrc('src/pages/invoice/InvoicePage.tsx');
  assert.match(inv, /FAC-\$\{String\(reg\.id_factura\)\.padStart\(6, '0'\)\}/);
  assert.match(inv, /validarCorreo\(destino, true\)/);
  assert.match(inv, /else if \(found\.id_factura\)/);
  assert.match(inv, /fecha:\s*fechaFormateada/);
  assert.match(inv, /cliente:\s*\{/);
});
