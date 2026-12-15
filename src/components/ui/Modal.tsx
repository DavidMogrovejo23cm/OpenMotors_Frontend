/* ─────────────────────────────────────────────
   OpenMotors — Modal accesible e inmóvil
   Centrado, bloqueo estricto de scroll del fondo (wheel + touch + CSS),
   tecla Escape y soporte claro/oscuro.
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
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-md',
  lg: 'sm:max-w-lg',
  xl: 'sm:max-w-xl',
  '2xl': 'sm:max-w-2xl',
  '3xl': 'sm:max-w-3xl',
  '4xl': 'sm:max-w-4xl',
};

let activeModalLocks = 0;

function lockBackgroundScroll() {
  activeModalLocks += 1;
  if (activeModalLocks === 1) {
    document.documentElement.classList.add('modal-open');
    document.body.classList.add('modal-open');
  }
}

function unlockBackgroundScroll() {
  activeModalLocks = Math.max(0, activeModalLocks - 1);
  if (activeModalLocks === 0) {
    document.documentElement.classList.remove('modal-open');
    document.body.classList.remove('modal-open');
  }
}

function findScrollableAncestor(target: EventTarget | null, boundary: HTMLElement | null): HTMLElement | null {
  let node = target instanceof HTMLElement ? target : null;
  while (node && node !== boundary) {
    const style = window.getComputedStyle(node);
    const canScrollY = (style.overflowY === 'auto' || style.overflowY === 'scroll') && node.scrollHeight > node.clientHeight + 1;
    if (canScrollY) return node;
    node = node.parentElement;
  }
  if (boundary && boundary.scrollHeight > boundary.clientHeight + 1) {
    return boundary;
  }
  return null;
}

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
  const bodyRef     = useRef<HTMLDivElement>(null);
  const onCloseRef  = useRef(onClose);
  const touchStartY = useRef<number | null>(null);
  const titleId     = useId();

  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    lockBackgroundScroll();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };

    const onWheel = (e: WheelEvent) => {
      if (!panelRef.current?.contains(e.target as Node)) {
        e.preventDefault();
        return;
      }
      const scrollable = findScrollableAncestor(e.target, bodyRef.current);
      if (!scrollable) {
        e.preventDefault();
        return;
      }
      const atTop = scrollable.scrollTop <= 0 && e.deltaY < 0;
      const atBottom =
        scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 1 && e.deltaY > 0;
      if (atTop || atBottom) {
        e.preventDefault();
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      touchStartY.current = e.touches[0]?.clientY ?? null;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!panelRef.current?.contains(e.target as Node)) {
        e.preventDefault();
        return;
      }
      const scrollable = findScrollableAncestor(e.target, bodyRef.current);
      if (!scrollable) {
        e.preventDefault();
        return;
      }
      const currentY = e.touches[0]?.clientY ?? null;
      if (touchStartY.current !== null && currentY !== null) {
        const deltaY = touchStartY.current - currentY; // > 0 baja contenido, < 0 sube
        const atTop = scrollable.scrollTop <= 0 && deltaY < 0;
        const atBottom =
          scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 1 && deltaY > 0;
        if (atTop || atBottom) {
          e.preventDefault();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false });

    return () => {
      unlockBackgroundScroll();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
    };
  }, [open]);

  if (!open) return null;

  const dialog = (
    <div
      ref={backdropRef}
      className="fixed inset-0 flex items-end sm:items-center justify-center p-0 sm:p-4 z-[9999] bg-slate-950/55 dark:bg-black/75 overflow-hidden overscroll-none touch-none"
      onClick={(e) => e.target === backdropRef.current && onCloseRef.current()}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        className={cn(
          'relative w-full max-w-full rounded-t-2xl sm:rounded-xl flex flex-col max-h-[90dvh] sm:max-h-[90vh] overflow-hidden touch-auto',
          'bg-white dark:bg-[#161B24] border border-slate-200 dark:border-white/10 shadow-modal text-slate-900 dark:text-slate-100',
          sizes[size] ?? 'sm:max-w-md',
        )}
      >
        {title && (
          <div className="px-4 py-3.5 sm:px-5 sm:py-4 flex items-start justify-between gap-3 sm:gap-4 border-b border-slate-200 dark:border-white/10 flex-none">
            <div className="min-w-0">
              <h2
                id={titleId}
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug break-words"
              >
                {title}
              </h2>
              {description && (
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5 break-words">
                  {description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onCloseRef.current()}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors shrink-0"
              aria-label="Cerrar ventana"
            >
              <X size={18} />
            </button>
          </div>
        )}

        <div
          ref={bodyRef}
          className="flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y px-4 py-4 sm:px-5 sm:py-5 dark-scroll"
        >
          {children}
        </div>

        {footer && (
          <div className="px-4 pt-3 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] sm:px-5 sm:py-3.5 flex flex-wrap items-center justify-end gap-2 sm:gap-2.5 flex-none border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#12161E]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  return portal ? createPortal(dialog, document.body) : dialog;
}
