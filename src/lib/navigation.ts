/**
 * Helpers centralizados de navegación "Volver a anterior" para todas las secciones.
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
 * Indica si existe historial de navegación interno en React Router (idx > 0).
 */
export function hasRouterHistory(): boolean {
  if (typeof window === 'undefined') return false;
  const state = window.history.state as { idx?: number } | null;
  return typeof state?.idx === 'number' && state.idx > 0;
}
