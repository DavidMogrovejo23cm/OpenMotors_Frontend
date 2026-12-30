import test from 'node:test';
import assert from 'node:assert/strict';
import { estadoBotonAsistencia, fechaEnTaller } from '../src/lib/asistencia.ts';

const base = {
  ahora: '2026-12-28T07:59:59-05:00', accion: 'ENTRADA', permitido: false,
  habilitada_desde: '2026-12-28T08:00:00-05:00', habilitada_hasta: '2026-12-28T17:00:00-05:00',
  mensaje: 'Podrás registrar la entrada desde las 08:00.',
};

test('la fecha del taller usa Ecuador incluso al cambiar el día UTC', () => {
  assert.equal(fechaEnTaller(new Date('2026-12-30T03:00:00Z')), '2026-12-29');
  assert.equal(fechaEnTaller(new Date('2027-01-01T04:59:59Z')), '2026-12-31');
  assert.equal(fechaEnTaller(new Date('2027-01-01T05:00:00Z')), '2027-01-01');
});

test('habilita al comenzar el turno con el reloj recibido del servidor', () => {
  assert.equal(estadoBotonAsistencia(base, 0).permitido, false);
  assert.equal(estadoBotonAsistencia(base, 999).permitido, false);
  assert.equal(estadoBotonAsistencia(base, 1000).permitido, true);
});

test('deshabilita en el límite de la ventana aunque no haya llegado otro sondeo', () => {
  const fin = { ...base, ahora: '2026-12-28T16:59:59-05:00' };
  assert.equal(estadoBotonAsistencia(fin, 999).permitido, true);
  assert.equal(estadoBotonAsistencia(fin, 1000).permitido, false);
  const salida = { ...fin, accion: 'SALIDA', ahora: '2026-12-28T17:00:59-05:00', habilitada_hasta: '2026-12-28T17:01:00-05:00' };
  assert.equal(estadoBotonAsistencia(salida, 999).permitido, true);
  assert.equal(estadoBotonAsistencia(salida, 1000).permitido, false);
});

test('sin jornada o registro completo nunca habilita; una consulta vencida requiere actualización', () => {
  const dentro = { ...base, ahora: '2026-12-28T10:00:00-05:00' };
  for (const accion of [null, 'ENTRADA', 'SALIDA']) {
    assert.equal(estadoBotonAsistencia({ ...dentro, accion }, 90_000).permitido, false);
  }
  assert.equal(estadoBotonAsistencia({ ...dentro, accion: null }, 0).permitido, false);
  assert.equal(estadoBotonAsistencia({ ...dentro, habilitada_desde: null, habilitada_hasta: null }, 0).permitido, false);
});

test('no habilita con una fecha inválida ni tiempo transcurrido inválido', () => {
  assert.equal(estadoBotonAsistencia({ ...base, ahora: 'invalido' }, 0).permitido, false);
  assert.equal(estadoBotonAsistencia(base, Number.NaN).permitido, false);
});
