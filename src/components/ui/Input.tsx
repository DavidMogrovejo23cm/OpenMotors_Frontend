/* ─────────────────────────────────────────────
   OpenMotors — Campo de entrada reutilizable
   Claro y legible en ambos temas, con errores junto al campo.
   ───────────────────────────────────────────── */

import { forwardRef, useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import { cn } from '../../lib/utils';

interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'prefix'> {
  label?:   string;
  error?:   string;
  hint?:    string;
  prefix?:  ReactNode;
  suffix?:  ReactNode;
}

const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, hint, prefix, suffix, className, type, id, required, ...props }, ref) => {
    const [show, setShow] = useState(false);
    const autoId = useId();
    const isPass = type === 'password';
    const inputType = isPass ? (show ? 'text' : 'password') : type;
    const inputId = id ?? (label ? `${label.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${autoId}` : autoId);
    const errId = error ? `${inputId}_error` : undefined;
    const hintId = !error && hint ? `${inputId}_hint` : undefined;

    // Evita mostrar doble asterisco si la etiqueta ya incluye "*"
    const showRequiredMark = Boolean(required && label && !label.includes('*'));

    return (
      <div className="flex flex-col gap-1.5 min-w-0 w-full">
        {label && (
          <label htmlFor={inputId} className="text-[13px] font-semibold text-slate-800 dark:text-slate-200">
            {label}
            {showRequiredMark && (
              <span className="text-[#C81E2B] ml-1" aria-hidden="true">*</span>
            )}
          </label>
        )}

        <div className="relative flex items-center min-w-0 w-full">
          {prefix && (
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 pointer-events-none z-10 flex items-center justify-center">
              {prefix}
            </span>
          )}

          <input
            ref={ref}
            id={inputId}
            required={required}
            aria-invalid={error ? true : undefined}
            aria-describedby={errId ?? hintId}
            type={inputType}
            style={{
              ...(prefix ? { paddingLeft: '38px' } : {}),
              ...(suffix || isPass ? { paddingRight: '38px' } : {}),
              ...props.style,
            }}
            className={cn(
              'gm-input-d w-full min-h-[40px] px-3 text-sm',
              prefix && 'has-prefix',
              (suffix || isPass) && 'has-suffix',
              error && '!border-red-600 dark:!border-red-400',
              className,
            )}
            {...props}
          />

          {isPass && !suffix && (
            <button
              type="button"
              onClick={() => setShow((v) => !v)}
              aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              className="absolute right-0.5 sm:right-2.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] sm:w-8 sm:h-8 rounded-md flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white transition-colors z-10"
            >
              {show ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          )}
          {suffix && (
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 z-10 flex items-center justify-center">
              {suffix}
            </span>
          )}
        </div>

        {error && (
          <p id={errId} role="alert" className="text-xs font-medium text-red-700 dark:text-red-400 flex items-start gap-1.5">
            <AlertCircle size={13} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}
        {!error && hint && (
          <p id={hintId} className="text-xs text-slate-500 dark:text-slate-400">
            {hint}
          </p>
        )}
      </div>
    );
  },
);

Input.displayName = 'Input';
export default Input;
