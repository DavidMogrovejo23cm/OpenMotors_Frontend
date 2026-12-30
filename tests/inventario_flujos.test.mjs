import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const readSrc = (relPath) => readFileSync(resolve(__dirname, '..', relPath), 'utf8');

import {
  esStockBajoMinimo,
  getStockDisponible,
  isComprobanteEnviadoOEncolado,
  itemsVentaParaApi,
  labelMetodoPago,
  mergeVentaItems,
  METODOS_PAGO_VENTA,
  parseCantidadEnteraPositiva,
  totalItemsVenta,
  validarCantidadesVentaFormulario,
  validarFacturaProveedorIngreso,
  validarItemsVenta,
} from '../src/lib/inventarioHelpers.ts';
import { getRouteTitle } from '../src/lib/navigation.ts';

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
    ['EFECTIVO', 'TRANSFERENCIA', 'OTRO'],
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

test('isComprobanteEnviadoOEncolado acepta tanto sent como queued del backend', () => {
  assert.equal(isComprobanteEnviadoOEncolado({ sent: false, queued: true }), true);
  assert.equal(isComprobanteEnviadoOEncolado({ sent: true, queued: false }), true);
  assert.equal(isComprobanteEnviadoOEncolado({ sent: false, queued: false }), false);
  assert.equal(isComprobanteEnviadoOEncolado(undefined), false);
});

test('navConfig y navigation renombran /inventario/escaneo a Historial de inventario', () => {
  const navSrc = readSrc('src/components/layout/navConfig.ts');
  assert.match(navSrc, /to:\s*'\/inventario\/escaneo',\s*label:\s*'Historial de inventario',\s*shortLabel:\s*'Historial'/);
  assert.doesNotMatch(navSrc, /Escaneo y ventas|Escaneo de bodega/);
  assert.equal(getRouteTitle('/inventario/escaneo'), 'Historial de inventario');
});

