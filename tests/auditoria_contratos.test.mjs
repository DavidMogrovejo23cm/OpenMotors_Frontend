import test from 'node:test';
import assert from 'node:assert/strict';

import { buildRecepcionPayload, parseEvidenciasList, parseHorasEstimadas } from '../src/lib/ordenFormHelpers.ts';
import {
  buildDescuentoPuntosDescripcion,
  buildManoDescripcion,
  detalleKind,
  splitTotales,
} from '../src/lib/detalles.ts';
import { canAccessModulo } from '../src/lib/utils.ts';

test('parseHorasEstimadas rechaza 0 y valores negativos en lugar de convertirlos en null silenciosamente', () => {
  assert.deepEqual(parseHorasEstimadas(''), { ok: true, value: null });
  assert.deepEqual(parseHorasEstimadas('   '), { ok: true, value: null });
  assert.deepEqual(parseHorasEstimadas('3.5'), { ok: true, value: 3.5 });

  const cero = parseHorasEstimadas('0');
  assert.equal(cero.ok, false);
  assert.ok(cero.error);

  const neg = parseHorasEstimadas('-2');
  assert.equal(neg.ok, false);
  assert.ok(neg.error);

  const nan = parseHorasEstimadas('abc');
  assert.equal(nan.ok, false);
});

test('buildRecepcionPayload en PUT nunca incluye id_encargado ni campos internos del draft (evita reasignación involuntaria)', () => {
  const payload = buildRecepcionPayload({
    isUpdate: true,
    isAdmin: false,
    orderId: 42,
    idVehiculo: 9,
    ordenIdEncargado: 3,
    formValues: {
      kilometraje: '51200',
      nivel_combustible: '3/4',
      danos_previos: 'Rayón leve puerta derecha',
      observaciones: 'Actualizado en patio',
    },
    sinDanosPrevios: false,
    draft: {
      id_recepcion: 7,
      completa: true,
      faltantes: [],
      foto_frente: 'https://img.test/frente.jpg',
      firma_cliente: 'data:image/png;base64,AA==',
    },
  });

  assert.equal('id_encargado' in payload, false);
  assert.equal('id_recepcion' in payload, false);
  assert.equal('id_vehiculo' in payload, false);
  assert.equal('crear_orden_automatica' in payload, false);
  assert.equal(payload.kilometraje, 51200);
  assert.equal(payload.observaciones, 'Actualizado en patio');
  assert.equal(payload.foto_frente, 'https://img.test/frente.jpg');
});

test('buildRecepcionPayload en POST omite id_encargado para mecánico y lo incluye solo para admin', () => {
  const mecCreate = buildRecepcionPayload({
    isUpdate: false,
    isAdmin: false,
    orderId: 42,
    idVehiculo: 9,
    ordenIdEncargado: 1,
    formValues: { kilometraje: '50000', nivel_combustible: '1/2' },
    sinDanosPrevios: true,
    draft: {},
  });
  assert.equal('id_encargado' in mecCreate, false);
  assert.equal(mecCreate.id_registro, 42);
  assert.equal(mecCreate.id_vehiculo, 9);
  assert.equal(mecCreate.crear_orden_automatica, false);

  const adminCreate = buildRecepcionPayload({
    isUpdate: false,
    isAdmin: true,
    orderId: 42,
    idVehiculo: 9,
    ordenIdEncargado: 3,
    formValues: { kilometraje: '50000', nivel_combustible: '1/2' },
    sinDanosPrevios: true,
    draft: {},
  });
  assert.equal(adminCreate.id_encargado, 3);
});

test('splitTotales y detalleKind calculan descuentos [DESC|PUNTOS:...] con precisión sin confundirlos con repuestos', () => {
  const detalles = [
    { descripcion: buildManoDescripcion('Cambio de embrague'), subtotal: 80 },
    { id_producto: 12, descripcion: 'Kit de embrague', subtotal: 120 },
    { descripcion: buildDescuentoPuntosDescripcion(500), subtotal: -15 },
  ];
  assert.equal(detalleKind(detalles[0]), 'mano');
  assert.equal(detalleKind(detalles[1]), 'repuesto');
  assert.equal(detalleKind(detalles[2]), 'descuento');
  assert.deepEqual(splitTotales(detalles), { mano: 80, repuestos: 120, descuentos: -15, total: 185 });
});

test('canAccessModulo mantiene restricciones estrictas alineadas con las rutas para mecánicos y clientes', () => {
  assert.equal(canAccessModulo([], 'contabilidad', false, true), false);
  assert.equal(canAccessModulo(['recepcion', 'inventario_entradas', 'inventario_consumos'], 'contabilidad', false, true), false);
  assert.equal(canAccessModulo([], 'proveedores', false, true), false);
  assert.equal(canAccessModulo(['inventario_entradas'], 'proveedores', false, true), true);
  assert.equal(canAccessModulo([], 'escaneo', false, true), false);
  assert.equal(canAccessModulo(['inventario_entradas'], 'escaneo', false, true), true);
  assert.equal(canAccessModulo(['inventario_consumos'], 'escaneo', false, true), true);
  assert.equal(canAccessModulo([], 'usuarios', false, true), false);
  assert.equal(canAccessModulo([], 'pagos', false, true), false);
  assert.equal(canAccessModulo([], 'alertas', false, false), false);
  assert.equal(canAccessModulo([], 'alertas', false, true), true);
});

test('parseEvidenciasList preserva Data URLs con coma base64 y separa listas válidas sin corromper firmas', () => {
  const firma = 'data:image/png;base64,iVBORw0KGgo=';
  assert.deepEqual(parseEvidenciasList(firma), [firma]);
  assert.deepEqual(parseEvidenciasList(JSON.stringify([firma, '/api/archivos/privado/1'])), [firma, '/api/archivos/privado/1']);
  assert.deepEqual(parseEvidenciasList('https://a.test/1.jpg, /static/uploads/2.jpg'), ['https://a.test/1.jpg', '/static/uploads/2.jpg']);
  assert.deepEqual(parseEvidenciasList('data:image/png;base64'), []);
});
