import {
  getBreakMinuteOptions,
  getClockTimeOptions,
  getDurationHourOptions,
  normalizeDurationValue,
} from '../../lib/timeOptions';

interface DurationHoursSelectProps {
  name?: string;
  label?: string;
  value?: number | string | null;
  defaultValue?: number | string | null;
  onChange?: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  selectClassName?: string;
  ariaLabel?: string;
}

/** Caja selectiva de duración en horas (15 min, 30 min, 1 h, 1 h 30 min, ..., 72 h). */
export function DurationHoursSelect({
  name,
  label,
  value,
  defaultValue,
  onChange,
  required = false,
  disabled = false,
  placeholder = 'Seleccionar tiempo…',
  className = '',
  selectClassName = 'gm-select-d block w-full mt-1 min-h-[44px]',
  ariaLabel,
}: DurationHoursSelectProps) {
  const controlled = value !== undefined;
  const current = controlled ? value : defaultValue;
  const normalized = normalizeDurationValue(current);
  const options = getDurationHourOptions(current);

  const selectEl = (
    <select
      name={name}
      required={required}
      disabled={disabled}
      aria-label={!label ? ariaLabel ?? 'Tiempo estimado' : undefined}
      className={selectClassName}
      {...(controlled
        ? { value: normalized, onChange: (e) => onChange?.(e.target.value) }
        : { defaultValue: normalized, onChange: onChange ? (e) => onChange(e.target.value) : undefined })}
    >
      {(!required || !normalized) && <option value="">{placeholder}</option>}
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );

  if (!label) return selectEl;
  return (
    <label className={`text-sm font-medium block min-w-0 ${className}`.trim()}>
      {label}
      {selectEl}
    </label>
  );
}

interface ClockTimeSelectProps {
  name?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  ariaLabel?: string;
}

/** Caja selectiva de hora del día (HH:MM en intervalos de 15 minutos). */
export function ClockTimeSelect({
  name,
  value,
  onChange,
  disabled = false,
  required = false,
  className = 'gm-select-d w-full',
  ariaLabel,
}: ClockTimeSelectProps) {
  const normalized = (value ?? '').trim().slice(0, 5);
  const options = getClockTimeOptions(normalized);
  return (
    <select
      name={name}
      value={normalized}
      disabled={disabled}
      required={required}
      aria-label={ariaLabel}
      onChange={(e) => onChange(e.target.value)}
      className={className}
    >
      {!normalized && <option value="">Seleccionar hora…</option>}
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}

interface BreakMinutesSelectProps {
  name?: string;
  value: number;
  onChange: (minutes: number) => void;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}

/** Caja selectiva de tiempo de descanso en minutos (0, 15, 30, 45, 60, 90, 120 min). */
export function BreakMinutesSelect({
  name,
  value,
  onChange,
  disabled = false,
  className = 'gm-select-d w-full',
  ariaLabel,
}: BreakMinutesSelectProps) {
  const safeVal = Number.isFinite(value) && value >= 0 ? Math.round(value) : 0;
  const options = getBreakMinuteOptions(safeVal);
  return (
    <select
      name={name}
      value={String(safeVal)}
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={(e) => onChange(Number(e.target.value))}
      className={className}
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}