test('EscaneoPage muestra solo Historial de inventario, mantiene CSV con 401 y aplica mínimo 3 caracteres al backend', () => {
  const src = readSrc('src/pages/inventory/EscaneoPage.tsx');
  assert.match(src, /Historial de inventario/);
  assert.match(src, /Historial de entradas, salidas, ventas, devoluciones y correcciones de bodega\./);
  assert.match(src, /exportandoCsv/);
  assert.match(src, /res\.status === 401[\s\S]*gm:unauthorized/);
  assert.match(src, /<SearchMinHint\s+query=\{filtroCodigo\}/);
  assert.match(src, /hasMinSearch\(filtroCodigo\)\s*\?\s*filtroCodigo\.trim\(\)\s*:\s*undefined/);
  assert.match(src, /kardexApi\.movimientosPaginado\(/);
  assert.match(src, /kardexApi\.exportarCsvUrl\(/);
  assert.match(src, /<Pagination\b/);
  assert.match(src, /<FacturaComprobanteModal\b/);

  // Secciones retiradas ya no deben existir en EscaneoPage
  for (const removed of [
    'Recibir productos',
    'Vender productos',
    'Usar en una orden',
    'Devolver productos',
    'Corregir conteo físico',
    'BarcodeCamera',
    'ventaDirecta',
    'kardexApi.ajuste',
  ]) {
    assert.equal(src.includes(removed), false, `No debe existir "${removed}" en EscaneoPage`);
  }
});

test('InventoryPage y DashboardPage usan acceso único a Historial de inventario y SearchMinHint con mínimo 3 caracteres', () => {
  const inv = readSrc('src/pages/inventory/InventoryPage.tsx');
  assert.match(inv, /to="\/inventario\/escaneo"[\s\S]{0,400}Historial de inventario/);
  assert.doesNotMatch(inv, /\/inventario\/escaneo\?tipo=/);
  assert.match(inv, /<SearchMinHint\s+query=\{search\}/);
  assert.match(inv, /<SearchMinHint\s+query=\{vnQuery\}/);
  assert.match(inv, /codigo:\s*hasMinSearch\(currentSearch\)\s*\?\s*currentSearch\.trim\(\)\s*:\s*undefined/);

  const dash = readSrc('src/pages/dashboard/DashboardPage.tsx');
  assert.match(dash, /to:\s*'\/inventario\/escaneo'[\s\S]{0,160}label:\s*'Historial de inventario'/);
  assert.match(dash, /Entradas, salidas, ventas y ajustes de bodega/);
  assert.doesNotMatch(dash, /\/inventario\/escaneo\?tipo=/);
});

test('InventoryPage y EscaneoPage integran historial de movimientos con recuperación de repuestos eliminados', () => {
  const inv = readSrc('src/pages/inventory/InventoryPage.tsx');
  assert.match(inv, /HistorialMovimientosModal/);
  assert.match(inv, /Historial de movimientos/);

  const modal = readSrc('src/components/inventory/HistorialMovimientosModal.tsx');
  assert.match(modal, /Repuestos eliminados/);
  assert.match(modal, /productosApi\.cambiarEstado\(idProducto, true\)/);
  assert.match(modal, /Recuperar repuesto/);

  const esc = readSrc('src/pages/inventory/EscaneoPage.tsx');
  assert.match(esc, /Repuestos eliminados/);
  assert.match(esc, /productosApi\.cambiarEstado\(idProducto, true\)/);
});

test('InventoryPage resetea paginación al cambiar stockView, protege modales apilados, oculta inactivos y usa baja lógica al eliminar', () => {
  const src = readSrc('src/pages/inventory/InventoryPage.tsx');
  assert.match(src, /dismissible=\{!addStockOpen && !provModalOpen\}/);
  assert.match(src, /dismissible=\{!provModalOpen\}/);
  assert.match(src, /const \[deletingProduct, setDeletingProduct\]/);
  assert.match(src, /const \[deletingCatId,\s*setDeletingCatId\]/);
  assert.match(src, /await productosApi\.cambiarEstado\(deleteTarget\.id_producto, false\)/);
  assert.doesNotMatch(src, /productosApi\.remove\(/);
  assert.doesNotMatch(src, /Desactivar repuesto/);
  assert.doesNotMatch(src, /Inactivos \(/);
  const idxEnUso = src.indexOf('const enUso = productos.some');
  const idxConfirmCat = src.indexOf("window.confirm('¿Eliminar esta categoría?')");
  assert.ok(idxEnUso > 0 && idxConfirmCat > idxEnUso, 'enUso debe validarse antes de window.confirm');
});

test('HerramientasPage, ProveedoresPage y FacturaProveedorInput preservan legacy, anti-doble clic y error de cámara', () => {
  const herr = readSrc('src/pages/herramientas/HerramientasPage.tsx');
  assert.match(herr, /DISPONIBLE:\s*'OPERATIVA'/);
  assert.match(herr, /MANTENIMIENTO:\s*'EN_MANTENIMIENTO'/);
  assert.match(herr, /FUERA_SERVICIO:\s*'FUERA_SERVICIO'/);
  assert.match(herr, /Limpiar filtros/);

  const prov = readSrc('src/pages/proveedores/ProveedoresPage.tsx');
  assert.match(prov, /const \[saving,\s*setSaving\]\s*=\s*useState\(false\)/);
  assert.match(prov, /existingCodigos/);
  assert.match(prov, /loadError/);
  assert.match(prov, /const isSinCodigo = codigo === 'SIN-CODIGO'/);

  const fac = readSrc('src/components/inventory/FacturaProveedorInput.tsx');
  assert.match(fac, /catch \(camErr\)/);
  assert.match(fac, /setUploadError\(/);
  assert.match(fac, /mountedRef/);
  assert.match(fac, /uploadTokenRef/);
});

test('validarCantidadesVentaFormulario rechaza 0, vacío, negativos y decimales en principal o extras sin descartarlos silenciosamente', () => {
  assert.equal(parseCantidadEnteraPositiva('0'), null);
  assert.equal(parseCantidadEnteraPositiva(''), null);
  assert.equal(parseCantidadEnteraPositiva('-2'), null);
  assert.equal(parseCantidadEnteraPositiva('1.5'), null);
  assert.equal(parseCantidadEnteraPositiva('3'), 3);

  assert.match(validarCantidadesVentaFormulario(prodA, '0', []) ?? '', /Cantidad inválida/i);
  assert.match(validarCantidadesVentaFormulario(prodA, '', [{ producto: prodB, cantidad: 1 }]) ?? '', /Pastillas Freno/);
  assert.match(validarCantidadesVentaFormulario(prodA, '1', [{ producto: prodB, cantidad: 0 }]) ?? '', /Filtro Aceite/);
  assert.match(validarCantidadesVentaFormulario(prodA, '1', [{ producto: prodB, cantidad: -1 }]) ?? '', /Filtro Aceite/);
  assert.equal(validarCantidadesVentaFormulario(prodA, '2', [{ producto: prodB, cantidad: 1 }]), null);
});

test('InventoryPage cumple contratos de foto en error, cabecera sin duplicado y validación de cantidades', () => {
  const inv = readSrc('src/pages/inventory/InventoryPage.tsx');
  assert.match(inv, /validarCantidadesVentaFormulario\(sellTarget, sellQty, sellExtras\)/);
  assert.match(inv, /validarCantidadesVentaFormulario\(vnTarget, vnQty, vnExtras\)/);
  assert.doesNotMatch(inv, /finally\s*\{\s*setSaving\(false\);\s*setImageFile\(null\)/);
  assert.equal(
    (inv.match(/openHistorialFacturas\(\)/g) ?? []).length,
    1,
    'Historial de facturas no debe duplicarse en cabecera',
  );
});
