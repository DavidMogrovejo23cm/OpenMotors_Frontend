import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calcularEstadoAceite,
  calcularEstadoLocal,
  extraerNombreAceiteDeItems,
  tiposMantenimientoEnTexto,
} from '../src/lib/mantenimiento.ts';

test('calcularEstadoAceite nunca genera porcentajes mayores a 100 y maneja SIN_REGISTRO', () => {
  const sin = calcularEstadoAceite(202222, null);
  assert.equal(sin.estado, 'SIN_REGISTRO');
  assert.equal(sin.registrado, false);
  assert.equal(sin.porcentajeDesgaste, 0);

  const ok = calcularEstadoAceite(51000, {
    kmServicio: 50000,
    intervaloKm: 5000,
    aceiteUtilizado: '10W-30 Semisintético',
  });
  assert.equal(ok.estado, 'OK');
  assert.equal(ok.porcentajeDesgaste, 20);
  assert.equal(ok.proximoCambioKm, 55000);
  assert.equal(ok.kmRestante, 4000);
  assert.equal(ok.aceiteUtilizado, '10W-30 Semisintético');

  const proximo = calcularEstadoAceite(54200, { kmServicio: 50000, intervaloKm: 5000 });
  assert.equal(proximo.estado, 'PROXIMO');
  assert.equal(proximo.porcentajeDesgaste, 84);
  assert.equal(proximo.kmRestante, 800);

  const vencido = calcularEstadoAceite(62000, { kmServicio: 50000, intervaloKm: 5000 });
  assert.equal(vencido.estado, 'VENCIDO');
  assert.equal(vencido.porcentajeDesgaste, 100);
  assert.equal(vencido.kmRestante, 0);
  assert.equal(vencido.kmExcedido, 7000);
});

test('calcularEstadoLocal devuelve solo Aceite de motor y detectar texto/nombre de aceite funciona', () => {
  const lista = calcularEstadoLocal(1600, 52500, {
    CAMBIO_ACEITE: { kmServicio: 50000, intervaloKm: 5000, aceiteUtilizado: 'Mobil 1 5W-30' },
  });
  assert.equal(lista.length, 1);
  assert.equal(lista[0].tipo, 'CAMBIO_ACEITE');
  assert.equal(lista[0].porcentajeDesgaste, 50);

  assert.deepEqual(tiposMantenimientoEnTexto('Cambio de aceite y filtro'), ['CAMBIO_ACEITE']);
  assert.deepEqual(tiposMantenimientoEnTexto('Cambio de pastillas de freno'), []);
  assert.equal(
    extraerNombreAceiteDeItems(['Mano de obra cambio de aceite', 'Filtro de aceite', 'Aceite Castrol 5W-30']),
    'Aceite Castrol 5W-30',
  );
});
