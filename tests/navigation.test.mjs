import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getFallbackBackPath,
  getRouteTitle,
  peekPreviousNavTarget,
  popNavHistory,
  pushNavHistory,
  shouldShowGlobalBack,
} from '../src/lib/navigation.ts';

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
  assert.equal(getFallbackBackPath('/inventario/escaneo', false, '?orden=15&tipo=salida'), '/ordenes/15');
  assert.equal(getFallbackBackPath('/perfiles/2', false), '/usuarios');
  assert.equal(getFallbackBackPath('/clientes', false), '/dashboard');
  assert.equal(getFallbackBackPath('/mi-carro', true), '/portal');
});

test('pila de navegación conserva continuidad real Orden -> Inventario -> Escaneo -> Volver sin bucles', () => {
  let stack = [];
  stack = pushNavHistory(stack, '/dashboard', false);
  stack = pushNavHistory(stack, '/registros', false);
  stack = pushNavHistory(stack, '/ordenes/5', false);
  stack = pushNavHistory(stack, '/inventario', false);
  stack = pushNavHistory(stack, '/inventario/escaneo?tipo=salida', false);

  // Cambiar solo query params en Escaneo no crea pasos duplicados
  stack = pushNavHistory(stack, '/inventario/escaneo?tipo=devolucion', false);
  assert.equal(stack.length, 5);

  // 1er Volver: Escaneo -> Inventario
  assert.equal(peekPreviousNavTarget(stack, '/inventario/escaneo', false, '?tipo=devolucion'), '/inventario');
  let step = popNavHistory(stack, '/inventario/escaneo', false, '?tipo=devolucion');
  assert.equal(step.target, '/inventario');
  stack = pushNavHistory(step.nextStack, step.target, false);

  // 2do Volver: Inventario -> Orden #5 (NO rebota de vuelta a Escaneo)
  assert.equal(peekPreviousNavTarget(stack, '/inventario', false), '/ordenes/5');
  assert.equal(getRouteTitle('/ordenes/5'), 'Orden #5');
  step = popNavHistory(stack, '/inventario', false);
  assert.equal(step.target, '/ordenes/5');
  stack = pushNavHistory(step.nextStack, step.target, false);

  // 3er Volver: Orden #5 -> Órdenes de trabajo
  step = popNavHistory(stack, '/ordenes/5', false);
  assert.equal(step.target, '/registros');
  stack = pushNavHistory(step.nextStack, step.target, false);

  // 4to Volver: Órdenes de trabajo -> Inicio del taller
  step = popNavHistory(stack, '/registros', false);
  assert.equal(step.target, '/dashboard');
});

test('pila de navegación ignora /login y sincroniza retroceso nativo del navegador sin bucles', () => {
  let stack = [];
  stack = pushNavHistory(stack, '/login', false);
  assert.deepEqual(stack, []);

  stack = pushNavHistory(stack, '/ordenes/9', false);
  stack = pushNavHistory(stack, '/inventario/escaneo?orden=9&tipo=salida', false);
  // Si el usuario usa el botón Atrás del navegador y vuelve a /ordenes/9, hace pop en vez de duplicar
  stack = pushNavHistory(stack, '/ordenes/9', false);
  assert.deepEqual(stack, ['/ordenes/9']);
});
