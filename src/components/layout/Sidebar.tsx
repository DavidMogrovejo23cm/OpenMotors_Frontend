import { NavLink, useNavigate } from 'react-router-dom';
import { ChevronLeft, LogOut } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { initials, cn } from '../../lib/utils';
import { buildNavGroups } from './navConfig';
import { clearNavHistory } from '../../lib/navigation';

interface SidebarProps {
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

export default function Sidebar({ collapsed = false, onToggleCollapse }: SidebarProps) {
  const { user, logout, isAdmin, isMecanico, isCliente } = useAuth();
  const navigate = useNavigate();

  const groups = buildNavGroups({
    isAdmin,
    isMecanico,
    permisos: user?.permisos,
  });

  const roleLabel = isAdmin
    ? 'Administrador'
    : isMecanico
      ? 'Mecánico'
      : isCliente
        ? 'Cliente'
        : 'Usuario';

  const handleLogout = () => {
    clearNavHistory();
    logout();
    navigate('/login');
  };

  return (
    <aside
      aria-label="Menú lateral"
      className={cn(
        'gallery-sidebar hidden md:flex flex-col flex-shrink-0 h-full overflow-hidden transition-[width] duration-200 z-30 select-none',
        collapsed ? 'w-16' : 'w-60',
      )}
    >
      {/* Cabecera del sidebar */}
      <div
        className={cn(
          'flex items-center border-b border-slate-200 dark:border-white/10 flex-none h-11',
          collapsed ? 'justify-center px-1' : 'justify-between px-3.5',
        )}
      >
        {!collapsed && (
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Navegación
          </span>
        )}
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expandir menú lateral' : 'Contraer menú lateral'}
            title={collapsed ? 'Expandir menú' : 'Contraer menú'}
            className="w-7 h-7 rounded-md flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors"
          >
            <ChevronLeft size={16} className={cn('transition-transform duration-150', collapsed && 'rotate-180')} />
          </button>
        )}
      </div>

      {/* Grupos de navegación por tareas */}
      <nav className="flex-1 px-2.5 py-3 overflow-y-auto no-scrollbar space-y-4 min-h-0">
        {groups.map((group) => (
          <div key={group.id}>
            {!collapsed && (
              <p className="px-2.5 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {group.title}
              </p>
            )}
            <ul className="space-y-0.5">
              {group.items.map(({ to, label, icon: Icon, end }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    title={collapsed ? label : undefined}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-2.5 rounded-lg text-[13.5px] transition-colors relative min-h-[38px]',
                        collapsed ? 'justify-center px-0' : 'px-2.5 py-1.5',
                        isActive
                          ? 'bg-[#FDF2F2] text-[#A11520] font-semibold dark:bg-[#C81E2B]/20 dark:text-red-300'
                          : 'text-slate-700 font-medium hover:text-slate-950 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/[0.06]',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && !collapsed && (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[#C81E2B]"
                          />
                        )}
                        <Icon
                          size={17}
                          aria-hidden="true"
                          className={cn(
                            'shrink-0',
                            isActive
                              ? 'text-[#C81E2B] dark:text-red-400'
                              : 'text-slate-500 dark:text-slate-400',
                          )}
                        />
                        {!collapsed && <span className="flex-1 truncate">{label}</span>}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      {/* Pie con usuario actual y salida */}
      <div className="p-2.5 border-t border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] flex-none">
        {!collapsed ? (
          <div className="flex items-center justify-between gap-2 px-1.5 py-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-white/10 text-slate-800 dark:text-slate-100 flex items-center justify-center font-bold text-xs shrink-0">
                {initials(user?.nombre_completo ?? 'U')}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {user?.nombre_completo ?? 'Usuario'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {roleLabel}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-red-700 hover:bg-red-50 dark:text-slate-400 dark:hover:text-red-300 dark:hover:bg-red-500/15 transition-colors shrink-0"
            >
              <LogOut size={15} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
            className="w-9 h-9 mx-auto flex items-center justify-center rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 dark:text-slate-400 dark:hover:text-red-300 dark:hover:bg-red-500/15 transition-colors"
          >
            <LogOut size={16} />
          </button>
        )}
      </div>
    </aside>
  );
}
