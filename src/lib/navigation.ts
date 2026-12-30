/**
 * Helpers centralizados de navegación "Volver a anterior", pila de continuidad y ubicación actual.
 * Sin dependencias de React para mantenerse verificable en pruebas unitarias de Node.
 */

const NAV_STORAGE_KEY = 'om_nav_history_v1';
const MAX_HISTORY = 40;

const IGNORED_PREFIXES = ['/login', '/register', '/recuperar', '/restablecer', '/seguimiento'];

function normalizePath(pathname: string): string {
  return (pathname || '/').replace(/\/+$/, '') || '/';
}

function splitFullPath(fullPath: string): { pathname: string; search: string } {
  const qIdx = fullPath.indexOf('?');
  if (qIdx === -1) return { pathname: normalizePath(fullPath), search: '' };
  return {
    pathname: normalizePath(fullPath.slice(0, qIdx)),
    search: fullPath.slice(qIdx),
  };
}

function buildFullPath(pathname: string, search = ''): string {
  const clean = normalizePath(pathname);
  if (!search) return clean;
  return `${clean}${search.startsWith('?') ? search : `?${search}`}`;
}

function isIgnoredRoute(pathname: string): boolean {
  const clean = normalizePath(pathname);
  return IGNORED_PREFIXES.some((prefix) => clean === prefix || clean.startsWith(`${prefix}/`));
}

export function getHomePath(isCliente: boolean): string {
  return isCliente ? '/portal' : '/dashboard';
}

/**
 * Determina si debe mostrarse el botón global "Volver" en la barra superior.
 * Se muestra en todas las secciones internas excepto la pantalla de inicio del rol.
 */
export function shouldShowGlobalBack(pathname: string, isCliente: boolean): boolean {
  const clean = normalizePath(pathname);
  const home = getHomePath(isCliente);
  return clean !== '/' && clean !== home;
}

/**
 * Ruta padre segura cuando el usuario abre una sección directamente sin historial previo.
 */
export function getFallbackBackPath(pathname: string, isCliente: boolean, search = ''): string {
  const clean = normalizePath(pathname);
  if (clean.startsWith('/ordenes/')) return isCliente ? '/portal' : '/registros';
  if (clean.startsWith('/invoice/')) return isCliente ? '/portal' : '/registros';
  if (clean.startsWith('/carros/')) return '/carros';
  if (clean === '/inventario/escaneo') {
    const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
    const orden = params.get('orden')?.trim();
    if (orden) return `/ordenes/${orden}`;
    return '/inventario';
  }
  if (clean.startsWith('/perfiles/')) return '/usuarios';
  if (clean.startsWith('/ajustes/')) return '/ajustes';
  return getHomePath(isCliente);
}

/**
 * Devuelve un nombre claro y natural en español para mostrar dónde está el usuario.
 */
export function getRouteTitle(pathnameOrFull: string, opts?: { isAdmin?: boolean }): string {
  const { pathname: clean } = splitFullPath(pathnameOrFull);
  if (clean === '/dashboard') return 'Inicio del taller';
  if (clean === '/registros') return 'Órdenes de trabajo';
  if (clean.startsWith('/ordenes/')) {
    const id = clean.slice('/ordenes/'.length);
    return id ? `Orden #${id}` : 'Detalle de orden';
  }
  if (clean.startsWith('/invoice/')) return 'Comprobante';
  if (clean === '/inventario') return 'Inventario';
  if (clean === '/inventario/escaneo') return 'Historial de inventario';
  if (clean === '/carros') return 'Vehículos';
  if (clean.startsWith('/carros/')) return 'Ficha del vehículo';
  if (clean === '/clientes') return 'Clientes';
  if (clean === '/diagnostico') return 'Diagnóstico';
  if (clean === '/proveedores') return 'Proveedores';
  if (clean === '/herramientas') return 'Herramientas';
  if (clean === '/personal') return opts?.isAdmin === false ? 'Horario' : 'Personal';
  if (clean === '/pagos') return 'Cobros y pagos';
  if (clean === '/contabilidad') return 'Finanzas y reportes';
  if (clean === '/usuarios' || clean.startsWith('/perfiles/')) return 'Usuarios';
  if (clean === '/alertas') return 'Alertas de aceite';
  if (clean === '/portal') return 'Inicio';
  if (clean === '/mi-carro') return 'Mis vehículos';
  if (clean === '/ajustes' || clean.startsWith('/ajustes/')) return 'Ajustes';
  if (clean === '/metodologia') return 'Metodología';
  return 'OpenMotors';
}

