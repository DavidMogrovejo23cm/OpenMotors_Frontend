import test from 'node:test';
import assert from 'node:assert/strict';
import { construirPredictivoSimple } from '../src/lib/predictivoSimple.ts';

test('construirPredictivoSimple ordena vencidos y próximos primero con textos simples', () => {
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
      tipo: 'ACEITE',
      intervaloKm: 5000,
      kmRestante: 0,
      porcentajeDesgaste: 100,
      estado: 'VENCIDO',
    },
  ]);

  assert.equal(res.length, 3);
  assert.equal(res[0].tipo, 'ACEITE');
  assert.equal(res[0].titulo, 'Cambio de aceite');
  assert.equal(res[0].estado, 'VENCIDO');
  assert.equal(res[0].resumen, 'Toca cambio ahora');

  assert.equal(res[1].tipo, 'FRENOS');
  assert.equal(res[1].estado, 'PROXIMO');
  assert.match(res[1].resumen, /Próximo/);

  assert.equal(res[2].tipo, 'REVISION_GENERAL');
  assert.equal(res[2].estado, 'OK');
  assert.match(res[2].resumen, /Al día/);
});
