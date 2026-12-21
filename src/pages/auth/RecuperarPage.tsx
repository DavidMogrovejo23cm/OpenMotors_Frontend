import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Mail, ArrowLeft, Wrench, CheckCircle2, Shield, KeyRound, Lock, AlertCircle } from 'lucide-react';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import { validarCorreo } from '../../lib/validaciones';
import { authApi } from '../../lib/api';
import { getErrorMsg } from '../../lib/utils';

const requestSchema = z.object({
  correo: z
    .string()
    .trim()
    .superRefine((val, ctx) => {
      const err = validarCorreo(val);
      if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
    }),
});
type RequestForm = z.infer<typeof requestSchema>;

const resetSchema = z
  .object({
    token: z.string().trim().min(6, 'Ingresa el código o token recibido en tu correo'),
    nueva_contrasena: z
      .string()
      .min(8, 'Mínimo 8 caracteres')
      .refine(v => /[A-Z]/.test(v), 'Debe incluir al menos una mayúscula')
      .refine(v => /[a-z]/.test(v), 'Debe incluir al menos una minúscula')
      .refine(v => /\d/.test(v), 'Debe incluir al menos un número'),
    confirmar: z.string(),
  })
  .refine(d => d.nueva_contrasena === d.confirmar, {
    path: ['confirmar'],
    message: 'Las contraseñas no coinciden',
  });
type ResetForm = z.infer<typeof resetSchema>;

