/* ─────────────────────────────────────────────
   OpenMotors — Página de Ajustes / Configuración
   APK-first · perfil · tema · notificaciones · soporte
   ───────────────────────────────────────────── */

import { useState, useEffect } from 'react';
import { Phone, Bell, BellOff, MessageCircle, Lock, Shield, ChevronRight, Check, Save, ExternalLink, LogOut, Eye, EyeOff, Sun, Moon } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../lib/theme';
import { usuariosApi, authApi } from '../../lib/api';
import { useToast } from '../../components/ui/Toast';
import { extractPhone, extractCedula, getErrorMsg } from '../../lib/utils';
import {
  evaluarContrasenaFuerte,
  filtrarCelularEc,
  prepararDocumentoIdentidad,
  filtrarSoloLetras,
  prepararNombrePersona,
  validarCedulaRuc,
  validarCelular,
  validarCiudad,
  validarCorreo,
  validarNombreYApellido,
  validarUsuario,
} from '../../lib/validaciones';
import { WORKSHOP_CONTACT } from '../../lib/constants';
import { useNavigate } from 'react-router-dom';
import type { Usuario } from '../../types';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import PasswordStrengthMeter from '../../components/ui/PasswordStrengthMeter';
import { PageHeader } from '../../components/ui/WorkshopUI';

const APP_VERSION = '1.0.0';

/* ── Hook notificaciones (localStorage) ── */
const NOTIF_KEY = 'gm_notif_enabled';
function useNotifPref() {
  const [on, setOn] = useState(() => localStorage.getItem(NOTIF_KEY) !== 'false');
  const toggle = () => setOn(prev => {
    const next = !prev;
    localStorage.setItem(NOTIF_KEY, String(next));
    return next;
  });
  return [on, toggle] as const;
}

/* ── Toggle visual (sin botón anidado) ── */
function Toggle({ on, onToggle, label }: { on: boolean; onToggle: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      aria-label={label}
      className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] shrink-0"
      aria-checked={on}
      role="switch"
    >
      <span
        className={`relative block w-12 h-7 rounded-full transition-colors border ${
          on
            ? 'bg-[#C81E2B] border-[#C81E2B]'
            : 'bg-slate-200 dark:bg-white/15 border-slate-300 dark:border-white/20'
        }`}
      >
        <span
          className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-all ${
            on ? 'left-6' : 'left-0.5'
          }`}
        />
      </span>
    </button>
  );
}

/* ── Sección con título ── */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <p className="text-[11px] font-bold uppercase tracking-wider px-1 text-slate-500 dark:text-slate-400">
        {title}
      </p>
      <div className="om-surface overflow-hidden divide-y divide-slate-200 dark:divide-white/10">
        {children}
      </div>
    </div>
  );
}

/* ── Fila de ajuste (usa div cuando tiene control interactivo en right, o enlace nativo con href) ── */
function Row({
  icon, label, sub, right, onClick, href, external = false, color = '#C81E2B',
}: {
  icon: React.ReactNode; label: string; sub?: string;
  right?: React.ReactNode; onClick?: () => void; href?: string; external?: boolean; color?: string; last?: boolean;
}) {
  const interactive = Boolean(onClick && !right);
  const content = (
    <>
      <div
        className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10"
      >
        <span style={{ color }}>{icon}</span>
      </div>
      <div className="flex-1 min-w-0 text-left">
        <p className="text-sm font-semibold text-slate-900 dark:text-white">{label}</p>
        {sub && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 break-words">{sub}</p>}
      </div>
      {right ?? ((onClick || href) ? <ChevronRight size={16} className="text-slate-400 shrink-0" /> : null)}
    </>
  );

  if (href) {
    return (
      <a
        href={href}
        target={external ? '_blank' : undefined}
        rel={external ? 'noopener noreferrer' : undefined}
        className="w-full min-h-[44px] flex items-center gap-3 px-4 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors"
      >
        {content}
      </a>
    );
  }

  if (interactive) {
    return (
      <button
        type="button"
        className="w-full min-h-[44px] flex items-center gap-3 px-4 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors"
        onClick={onClick}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      className={`w-full min-h-[44px] flex items-center gap-3 px-4 py-3.5 ${onClick ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-white/[0.03]' : ''}`}
      onClick={onClick}
    >
      {content}
    </div>
  );
}

