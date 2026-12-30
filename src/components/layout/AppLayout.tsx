/* ─────────────────────────────────────────────
   OpenMotors — Layout principal de la aplicación
   Barra superior clara con ubicación, tema, notificaciones,
   Sidebar en escritorio y barra de pestañas + menú en móvil/Android.
   ───────────────────────────────────────────── */

import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import {
  KeyRound,
  Download,
  ArrowLeft,
  Sun,
  Moon,
} from 'lucide-react';
import { useState, useRef, useEffect } from 'react';
import { getErrorMsg } from '../../lib/utils';
import { evaluarContrasenaFuerte } from '../../lib/validaciones';
import {
  clearNavHistory,
  consumeNavBack,
  getPreviousNavTarget,
  getRouteTitle,
  recordNavVisit,
  shouldShowGlobalBack,
} from '../../lib/navigation';
import { NotificationBell, NotificationPanel } from '../ui/NotificationCenter';
import { useNotifications } from '../../hooks/useNotifications';
import { healthApi, usuariosApi, authApi } from '../../lib/api';
import { useToast } from '../ui/Toast';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Input from '../ui/Input';
import PasswordStrengthMeter from '../ui/PasswordStrengthMeter';
import ErrorBoundary from '../ui/ErrorBoundary';
import { isNativeApp } from '../../lib/platform';
import MobileTabBar from '../mobile/MobileTabBar';
import MobileMore from '../mobile/MobileMore';
import { useTheme } from '../../lib/theme';
import Sidebar from './Sidebar';
import { whatsappCitaLink } from '../../lib/constants';

