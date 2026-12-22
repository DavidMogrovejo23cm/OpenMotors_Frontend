import test from 'node:test';
import assert from 'node:assert/strict';
import { serviceDay, localDay } from '../src/lib/utils.ts';

test('Las fechas del historial sin hora conservan su día', () => {
  assert.equal(serviceDay('2026-01-01'), '2026-01-01');
  assert.equal(serviceDay([2026, 2, 9]), '2026-02-09');
  assert.equal(serviceDay(null), '');
});

test('El historial usa el día local al cruzar la medianoche UTC', () => {
  const previous = process.env.TZ;
  try {
    process.env.TZ = 'America/Guayaquil';
    assert.equal(serviceDay('2026-01-01T04:59:59Z'), '2025-12-31');
    assert.equal(serviceDay('2026-01-01T05:00:00Z'), '2026-01-01');
    assert.equal(localDay(new Date(2026, 0, 1, 23, 59)), '2026-01-01');
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});
