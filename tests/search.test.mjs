import test from 'node:test';
import assert from 'node:assert/strict';

import { matchesSearch, normalizeSearchText } from '../src/lib/search.ts';

test('normalizeSearchText elimina tildes, mayúsculas y espacios repetidos', () => {
  assert.equal(normalizeSearchText('  Mecánico   Principal  '), 'mecanico principal');
  assert.equal(normalizeSearchText('Bujía Íridium 5W-30'), 'bujia iridium 5w-30');
  assert.equal(normalizeSearchText(null), '');
  assert.equal(normalizeSearchText(undefined), '');
});

test('matchesSearch busca sin distinguir tildes, espacios de borde ni guiones en placas y códigos', () => {
  // Tildes y mayúsculas
  assert.equal(matchesSearch('  mecanico  ', ['Mecánico Principal', 'mecanico@openauto.com']), true);
  assert.equal(matchesSearch('bujia', ['Bujía Iridium', 'COD-001']), true);

  // Placas y códigos con y sin guion
  assert.equal(matchesSearch('PBA1234', ['PBA-1234', 'Toyota Corolla']), true);
  assert.equal(matchesSearch('pba-1234 ', ['PBA-1234', 'Toyota Corolla']), true);
  assert.equal(matchesSearch('COD001', ['Aceite de caja 1', 'COD-001']), true);
  assert.equal(matchesSearch('ORD000012', ['ORD-000012', 'Cliente Demo']), true);

  // Búsqueda multipalabra combinando distintos campos
  assert.equal(matchesSearch('david 0107308587', ['DAVID MOGROVEJO', '0107308587', 'david@gmail.com']), true);
  assert.equal(matchesSearch('toyota corolla 2021', ['Toyota', 'Corolla', 2021, 'AUD-1234']), true);

  // No coincidencia y tolerancia a valores nulos
  assert.equal(matchesSearch('inexistente', [null, undefined, 'Aceite de caja 1', 'COD-001']), false);
  assert.equal(matchesSearch('   ', [null, undefined]), true);
});
