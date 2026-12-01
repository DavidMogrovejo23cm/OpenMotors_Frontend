/* ─────────────────────────────────────────────
   OpenMotors — Contexto y hook de notificaciones Toast
   ───────────────────────────────────────────── */

import { createContext, useContext } from 'react';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastMessage {
  id:      string;
  type:    ToastType;
  message: string;
  title?:  string;
}

export interface ToastCtx {
  toast:   (type: ToastType, message: string, title?: string) => void;
  success: (msg: string, title?: string) => void;
  error:   (msg: string, title?: string) => void;
  warning: (msg: string, title?: string) => void;
  info:    (msg: string, title?: string) => void;
}

export const ToastContext = createContext<ToastCtx | null>(null);

export function useToast(): ToastCtx {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast debe usarse dentro de ToastProvider');
  return ctx;
}
