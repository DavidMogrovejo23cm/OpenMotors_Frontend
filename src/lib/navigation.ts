/**
 * Helpers centralizados de navegación "Volver a anterior" y ubicación actual.
 * Sin dependencias de React para mantenerse verificable en pruebas unitarias de Node.
 */

export function getHomePath(isCliente: boolean): string {
  return isCliente ? '/portal' : '/dashboard';
}

/**
 * Determina si debe mostrarse el botón global "Volver" en la barra superior.
 * Se muestra en todas las secciones internas excepto la pantalla de inicio del rol.
 */
export function shouldShowGlobalBack(pathname: string, isCliente: boolean): boolean {
  const clean = (pathname || '/').replace(/\/+$/, '') || '/';
  const home = getHomePath(isCliente);
  return clean !== '/' && clean !== home;
}

/**
 * Ruta padre segura cuando el usuario abre una sección directamente sin historial previo.
 */
export function getFallbackBackPath(pathname: string, isCliente: boolean): string {
  const clean = (pathname || '/').replace(/\/+$/, '') || '/';
  if (clean.startsWith('/ordenes/')) return isCliente ? '/portal' : '/registros';
  if (clean.startsWith('/invoice/')) return isCliente ? '/portal' : '/registros';
  if (clean.startsWith('/carros/')) return '/carros';
  if (clean === '/inventario/escaneo') return '/inventario';
  if (clean.startsWith('/perfiles/')) return '/usuarios';
  return getHomePath(isCliente);
}

/**
 * Devuelve un nombre claro y natural en español para mostrar dónde está el usuario.
 */
export function getRouteTitle(pathname: string): string {
  const clean = (pathname || '/').replace(/\/+$/, '') || '/';
  if (clean === '/dashboard') return 'Inicio del taller';
  if (clean === '/registros') return 'Órdenes de trabajo';
  if (clean.startsWith('/ordenes/')) return 'Detalle de orden';
  if (clean.startsWith('/invoice/')) return 'Comprobante';
  if (clean === '/inventario') return 'Inventario';
  if (clean === '/inventario/escaneo') return 'Escaneo y ventas';
  if (clean === '/carros') return 'Vehículos';
  if (clean.startsWith('/carros/')) return 'Ficha del vehículo';
  if (clean === '/clientes') return 'Clientes';
  if (clean === '/diagnostico') return 'Diagnóstico';
  if (clean === '/proveedores') return 'Proveedores';
  if (clean === '/herramientas') return 'Herramientas';
  if (clean === '/personal') return 'Personal';
  if (clean === '/pagos') return 'Cobros y pagos';
  if (clean === '/contabilidad') return 'Finanzas y reportes';
  if (clean === '/usuarios' || clean.startsWith('/perfiles/')) return 'Usuarios';
  if (clean === '/alertas') return 'Alertas de mantenimiento';
  if (clean === '/portal') return 'Mi portal';
  if (clean === '/mi-carro') return 'Mis vehículos';
  if (clean === '/ajustes') return 'Ajustes';
  return 'OpenMotors';
}

/**
 * Indica si existe historial de navegación interno en React Router (idx > 0).
 */
export function hasRouterHistory(): boolean {
  if (typeof window === 'undefined') return false;
  const state = window.history.state as { idx?: number } | null;
  return typeof state?.idx === 'number' && state.idx > 0;
}
