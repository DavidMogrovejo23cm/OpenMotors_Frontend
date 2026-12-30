/* ─────────────────────────────────────────────
   OpenMotors — Definición centralizada de navegación por tareas y roles
   Fuente única para Sidebar, Drawer móvil, MobileTabBar y MobileMore.
   ───────────────────────────────────────────── */

import {
  LayoutDashboard,
  Wrench,
  Package,
  ScanBarcode,
  Car,
  UserCheck,
  ClipboardList,
  Truck,
  Clock,
  CreditCard,
  DollarSign,
  Users,
  Settings,
  Home,
  Hammer,
  type LucideIcon,
} from 'lucide-react';
import { canAccessModulo } from '../../lib/utils';

export interface NavEntry {
  to: string;
  label: string;
  shortLabel?: string;
  icon: LucideIcon;
  end?: boolean;
}

export interface NavGroup {
  id: string;
  title: string;
  items: NavEntry[];
}

export function buildNavGroups({
  isAdmin,
  isMecanico,
  permisos,
}: {
  isAdmin: boolean;
  isMecanico: boolean;
  permisos?: readonly string[] | null;
}): NavGroup[] {
  const isStaff = isAdmin || isMecanico;
  const puede = (mod: string) => canAccessModulo(permisos, mod, isAdmin, isMecanico);

  if (!isStaff) {
    return [
      {
        id: 'cliente',
        title: 'Mis servicios y vehículos',
        items: [
          { to: '/portal', label: 'Inicio', icon: Home },
          { to: '/mi-carro', label: 'Mis vehículos', shortLabel: 'Vehículos', icon: Car },
        ],
      },
      {
        id: 'cuenta',
        title: 'Cuenta',
        items: [
          { to: '/ajustes', label: 'Ajustes', icon: Settings },
        ],
      },
    ];
  }

  const trabajoDiario: NavEntry[] = [
    { to: '/dashboard', label: 'Inicio', icon: LayoutDashboard },
    ...(puede('registros') ? [{ to: '/registros', label: 'Órdenes', icon: Wrench }] : []),
    ...(puede('carros') ? [{ to: '/carros', label: 'Vehículos', icon: Car }] : []),
    ...(puede('clientes') ? [{ to: '/clientes', label: 'Clientes', icon: UserCheck }] : []),
  ];

  const bodega: NavEntry[] = [
    ...(puede('inventario') ? [{ to: '/inventario', label: 'Inventario', icon: Package, end: true }] : []),
    ...(puede('escaneo') ? [{ to: '/inventario/escaneo', label: isAdmin ? 'Escaneo y ventas' : 'Escaneo de bodega', shortLabel: 'Escaneo', icon: ScanBarcode }] : []),
    ...(puede('proveedores') ? [{ to: '/proveedores', label: 'Proveedores', icon: Truck }] : []),
  ];

  const tallerEquipo: NavEntry[] = [
    ...(puede('diagnostico') ? [{ to: '/diagnostico', label: 'Diagnóstico', icon: ClipboardList }] : []),
    { to: '/herramientas', label: 'Herramientas', icon: Hammer },
    { to: '/personal', label: 'Personal', icon: Clock },
  ];

  const administracion: NavEntry[] = [
    ...(isAdmin ? [{ to: '/pagos', label: 'Cobros y pagos', shortLabel: 'Pagos', icon: CreditCard }] : []),
    ...(puede('contabilidad') ? [{ to: '/contabilidad', label: 'Finanzas y reportes', shortLabel: 'Finanzas', icon: DollarSign }] : []),
    ...(isAdmin ? [{ to: '/usuarios', label: 'Usuarios', icon: Users }] : []),
  ];

  const cuenta: NavEntry[] = [
    { to: '/ajustes', label: 'Ajustes', icon: Settings },
  ];

  return [
    { id: 'diario', title: 'Trabajo diario', items: trabajoDiario },
    { id: 'bodega', title: 'Bodega y compras', items: bodega },
    { id: 'taller', title: 'Taller y equipo', items: tallerEquipo },
    { id: 'admin', title: 'Administración', items: administracion },
    { id: 'cuenta', title: 'Cuenta', items: cuenta },
  ].filter(g => g.items.length > 0);
}
