import test from 'node:test';
import assert from 'node:assert/strict';

import {
  esStockBajoMinimo,
  getStockDisponible,
  itemsVentaParaApi,
  labelMetodoPago,
  mergeVentaItems,
  METODOS_PAGO_VENTA,
  totalItemsVenta,
  validarFacturaProveedorIngreso,
  validarItemsVenta,
} from '../src/lib/inventarioHelpers.ts';

const prodA = {
  id_producto: 1,
  codigo_personal: 'SKU-A',
  codigo_distribuidor: 'DIST-A',
  nombre: 'Pastillas Freno',
  pvp: 25.5,
  stock: 10,
  stock_reservado: 3,
  stock_disponible: 7,
  stock_minimo: 2,
  activo: true,
};

const prodB = {
  id_producto: 2,
  codigo_personal: 'SKU-B',
  codigo_distribuidor: '',
  nombre: 'Filtro Aceite',
  pvp: 10.25,
  stock: 2,
  stock_reservado: 0,
  stock_minimo: 2,
  activo: true,
};

const prodInactivo = {
  ...prodB,
  id_producto: 3,
  nombre: 'Correa Desactivada',
  activo: false,
};

test('getStockDisponible usa stock_disponible o calcula stock - reservado sin negativos', () => {
  assert.equal(getStockDisponible(prodA), 7);
  assert.equal(getStockDisponible({ stock: 5, stock_reservado: 2 }), 3);
  assert.equal(getStockDisponible({ stock: 2, stock_reservado: 5 }), 0);
});

test('esStockBajoMinimo detecta productos con stock > 0 y <= minimo', () => {
  assert.equal(esStockBajoMinimo(prodA), false);
  assert.equal(esStockBajoMinimo(prodB), true);
  assert.equal(esStockBajoMinimo({ stock: 0, stock_minimo: 2 }), false);
});

test('mergeVentaItems agrupa productos repetidos y filtra cantidades <= 0', () => {
  const merged = mergeVentaItems(prodA, 2, [
    { producto: prodA, cantidad: 1 },
    { producto: prodB, cantidad: 2 },
    { producto: prodInactivo, cantidad: 0 },
  ]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].cantidad, 3);
  assert.equal(merged[1].cantidad, 2);
});

test('validarItemsVenta bloquea lista vacía, inactivos, cantidades inválidas y sobreventa', () => {
  assert.match(validarItemsVenta([]) ?? '', /al menos un producto/i);
  assert.match(validarItemsVenta([{ producto: prodInactivo, cantidad: 1 }]) ?? '', /desactivado/i);
  assert.match(validarItemsVenta([{ producto: prodA, cantidad: 0 }]) ?? '', /inválida/i);
  assert.match(validarItemsVenta([{ producto: prodA, cantidad: 8 }]) ?? '', /Solo hay 7/);
  assert.equal(validarItemsVenta([{ producto: prodA, cantidad: 7 }]), null);
});

test('itemsVentaParaApi y totalItemsVenta calculan subtotales exactos a 2 decimales', () => {
  const items = [
    { producto: prodA, cantidad: 2 },
    { producto: prodB, cantidad: 3 },
  ];
  const apiItems = itemsVentaParaApi(items);
  assert.equal(apiItems[0].subtotal, 51);
  assert.equal(apiItems[1].subtotal, 30.75);
  assert.equal(totalItemsVenta(items), 81.75);
});

test('METODOS_PAGO_VENTA y labelMetodoPago cubren métodos esperados y sin clasificar', () => {
  assert.deepEqual(
    METODOS_PAGO_VENTA.map((m) => m.value),
    ['EFECTIVO', 'TRANSFERENCIA', 'TARJETA', 'OTRO'],
  );
  assert.equal(labelMetodoPago('TRANSFERENCIA'), 'Transferencia');
  assert.equal(labelMetodoPago(null), 'Sin clasificar');
});

test('validarFacturaProveedorIngreso exige número >= 2 chars y comprobante cuando requerido=true', () => {
  assert.equal(
    validarFacturaProveedorIngreso({ requerido: false, numeroFactura: '', comprobanteUrl: '' }),
    null,
  );
  assert.match(
    validarFacturaProveedorIngreso({ requerido: true, numeroFactura: '', comprobanteUrl: '/api/archivos/f.jpg' }) ?? '',
    /factura/i,
  );
  assert.match(
    validarFacturaProveedorIngreso({ requerido: true, numeroFactura: ' 1 ', comprobanteUrl: '/api/archivos/f.jpg' }) ?? '',
    /mínimo 2/i,
  );
  assert.match(
    validarFacturaProveedorIngreso({ requerido: true, numeroFactura: '001-002-000012345', comprobanteUrl: '   ' }) ?? '',
    /foto o PDF/i,
  );
  assert.equal(
    validarFacturaProveedorIngreso({
      requerido: true,
      numeroFactura: '001-002-000012345',
      comprobanteUrl: '/api/archivos/facturas/123.pdf',
    }),
    null,
  );
});
