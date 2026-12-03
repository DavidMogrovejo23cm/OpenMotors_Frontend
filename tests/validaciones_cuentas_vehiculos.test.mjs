import test from 'node:test';
import assert from 'node:assert/strict';

import {
  evaluarContrasenaFuerte,
  filtrarCelularEc,
  filtrarPlaca,
  filtrarSoloDigitos,
  filtrarSoloLetras,
  generarUsuarioDesdeNombre,
  validarCedulaRuc,
  validarCelular,
  validarCiudad,
  validarColorVehiculo,
  validarCorreo,
  validarNombreYApellido,
  validarPlacaVehiculo,
  validarUsuario,
  validarVinVehiculo,
} from '../src/lib/validaciones.ts';

test('generarUsuarioDesdeNombre crea usuario limpio a partir de nombre y apellido', () => {
  assert.equal(generarUsuarioDesdeNombre('Juan Pérez'), 'juan.perez');
  assert.equal(generarUsuarioDesdeNombre('María José Núñez López'), 'maria.nunez');
  assert.equal(generarUsuarioDesdeNombre('  Ángel   Peña  '), 'angel.pena');
  assert.equal(generarUsuarioDesdeNombre(''), '');
});

test('validarNombreYApellido y validarCiudad aceptan solo letras y espacios', () => {
  assert.ok(validarNombreYApellido('Juan'));
  assert.ok(validarNombreYApellido('  '));
  assert.ok(validarNombreYApellido('Juan123 Pérez'));
  assert.ok(validarNombreYApellido('María @López'));
  assert.equal(validarNombreYApellido('Juan Pérez'), null);
  assert.equal(validarNombreYApellido('María José Núñez'), null);

  assert.equal(validarCiudad('Cuenca'), null);
  assert.equal(validarCiudad('Sto. Domingo'), null);
  assert.ok(validarCiudad('Quito123'));
  assert.ok(validarCiudad('Guayaquil!'));
});

test('validarUsuario y validarCorreo rechazan formatos inválidos y errores de dominio', () => {
  assert.ok(validarUsuario('ab'));
  assert.ok(validarUsuario('juan perez'));
  assert.equal(validarUsuario('juan.perez2'), null);

  assert.ok(validarCorreo('sin-arroba'));
  assert.ok(validarCorreo('a@b'));
  assert.ok(validarCorreo('juan@gamil.com'));
  assert.ok(validarCorreo('juan@gmail.con'));
  assert.ok(validarCorreo('juan..perez@gmail.com'));
  assert.equal(validarCorreo('cliente@gmail.com'), null);
  assert.equal(validarCorreo('cliente@openmotors.ec'), null);
});

test('validarCelular exige celular ecuatoriano válido (09... o +5939...)', () => {
  assert.equal(validarCelular('0991234567'), null);
  assert.equal(validarCelular('+593991234567'), null);
  assert.ok(validarCelular('022345678')); // fijo rechazado cuando se exige celular
  assert.equal(validarCelular('022345678', true, true), null); // fijo permitido solo en proveedores
  assert.ok(validarCelular('1234567890'));
  assert.ok(validarCelular('12345'));
  assert.ok(validarCelular('0999999999'));
  assert.ok(validarCelular('abc9912345'));
});

test('validarCedulaRuc aplica validación oficial ecuatoriana (provincia + Módulo 10 / RUC)', () => {
  assert.equal(validarCedulaRuc('1710034065'), null); // cédula EC válida Módulo 10
  assert.equal(validarCedulaRuc('1712345675'), null); // cédula EC válida Módulo 10
  assert.equal(validarCedulaRuc('0102030400'), null); // cédula Azuay válida Módulo 10
  assert.equal(validarCedulaRuc('1710034065001'), null); // RUC persona natural válido
  assert.equal(validarCedulaRuc('1790016919001'), null); // RUC sociedad privada válido (Módulo 11)
  assert.equal(validarCedulaRuc('9999999999', true, true), null); // consumidor final solo cuando se habilita

  assert.ok(validarCedulaRuc('1712345678')); // dígito verificador incorrecto
  assert.ok(validarCedulaRuc('0102030405')); // dígito verificador incorrecto
  assert.ok(validarCedulaRuc('12345'));
  assert.ok(validarCedulaRuc('9912345678')); // provincia inválida
  assert.ok(validarCedulaRuc('1762345670')); // tercer dígito > 5 en cédula
  assert.ok(validarCedulaRuc('0000000000'));
  assert.ok(validarCedulaRuc('171234567a'));
  assert.ok(validarCedulaRuc('1710034065000')); // establecimiento 000 inválido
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

test('validadores y sanitizadores de vehículos y campos filtran caracteres inválidos', () => {
  assert.equal(validarPlacaVehiculo('ABC-1234'), null);
  assert.equal(validarPlacaVehiculo('pba1234'), null);
  assert.ok(validarPlacaVehiculo('123456'));
  assert.ok(validarPlacaVehiculo('AB-1'));

  assert.equal(validarColorVehiculo('Rojo vino'), null);
  assert.ok(validarColorVehiculo('Rojo 123'));

  assert.equal(validarVinVehiculo('1HGCM82633A004352'), null);
  assert.ok(validarVinVehiculo('INVALID-O-Q'));

  assert.equal(filtrarSoloLetras('Juan123 @Pérez!'), 'Juan Pérez');
  assert.equal(filtrarSoloDigitos('17-10a03b4065', 10), '1710034065');
  assert.equal(filtrarCelularEc('+593abc99123456789'), '+593991234567');
  assert.equal(filtrarPlaca('pba-1234!'), 'PBA-1234');
});
