/* ─────────────────────────────────────────────
   OpenMotors — Proveedor visual del sistema Toast
   Confirmaciones claras y accesibles al guardar o detectar errores.
   ───────────────────────────────────────────── */

import {
  useState, useCallback, useMemo, useEffect, type ReactNode,
} from 'react';
import { CheckCircle, XCircle, AlertCircle, Info, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { ToastContext, type ToastCtx, type ToastMessage, type ToastType } from './Toast';

const icons: Record<ToastType, ReactNode> = {
  success: <CheckCircle size={18} className="text-emerald-600 dark:text-emerald-400" />,
  error:   <XCircle     size={18} className="text-red-600 dark:text-red-400" />,
  warning: <AlertCircle size={18} className="text-amber-600 dark:text-amber-400" />,
  info:    <Info        size={18} className="text-blue-600 dark:text-blue-400" />,
};

const borders: Record<ToastType, string> = {
  success: 'border-l-emerald-600',
  error:   'border-l-red-600',
  warning: 'border-l-amber-600',
  info:    'border-l-blue-600',
};

function ToastItem({ toast, onRemove }: { toast: ToastMessage; onRemove: (id: string) => void }) {
  useEffect(() => {
    const timer = setTimeout(() => onRemove(toast.id), 4500);
    return () => clearTimeout(timer);
  }, [onRemove, toast.id]);

  return (
    <div
      role={toast.type === 'error' ? 'alert' : 'status'}
      className={cn(
        'gm-toast flex items-start gap-3 rounded-lg px-4 py-3',
        'border-l-4 w-full sm:w-auto sm:min-w-[270px] max-w-full sm:max-w-[380px]',
        borders[toast.type],
      )}
    >
      <span className="mt-0.5 shrink-0" aria-hidden="true">{icons[toast.type]}</span>
      <div className="flex-1 min-w-0">
        {toast.title && (
          <p className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">{toast.title}</p>
        )}
        <p className="text-[13px] text-slate-700 dark:text-slate-300 leading-snug">{toast.message}</p>
      </div>
      <button
        type="button"
        onClick={() => onRemove(toast.id)}
        aria-label="Cerrar aviso"
        className="w-7 h-7 rounded-md flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white shrink-0"
      >
        <X size={14} />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const toast = useCallback((type: ToastType, message: string, title?: string) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((prev) => [...prev.slice(-3), { id, type, message, title }]);
  }, []);

  const remove = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const ctx = useMemo<ToastCtx>(() => ({
    toast,
    success: (m, t) => toast('success', m, t),
    error:   (m, t) => toast('error',   m, t),
    warning: (m, t) => toast('warning', m, t),
    info:    (m, t) => toast('info',    m, t),
  }), [toast]);

  return (
    <ToastContext.Provider value={ctx}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-6 right-3 sm:right-6 left-3 sm:left-auto z-[10000] flex flex-col gap-2 items-stretch sm:items-end pointer-events-none"
      >
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto">
            <ToastItem toast={t} onRemove={remove} />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
