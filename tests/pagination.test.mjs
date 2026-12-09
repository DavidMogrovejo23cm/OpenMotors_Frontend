import test from 'node:test';
import assert from 'node:assert/strict';

import { clampPage, getTotalPages, getVisiblePages, paginateItems } from '../src/lib/pagination.ts';

test('paginateItems divide arreglos correctamente y acota páginas fuera de rango tras filtrar', () => {
  const data = Array.from({ length: 25 }, (_, i) => i + 1);

  const p1 = paginateItems(data, 1, 10);
  assert.deepEqual(p1.items, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(p1.startIndex, 1);
  assert.equal(p1.endIndex, 10);
  assert.equal(p1.totalPages, 3);

  const p3 = paginateItems(data, 3, 10);
  assert.deepEqual(p3.items, [21, 22, 23, 24, 25]);
  assert.equal(p3.startIndex, 21);
  assert.equal(p3.endIndex, 25);

  // Si el filtro reduce los datos a 3 elementos mientras el usuario estaba en página 4 -> vuelve a 1
  const shrunk = paginateItems([101, 102, 103], 4, 10);
  assert.equal(shrunk.page, 1);
  assert.deepEqual(shrunk.items, [101, 102, 103]);
  assert.equal(shrunk.startIndex, 1);
  assert.equal(shrunk.endIndex, 3);

  // Arreglo vacío
  const empty = paginateItems([], 2, 10);
  assert.equal(empty.page, 1);
  assert.equal(empty.totalPages, 1);
  assert.equal(empty.startIndex, 0);
  assert.equal(empty.endIndex, 0);
  assert.deepEqual(empty.items, []);
});

test('getVisiblePages genera elipsis compactas para muchas páginas y clampPage evita valores <= 0', () => {
  assert.equal(getTotalPages(0, 10), 1);
  assert.equal(clampPage(-3, 25, 10), 1);
  assert.equal(clampPage(99, 25, 10), 3);

  assert.deepEqual(getVisiblePages(1, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(getVisiblePages(1, 12), [1, 2, 'ellipsis', 12]);
  assert.deepEqual(getVisiblePages(6, 12), [1, 'ellipsis', 5, 6, 7, 'ellipsis', 12]);
  assert.deepEqual(getVisiblePages(12, 12), [1, 'ellipsis', 11, 12]);
});
