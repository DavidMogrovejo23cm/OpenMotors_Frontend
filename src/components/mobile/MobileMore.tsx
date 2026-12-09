/* ─────────────────────────────────────────────
   OpenMotors — Menú completo móvil ("Más")
   Agrupado por tareas usando la misma fuente de permisos que el Sidebar.
   ───────────────────────────────────────────── */

import { useNavigate, useLocation } from 'react-router-dom';
import { KeyRound, LogOut, Moon, Sun, X } from 'lucide-react';
import { initials } from '../../lib/utils';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../lib/theme';
import { buildNavGroups } from '../layout/navConfig';

export default function MobileMore({
  open,
  onClose,
  nombre,
  roleLabel,
  onChangePassword,
  onLogout,
}: {
  open: boolean;
  onClose: () => void;
  nombre: string;
  roleLabel: string;
  onChangePassword: () => void;
  onLogout: () => void;
}) {
  const nav = useNavigate();
  const loc = useLocation();
  const { user, isAdmin, isMecanico } = useAuth();
  const [theme, , toggleTheme] = useTheme();

  if (!open) return null;

  const groups = buildNavGroups({
    isAdmin,
    isMecanico,
    permisos: user?.permisos,
  });

  const go = (to: string) => {
    onClose();
    nav(to);
  };

  return (
    <div className="m-more-overlay md:hidden" role="dialog" aria-modal="true" aria-label="Menú de módulos">
      {/* Cabecera */}
      <div className="m-more-head">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[#FDF2F2] dark:bg-[#C81E2B]/20 border border-[#F5C2C7] dark:border-[#C81E2B]/35 text-[#C81E2B] dark:text-red-300 flex items-center justify-center font-bold text-sm shrink-0">
            {initials(nombre)}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{nombre}</p>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{roleLabel}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-10 h-10 rounded-lg flex items-center justify-center border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1C2330] text-slate-700 dark:text-slate-200"
          aria-label="Cerrar menú"
        >
          <X size={18} />
        </button>
      </div>

      {/* Grupos de módulos */}
      <div className="m-more-scroll space-y-5">
        {groups.map((group) => (
          <section key={group.id} className="space-y-2">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
              {group.title}
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = item.end
                  ? loc.pathname === item.to
                  : loc.pathname === item.to || loc.pathname.startsWith(item.to + '/');
                return (
                  <button
                    key={item.to}
                    type="button"
                    onClick={() => go(item.to)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center gap-2.5 p-3 rounded-xl border text-left min-h-[52px] transition-colors ${
                      active
                        ? 'bg-[#FDF2F2] border-[#C81E2B] text-[#A11520] dark:bg-[#C81E2B]/20 dark:border-[#E12D39] dark:text-red-300'
                        : 'bg-white dark:bg-[#161B24] border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                        active
                          ? 'bg-[#C81E2B] text-white'
                          : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Icon size={18} aria-hidden="true" />
                    </div>
                    <span className="text-[13px] font-semibold leading-tight">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}

        {/* Preferencias rápidas y salida */}
        <section className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/10">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
            Opciones rápidas
          </h2>
          <div className="space-y-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="w-full flex items-center gap-3 px-3.5 py-3 rounded-xl bg-white dark:bg-[#161B24] border border-slate-200 dark:border-white/10 text-sm font-semibold text-slate-800 dark:text-slate-100"
            >
              {theme === 'dark' ? <Sun size={17} className="text-amber-500" /> : <Moon size={17} className="text-slate-600" />}
              <span>{theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}</span>
            </button>
            <button
              type="button"
              onClick={onChangePassword}
              className="w-full flex items-center gap-3 px-3.5 py-3 rounded-xl bg-white dark:bg-[#161B24] border border-slate-200 dark:border-white/10 text-sm font-semibold text-slate-800 dark:text-slate-100"
            >
              <KeyRound size={17} className="text-slate-500" />
              <span>Cambiar contraseña</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="w-full flex items-center gap-3 px-3.5 py-3 rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/30 text-sm font-semibold text-red-700 dark:text-red-300"
            >
              <LogOut size={17} />
              <span>Cerrar sesión</span>
            </button>
          </div>
        </section>

        <p className="text-center text-xs text-slate-500 dark:text-slate-500 pt-2">
          OpenMotors · Cuenca, Ecuador
        </p>
      </div>
    </div>
  );
}