export default function RecuperarPage() {
  const [searchParams] = useSearchParams();
  const initialToken = searchParams.get('token') ?? '';

  const [step, setStep] = useState<'request' | 'reset' | 'done'>(initialToken ? 'reset' : 'request');
  const [sentEmail, setSentEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState('');

  const requestForm = useForm<RequestForm>({
    resolver: zodResolver(requestSchema),
  });

  const resetForm = useForm<ResetForm>({
    resolver: zodResolver(resetSchema),
    defaultValues: { token: initialToken, nueva_contrasena: '', confirmar: '' },
  });

  const onRequestSubmit = async (values: RequestForm) => {
    setApiError('');
    setLoading(true);
    try {
      await authApi.recover(values.correo);
      setSentEmail(values.correo);
      setStep('reset');
    } catch (err) {
      setApiError(getErrorMsg(err));
    } finally {
      setLoading(false);
    }
  };

  const onResetSubmit = async (values: ResetForm) => {
    setApiError('');
    setLoading(true);
    try {
      await authApi.resetPassword(values.token, values.nueva_contrasena);
      setStep('done');
    } catch (err) {
      setApiError(getErrorMsg(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--om-bg)] text-[var(--om-ink)] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-[440px]">
        {/* Marca */}
        <div className="flex items-center gap-2.5 mb-7">
          <div className="w-10 h-10 rounded-lg bg-[#C81E2B] flex items-center justify-center shrink-0">
            <Wrench size={18} className="text-white" aria-hidden="true" />
          </div>
          <div>
            <p className="font-extrabold text-base leading-tight">
              Open <span className="text-[#C81E2B]">Motors</span>
            </p>
            <p className="text-xs text-[var(--om-muted)]">Acceso y seguridad de cuenta</p>
          </div>
        </div>

        <div className="bg-[var(--om-surface)] border border-[var(--om-border)] rounded-xl p-5 sm:p-7">
          {apiError && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-lg border border-red-300 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300"
            >
              <AlertCircle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>{apiError}</span>
            </div>
          )}

          {step === 'request' && (
            <>
              <h1 className="text-xl font-extrabold tracking-tight mb-1.5">Recuperar contraseña</h1>
              <p className="text-sm text-[var(--om-muted)] mb-6 leading-relaxed">
                Ingresa el correo de tu cuenta. Si está registrado, te enviaremos un código o enlace para crear una contraseña nueva.
              </p>

              <form onSubmit={requestForm.handleSubmit(onRequestSubmit)} noValidate className="space-y-4">
                <Input
                  label="Correo electrónico"
                  type="email"
                  placeholder="tu@correo.com"
                  prefix={<Mail size={15} />}
                  error={requestForm.formState.errors.correo?.message}
                  autoComplete="email"
                  required
                  {...requestForm.register('correo')}
                />

                <Button type="submit" loading={loading} size="lg" className="w-full">
                  Enviar instrucciones de recuperación
                </Button>
              </form>

              <div className="mt-3 text-center">
                <button
                  type="button"
                  onClick={() => { setApiError(''); setStep('reset'); }}
                  className="inline-flex items-center justify-center min-h-[44px] px-3 text-xs font-semibold text-[#C81E2B] hover:underline"
                >
                  ¿Ya tienes un código de recuperación? Ingrésalo aquí
                </button>
              </div>
            </>
          )}

          {step === 'reset' && (
            <>
              <h1 className="text-xl font-extrabold tracking-tight mb-1.5">Establecer nueva contraseña</h1>
              {sentEmail ? (
                <p className="text-sm text-[var(--om-muted)] mb-5 leading-relaxed">
                  Si el correo <strong className="text-[var(--om-ink)]">{sentEmail}</strong> está registrado, recibirás las instrucciones (revisa también spam). Pega el token recibido y elige tu nueva contraseña.
                </p>
              ) : (
                <p className="text-sm text-[var(--om-muted)] mb-5 leading-relaxed">
                  Ingresa el token de recuperación que recibiste por correo y define tu nueva contraseña.
                </p>
              )}

              <form onSubmit={resetForm.handleSubmit(onResetSubmit)} noValidate className="space-y-4">
                <Input
                  label="Código o token de recuperación"
                  placeholder="Pega aquí el código recibido"
                  prefix={<KeyRound size={15} />}
                  error={resetForm.formState.errors.token?.message}
                  required
                  {...resetForm.register('token')}
                />

                <Input
                  label="Nueva contraseña"
                  type="password"
                  placeholder="Mínimo 8 caracteres, mayúscula, minúscula y número"
                  prefix={<Lock size={15} />}
                  error={resetForm.formState.errors.nueva_contrasena?.message}
                  autoComplete="new-password"
                  required
                  {...resetForm.register('nueva_contrasena')}
                />

                <Input
                  label="Confirmar nueva contraseña"
                  type="password"
                  placeholder="Repite la nueva contraseña"
                  prefix={<Lock size={15} />}
                  error={resetForm.formState.errors.confirmar?.message}
                  autoComplete="new-password"
                  required
                  {...resetForm.register('confirmar')}
                />

                <Button type="submit" loading={loading} size="lg" className="w-full">
                  Guardar nueva contraseña
                </Button>
              </form>

              <div className="mt-3 text-center">
                <button
                  type="button"
                  onClick={() => { setApiError(''); setStep('request'); }}
                  className="inline-flex items-center justify-center min-h-[44px] px-3 text-xs font-medium text-[var(--om-muted)] hover:text-[var(--om-ink)]"
                >
                  Solicitar otro código por correo
                </button>
              </div>
            </>
          )}

          {step === 'done' && (
            <div className="text-center py-2 space-y-3">
              <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <CheckCircle2 size={24} aria-hidden="true" />
              </div>
              <h1 className="text-xl font-extrabold">Contraseña actualizada</h1>
              <p className="text-sm text-[var(--om-muted)] leading-relaxed">
                Tu contraseña se restableció correctamente. Por seguridad, cerramos las sesiones anteriores y ya puedes ingresar con la nueva clave.
              </p>
              <div className="pt-2">
                <Link
                  to="/login"
                  className="inline-flex items-center justify-center w-full min-h-[44px] rounded-lg bg-[#C81E2B] text-white font-semibold text-sm hover:bg-[#A61722] transition-colors"
                >
                  Ir a iniciar sesión
                </Link>
              </div>
            </div>
          )}

          {/* Pie */}
          <div className="mt-6 pt-4 border-t border-[var(--om-border)] flex flex-col items-center gap-2">
            <Link
              to="/login"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 text-sm font-medium text-[var(--om-muted)] hover:text-[var(--om-ink)]"
            >
              <ArrowLeft size={14} aria-hidden="true" /> Volver al inicio de sesión
            </Link>
            <div className="flex items-center gap-1.5 text-[11px] text-[var(--om-subtle)]">
              <Shield size={11} aria-hidden="true" />
              <span>Conexión segura · Datos protegidos</span>
            </div>
          </div>
        </div>

        <p className="text-center text-xs text-[var(--om-subtle)] mt-5">
          © {new Date().getFullYear()} OpenMotors · Ecuador ·{' '}
          <Link to="/privacidad" className="inline-flex items-center min-h-[44px] px-1 hover:underline">Privacidad</Link>
        </p>
      </div>
    </div>
  );
}
