/* ─────────────────────────────────────────────
   OpenMotors — Página de Ajustes / Configuración
   APK-first · perfil · tema · notificaciones · soporte
   ───────────────────────────────────────────── */

import { useState, useEffect } from 'react';
import { Phone, Bell, BellOff, MessageCircle, Lock, Shield, Info, ChevronRight, Check, Save, ExternalLink, RefreshCw, LogOut, HelpCircle, Eye, EyeOff } from 'lucide-react';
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

/* ── Toggle visual ── */
function Toggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  const [theme] = useTheme();
  const isDark = theme === 'dark';
  return (
    <button
      onClick={onToggle}
      className="relative shrink-0 transition-all duration-300"
      style={{
        width: 46, height: 26,
        background: on ? '#E11428' : (isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)'),
        borderRadius: 99,
        border: on ? '1px solid rgba(225,20,40,0.6)' : (isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid rgba(0,0,0,0.12)'),
        boxShadow: on ? '0 0 16px rgba(225,20,40,0.4)' : 'none',
      }}
      aria-checked={on}
      role="switch"
    >
      <span
        className="absolute top-0.5 transition-all duration-300"
        style={{
          width: 20, height: 20, borderRadius: '50%',
          background: '#fff',
          boxShadow: '0 1px 4px rgba(0,0,0,0.35)',
          left: on ? 22 : 2,
        }}
      />
    </button>
  );
}

/* ── Sección con título ── */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const [theme] = useTheme();
  const isDark = theme === 'dark';
  return (
    <div className="space-y-2">
      <p className="text-[10px] font-black uppercase tracking-[0.22em] px-1"
         style={{ color: isDark ? 'rgba(255,255,255,0.28)' : 'rgba(21,21,27,0.42)' }}>
        {title}
      </p>
      <div className="rounded-2xl overflow-hidden" style={{ background: isDark ? 'rgba(255,255,255,0.035)' : '#FFFFFF', border: isDark ? '1px solid rgba(255,255,255,0.07)' : '1px solid #E4E7EC' }}>
        {children}
      </div>
    </div>
  );
}

/* ── Fila de ajuste ── */
function Row({
  icon, label, sub, right, onClick, color = '#E11428', last = false,
}: {
  icon: React.ReactNode; label: string; sub?: string;
  right?: React.ReactNode; onClick?: () => void; color?: string; last?: boolean;
}) {
  const [theme] = useTheme();
  const isDark = theme === 'dark';
  return (
    <button
      className="w-full flex items-center gap-3 px-4 py-3.5 text-left transition-all duration-150"
      style={{ borderBottom: last ? 'none' : (isDark ? '1px solid rgba(255,255,255,0.04)' : '1px solid #E4E7EC') }}
      onClick={onClick}
      disabled={!onClick}
    >
      <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
           style={{ background: `${color}18`, border: `1px solid ${color}28` }}>
        <span style={{ color }}>{icon}</span>
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[14px] font-bold" style={{ color: isDark ? 'rgba(255,255,255,0.88)' : '#15151B' }}>{label}</p>
        {sub && <p className="text-[11.5px] mt-0.5 truncate" style={{ color: isDark ? 'rgba(255,255,255,0.38)' : 'rgba(21,21,27,0.6)' }}>{sub}</p>}
      </div>
      {right ?? (onClick ? <ChevronRight size={15} style={{ color: isDark ? 'rgba(255,255,255,0.2)' : 'rgba(21,21,27,0.42)', flexShrink: 0 }} /> : null)}
    </button>
  );
}