export default function AjustesPage() {
  const { user, logout, login, updateUser } = useAuth();
  const [theme, , toggleTheme] = useTheme();
  const isDark = theme === 'dark';
  const [notif, toggleNotif] = useNotifPref();
  const toast   = useToast();
  const navigate = useNavigate();

  /* ─── Editar perfil ─── */
  const [editOpen,   setEditOpen]   = useState(false);
  const [editNombre, setEditNombre] = useState(user?.nombre_completo ?? '');
  const [editUser,   setEditUser]   = useState(user?.nombre_usuario ?? '');
  const [editCorreo, setEditCorreo] = useState(user?.correo ?? '');
  const [editTel,    setEditTel]    = useState(user?.telefono ?? '');
  const [editCedula, setEditCedula] = useState(user?.cedula ?? '');
  const [editCiudad, setEditCiudad] = useState(user?.ciudad ?? '');
  const [editDir,    setEditDir]    = useState(user?.direccion ?? '');
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [editSaving, setEditSaving] = useState(false);

  /* ─── Cambiar contraseña ─── */
  const [pwOpen,    setPwOpen]    = useState(false);
  const [pwCurrent, setPwCurrent] = useState('');
  const [pw1,       setPw1]       = useState('');
  const [pw2,       setPw2]       = useState('');
  const [showPw,    setShowPw]    = useState(false);
  const [pwErrors,  setPwErrors]  = useState<Record<string, string>>({});
  const [pwSaving,  setPwSaving]  = useState(false);

  useEffect(() => {
    if (user) {
      setEditNombre(user.nombre_completo ?? '');
      setEditUser(user.nombre_usuario ?? '');
      setEditCorreo(user.correo ?? '');
      setEditTel(user.telefono ?? extractPhone(user.descripcion ?? '') ?? '');
      setEditCedula(user.cedula ?? extractCedula(user.descripcion ?? '') ?? '');
      setEditCiudad(user.ciudad ?? '');
      setEditDir(user.direccion ?? '');
    }
  }, [user]);

  const openEditProfile = () => {
    if (user) {
      setEditNombre(user.nombre_completo ?? '');
      setEditUser(user.nombre_usuario ?? '');
      setEditCorreo(user.correo ?? '');
      setEditTel(user.telefono ?? extractPhone(user.descripcion ?? '') ?? '');
      setEditCedula(user.cedula ?? extractCedula(user.descripcion ?? '') ?? '');
      setEditCiudad(user.ciudad ?? '');
      setEditDir(user.direccion ?? '');
    }
    setEditErrors({});
    setEditOpen(true);
  };

  const saveProfile = async () => {
    if (!user?.id_usuario) return;
    const errs: Record<string, string> = {};
    const errNom = validarNombreYApellido(editNombre);
    if (errNom) errs.nombre = errNom;
    const errUsr = validarUsuario(editUser);
    if (errUsr) errs.usuario = errUsr;
    const errMail = validarCorreo(editCorreo);
    if (errMail) errs.correo = errMail;
    const errCed = validarCedulaRuc(editCedula, false);
    if (errCed) errs.cedula = errCed;
    const errTel = validarCelular(editTel, false);
    if (errTel) errs.telefono = errTel;
    const errCiudad = validarCiudad(editCiudad, false);
    if (errCiudad) errs.ciudad = errCiudad;

    setEditErrors(errs);
    if (Object.keys(errs).length > 0) {
      toast.error('Revisa los campos marcados en el formulario');
      return;
    }

    setEditSaving(true);
    try {
      const telClean = editTel.trim();
      const cedClean = editCedula.trim();
      const dirClean = editDir.trim();
      const ciudadClean = editCiudad.trim();

      const { data } = await usuariosApi.update(user.id_usuario, {
        nombre_completo: editNombre.trim(),
        nombre_usuario: editUser.trim(),
        correo: editCorreo.trim().toLowerCase(),
        telefono: telClean || null,
        cedula: cedClean || null,
        ciudad: ciudadClean || null,
        direccion: dirClean || null,
      });
      updateUser(data as Partial<Usuario>);
      toast.success('Datos de tu cuenta actualizados correctamente');
      setEditOpen(false);
    } catch (err) {
      const msg = getErrorMsg(err);
      const low = msg.toLowerCase();
      const srvErrs: Record<string, string> = {};
      if (low.includes('usuario')) srvErrs.usuario = msg;
      if (low.includes('correo')) srvErrs.correo = msg;
      if (low.includes('cédula') || low.includes('cedula')) srvErrs.cedula = msg;
      if (low.includes('celular') || low.includes('teléfono') || low.includes('telefono')) srvErrs.telefono = msg;
      if (Object.keys(srvErrs).length > 0) setEditErrors(srvErrs);
      toast.error(msg);
    } finally {
      setEditSaving(false);
    }
  };

  const savePassword = async () => {
    const errs: Record<string, string> = {};
    if (!pwCurrent.trim()) errs.current = 'Ingresa tu contraseña actual';
    const evalPwd = evaluarContrasenaFuerte(pw1);
    if (!evalPwd.valida) errs.pw1 = evalPwd.mensajeError || 'La contraseña no cumple requisitos de seguridad';
    if (pw1 !== pw2) errs.pw2 = 'Las contraseñas no coinciden';
    if (pwCurrent.trim() && pw1 === pwCurrent.trim()) errs.pw1 = 'La nueva contraseña debe ser distinta a la actual';

    setPwErrors(errs);
    if (Object.keys(errs).length > 0) return;
    if (!user?.id_usuario || !user.correo) return;

    setPwSaving(true);
    try {
      try {
        await authApi.login(user.correo, pwCurrent.trim());
      } catch {
        setPwErrors({ current: 'La contraseña actual es incorrecta' });
        setPwSaving(false);
        return;
      }
      await usuariosApi.update(user.id_usuario, { contrasena: pw1 });
      // Renovar JWT ya que el servidor invalida el token previo al cambiar la clave
      try {
        await login(user.correo, pw1);
      } catch {
        /* si falla re-login silencioso, el usuario podrá iniciar con la nueva clave */
      }
      toast.success('Contraseña actualizada correctamente');
      setPwOpen(false);
      setPwCurrent('');
      setPw1('');
      setPw2('');
      setPwErrors({});
    } catch (err) {
      toast.error(getErrorMsg(err));
    } finally {
      setPwSaving(false);
    }
  };

  const handleLogout = () => { logout(); navigate('/login'); };

  const tel = user?.telefono || extractPhone(user?.descripcion ?? '');

  return (
    <div className="space-y-5 pb-10 max-w-lg mx-auto">

      {/* ─── Header ─── */}
      <PageHeader section="Cuenta" title="Ajustes" />

      {/* ─── Perfil ─── */}
      <div className="om-surface rounded-2xl p-5 flex items-center gap-4">
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center font-black text-lg shrink-0 bg-[#FDF2F2] dark:bg-[#C81E2B]/20 border border-[#F5C2C7] dark:border-[#C81E2B]/35 text-[#C81E2B] dark:text-red-300"
        >
          {(user?.nombre_completo ?? 'U').split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[15px] font-black truncate text-slate-900 dark:text-white">{user?.nombre_completo}</p>
          <p className="text-[12px] truncate text-slate-500 dark:text-slate-400">{user?.correo}</p>
          {tel && <p className="text-[11px] mt-0.5 text-slate-500 dark:text-slate-400 tabular-nums">{tel}</p>}
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={openEditProfile}
          className="shrink-0"
        >
          Editar
        </Button>
      </div>


      {/* ─── Apariencia y Notificaciones ─── */}
      <Section title="Apariencia y notificaciones">
        <Row
          icon={isDark ? <Moon size={18} /> : <Sun size={18} />}
          color="#C81E2B"
          label="Tema oscuro"
          sub={isDark ? 'Modo oscuro activado' : 'Modo claro activado'}
          right={<Toggle on={isDark} onToggle={toggleTheme} label="Alternar tema oscuro" />}
          onClick={toggleTheme}
        />
        <Row
          icon={notif ? <Bell size={18} /> : <BellOff size={18} />}
          color="#6D28D9"
          label="Notificaciones de la app"
          sub={notif ? 'Recibirás alertas de órdenes y mantenimiento' : 'Notificaciones desactivadas'}
          right={<Toggle on={notif} onToggle={toggleNotif} label="Alternar notificaciones" />}
          onClick={toggleNotif}
          last
        />
      </Section>

      {/* ─── Soporte ─── */}
      <Section title="Soporte">
        <Row
          icon={<MessageCircle size={18} />}
          color='#10B981'
          label="Contactar soporte"
          sub={`WhatsApp: ${WORKSHOP_CONTACT.telefonoSoporte}`}
          href={`https://wa.me/${WORKSHOP_CONTACT.whatsappSoporte}?text=${encodeURIComponent('Hola, necesito ayuda con la app OpenMotors')}`}
          external
        />
        <Row
          icon={<Phone size={18} />}
          color='#14B8A6'
          label="Llamar al taller"
          sub={`${WORKSHOP_CONTACT.telefonoSoporte} · OpenMotors`}
          href={`tel:${WORKSHOP_CONTACT.telefonoSoporte.replace(/\s/g, '')}`}
        />
        <Row
          icon={<ExternalLink size={18} />}
          color='#3B82F6'
          label="Términos y condiciones"
          onClick={() => navigate('/terminos')}
        />
        <Row
          icon={<Shield size={18} />}
          color='#8B5CF6'
          label="Política de privacidad"
          onClick={() => navigate('/privacidad')}
          last
        />
      </Section>

      {/* ─── Seguridad / Cuenta ─── */}
      <Section title="Cuenta y seguridad">
        <Row
          icon={<Lock size={18} />}
          color="#1D4ED8"
          label="Cambiar contraseña"
          sub="Actualiza tu contraseña de acceso"
          onClick={() => setPwOpen(true)}
          last
        />
      </Section>

      {/* ─── Cerrar sesión ─── */}
      <button
        type="button"
        onClick={handleLogout}
        className="w-full min-h-[44px] py-3 rounded-xl font-semibold text-sm transition-colors bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 dark:bg-red-500/15 dark:hover:bg-red-500/25 dark:border-red-500/30 dark:text-red-300"
      >
        <LogOut size={16} className="inline mr-2" />
        Cerrar sesión
      </button>

      {/* ─── Pie discreto Acerca de ─── */}
      <p className="text-center text-xs text-slate-500 dark:text-slate-400 pt-1">
        OpenMotors · Versión {APP_VERSION} · {WORKSHOP_CONTACT.ciudadCompleta}
      </p>

      {/* ══ MODAL EDITAR PERFIL ══ */}
      <Modal
        open={editOpen}
        onClose={() => { if (!editSaving) setEditOpen(false); }}
        title="Editar datos de mi cuenta"
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditOpen(false)} disabled={editSaving}>Cancelar</Button>
            <Button onClick={saveProfile} loading={editSaving} icon={<Save size={14}/>}>
              Guardar cambios
            </Button>
          </>
        }
      >
        <div className="space-y-3.5 pt-1">
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Nombre y apellido *"
              value={editNombre}
              onChange={e => { setEditNombre(prepararNombrePersona(e.target.value)); setEditErrors(p => ({ ...p, nombre: '' })); }}
              disabled={editSaving}
              placeholder="Ej. Juan Pérez"
              error={editErrors.nombre}
            />
            <Input
              label="Usuario único *"
              value={editUser}
              onChange={e => { setEditUser(e.target.value); setEditErrors(p => ({ ...p, usuario: '' })); }}
              disabled={editSaving}
              placeholder="juan.perez"
              error={editErrors.usuario}
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Correo electrónico *"
              type="email"
              value={editCorreo}
              onChange={e => { setEditCorreo(e.target.value); setEditErrors(p => ({ ...p, correo: '' })); }}
              disabled={editSaving}
              placeholder="nombre@gmail.com"
              error={editErrors.correo}
            />
            <Input
              label="Celular"
              type="tel"
              maxLength={13}
              value={editTel}
              onChange={e => { setEditTel(filtrarCelularEc(e.target.value)); setEditErrors(p => ({ ...p, telefono: '' })); }}
              disabled={editSaving}
              placeholder="0991234567"
              error={editErrors.telefono}
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Cédula, RUC o pasaporte"
              inputMode="text"
              maxLength={20}
              value={editCedula}
              onChange={e => { setEditCedula(prepararDocumentoIdentidad(e.target.value)); setEditErrors(p => ({ ...p, cedula: '' })); }}
              disabled={editSaving}
              placeholder="Cédula, RUC o pasaporte"
              error={editErrors.cedula}
            />
            <Input
              label="Ciudad"
              value={editCiudad}
              onChange={e => { setEditCiudad(filtrarSoloLetras(e.target.value)); setEditErrors(p => ({ ...p, ciudad: '' })); }}
              disabled={editSaving}
              placeholder="Quito / Cuenca"
              error={editErrors.ciudad}
            />
          </div>
          <Input
            label="Dirección de casa"
            value={editDir}
            onChange={e => setEditDir(e.target.value)}
            disabled={editSaving}
            placeholder="Av. Principal y Secundaria"
          />
        </div>
      </Modal>

      {/* ══ MODAL CAMBIAR CONTRASEÑA ══ */}
      <Modal
        open={pwOpen}
        onClose={() => { if (!pwSaving) { setPwOpen(false); setPwCurrent(''); setPw1(''); setPw2(''); setPwErrors({}); } }}
        title="Cambiar contraseña"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => { setPwOpen(false); setPwCurrent(''); setPw1(''); setPw2(''); setPwErrors({}); }} disabled={pwSaving}>
              Cancelar
            </Button>
            <Button onClick={savePassword} loading={pwSaving} disabled={!pwCurrent || !pw1 || !pw2} icon={<Check size={14}/>}>
              Actualizar
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <Input
            label="Contraseña actual *"
            type={showPw ? 'text' : 'password'}
            value={pwCurrent}
            onChange={e => { setPwCurrent(e.target.value); setPwErrors(p => ({ ...p, current: '' })); }}
            placeholder="Tu contraseña actual"
            autoComplete="current-password"
            error={pwErrors.current}
            suffix={
              <button
                type="button"
                onClick={() => setShowPw(v => !v)}
                className="opacity-60 hover:opacity-100"
                aria-label={showPw ? 'Ocultar contraseñas' : 'Mostrar contraseñas'}
              >
                {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            }
          />
          <Input
            label="Nueva contraseña fuerte *"
            type={showPw ? 'text' : 'password'}
            value={pw1}
            onChange={e => { setPw1(e.target.value); setPwErrors(p => ({ ...p, pw1: '' })); }}
            placeholder="Mín. 8 chars, mayúscula y número"
            autoComplete="new-password"
            error={pwErrors.pw1}
          />
          <PasswordStrengthMeter password={pw1} />
          <Input
            label="Confirmar nueva contraseña *"
            type={showPw ? 'text' : 'password'}
            value={pw2}
            onChange={e => { setPw2(e.target.value); setPwErrors(p => ({ ...p, pw2: '' })); }}
            placeholder="Repite la nueva contraseña"
            autoComplete="new-password"
            error={pwErrors.pw2}
          />
          <div className="pt-1 text-right">
            <button
              type="button"
              onClick={() => {
                setPwOpen(false);
                navigate('/recuperar');
              }}
              className="inline-flex items-center min-h-[44px] sm:min-h-[36px] text-xs font-semibold text-[#C81E2B] dark:text-red-400 hover:underline"
            >
              ¿Olvidaste tu contraseña?
            </button>
          </div>
        </div>
      </Modal>

    </div>
  );
}
