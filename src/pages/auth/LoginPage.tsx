import { useEffect, useState, useCallback } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { isAxiosError } from 'axios';
import { Mail, Lock, ArrowRight, Eye, EyeOff, AlertCircle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { getErrorMsg } from '../../lib/utils';
import { EMAIL_REGEX, USERNAME_REGEX } from '../../lib/validaciones';
import { EXPIRED_REASON_KEY } from '../../lib/inactivity';
import Input from '../../components/ui/Input';
import { AuthCarShowcase } from '../../components/3d/AuthCarShowcase';
import { healthApi } from '../../lib/api';

const schema = z.object({
  correo: z
    .string()
    .trim()
    .min(3, 'Ingresa tu correo o nombre de usuario (mínimo 3 caracteres)')
    .refine(
      (v) => (v.includes('@') ? EMAIL_REGEX.test(v.toLowerCase()) : USERNAME_REGEX.test(v)),
      'Ingresa un correo válido o un nombre de usuario sin espacios',
    ),
  contrasena: z
    .string()
    .min(6, 'La contraseña debe tener al menos 6 caracteres'),
});
type Form = z.infer<typeof schema>;

/* ─── Ring spinner ─── */
const Ring = ({ color = '#E11428', size = 18 }: { color?: string; size?: number }) => (
  <svg style={{ animation: 'gm-spin .8s linear infinite', flexShrink: 0 }}
    width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="10" stroke={color === '#E11428' ? 'rgba(225,20,40,0.2)' : 'rgba(0,0,0,0.12)'} strokeWidth="3"/>
    <path d="M12 2a10 10 0 0 1 10 10" stroke={color} strokeWidth="3" strokeLinecap="round"/>
  </svg>
);

/* ═══════════════════════════════════════════════════════════ */
export default function LoginPage() {
  const { login, loading, user, token } = useAuth();
  const navigate     = useNavigate();
  const toast        = useToast();
  const [params]     = useSearchParams();
  const [loginLoading, setLoginLoading] = useState(false);

  /* Navegación reactiva — se dispara cuando hay sesión válida en el contexto */
  useEffect(() => {
    if (user && token) navigate('/dashboard', { replace: true });
  }, [user, token, navigate]);

  /* Verificación email y aviso de expiración por inactividad */
  useEffect(() => {
    if (params.get('verified') === '1')
      toast.success('¡Correo verificado! Ahora puedes iniciar sesión.', 'Email confirmado');
    const expiredFlag = params.get('expired') === '1' || sessionStorage.getItem(EXPIRED_REASON_KEY) === 'inactivity';
    if (expiredFlag) {
      sessionStorage.removeItem(EXPIRED_REASON_KEY);
      toast.warning('Tu sesión expiró por inactividad. Por seguridad, vuelve a iniciar sesión.', 'Sesión caducada');
    }
  }, [params, toast]);

  /* Wake-up ping — despierta el backend Render al cargar la página de login.
     El backend duerme tras 15 min de inactividad (plan gratuito).
     Un 401 de respuesta es OK — el servidor ya está activo. */
  useEffect(() => {
    healthApi.check().catch(() => {});
  }, []);

  const { register, handleSubmit, formState: { errors } } = useForm<Form>({
    resolver: zodResolver(schema),
  });

  const [slowConn, setSlowConn] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const [authError, setAuthError] = useState('');

  const onSubmit = useCallback(async ({ correo, contrasena }: Form) => {
    setLoginLoading(true);
    setSlowConn(false);
    setAuthError('');
    const slowTimer = setTimeout(() => setSlowConn(true), 5_000);

    const tryLogin = async () => login(correo, contrasena);

    try {
      await tryLogin();
    } catch (err) {
      if (!import.meta.env.DEV && isAxiosError(err) && !err.response) {
        // Sin respuesta HTTP → backend dormido (Render free tier).
        // Mandamos otro ping de wake-up y esperamos a que arranque.
        setSlowConn(true);
        healthApi.check().catch(() => {});
        await new Promise(r => setTimeout(r, 32_000)); // ~30s arranque Render
        try {
          await tryLogin(); // segundo intento automático
        } catch (retryErr) {
          const msg = getErrorMsg(retryErr);
          setAuthError(msg);
          toast.error(msg, 'Error de acceso');
        }
      } else {
        const msg = isAxiosError(err) ? getErrorMsg(err) : (err as Error).message;
        setAuthError(msg);
        toast.error(msg, 'Error de acceso');
      }
    } finally {
      clearTimeout(slowTimer);
      setSlowConn(false);
      setLoginLoading(false);
    }
  }, [login, toast]);

  const isLoading = loading || loginLoading;

  return (
    <main className="login-layout">
      <header className="login-header">
        <Link to="/login" className="login-brand">
          <img src="/brand/open-motor-logo.png" width="32" height="32" alt="" />
          OpenMotors
        </Link>
        <Link to="/registro" className="login-outline">Crear cuenta</Link>
      </header>
      <section className="login-content" aria-labelledby="login-title">
        <div className="login-form">
          <h1 id="login-title">Iniciar sesión</h1>
          <p>Ingresa con tu cuenta para gestionar el taller o revisar el estado de tu vehículo.</p>
          {authError && (
            <div role="alert" className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-500/35 bg-red-50 dark:bg-red-500/15 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:text-red-300">
              <AlertCircle size={15} className="mt-0.5 shrink-0" />
              <span>{authError}</span>
            </div>
          )}
          <form onSubmit={handleSubmit(onSubmit)} noValidate>
            <Input label="Correo o usuario" type="text" autoComplete="username" autoCapitalize="none"
              placeholder="tu@correo.com o nombre.apellido" prefix={<Mail size={16} />}
              error={errors.correo?.message} {...register('correo')} />
            <Input label="Contraseña" type={showPwd ? 'text' : 'password'} autoComplete="current-password"
              placeholder="Tu contraseña" prefix={<Lock size={16} />}
              suffix={
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="opacity-60 hover:opacity-100"
                  aria-label={showPwd ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              }
              error={errors.contrasena?.message} {...register('contrasena')} />
            <Link className="login-recover" to="/recuperar">¿Olvidaste tu contraseña?</Link>
            <button className="login-submit" type="submit" disabled={isLoading}>
              {isLoading ? (slowConn ? 'Conectando con el servidor…' : 'Ingresando…') : 'Ingresar'}
              {isLoading ? <Ring color="#fff" /> : <ArrowRight size={20} aria-hidden="true" />}
            </button>
          </form>
        </div>
      </section>
      <AuthCarShowcase />
    </main>
  );
}
