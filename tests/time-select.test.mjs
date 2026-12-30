import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  BREAK_MINUTE_OPTIONS,
  CLOCK_TIME_OPTIONS,
  DURATION_HOUR_OPTIONS,
  formatDurationHours,
  getBreakMinuteOptions,
  getClockTimeOptions,
  getDurationHourOptions,
  normalizeDurationValue,
} from '../src/lib/timeOptions.ts';

const root = path.resolve(import.meta.dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('getDurationHourOptions incluye rangos estándar y preserva valores históricos no estándar', () => {
  assert.ok(DURATION_HOUR_OPTIONS.length >= 20);
  assert.equal(normalizeDurationValue(1), '1');
  assert.equal(normalizeDurationValue('0.50'), '0.5');
  assert.equal(normalizeDurationValue(''), '');
  assert.equal(formatDurationHours(1.5), '1 h 30 min');

  const conLegacy = getDurationHourOptions(0.3);
  assert.ok(conLegacy.some((o) => o.value === '0.3'), 'debe preservar 0.3 h histórico');
  assert.ok(conLegacy.findIndex((o) => o.value === '0.3') > conLegacy.findIndex((o) => o.value === '0.25'));
  assert.ok(conLegacy.findIndex((o) => o.value === '0.3') < conLegacy.findIndex((o) => o.value === '0.5'));
});

test('getClockTimeOptions genera intervalos de 15 min (00:00-23:45) y preserva horas fuera de intervalo', () => {
  assert.equal(CLOCK_TIME_OPTIONS.length, 96);
  assert.equal(CLOCK_TIME_OPTIONS[0].value, '00:00');
  assert.equal(CLOCK_TIME_OPTIONS[CLOCK_TIME_OPTIONS.length - 1].value, '23:45');

  const conLegacy = getClockTimeOptions('08:07');
  assert.equal(conLegacy.length, 97);
  assert.ok(conLegacy.some((o) => o.value === '08:07'));
  assert.ok(conLegacy.findIndex((o) => o.value === '08:07') > conLegacy.findIndex((o) => o.value === '08:00'));
  assert.ok(conLegacy.findIndex((o) => o.value === '08:07') < conLegacy.findIndex((o) => o.value === '08:15'));
});

test('getBreakMinuteOptions ofrece descansos comunes y preserva valores personalizados', () => {
  assert.ok(BREAK_MINUTE_OPTIONS.some((o) => o.value === '60'));
  const conCustom = getBreakMinuteOptions(20);
  assert.ok(conCustom.some((o) => o.value === '20' && o.label === '20 min'));
});

test('OrdenPage y PersonalPage usan cajas selectivas de tiempo sin inputs manuales de hora o duración', () => {
  const ordenSrc = readSrc('src/pages/taller/OrdenPage.tsx');
  assert.match(ordenSrc, /import \{ DurationHoursSelect \} from '\.\.\/\.\.\/components\/ui\/TimeSelect'/);
  assert.equal((ordenSrc.match(/<DurationHoursSelect\b/g) ?? []).length, 3);
  assert.doesNotMatch(ordenSrc, /name="horas"[^>]*type="number"/);
  assert.doesNotMatch(ordenSrc, /name="horas_estimadas"[^>]*type="number"/);

  const personalSrc = readSrc('src/pages/personal/PersonalPage.tsx');
  assert.match(personalSrc, /import \{ BreakMinutesSelect, ClockTimeSelect \} from '\.\.\/\.\.\/components\/ui\/TimeSelect'/);
  assert.doesNotMatch(personalSrc, /type="time"/);
  assert.equal((personalSrc.match(/<ClockTimeSelect\b/g) ?? []).length, 4);
  assert.equal((personalSrc.match(/<BreakMinutesSelect\b/g) ?? []).length, 2);
});
