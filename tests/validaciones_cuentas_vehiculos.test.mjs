import test from 'node:test';
import assert from 'node:assert/strict';

import {
  evaluarContrasenaFuerte,
  generarUsuarioDesdeNombre,
  validarCedulaRuc,
  validarCelular,
  validarCorreo,
  validarNombreYApellido,
  validarPlacaVehiculo,
  validarUsuario,
} from '../src/lib/validaciones.ts';

test('generarUsuarioDesdeNombre crea usuario limpio a partir de nombre y apellido', () => {
  assert.equal(generarUsuarioDesdeNombre('Juan Pérez'), 'juan.perez');
  assert.equal(generarUsuarioDesdeNombre('María José Núñez López'), 'maria.nunez');
  assert.equal(generarUsuarioDesdeNombre('  Ángel   Peña  '), 'angel.pena');
  assert.equal(generarUsuarioDesdeNombre(''), '');
});

test('validarNombreYApellido exige nombre y apellido', () => {
  assert.ok(validarNombreYApellido('Juan'));
  assert.ok(validarNombreYApellido('  '));
  assert.equal(validarNombreYApellido('Juan Pérez'), null);
});

test('validarUsuario y validarCorreo rechazan formatos inválidos', () => {
  assert.ok(validarUsuario('ab'));
  assert.ok(validarUsuario('juan perez'));
  assert.equal(validarUsuario('juan.perez2'), null);

  assert.ok(validarCorreo('sin-arroba'));
  assert.ok(validarCorreo('a@b'));
  assert.equal(validarCorreo('cliente@openmotors.ec'), null);
});

test('validarCelular acepta formato ecuatoriano válido y rechaza inválidos', () => {
  assert.equal(validarCelular('0991234567'), null);
  assert.equal(validarCelular('+593991234567'), null);
  assert.equal(validarCelular('022345678'), null);
  assert.ok(validarCelular('12345'));
  assert.ok(validarCelular('0999999999'));
  assert.ok(validarCelular('abc9912345'));
});

test('validarCedulaRuc valida 10 dígitos (cédula) y 13 dígitos (RUC)', () => {
  assert.equal(validarCedulaRuc('1712345678'), null);
  assert.equal(validarCedulaRuc('0102030405001'), null);
  assert.ok(validarCedulaRuc('12345'));
  assert.ok(validarCedulaRuc('9912345678'));
  assert.ok(validarCedulaRuc('1792345678'));
  assert.ok(validarCedulaRuc('0000000000'));
  assert.ok(validarCedulaRuc('171234567a'));
});

test('evaluarContrasenaFuerte exige mínimo 8 caracteres, mayúscula, minúscula y número', () => {
  assert.equal(evaluarContrasenaFuerte('123456').valida, false);
  assert.equal(evaluarContrasenaFuerte('password123').valida, false);
  assert.equal(evaluarContrasenaFuerte('PASSWORD123').valida, false);
  assert.equal(evaluarContrasenaFuerte('Password').valida, false);
  assert.equal(evaluarContrasenaFuerte('Pass word1').valida, false);
  assert.equal(evaluarContrasenaFuerte('Clave123').valida, true);
  assert.equal(evaluarContrasenaFuerte('ClaveSegura123!').nivel, 'fuerte');
});

test('validarPlacaVehiculo acepta placas válidas y rechaza incompletas', () => {
  assert.equal(validarPlacaVehiculo('ABC-1234'), null);
  assert.equal(validarPlacaVehiculo('pba1234'), null);
  assert.ok(validarPlacaVehiculo('123456'));
  assert.ok(validarPlacaVehiculo('AB-1'));
});
