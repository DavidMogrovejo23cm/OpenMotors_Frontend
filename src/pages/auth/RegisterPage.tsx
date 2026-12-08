import { useState, useCallback, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { isAxiosError } from 'axios';
import {
  User, Mail, Lock, Phone, MapPin, Shield, ArrowRight, ArrowLeft,
  Eye, EyeOff, Sparkles, CheckCircle2, AlertCircle,
} from 'lucide-react';
import { useToast } from '../../components/ui/Toast';
import { AuthCarShowcase } from '../../components/3d/AuthCarShowcase';
import { getErrorMsg } from '../../lib/utils';
import {
  evaluarContrasenaFuerte,
  filtrarCelularEc,
  prepararDocumentoIdentidad,
  prepararNombrePersona,
  generarUsuarioDesdeNombre,
  validarCedulaRuc,
  validarCelular,
  validarCorreo,
  validarNombreYApellido,
  validarUsuario,
} from '../../lib/validaciones';
import Input from '../../components/ui/Input';
import PasswordStrengthMeter from '../../components/ui/PasswordStrengthMeter';
import { authApi } from '../../lib/api';

const schema = z
  .object({
    nombre_completo: z
      .string()
      .trim()
      .superRefine((val, ctx) => {
        const err = validarNombreYApellido(val);
        if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
      }),
    cedula: z
      .string()
      .trim()
      .superRefine((val, ctx) => {
        const err = validarCedulaRuc(val, true);
        if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
      }),
    correo: z
      .string()
      .trim()
      .superRefine((val, ctx) => {
        const err = validarCorreo(val);
        if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
      }),
    telefono: z
      .string()
      .trim()
      .superRefine((val, ctx) => {
        const err = validarCelular(val, true);
        if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
      }),
    direccion: z
      .string()
      .trim()
      .min(3, 'Ingresa una dirección domiciliaria válida'),
    nombre_usuario: z
      .string()
      .trim()
      .superRefine((val, ctx) => {
        const err = validarUsuario(val);
        if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
      }),
    contrasena: z
      .string()
      .superRefine((val, ctx) => {
        const res = evaluarContrasenaFuerte(val);
        if (!res.valida) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: res.mensajeError || 'Contraseña débil' });
        }
      }),
    confirmar_contrasena: z
      .string()
      .min(1, 'Confirma tu contraseña'),
  })
  .refine((data) => data.contrasena === data.confirmar_contrasena, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmar_contrasena'],
  });

type FormValues = z.infer<typeof schema>;

/* Ring spinner para botón de carga */
const Ring = ({ color = '#E11428', size = 18 }: { color?: string; size?: number }) => (
  <svg
    style={{ animation: 'gm-spin .8s linear infinite', flexShrink: 0 }}
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
  >
    <circle
      cx="12"
      cy="12"
      r="10"
      stroke={color === '#E11428' ? 'rgba(225,20,40,0.2)' : 'rgba(0,0,0,0.12)'}
      strokeWidth="3"
    />
    <path d="M12 2a10 10 0 0 1 10 10" stroke={color} strokeWidth="3" strokeLinecap="round" />
  </svg>
);

