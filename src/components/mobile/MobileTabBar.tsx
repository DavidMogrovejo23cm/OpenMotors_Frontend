/* ─────────────────────────────────────────────
   OpenMotors — Barra de pestañas inferior móvil
   Prioriza las tareas frecuentes en teléfono y Capacitor Android.
   ───────────────────────────────────────────── */

import { useNavigate, useLocation } from 'react-router-dom';
import { Home, Wrench, Car, Package, LayoutGrid, Globe, type LucideIcon } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { canAccessModulo } from '../../lib/utils';

interface Tab {
  label: string;
  icon: LucideIcon;
  to?: string;
  more?: boolean;
  end?: boolean;
}

export default function MobileTabBar({ onMore }: { onMore: () => void }) {
  const { user, isAdmin, isMecanico } = useAuth();
  const loc = useLocation();
  const nav = useNavigate();

  const esClientePuro = !isAdmin && !isMecanico;
  const tabsInternos: Tab[] = [
    { label: 'Inicio', icon: Home, to: '/dashboard', end: true },
    ...(canAccessModulo(user?.permisos, 'registros', isAdmin, isMecanico)
      ? [{ label: 'Órdenes', icon: Wrench, to: '/registros' } as Tab]
      : []),
    ...(canAccessModulo(user?.permisos, 'carros', isAdmin, isMecanico)
      ? [{ label: 'Vehículos', icon: Car, to: '/carros' } as Tab]
      : []),
    ...(canAccessModulo(user?.permisos, 'inventario', isAdmin, isMecanico)
      ? [{ label: 'Inventario', icon: Package, to: '/inventario', end: true } as Tab]
      : []),
    { label: 'Más', icon: LayoutGrid, more: true },
  ];

  const tabs: Tab[] = esClientePuro
    ? [
        { label: 'Mi portal', icon: Globe, to: '/portal' },
        { label: 'Vehículos', icon: Car, to: '/mi-carro' },
        { label: 'Inicio', icon: Home, to: '/dashboard', end: true },
        { label: 'Más', icon: LayoutGrid, more: true },
      ]
    : tabsInternos.slice(0, 5);

  const activo = (tab: Tab) => {
    if (!tab.to) return false;
    if (tab.end) return loc.pathname === tab.to;
    return loc.pathname === tab.to || loc.pathname.startsWith(tab.to + '/');
  };

  return (
    <nav className="gm-tabbar md:hidden" role="navigation" aria-label="Navegación principal móvil">
      {tabs.map((t) => {
        const on = activo(t);
        return (
          <button
            key={t.label}
            type="button"
            className={`gm-tabbar-item ${on ? 'active' : ''}`}
            aria-current={on ? 'page' : undefined}
            onClick={() => (t.more ? onMore() : nav(t.to!))}
          >
            {on && <span className="gm-tabbar-ind" aria-hidden="true" />}
            <t.icon size={20} strokeWidth={on ? 2.3 : 1.9} aria-hidden="true" />
            <span className="gm-tabbar-lbl">{t.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
