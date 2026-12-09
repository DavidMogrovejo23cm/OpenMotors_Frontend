import test from 'node:test';
import assert from 'node:assert/strict';
import { construirPredictivoSimple } from '../src/lib/predictivoSimple.ts';

test('construirPredictivoSimple filtra solo aceite de motor y formatea estado, aceite e intervalo', () => {
  const res = construirPredictivoSimple([
    {
      tipo: 'REVISION_GENERAL',
      intervaloKm: 5000,
      kmRestante: 3200,
      porcentajeDesgaste: 36,
      estado: 'OK',
    },
    {
      tipo: 'FRENOS',
      intervaloKm: 4000,
      kmRestante: 400,
      porcentajeDesgaste: 82,
      estado: 'PROXIMO',
    },
    {
      tipo: 'CAMBIO_ACEITE',
      registrado: true,
      intervaloKm: 5000,
      ultimoCambioKm: 50000,
      proximoCambioKm: 55000,
      kmRestante: 0,
      kmExcedido: 400,
      porcentajeDesgaste: 100,
      aceiteUtilizado: 'Castrol GTX 10W-30',
      estado: 'VENCIDO',
    },
  ]);

  assert.equal(res.length, 1);
  assert.equal(res[0].tipo, 'CAMBIO_ACEITE');
  assert.equal(res[0].titulo, 'Cambio de aceite de motor');
  assert.equal(res[0].estado, 'VENCIDO');
  assert.equal(res[0].aceiteUtilizado, 'Castrol GTX 10W-30');
  assert.match(res[0].resumen, /Vencido por 400 km/);
  assert.match(res[0].textoDiagnostico, /Castrol GTX 10W-30/);
});

test('construirPredictivoSimple maneja SIN_REGISTRO sin mostrar vencido ni porcentaje falso', () => {
  const res = construirPredictivoSimple([
    {
      tipo: 'CAMBIO_ACEITE',
      registrado: false,
      intervaloKm: 5000,
      kmRestante: 5000,
      porcentajeDesgaste: 0,
      estado: 'SIN_REGISTRO',
    },
  ]);

  assert.equal(res.length, 1);
  assert.equal(res[0].registrado, false);
  assert.equal(res[0].estado, 'SIN_REGISTRO');
  assert.equal(res[0].porcentaje, 0);
  assert.match(res[0].resumen, /Sin cambio de aceite registrado/);
});
