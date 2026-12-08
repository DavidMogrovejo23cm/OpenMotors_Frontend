import test from 'node:test';
import assert from 'node:assert/strict';
import { getFallbackBackPath, shouldShowGlobalBack } from '../src/lib/navigation.ts';

test('shouldShowGlobalBack muestra el botón Volver en todas las secciones internas salvo el inicio del rol', () => {
  // Staff (admin / mecánico): home es /dashboard
  assert.equal(shouldShowGlobalBack('/dashboard', false), false);
  assert.equal(shouldShowGlobalBack('/registros', false), true);
  assert.equal(shouldShowGlobalBack('/ordenes/12', false), true);
  assert.equal(shouldShowGlobalBack('/inventario', false), true);
  assert.equal(shouldShowGlobalBack('/inventario/escaneo', false), true);
  assert.equal(shouldShowGlobalBack('/carros', false), true);
  assert.equal(shouldShowGlobalBack('/carros/7', false), true);
  assert.equal(shouldShowGlobalBack('/clientes', false), true);
  assert.equal(shouldShowGlobalBack('/usuarios', false), true);
  assert.equal(shouldShowGlobalBack('/perfiles/3', false), true);
  assert.equal(shouldShowGlobalBack('/personal', false), true);
  assert.equal(shouldShowGlobalBack('/diagnostico', false), true);
  assert.equal(shouldShowGlobalBack('/proveedores', false), true);
  assert.equal(shouldShowGlobalBack('/alertas', false), true);
  assert.equal(shouldShowGlobalBack('/contabilidad', false), true);
  assert.equal(shouldShowGlobalBack('/pagos', false), true);
  assert.equal(shouldShowGlobalBack('/herramientas', false), true);
  assert.equal(shouldShowGlobalBack('/ajustes', false), true);
  assert.equal(shouldShowGlobalBack('/invoice/12', false), true);

  // Cliente: home es /portal
  assert.equal(shouldShowGlobalBack('/portal', true), false);
  assert.equal(shouldShowGlobalBack('/mi-carro', true), true);
  assert.equal(shouldShowGlobalBack('/ordenes/12', true), true);
  assert.equal(shouldShowGlobalBack('/ajustes', true), true);
  assert.equal(shouldShowGlobalBack('/invoice/12', true), true);
});

test('getFallbackBackPath resuelve la ruta padre segura cuando no existe historial previo', () => {
  assert.equal(getFallbackBackPath('/ordenes/15', false), '/registros');
  assert.equal(getFallbackBackPath('/ordenes/15', true), '/portal');
  assert.equal(getFallbackBackPath('/invoice/15', false), '/registros');
  assert.equal(getFallbackBackPath('/carros/4', false), '/carros');
  assert.equal(getFallbackBackPath('/inventario/escaneo', false), '/inventario');
  assert.equal(getFallbackBackPath('/perfiles/2', false), '/usuarios');
  assert.equal(getFallbackBackPath('/clientes', false), '/dashboard');
  assert.equal(getFallbackBackPath('/mi-carro', true), '/portal');
});