export default function RegisterPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const [userEditedUsername, setUserEditedUsername] = useState(false);
  const [usernameDisponible, setUsernameDisponible] = useState<boolean | null>(null);
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [formError, setFormError] = useState('');

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: 'onBlur',
  });

  const nombreCompleto = watch('nombre_completo') ?? '';
  const nombreUsuario = watch('nombre_usuario') ?? '';
  const contrasenaActual = watch('contrasena') ?? '';

  // Generar usuario automáticamente único a partir de nombre y apellido
  useEffect(() => {
    if (userEditedUsername) return;
    const baseLocal = generarUsuarioDesdeNombre(nombreCompleto);
    if (!baseLocal) {
      setValue('nombre_usuario', '', { shouldValidate: false });
      setUsernameDisponible(null);
      return;
    }
    setValue('nombre_usuario', baseLocal, { shouldValidate: false });
    const timer = window.setTimeout(async () => {
      setCheckingUsername(true);
      try {
        const { data } = await authApi.sugerirUsuario(nombreCompleto);
        if (data?.nombre_usuario) {
          setValue('nombre_usuario', data.nombre_usuario, { shouldValidate: true });
          setUsernameDisponible(true);
          clearErrors('nombre_usuario');
        }
      } catch {
        setUsernameDisponible(null);
      } finally {
        setCheckingUsername(false);
      }
    }, 280);
    return () => window.clearTimeout(timer);
  }, [nombreCompleto, userEditedUsername, setValue, clearErrors]);

  // Si el usuario editó manualmente el campo usuario, verificar unicidad en el servidor
  useEffect(() => {
    if (!userEditedUsername) return;
    const limpio = nombreUsuario.trim();
    if (validarUsuario(limpio)) {
      setUsernameDisponible(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      setCheckingUsername(true);
      try {
        const { data } = await authApi.sugerirUsuario(nombreCompleto || limpio, limpio);
        setUsernameDisponible(Boolean(data.disponible));
        if (!data.disponible) {
          setError('nombre_usuario', {
            type: 'manual',
            message: `Ese usuario ya está en uso. Sugerencia libre: ${data.nombre_usuario}`,
          });
        } else {
          clearErrors('nombre_usuario');
        }
      } catch {
        setUsernameDisponible(null);
      } finally {
        setCheckingUsername(false);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [nombreUsuario, nombreCompleto, userEditedUsername, setError, clearErrors]);

  const regenerarAutomatico = async () => {
    setUserEditedUsername(false);
    if (!nombreCompleto.trim()) return;
    setCheckingUsername(true);
    try {
      const { data } = await authApi.sugerirUsuario(nombreCompleto);
      if (data?.nombre_usuario) {
        setValue('nombre_usuario', data.nombre_usuario, { shouldValidate: true });
        setUsernameDisponible(true);
        clearErrors('nombre_usuario');
      }
    } catch {
      const local = generarUsuarioDesdeNombre(nombreCompleto);
      setValue('nombre_usuario', local, { shouldValidate: true });
    } finally {
      setCheckingUsername(false);
    }
  };

  const onSubmit = useCallback(
    async (values: FormValues) => {
      setFormError('');
      if (usernameDisponible === false) {
        setError('nombre_usuario', { type: 'manual', message: 'El nombre de usuario ya está en uso' });
        return;
      }
      setSubmitting(true);
      try {
        const { data } = await authApi.register({
          nombre_completo: values.nombre_completo.trim(),
          nombre_usuario: values.nombre_usuario.trim(),
          correo: values.correo.trim().toLowerCase(),
          contrasena: values.contrasena,
          cedula: values.cedula.trim(),
          telefono: values.telefono.trim(),
          direccion: values.direccion.trim(),
          ciudad: 'Quito',
        });

        const usuarioCreado = data?.usuario?.nombre_usuario ?? values.nombre_usuario;
        toast.success(
          `¡Cuenta creada! Tu usuario de acceso es "${usuarioCreado}".`,
          'Registro exitoso',
        );
        navigate('/login', { replace: true });
      } catch (err) {
        const msg = isAxiosError(err) ? getErrorMsg(err) : (err as Error).message;
        setFormError(msg);
        const low = msg.toLowerCase();
        if (low.includes('usuario')) setError('nombre_usuario', { type: 'server', message: msg });
        if (low.includes('correo')) setError('correo', { type: 'server', message: msg });
        if (low.includes('cédula') || low.includes('cedula')) setError('cedula', { type: 'server', message: msg });
        if (low.includes('celular') || low.includes('teléfono') || low.includes('telefono')) {
          setError('telefono', { type: 'server', message: msg });
        }
        toast.error(msg, 'Error en el registro');
      } finally {
        setSubmitting(false);
      }
    },
    [navigate, toast, usernameDisponible, setError],
  );

  const usernameReg = register('nombre_usuario');

  return (
    <main className="login-layout">
      <header className="login-header">
        <Link to="/login" className="login-brand">
          <img src="/brand/open-motor-logo.png" width="32" height="32" alt="" />
          OpenMotors
        </Link>
        <Link to="/login" className="login-outline inline-flex items-center gap-1.5">
          <ArrowLeft size={14} aria-hidden="true" /> Volver a iniciar sesión
        </Link>
      </header>

      <section className="login-content" aria-labelledby="register-title">
        <div className="login-form" style={{ width: 'min(100%, 500px)' }}>
          <h1 id="register-title">
            Crear
            <br />
            cuenta
          </h1>
          <p>Regístrate en OpenMotors para acceder a tu historial vehicular y servicios.</p>

          {formError && (
            <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
              <AlertCircle size={15} className="mt-0.5 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} noValidate>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Nombre y apellido *"
                type="text"
                autoComplete="name"
                placeholder="Ej. Juan Pérez"
                prefix={<User size={16} />}
                error={errors.nombre_completo?.message}
                {...register('nombre_completo', {
                  onChange: (e) => {
                    e.target.value = prepararNombrePersona(e.target.value);
                  },
                })}
              />
              <Input
                label="Cédula, RUC o pasaporte *"
                type="text"
                inputMode="text"
                maxLength={20}
                autoComplete="off"
                placeholder="10 dígitos (o 13 RUC)"
                prefix={<Shield size={16} />}
                error={errors.cedula?.message}
                {...register('cedula', {
                  onChange: (e) => {
                    e.target.value = prepararDocumentoIdentidad(e.target.value);
                  },
                })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Correo electrónico *"
                type="email"
                autoComplete="email"
                placeholder="nombre@gmail.com"
                prefix={<Mail size={16} />}
                error={errors.correo?.message}
                {...register('correo')}
              />
              <Input
                label="Celular *"
                type="tel"
                inputMode="tel"
                maxLength={13}
                autoComplete="tel"
                placeholder="0991234567"
                prefix={<Phone size={16} />}
                error={errors.telefono?.message}
                {...register('telefono', {
                  onChange: (e) => {
                    e.target.value = filtrarCelularEc(e.target.value);
                  },
                })}
              />
            </div>

            <div>
              <Input
                label="Dirección de casa *"
                type="text"
                autoComplete="street-address"
                placeholder="Av. Principal y Secundaria"
                prefix={<MapPin size={16} />}
                error={errors.direccion?.message}
                {...register('direccion')}
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] opacity-65 flex items-center gap-1">
                  <Sparkles size={11} className="text-gm-red" />
                  Usuario generado automáticamente desde tu nombre y apellido
                </span>
                {userEditedUsername && nombreCompleto.trim() && (
                  <button
                    type="button"
                    onClick={() => void regenerarAutomatico()}
                    className="text-[11px] font-semibold text-gm-red hover:underline"
                  >
                    Regenerar automático
                  </button>
                )}
              </div>
              <Input
                label="Usuario único (login) *"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                placeholder="juan.perez"
                prefix={<User size={16} />}
                suffix={
                  checkingUsername ? (
                    <Ring size={14} />
                  ) : usernameDisponible === true ? (
                    <CheckCircle2 size={15} className="text-emerald-500" aria-label="Usuario disponible" />
                  ) : undefined
                }
                error={errors.nombre_usuario?.message}
                {...usernameReg}
                onChange={(e) => {
                  setUserEditedUsername(true);
                  usernameReg.onChange(e);
                }}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Contraseña fuerte *"
                type={showPwd ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Mín. 8 chars, Mayús y # "
                prefix={<Lock size={16} />}
                suffix={
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="opacity-60 hover:opacity-100"
                    aria-label={showPwd ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                }
                error={errors.contrasena?.message}
                {...register('contrasena')}
              />
              <Input
                label="Confirmar contraseña *"
                type={showPwd ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Repite tu contraseña"
                prefix={<Lock size={16} />}
                error={errors.confirmar_contrasena?.message}
                {...register('confirmar_contrasena')}
              />
            </div>

            <PasswordStrengthMeter password={contrasenaActual} />

            <button className="login-submit mt-2" type="submit" disabled={submitting || checkingUsername}>
              {submitting ? 'Creando cuenta…' : 'Registrarme'}
              {submitting ? <Ring color="#fff" /> : <ArrowRight size={20} aria-hidden="true" />}
            </button>

            <p className="text-xs text-center dark:text-white/50 text-slate-500 pt-2">
              ¿Ya tienes una cuenta?{' '}
              <Link to="/login" className="font-semibold text-gm-red hover:underline">
                Inicia sesión aquí
              </Link>
            </p>
          </form>
        </div>
      </section>

      <AuthCarShowcase />
    </main>
  );
}
