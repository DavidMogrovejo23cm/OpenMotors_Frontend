/* ─────────────────────────────────────────────
   OpenMotors — Auth Context y hook de estado de sesión
   JWT + revocación servidor + expiración por inactividad
   ───────────────────────────────────────────── */

import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authApi, BASE_URL, tokenVencido } from '../lib/api';
import {
  ACTIVITY_KEY,
  EXPIRED_REASON_KEY,
  INACTIVITY_TIMEOUT_MS,
  getLastActivity,
  isInactiveExpired,
  recordActivity,
} from '../lib/inactivity';
import type { Usuario } from '../types';
import { firebaseEnabled, firebaseSignOut, type FirebaseUser } from '../lib/firebase';

export interface AuthState {
  user:    Usuario | null;
  token:   string  | null;
  loading: boolean;
}

export type RoleName = 'ADMIN' | 'MECANICO' | 'CLIENTE';

export interface AuthCtx extends AuthState {
  login:              (correo: string, contrasena: string) => Promise<void>;
  /** Procesa un FirebaseUser de Google y crea/inicia sesión en el backend. */
  processGoogleUser?: (fbUser: FirebaseUser) => Promise<void>;
  logout:             (reason?: 'manual' | 'inactivity') => Promise<void> | void;
  updateUser:         (partial: Partial<Usuario>) => void;
  isAdmin:    boolean;
  isMecanico: boolean;
  isCliente:  boolean;
  hasRole: (...roles: RoleName[]) => boolean;
}

export const AuthContext = createContext<AuthCtx | null>(null);

const TOKEN_KEY = 'gm_token';
const USER_KEY  = 'gm_user';
const PERMISSION_REFRESH_MS = 60_000;

function resolveAuthApiBase(): string {
  return BASE_URL || (import.meta.env.DEV ? '/api' : 'https://backend-openmotors.onrender.com/api');
}

function extractAuth(data: Record<string, unknown>) {
  const { token: backendToken, jwt, accessToken, usuario, user: nestedUser, ...profile } = data;
  const token = (backendToken ?? jwt ?? accessToken) as string | undefined;
  const user = (usuario ?? nestedUser ?? (profile.id_usuario ?? profile.id ? profile : undefined)) as Usuario | undefined;
  return { token, user };
}

