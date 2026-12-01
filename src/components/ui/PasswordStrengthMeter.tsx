import { Check, X } from 'lucide-react';
import { evaluarContrasenaFuerte } from '../../lib/validaciones';

export default function PasswordStrengthMeter({ password }: { password: string }) {
  if (!password) return null;
  const info = evaluarContrasenaFuerte(password);
  const color =
    info.nivel === 'fuerte' ? '#10B981' : info.nivel === 'media' ? '#F59E0B' : '#E11428';
  const checks = [
    { ok: info.requisitos.longitud, label: 'Mín. 8 caracteres' },
    { ok: info.requisitos.mayuscula, label: '1 mayúscula' },
    { ok: info.requisitos.minuscula, label: '1 minúscula' },
    { ok: info.requisitos.numero, label: '1 número' },
    { ok: info.requisitos.simbolo, label: 'Símbolo (recomendado)' },
  ];

  return (
    <div className="space-y-1.5 pt-1" aria-live="polite">
      <div className="flex items-center gap-2">
        <div className="flex-1 grid grid-cols-4 gap-1">
          {[1, 2, 3, 4].map((step) => (
            <div
              key={step}
              className="h-1.5 rounded-full transition-all duration-200"
              style={{
                background: step <= info.puntaje ? color : 'rgba(148,163,184,0.22)',
              }}
            />
          ))}
        </div>
        <span className="text-[11px] font-bold" style={{ color }}>
          {info.etiqueta}
        </span>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px]">
        {checks.map((c) => (
          <span
            key={c.label}
            className={`inline-flex items-center gap-1 ${
              c.ok ? 'text-emerald-500' : 'dark:text-white/45 text-slate-500'
            }`}
          >
            {c.ok ? <Check size={11} /> : <X size={11} />}
            {c.label}
          </span>
        ))}
      </div>
    </div>
  );
}
