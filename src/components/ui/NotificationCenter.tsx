/* ─────────────────────────────────────────────
   OpenMotors — Centro de notificaciones
   Alertas operativas de aceite, stock y órdenes.
   ───────────────────────────────────────────── */

import { useRef, useEffect, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell, X, CheckCheck, ChevronRight,
  AlertTriangle, Package, Wrench, Hammer, Info, CheckCircle,
} from 'lucide-react';
import type { Notification, NotifType } from '../../hooks/useNotifications';
import { isNativeApp } from '../../lib/platform';

const TYPE_CONFIG: Record<NotifType, { icon: typeof Bell; pillClass: string }> = {
  oil_alert:     { icon: Wrench,        pillClass: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300' },
  low_stock:     { icon: Package,       pillClass: 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300' },
  damaged_tool:  { icon: Hammer,        pillClass: 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300' },
  pending_order: { icon: AlertTriangle, pillClass: 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300' },
  carro_ready:   { icon: CheckCircle,   pillClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' },
  info:          { icon: Info,          pillClass: 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300' },
};

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  const h = Math.floor(m / 60);
  const d = Math.floor(h / 24);
  if (d > 0) return `hace ${d} d`;
  if (h > 0) return `hace ${h} h`;
  if (m > 0) return `hace ${m} min`;
  return 'ahora';
}

function NotifRow({ n, onRead, onDismiss, onNavigate }: {
  n:          Notification;
  onRead:     (id: string) => void;
  onDismiss:  (id: string) => void;
  onNavigate: () => void;
}) {
  const cfg = TYPE_CONFIG[n.type];
  const Icon = cfg.icon;

  return (
    <div
      className={`flex items-start gap-3 px-4 py-3 border-b border-slate-100 dark:border-white/5 last:border-0 cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.03] ${
        !n.read ? 'bg-[#FDF2F2]/60 dark:bg-[#C81E2B]/10' : ''
      }`}
      onClick={() => onRead(n.id)}
    >
      <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${cfg.pillClass}`}>
        <Icon size={15} aria-hidden="true" />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          {!n.read && <span className="w-2 h-2 rounded-full bg-[#C81E2B] shrink-0" aria-label="No leída" />}
          <p className={`text-[13px] leading-snug ${n.read ? 'font-medium text-slate-600 dark:text-slate-400' : 'font-semibold text-slate-900 dark:text-white'}`}>
            {n.title}
          </p>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">{n.message}</p>
        <div className="flex items-center gap-3 mt-1.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-500">{timeAgo(n.createdAt)}</span>
          {n.link && (
            <Link
              to={n.link}
              className="text-xs font-semibold text-[#C81E2B] dark:text-red-400 hover:underline inline-flex items-center gap-0.5"
              onClick={e => { e.stopPropagation(); onRead(n.id); onNavigate(); }}
            >
              Revisar <ChevronRight size={12} />
            </Link>
          )}
        </div>
      </div>

      {n.type === 'carro_ready' ? (
        <button
          type="button"
          onClick={e => { e.stopPropagation(); onDismiss(n.id); }}
          className="shrink-0 min-h-[44px] sm:min-h-[36px] px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30"
        >
          Entendido
        </button>
      ) : (
        <button
          type="button"
          onClick={e => { e.stopPropagation(); onDismiss(n.id); }}
          aria-label="Descartar notificación"
          className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 shrink-0"
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}

export function NotificationPanel({
  open,
  onClose,
  containerRef,
  notifications,
  unread,
  loading,
  markRead,
  markAllRead,
  dismiss,
  refresh,
}: {
  open: boolean;
  onClose: () => void;
  containerRef?: RefObject<HTMLDivElement | null>;
  notifications: Notification[];
  unread: number;
  loading: boolean;
  markRead: (id: string) => void;
  markAllRead: () => void;
  dismiss: (id: string) => void;
  refresh: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) refresh();
  }, [open, refresh]);

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('[data-notif-bell]')) return;
      if (containerRef?.current?.contains(target as Node)) return;
      if (panelRef.current && !panelRef.current.contains(target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, containerRef]);

  if (!open) return null;

  const highPriority = notifications.filter(n => n.priority === 'high' && !n.read);
  const rest         = notifications.filter(n => !(n.priority === 'high' && !n.read));

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Panel de notificaciones"
      className={`notif-panel fixed left-3 right-3 ${
        isNativeApp
          ? 'top-[calc(3.75rem+env(safe-area-inset-top,28px))]'
          : 'top-[calc(3.75rem+env(safe-area-inset-top,0px))]'
      } sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[380px] max-w-[calc(100vw-1.5rem)] rounded-xl overflow-hidden z-[86] dark-scroll max-h-[75dvh] overflow-y-auto`}
    >
      <div className="notif-header flex items-center justify-between px-4 py-3 sticky top-0 border-b border-slate-200 dark:border-white/10 z-10">
        <div className="flex items-center gap-2">
          <Bell size={15} className="text-[#C81E2B]" />
          <span className="text-sm font-bold text-slate-900 dark:text-white">Notificaciones</span>
          {unread > 0 && (
            <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#C81E2B] text-white">
              {unread}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {unread > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-2 rounded-md text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10"
            >
              <CheckCheck size={13} /> Leídas
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar notificaciones"
            className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-md flex items-center justify-center text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/10"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {loading && notifications.length === 0 && (
        <div className="px-4 py-8 text-center text-xs text-slate-500">Cargando avisos…</div>
      )}

      {!loading && notifications.length === 0 && (
        <div className="px-4 py-10 text-center space-y-1">
          <CheckCheck size={24} className="mx-auto text-emerald-600 dark:text-emerald-400" />
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">Todo está al día</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">No hay alertas pendientes en este momento.</p>
        </div>
      )}

      {highPriority.length > 0 && (
        <>
          <div className="px-4 py-1.5 bg-red-50 dark:bg-red-500/10 border-b border-red-100 dark:border-red-500/20">
            <p className="text-[11px] font-bold text-red-800 dark:text-red-300 uppercase tracking-wide">
              Requieren atención
            </p>
          </div>
          {highPriority.map(n => (
            <NotifRow key={n.id} n={n} onRead={markRead} onDismiss={dismiss} onNavigate={onClose} />
          ))}
        </>
      )}

      {rest.length > 0 && (
        <>
          {highPriority.length > 0 && (
            <div className="px-4 py-1.5 bg-slate-50 dark:bg-white/[0.03] border-b border-slate-100 dark:border-white/5">
              <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                Otras alertas
              </p>
            </div>
          )}
          {rest.map(n => (
            <NotifRow key={n.id} n={n} onRead={markRead} onDismiss={dismiss} onNavigate={onClose} />
          ))}
        </>
      )}

      <div className="notif-footer px-4 py-2.5 flex justify-between items-center sticky bottom-0 border-t border-slate-200 dark:border-white/10">
        <span className="text-xs text-slate-500 dark:text-slate-400">{notifications.length} aviso{notifications.length === 1 ? '' : 's'}</span>
      </div>
    </div>
  );
}

export function NotificationBell({ onClick, unread }: { onClick: () => void; unread: number }) {
  return (
    <button
      type="button"
      data-notif-bell="true"
      onClick={onClick}
      className="relative flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/10 transition-colors"
      title="Notificaciones"
      aria-label={unread > 0 ? `Notificaciones (${unread} sin leer)` : 'Notificaciones'}
    >
      <Bell size={18} />
      {unread > 0 && (
        <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center text-[10px] font-bold text-white bg-[#C81E2B] leading-none">
          {unread > 9 ? '9+' : unread}
        </span>
      )}
    </button>
  );
}