export function useAuthProviderState(): AuthCtx {
  const [state, setState] = useState<AuthState>({
    user:    JSON.parse(localStorage.getItem(USER_KEY)  ?? 'null'),
    token:   localStorage.getItem(TOKEN_KEY),
    loading: false,
  });

  const logout = useCallback(async (reason: 'manual' | 'inactivity' = 'manual') => {
    const tokenActual = localStorage.getItem(TOKEN_KEY);
    // Esperar revocación JTI en servidor ANTES de limpiar localStorage y redirigir
    if (tokenActual) {
      try {
        await authApi.logout();
      } catch {
        /* continuar cierre local aunque el backend no responda */
      }
    }
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(ACTIVITY_KEY);
    if (reason === 'inactivity') {
      sessionStorage.setItem(EXPIRED_REASON_KEY, 'inactivity');
    }
    setState({ user: null, token: null, loading: false });
    if (firebaseEnabled) firebaseSignOut().catch(() => {});
    window.location.replace(reason === 'inactivity' ? '/login?expired=1' : '/login');
  }, []);

  useEffect(() => {
    const handler = () => { void logout(); };
    window.addEventListener('gm:unauthorized', handler);
    return () => window.removeEventListener('gm:unauthorized', handler);
  }, [logout]);

  useEffect(() => {
    const token   = localStorage.getItem(TOKEN_KEY);
    const userStr = localStorage.getItem(USER_KEY);
    if (!token || !userStr) return;

    let stored: { id_usuario?: number } | null;
    try { stored = JSON.parse(userStr); } catch { return; }
    if (!stored?.id_usuario) return;

    const API = resolveAuthApiBase();
    let cancelled = false;
    const idEsperado = stored.id_usuario;

    fetch(`${API}/usuarios/${stored.id_usuario}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async res => {
        if (cancelled) return;
        if (res.status === 404 || res.status === 401) {
          if (res.status === 401 && !tokenVencido(token)) {
            const errBody = await res.clone().json().catch(() => null) as { detail?: string } | null;
            const detail = (errBody?.detail ?? '').toLowerCase();
            const revoked = detail.includes('suspendida') || detail.includes('invalidada') || detail.includes('cerrada');
            if (!revoked) return;
          }
          localStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(USER_KEY);
          localStorage.removeItem(ACTIVITY_KEY);
          setState({ user: null, token: null, loading: false });
          window.location.replace('/login');
          return;
        }
        if (!res.ok) return;
        const data = await res.json() as Record<string, unknown>;
        const tokenVigente = localStorage.getItem(TOKEN_KEY);
        if (!tokenVigente || tokenVigente !== token) return;
        if (data?.id_usuario === idEsperado) {
          delete data.contrasena;
          localStorage.setItem(USER_KEY, JSON.stringify(data));
          setState(s => ({ ...s, user: data as unknown as Usuario }));
        }
      })
      .catch(() => {});

    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let lastRefresh = 0;

    const refresh = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastRefresh < PERMISSION_REFRESH_MS) return;
      lastRefresh = now;
      const token = localStorage.getItem(TOKEN_KEY);
      const userStr = localStorage.getItem(USER_KEY);
      if (!token || !userStr) return;
      let stored: { id_usuario?: number } | null;
      try { stored = JSON.parse(userStr) as { id_usuario?: number }; } catch { return; }
      if (!stored?.id_usuario) return;

      const API = resolveAuthApiBase();
      try {
        const res = await fetch(`${API}/usuarios/${stored.id_usuario}?_=${Date.now()}`, {
          headers: {
            Authorization: `Bearer ${token}`,
            'Cache-Control': 'no-cache',
          },
        });
        if (cancelled) return;
        if (res.status === 404 || res.status === 401) {
          if (res.status === 401 && !tokenVencido(token)) {
            const errBody = await res.clone().json().catch(() => null) as { detail?: string } | null;
            const detail = (errBody?.detail ?? '').toLowerCase();
            const revoked = detail.includes('suspendida') || detail.includes('invalidada') || detail.includes('cerrada');
            if (!revoked) return;
          }
          localStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(USER_KEY);
          localStorage.removeItem(ACTIVITY_KEY);
          setState({ user: null, token: null, loading: false });
          window.location.replace('/login');
          return;
        }
        if (!res.ok) return;
        const data = await res.json() as Record<string, unknown>;
        if (data?.id_usuario !== stored.id_usuario) return;
        delete data.contrasena;
        localStorage.setItem(USER_KEY, JSON.stringify(data));
        setState(s => ({ ...s, user: data as unknown as Usuario }));
      } catch {
        /* sin red: se conserva sesion actual */
      }
    };

    const onFocus = () => { void refresh(true); };
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(true); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    const interval = window.setInterval(() => { void refresh(false); }, PERMISSION_REFRESH_MS);
    void refresh(true);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(interval);
    };
  }, []);

  const login = useCallback(async (correo: string, contrasena: string) => {
    setState((s) => ({ ...s, loading: true }));
    try {
      const { data } = await authApi.login(correo, contrasena);
      const { token, user } = extractAuth(data);
      if (!token || !user) throw new Error('Respuesta del servidor inválida. Intenta nuevamente.');
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(USER_KEY,  JSON.stringify(user));
      recordActivity(localStorage);
      setState({ user, token, loading: false });
    } catch (err) {
      setState((s) => ({ ...s, loading: false }));
      throw err;
    }
  }, []);

  const processGoogleUser = undefined;

  /* ── Control de expiración por inactividad (30 minutos sin interacción) ── */
  useEffect(() => {
    if (!state.token) return;
    if (getLastActivity(localStorage) === null) {
      recordActivity(localStorage);
    }

    let lastWrite = Date.now();
    const touch = () => {
      const now = Date.now();
      if (now - lastWrite >= 5_000) {
        lastWrite = now;
        recordActivity(localStorage, now);
      }
    };

    const checkExpiry = () => {
      if (!localStorage.getItem(TOKEN_KEY)) return;
      const last = getLastActivity(localStorage);
      if (isInactiveExpired(last, Date.now(), INACTIVITY_TIMEOUT_MS)) {
        void logout('inactivity');
      }
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'] as const;
    events.forEach(ev => window.addEventListener(ev, touch, { passive: true }));
    const onVis = () => { if (document.visibilityState === 'visible') checkExpiry(); };
    document.addEventListener('visibilitychange', onVis);
    const timer = window.setInterval(checkExpiry, 15_000);

    return () => {
      events.forEach(ev => window.removeEventListener(ev, touch));
      document.removeEventListener('visibilitychange', onVis);
      window.clearInterval(timer);
    };
  }, [state.token, logout]);

  type StoredRole = { estado?: number; nombre?: string; rol?: { nombre?: string } };
  const storedRoles = (state.user?.roles ?? []) as unknown[];
  const roleNames = new Set<string>(
    storedRoles
      .filter((r): r is string | StoredRole =>
        typeof r === 'string' || (typeof r === 'object' && r !== null))
      .filter(r => typeof r === 'string' || r.estado === 1 || r.estado === undefined)
      .map(r => typeof r === 'string' ? r : (r.rol?.nombre ?? r.nombre ?? ''))
      .filter((n) => typeof n === 'string' && n.trim().length > 0)
      .map((n) => String(n).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
  );

  const hasRole    = (...roles: RoleName[]) => roles.some((r) => roleNames.has(r));
  const isAdmin    = roleNames.has('ADMIN');
  const isMecanico = roleNames.has('MECANICO');
  const isCliente  = roleNames.has('CLIENTE');

  const updateUser = useCallback((partial: Partial<Usuario>) => {
    setState((prev) => {
      if (!prev.user) return prev;
      const merged = { ...prev.user, ...partial };
      localStorage.setItem(USER_KEY, JSON.stringify(merged));
      return { ...prev, user: merged };
    });
  }, []);

  return {
    ...state,
    login,
    processGoogleUser,
    logout,
    updateUser,
    isAdmin,
    isMecanico,
    isCliente,
    hasRole,
  };
}

export function useAuth(): AuthCtx {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
