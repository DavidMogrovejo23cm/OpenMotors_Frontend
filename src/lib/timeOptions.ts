/* ─────────────────────────────────────────────
   OpenMotors — Opciones para selectores de tiempo y hora
   ───────────────────────────────────────────── */

export interface TimeOption {
  value: string;
  label: string;
}

const STANDARD_DURATION_HOURS: ReadonlyArray<{ hours: number; label: string }> = [
  { hours: 0.25, label: '15 min (0.25 h)' },
  { hours: 0.5,  label: '30 min (0.5 h)' },
  { hours: 0.75, label: '45 min (0.75 h)' },
  { hours: 1,    label: '1 hora' },
  { hours: 1.25, label: '1 h 15 min' },
  { hours: 1.5,  label: '1 h 30 min' },
  { hours: 1.75, label: '1 h 45 min' },
  { hours: 2,    label: '2 horas' },
  { hours: 2.5,  label: '2 h 30 min' },
  { hours: 3,    label: '3 horas' },
  { hours: 3.5,  label: '3 h 30 min' },
  { hours: 4,    label: '4 horas' },
  { hours: 4.5,  label: '4 h 30 min' },
  { hours: 5,    label: '5 horas' },
  { hours: 6,    label: '6 horas' },
  { hours: 7,    label: '7 horas' },
  { hours: 8,    label: '8 horas (1 día)' },
  { hours: 10,   label: '10 horas' },
  { hours: 12,   label: '12 horas' },
  { hours: 16,   label: '16 horas (2 días)' },
  { hours: 24,   label: '24 horas (3 días)' },
  { hours: 32,   label: '32 horas (4 días)' },
  { hours: 40,   label: '40 horas (5 días)' },
  { hours: 48,   label: '48 horas' },
  { hours: 72,   label: '72 horas' },
];

export const DURATION_HOUR_OPTIONS: ReadonlyArray<TimeOption> = STANDARD_DURATION_HOURS.map(
  ({ hours, label }) => ({ value: String(hours), label }),
);

/** Formatea una duración en horas decimales para etiquetas legibles. */
export function formatDurationHours(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return '';
  const exact = STANDARD_DURATION_HOURS.find((item) => Math.abs(item.hours - hours) < 1e-6);
  if (exact) return exact.label;
  const totalMin = Math.round(hours * 60);
  if (Math.abs(totalMin / 60 - hours) < 1e-4) {
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    if (h === 0) return `${m} min (${hours} h)`;
    if (m === 0) return h === 1 ? '1 hora' : `${h} horas`;
    return `${h} h ${m} min (${hours} h)`;
  }
  return `${hours} h`;
}

/**
 * Devuelve las opciones de duración en horas, preservando ordenadamente
 * cualquier valor histórico positivo fuera del catálogo estándar.
 */
export function getDurationHourOptions(currentValue?: number | string | null): TimeOption[] {
  const base = STANDARD_DURATION_HOURS.map((item) => ({
    num: item.hours,
    value: String(item.hours),
    label: item.label,
  }));
  const raw = currentValue === null || currentValue === undefined ? '' : String(currentValue).trim();
  const parsed = raw ? Number(raw.replace(',', '.')) : NaN;
  if (Number.isFinite(parsed) && parsed > 0) {
    const exists = base.some((item) => Math.abs(item.num - parsed) < 1e-6);
    if (!exists) {
      base.push({
        num: parsed,
        value: String(parsed),
        label: formatDurationHours(parsed),
      });
      base.sort((a, b) => a.num - b.num);
    }
  }
  return base.map(({ value, label }) => ({ value, label }));
}

/** Normaliza un valor numérico o cadena de horas para que coincida con las opciones del select. */
export function normalizeDurationValue(value?: number | string | null): string {
  if (value === null || value === undefined) return '';
  const raw = String(value).trim();
  if (!raw) return '';
  const parsed = Number(raw.replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed <= 0) return '';
  const exact = STANDARD_DURATION_HOURS.find((item) => Math.abs(item.hours - parsed) < 1e-6);
  return exact ? String(exact.hours) : String(parsed);
}

/** Genera horas de reloj de 00:00 a 23:45 en intervalos de 15 minutos. */
export const CLOCK_TIME_OPTIONS: ReadonlyArray<TimeOption> = Array.from({ length: 24 * 4 }, (_, idx) => {
  const h = String(Math.floor(idx / 4)).padStart(2, '0');
  const m = String((idx % 4) * 15).padStart(2, '0');
  const value = `${h}:${m}`;
  return { value, label: value };
});

const CLOCK_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Devuelve las horas del día cada 15 min, preservando cualquier hora
 * existente en formato HH:MM aunque no sea múltiplo de 15 min.
 */
export function getClockTimeOptions(currentValue?: string | null): TimeOption[] {
  const trimmed = (currentValue ?? '').trim().slice(0, 5);
  if (!CLOCK_RE.test(trimmed) || CLOCK_TIME_OPTIONS.some((o) => o.value === trimmed)) {
    return [...CLOCK_TIME_OPTIONS];
  }
  return [...CLOCK_TIME_OPTIONS, { value: trimmed, label: trimmed }].sort((a, b) =>
    a.value.localeCompare(b.value),
  );
}

const STANDARD_BREAK_MINUTES: ReadonlyArray<{ minutes: number; label: string }> = [
  { minutes: 0,   label: 'Sin descanso (0 min)' },
  { minutes: 15,  label: '15 min' },
  { minutes: 30,  label: '30 min' },
  { minutes: 45,  label: '45 min' },
  { minutes: 60,  label: '1 hora (60 min)' },
  { minutes: 90,  label: '1 h 30 min (90 min)' },
  { minutes: 120, label: '2 horas (120 min)' },
];

export const BREAK_MINUTE_OPTIONS: ReadonlyArray<TimeOption> = STANDARD_BREAK_MINUTES.map(
  ({ minutes, label }) => ({ value: String(minutes), label }),
);

/** Devuelve opciones de minutos de descanso preservando valores históricos. */
export function getBreakMinuteOptions(currentValue?: number | string | null): TimeOption[] {
  const base = STANDARD_BREAK_MINUTES.map((item) => ({
    num: item.minutes,
    value: String(item.minutes),
    label: item.label,
  }));
  const parsed = currentValue === null || currentValue === undefined || currentValue === ''
    ? NaN
    : Number(currentValue);
  if (Number.isFinite(parsed) && parsed >= 0) {
    const mins = Math.round(parsed);
    if (!base.some((item) => item.num === mins)) {
      base.push({ num: mins, value: String(mins), label: `${mins} min` });
      base.sort((a, b) => a.num - b.num);
    }
  }
  return base.map(({ value, label }) => ({ value, label }));
}
