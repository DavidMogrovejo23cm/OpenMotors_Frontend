import test from 'node:test';
import assert from 'node:assert/strict';
import { prepararNombrePersona, prepararDocumentoIdentidad, validarNombreYApellido, validarCedulaRuc, evaluarContrasenaFuerte } from '../src/lib/validaciones.ts';
import { limpiarCodigoEscaneado, validarFormatoCodigoBarras } from '../src/lib/barcodeScanner.ts';

test('el formulario conserva nombre real y pasaporte durante la escritura y validación', () => {
  for (const name of ["María O'Connor", 'Jean-Luc Pérez']) {
    assert.equal(prepararNombrePersona(name), name);
    assert.equal(validarNombreYApellido(prepararNombrePersona(name)), null);
  }
  for (const doc of ['PA123456', 'AB-9876543', '1710034065']) {
    assert.equal(prepararDocumentoIdentidad(doc), doc);
    assert.equal(validarCedulaRuc(prepararDocumentoIdentidad(doc)), null);
  }
  assert.equal(prepararDocumentoIdentidad('pa123456'), 'PA123456');
  assert.equal(prepararNombrePersona('Juan123 Pérez'), 'Juan123 Pérez');
  assert.ok(validarNombreYApellido(prepararNombrePersona('Juan123 Pérez')));
  assert.equal(prepararDocumentoIdentidad('171234567a'), '171234567A');
  assert.ok(validarCedulaRuc(prepararDocumentoIdentidad('171234567a')));
});

test('el escaneo elimina terminadores de borde y rechaza controles internos sin unir dos códigos', () => {
  assert.equal(limpiarCodigoEscaneado(' 0012345678905\r\n\t'), '0012345678905');
  for (const code of ['REP\n0007', 'REP\t0007', '00123\r456']) {
    assert.equal(limpiarCodigoEscaneado(code), code);
    assert.equal(validarFormatoCodigoBarras(code).valido, false);
  }
});

test('la contraseña se valida por bytes UTF-8 y no solo por caracteres', () => {
  assert.equal(evaluarContrasenaFuerte('Ab1' + 'x'.repeat(69)).valida, true);
  assert.equal(evaluarContrasenaFuerte('Ab1' + 'x'.repeat(70)).valida, false);
  assert.equal(evaluarContrasenaFuerte('Ab1' + 'ñ'.repeat(35)).valida, false);
});