/**
 * Registra una visita en la pila interna manteniendo continuidad real sin bucles ni duplicados.
 */
export function pushNavHistory(stack: string[], fullPath: string, isCliente: boolean): string[] {
  const { pathname, search } = splitFullPath(fullPath);
  if (pathname === '/' || isIgnoredRoute(pathname)) return stack;

  const normalized = buildFullPath(pathname, search);
  const home = getHomePath(isCliente);

  // Al regresar al inicio del rol, se reinicia la pila para evitar crecimiento infinito.
  if (pathname === home) {
    return [normalized];
  }

  if (stack.length === 0) {
    return [normalized];
  }

  const top = stack[stack.length - 1];
  if (top === normalized) {
    return stack;
  }

  // Si solo cambiaron query params dentro del mismo pathname (p. ej. filtros o tipo en Escaneo),
  // se actualiza el tope para que 1 clic en Volver regrese a la pantalla anterior real.
  if (splitFullPath(top).pathname === pathname) {
    return [...stack.slice(0, -1), normalized];
  }

  // Si el usuario navegó de regreso a la entrada inmediatamente anterior (ej. botón Atrás del navegador),
  // se sincroniza haciendo pop para no generar bucles A -> B -> A.
  if (stack.length >= 2 && splitFullPath(stack[stack.length - 2]).pathname === pathname) {
    return [...stack.slice(0, -2), normalized];
  }

  const next = [...stack, normalized];
  return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
}

/**
 * Obtiene la ruta anterior real sin mutar la pila.
 */
export function peekPreviousNavTarget(
  stack: string[],
  currentPathname: string,
  isCliente: boolean,
  currentSearch = '',
): string {
  const currentNorm = normalizePath(currentPathname);
  const effective =
    stack.length > 0 && splitFullPath(stack[stack.length - 1]).pathname === currentNorm
      ? stack.slice(0, -1)
      : stack;

  for (let i = effective.length - 1; i >= 0; i--) {
    const candidate = effective[i];
    if (splitFullPath(candidate).pathname !== currentNorm) {
      return candidate;
    }
  }
  return getFallbackBackPath(currentPathname, isCliente, currentSearch);
}

/**
 * Saca la pantalla actual de la pila y devuelve la ruta anterior real (o fallback seguro).
 */
export function popNavHistory(
  stack: string[],
  currentPathname: string,
  isCliente: boolean,
  currentSearch = '',
): { target: string; nextStack: string[] } {
  const currentNorm = normalizePath(currentPathname);
  const trimmed = [...stack];

  while (trimmed.length > 0 && splitFullPath(trimmed[trimmed.length - 1]).pathname === currentNorm) {
    trimmed.pop();
  }

  if (trimmed.length > 0) {
    const target = trimmed[trimmed.length - 1];
    return { target, nextStack: trimmed };
  }

  return {
    target: getFallbackBackPath(currentPathname, isCliente, currentSearch),
    nextStack: [],
  };
}

function readStoredStack(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(NAV_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeStoredStack(stack: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(NAV_STORAGE_KEY, JSON.stringify(stack));
  } catch {
    /* sessionStorage puede estar restringido en modo privado */
  }
}

export function recordNavVisit(pathname: string, search: string, isCliente: boolean): string[] {
  const next = pushNavHistory(readStoredStack(), buildFullPath(pathname, search), isCliente);
  writeStoredStack(next);
  return next;
}

export function getPreviousNavTarget(pathname: string, search: string, isCliente: boolean): string {
  return peekPreviousNavTarget(readStoredStack(), pathname, isCliente, search);
}

export function consumeNavBack(pathname: string, search: string, isCliente: boolean): string {
  const { target, nextStack } = popNavHistory(readStoredStack(), pathname, isCliente, search);
  writeStoredStack(nextStack);
  return target;
}

export function clearNavHistory(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(NAV_STORAGE_KEY);
  } catch {
    /* ignorar */
  }
}

/**
 * Indica si existe historial de navegación interno en React Router (idx > 0).
 */
export function hasRouterHistory(): boolean {
  if (typeof window === 'undefined') return false;
  const state = window.history.state as { idx?: number } | null;
  return typeof state?.idx === 'number' && state.idx > 0;
}
