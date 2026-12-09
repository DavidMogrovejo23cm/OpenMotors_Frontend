/* ─────────────────────────────────────────────
   OpenMotors — Modal accesible
   Centrado, con bloqueo de scroll, tecla Escape y soporte claro/oscuro.
   ───────────────────────────────────────────── */

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { cn } from '../../lib/utils';

interface ModalProps {
  open:         boolean;
  onClose:      () => void;
  title?:       string;
  description?: string;
  children:     ReactNode;
  size?:        'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl';
  footer?:      ReactNode;
  portal?:      boolean;
}

const sizes: Record<string, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
  '2xl': 'max-w-2xl',
  '3xl': 'max-w-3xl',
  '4xl': 'max-w-4xl',
};

export default function Modal({
  open,
  onClose,
  title,
  description,
  children,
  size = 'md',
  footer,
  portal = true,
}: ModalProps) {
  const backdropRef = useRef<HTMLDivElement>(null);
  const panelRef    = useRef<HTMLDivElement>(null);
  const titleId     = useId();

  useEffect(() => {
    if (!open) return;

    const prevBodyOverflow = document.body.style.overflow;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    document.body.classList.add('modal-open');

    const mainEl = document.querySelector('main');
    const prevMainOverflow = mainEl ? mainEl.style.overflow : '';
    if (mainEl) mainEl.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    const handleTouchMove = (e: TouchEvent) => {
      if (backdropRef.current && !panelRef.current?.contains(e.target as Node)) {
        e.preventDefault();
      }
    };
    window.addEventListener('touchmove', handleTouchMove, { passive: false });

    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
      document.body.classList.remove('modal-open');
      if (mainEl) mainEl.style.overflow = prevMainOverflow;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('touchmove', handleTouchMove);
    };
  }, [open, onClose]);

  if (!open) return null;

  const dialog = (
    <div
      ref={backdropRef}
      className="fixed inset-0 flex items-end sm:items-center justify-center p-0 sm:p-4 z-[9999] bg-slate-950/50 dark:bg-black/70"
      onClick={(e) => e.target === backdropRef.current && onClose()}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        className={cn(
          'relative w-full rounded-t-2xl sm:rounded-xl flex flex-col max-h-[92vh] overflow-hidden',
          'bg-white dark:bg-[#161B24] border border-slate-200 dark:border-white/10 shadow-modal text-slate-900 dark:text-slate-100',
          sizes[size] ?? 'max-w-md',
        )}
      >
        {title && (
          <div className="px-5 py-4 flex items-start justify-between gap-4 border-b border-slate-200 dark:border-white/10 flex-none">
            <div className="min-w-0">
              <h2
                id={titleId}
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug"
              >
                {title}
              </h2>
              {description && (
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                  {description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors shrink-0"
              aria-label="Cerrar ventana"
            >
              <X size={18} />
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-5 dark-scroll">{children}</div>

        {footer && (
          <div className="px-5 py-3.5 flex flex-wrap items-center justify-end gap-2.5 flex-none border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#12161E]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  return portal ? createPortal(dialog, document.body) : dialog;
}