export default function AppLayout() {
  const { user, isAdmin, isMecanico, isCliente, login, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const lastNonClientRoute = useRef('/dashboard');
  const mainRef = useRef<HTMLElement>(null);
  const toast = useToast();
  const notifState = useNotifications();
  const { unread } = notifState;
  const [theme, , toggleTheme] = useTheme();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  /* Cambiar/crear contraseña */
  const [pwOpen, setPwOpen] = useState(false);
  const [pwCurrent, setPwCurrent] = useState('');
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [pwSaving, setPwSaving] = useState(false);

  const [deferredPrompt, setDeferredPrompt] = useState<{
    prompt: () => Promise<void>;
    userChoice: Promise<unknown>;
  } | null>(null);

  useEffect(() => {
    if (location.pathname !== '/clientes') {
      lastNonClientRoute.current = location.pathname + location.search + location.hash;
    }
  }, [location.pathname, location.search, location.hash]);

  useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onStockAlert = (e: Event) => {
      const alerts =
        (e as CustomEvent<{ alerts?: Array<{ id: string; title: string; message: string }> }>).detail?.alerts ?? [];
      alerts.slice(0, 3).forEach((alerta) => {
        if (alerta.id.startsWith('stock_out_')) {
          toast.error(`${alerta.title} · Revisa Notificaciones`);
        } else {
          toast.warning(`${alerta.title} · Revisa Notificaciones`);
        }
      });
    };
    const onToolAlert = (e: Event) => {
      const alerts =
        (e as CustomEvent<{ alerts?: Array<{ id: string; title: string; message: string }> }>).detail?.alerts ?? [];
      alerts.slice(0, 3).forEach((alerta) => {
        toast.error(`${alerta.title} · Revisa Notificaciones`);
      });
    };
    window.addEventListener('gm:notifications:stock-alert', onStockAlert);
    window.addEventListener('gm:notifications:tool-alert', onToolAlert);
    return () => {
      window.removeEventListener('gm:notifications:stock-alert', onStockAlert);
      window.removeEventListener('gm:notifications:tool-alert', onToolAlert);
    };
  }, [toast]);

  useEffect(() => {
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as Event & { prompt: () => Promise<void>; userChoice: Promise<unknown> });
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
  }, []);

  useEffect(() => {
    document.body.style.overflow = mobileMenuOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = () => {
      if (mq.matches) setMobileMenuOpen(false);
    };
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  /* Keep-alive para evitar reposo del backend */
  useEffect(() => {
    const ping = () => healthApi.check().catch(() => {});
    ping();
    const id = setInterval(ping, 4 * 60 * 1000);
    return () => clearInterval(id);
  }, []);

  const showBack = shouldShowGlobalBack(location.pathname, isCliente);
  const routeTitle = getRouteTitle(location.pathname, { isAdmin });

  useEffect(() => {
    recordNavVisit(location.pathname, location.search, isCliente);
  }, [location.pathname, location.search, isCliente]);

  const prevTarget = getPreviousNavTarget(location.pathname, location.search, isCliente);
  const prevTitle = getRouteTitle(prevTarget, { isAdmin });

  const handleGoBack = () => {
    const target = consumeNavBack(location.pathname, location.search, isCliente);
    navigate(target);
  };

  const resetPw = () => {
    setPwCurrent('');
    setPw1('');
    setPw2('');
  };

  const guardarPassword = async () => {
    const evalPwd = evaluarContrasenaFuerte(pw1);
    if (!evalPwd.valida) {
      toast.error(evalPwd.mensajeError || 'La contraseña no cumple requisitos de seguridad');
      return;
    }
    if (pw1 !== pw2) {
      toast.error('Las contraseñas no coinciden');
      return;
    }
    if (pwCurrent.trim() && pw1 === pwCurrent.trim()) {
      toast.error('La nueva contraseña debe ser distinta a la actual');
      return;
    }
    if (!user?.id_usuario || !user.correo) {
      toast.error('Sesión no válida');
      return;
    }
    setPwSaving(true);
    try {
      if (pwCurrent.trim()) {
        try {
          await authApi.login(user.correo, pwCurrent.trim());
        } catch {
          toast.error('La contraseña actual es incorrecta');
          setPwSaving(false);
          return;
        }
      }
      await usuariosApi.update(user.id_usuario, { contrasena: pw1 });
      try {
        await login(user.correo, pw1);
      } catch {
        /* si falla re-login silencioso, el usuario podrá iniciar con la nueva clave */
      }
      toast.success('Contraseña actualizada. Ya puedes ingresar con tu nueva clave.', 'Listo');
      setPwOpen(false);
      resetPw();
    } catch (err) {
      toast.error(getErrorMsg(err));
    } finally {
      setPwSaving(false);
    }
  };

  const handleLogout = async () => {
    setMobileMenuOpen(false);
    clearNavHistory();
    await logout();
    navigate('/login', { replace: true });
  };

  const roleLabel = isAdmin
    ? 'Administrador'
    : isMecanico
      ? 'Mecánico'
      : isCliente
        ? 'Cliente'
        : 'Sin rol';

  const verCliente = !isAdmin && !isMecanico;

  return (
    <div className="gm-app-bg h-[100dvh] min-h-[100dvh] flex flex-col overflow-hidden overscroll-none">
      {/* Menú móvil completo (web móvil + Android Capacitor) */}
      <MobileMore
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        nombre={user?.nombre_completo ?? 'Usuario'}
        roleLabel={roleLabel}
        onChangePassword={() => {
          setPwOpen(true);
          setMobileMenuOpen(false);
        }}
        onLogout={handleLogout}
      />

      {/* Barra superior fija (inmóvil en móvil y escritorio) */}
      <header
        className="gm-topbar relative z-[85] flex-none select-none"
        style={{
          paddingTop: isNativeApp ? 'env(safe-area-inset-top, 28px)' : 'env(safe-area-inset-top, 0px)',
        }}
      >
        <div className="app-header flex items-center justify-between gap-2 sm:gap-3 px-3 sm:px-5 h-14">
          {/* Izquierda: marca y ubicación (desktop) */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <Link
              to={verCliente ? '/portal' : '/dashboard'}
              className="header-logo flex items-center gap-2 min-w-0 shrink-0"
            >
              <div className="w-8 h-8 rounded-lg overflow-hidden bg-white shrink-0 border border-slate-200 dark:border-white/15 p-0.5">
                <img
                  src="/brand/open-motor-logo.png"
                  alt="OpenMotors"
                  className="w-full h-full object-contain"
                />
              </div>
              <span className="font-brand text-[21px] tracking-wide text-slate-900 dark:text-white leading-none">
                OPEN<span className="text-[#C81E2B]">MOTORS</span>
              </span>
            </Link>

            <span className="hidden md:inline-block w-px h-5 bg-slate-200 dark:bg-white/10 shrink-0" aria-hidden="true" />

            {showBack && (
              <button
                type="button"
                onClick={handleGoBack}
                title={`Volver a ${prevTitle}`}
                aria-label={`Volver a ${prevTitle}`}
                className="header-back inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1C2330] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#242D3D] transition-colors shrink-0"
              >
                <ArrowLeft size={14} aria-hidden="true" />
                <span>Volver</span>
              </button>
            )}

            <span className="hidden md:inline text-sm font-semibold text-slate-700 dark:text-slate-200 truncate min-w-0">
              {routeTitle}
            </span>
          </div>

          {/* Derecha: instalar PWA, tema y notificaciones */}
          <div className="header-actions flex items-center gap-1.5 sm:gap-2 shrink-0">
            {deferredPrompt && (
              <button
                type="button"
                onClick={() => {
                  deferredPrompt.prompt();
                  deferredPrompt.userChoice.then(() => setDeferredPrompt(null));
                }}
                className="hidden sm:inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg text-xs font-semibold bg-[#C81E2B] text-white hover:bg-[#A11520] transition-colors"
                title="Instalar OpenMotors"
              >
                <Download size={14} />
                <span>Instalar app</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              title={theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/10 transition-colors"
            >
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>

            <div className="relative" ref={notifRef}>
              <NotificationBell onClick={() => setNotifOpen((v) => !v)} unread={unread} />
              <NotificationPanel
                open={notifOpen}
                onClose={() => setNotifOpen(false)}
                containerRef={notifRef}
                notifications={notifState.notifications}
                unread={notifState.unread}
                loading={notifState.loading}
                markRead={notifState.markRead}
                markAllRead={notifState.markAllRead}
                dismiss={notifState.dismiss}
                refresh={notifState.refresh}
              />
            </div>
          </div>
        </div>
      </header>

      {/* Cuerpo principal con Sidebar lateral */}
      <div className="flex-1 flex overflow-hidden min-h-0 relative">
        <Sidebar
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        />

        <main ref={mainRef} className="gallery-content flex-1 min-w-0 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain h-full">
          <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full pb-[calc(6rem+env(safe-area-inset-bottom,0px))] md:pb-10">
            <ErrorBoundary resetKey={location.pathname}>
              <Outlet context={lastNonClientRoute.current} />
            </ErrorBoundary>
          </div>
        </main>
      </div>

      {/* Barra de pestañas inferior para móvil (web y Capacitor Android) */}
      <MobileTabBar onMore={() => setMobileMenuOpen(true)} />

      {/* Enlace de cita WhatsApp: solo para clientes en web escritorio para no tapar controles táctiles */}
      {!isNativeApp && verCliente && (
        <a
          href={whatsappCitaLink('Hola! Quiero consultar sobre mi vehículo en OpenMotors')}
          target="_blank"
          rel="noopener noreferrer"
          className="hidden md:inline-flex fixed z-40 items-center gap-2 px-4 py-2.5 rounded-full bg-emerald-600 text-white text-xs font-bold shadow-md hover:bg-emerald-700 transition-colors bottom-6 right-6"
          title="Escribir al taller por WhatsApp"
        >
          <span>WhatsApp del taller</span>
        </a>
      )}

      {/* Modal: crear / cambiar contraseña */}
      <Modal
        open={pwOpen}
        onClose={() => {
          setPwOpen(false);
          resetPw();
        }}
        title="Cambiar contraseña"
        description={`Cuenta: ${user?.correo ?? ''}`}
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setPwOpen(false);
                resetPw();
              }}
            >
              Cancelar
            </Button>
            <Button onClick={guardarPassword} loading={pwSaving} disabled={!pw1 || !pw2} icon={<KeyRound size={15} />}>
              Guardar contraseña
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Contraseña actual"
            type="password"
            placeholder="Déjala vacía si es la primera vez"
            value={pwCurrent}
            onChange={(e) => setPwCurrent(e.target.value)}
            autoComplete="current-password"
          />
          <Input
            label="Nueva contraseña fuerte"
            type="password"
            required
            placeholder="Mín. 8 chars, mayúscula y número"
            value={pw1}
            onChange={(e) => setPw1(e.target.value)}
            autoComplete="new-password"
          />
          <PasswordStrengthMeter password={pw1} />
          <Input
            label="Repetir nueva contraseña"
            type="password"
            required
            placeholder="Vuelve a escribirla"
            value={pw2}
            onChange={(e) => setPw2(e.target.value)}
            autoComplete="new-password"
            error={pw1 && pw2 && pw1 !== pw2 ? 'Las contraseñas no coinciden' : undefined}
          />
        </div>
      </Modal>
    </div>
  );
}