export default function AjustesPage() {
  const { user, logout, login, updateUser } = useAuth();
  const [theme] = useTheme();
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
      <div className="pt-2">
        <p className="text-[10px] tracking-[0.3em] uppercase font-semibold mb-1"
           style={{ color: isDark ? 'rgba(255,255,255,0.25)' : 'rgba(21,21,27,0.42)' }}>
          Configuración
        </p>
        <h1 className="text-[1.7rem] font-black dark:text-white text-slate-900">Ajustes</h1>
      </div>

      {/* ─── Perfil ─── */}
      <div className="rounded-2xl p-5 flex items-center gap-4"
           style={{ background: isDark ? 'linear-gradient(135deg,#17171E,#131318)' : '#FFFFFF', border: isDark ? '1px solid rgba(255,255,255,0.07)' : '1px solid #E4E7EC' }}>
        <div className="w-14 h-14 rounded-2xl flex items-center justify-center font-black text-lg shrink-0"
             style={{ background: 'rgba(225,20,40,0.15)', border: '1.5px solid rgba(225,20,40,0.3)', color: '#E11428' }}>
          {(user?.nombre_completo ?? 'U').split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[15px] font-black truncate" style={{ color: isDark ? '#FFFFFF' : '#15151B' }}>{user?.nombre_completo}</p>
          <p className="text-[12px] truncate" style={{ color: isDark ? 'rgba(255,255,255,0.4)' : 'rgba(21,21,27,0.6)' }}>{user?.correo}</p>
          {tel && <p className="text-[11px] mt-0.5" style={{ color: isDark ? 'rgba(255,255,255,0.3)' : 'rgba(21,21,27,0.42)' }}>{tel}</p>}
        </div>
        <button
          onClick={openEditProfile}
          className="shrink-0 px-3 py-1.5 rounded-xl text-[12px] font-bold transition-all"
          style={{ background: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.03)', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #E4E7EC', color: isDark ? 'rgba(255,255,255,0.7)' : '#15151B' }}
        >
          Editar
        </button>
      </div>


      {/* ─── Notificaciones ─── */}
      <Section title="Notificaciones">
        <Row
          icon={notif ? <Bell size={18} /> : <BellOff size={18} />}
          color='#8B5CF6'
          label="Notificaciones de la app"
          sub={notif ? 'Recibirás alertas de mantenimiento' : 'Notificaciones desactivadas'}
          right={<Toggle on={notif} onToggle={toggleNotif} />}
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
          onClick={() => window.open(`https://wa.me/${WORKSHOP_CONTACT.whatsappSoporte}?text=${encodeURIComponent('Hola, necesito ayuda con la app OpenMotors')}`, '_blank')}
        />
        <Row
          icon={<Phone size={18} />}
          color='#14B8A6'
          label="Llamar al taller"
          sub={`${WORKSHOP_CONTACT.telefonoSoporte} · OpenMotors`}
          onClick={() => window.open(`tel:${WORKSHOP_CONTACT.telefonoSoporte.replace(/\s/g, '')}`, '_blank')}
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
      <Section title="Cuenta y Seguridad">
        <Row
          icon={<Lock size={18} />}
          color='#3B82F6'
          label="Cambiar contraseña"
          sub="Actualiza tu contraseña de acceso"
          onClick={() => setPwOpen(true)}
        />
        <Row
          icon={<RefreshCw size={18} />}
          color='#10B981'
          label="Recuperar cuenta con Google"
          sub="Vincular o recuperar con tu cuenta de Google"
          onClick={() => toast.info('Usa el botón "Continuar con Google" en la pantalla de inicio de sesión')}
        />
        <Row
          icon={<HelpCircle size={18} />}
          color='#F59E0B'
          label="¿Olvidaste tu contraseña?"
          sub="Recuperar acceso por correo"
          onClick={() => navigate('/recuperar')}
          last
        />
      </Section>

      {/* ─── Acerca de ─── */}
      <Section title="Acerca de">
        <Row
          icon={<Info size={18} />}
          color='#8B8FA8'
          label="OpenMotors"
          sub={`Versión ${APP_VERSION} · ${WORKSHOP_CONTACT.ciudadCompleta}`}
          last
        />
      </Section>

      {/* ─── Cerrar sesión ─── */}
      <button
        onClick={handleLogout}
        className="w-full py-3.5 rounded-2xl font-bold text-sm transition-all"
        style={{
          background: 'rgba(225,20,40,0.08)',
          border: '1px solid rgba(225,20,40,0.22)',
          color: '#FF6470',
        }}
      >
        <LogOut size={15} className="inline mr-2" />
        Cerrar sesión
      </button>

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
        </div>
      </Modal>

    </div>
  );
}
