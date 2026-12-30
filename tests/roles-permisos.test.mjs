import test from 'node:test';
import assert from 'node:assert/strict';
import { canAccessModulo } from '../src/lib/utils.ts';

test('RF-03: Administrador tiene acceso total a todos los módulos', () => {
  assert.equal(canAccessModulo([], 'contabilidad', true, false), true);
  assert.equal(canAccessModulo([], 'proveedores', true, false), true);
  assert.equal(canAccessModulo([], 'inventario', true, false), true);
  assert.equal(canAccessModulo([], 'registros', true, false), true);
  assert.equal(canAccessModulo([], 'clientes', true, false), true);
});

test('RF-03: Mecánico sin permisos adicionales tiene restringido acceso a proveedores, escaneo y módulos exclusivos de admin', () => {
  // Módulos base permitidos para mecánico (contabilidad es exclusiva del administrador)
  assert.equal(canAccessModulo([], 'registros', false, true), true);
  assert.equal(canAccessModulo([], 'diagnostico', false, true), true);
  assert.equal(canAccessModulo([], 'alertas', false, true), true);
  assert.equal(canAccessModulo([], 'contabilidad', false, true), false);

  // Módulos restringidos sin permiso especial o exclusivos de admin
  assert.equal(canAccessModulo([], 'proveedores', false, true), false);
  assert.equal(canAccessModulo([], 'escaneo', false, true), false);
  assert.equal(canAccessModulo([], 'usuarios', false, true), false);
  assert.equal(canAccessModulo([], 'pagos', false, true), false);
});

test('RF-03: Concesión de permisos de inventario habilita proveedores y escaneo al mecánico', () => {
  assert.equal(canAccessModulo(['inventario_entradas'], 'proveedores', false, true), true);
  assert.equal(canAccessModulo(['inventario_entradas'], 'escaneo', false, true), true);
  assert.equal(canAccessModulo(['inventario_consumos'], 'escaneo', false, true), true);
  assert.equal(canAccessModulo(['inventario_consumos'], 'proveedores', false, true), false);
  assert.equal(canAccessModulo(['inventario_entradas'], 'usuarios', false, true), false);
});

test('RF-03: Cliente no tiene acceso a módulos operativos del taller', () => {
  assert.equal(canAccessModulo([], 'registros', false, false), false);
  assert.equal(canAccessModulo([], 'inventario', false, false), false);
  assert.equal(canAccessModulo([], 'proveedores', false, false), false);
  assert.equal(canAccessModulo([], 'escaneo', false, false), false);
  assert.equal(canAccessModulo([], 'contabilidad', false, false), false);
  assert.equal(canAccessModulo([], 'clientes', false, false), false);
});
