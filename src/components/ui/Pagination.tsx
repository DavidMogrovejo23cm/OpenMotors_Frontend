/* ─────────────────────────────────────────────
   OpenMotors — Barra de paginación compartida
   Consistente en escritorio y móvil, claro y oscuro.
   ───────────────────────────────────────────── */

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { clampPage, getTotalPages, getVisiblePages } from '../../lib/pagination';

export interface PaginationProps {
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextSize: number) => void;
  pageSizeOptions?: number[];
  itemLabel?: string;
  className?: string;
}

export default function Pagination({
  total,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 20, 50],
  itemLabel = 'registros',
  className = '',
}: PaginationProps) {
  if (total === 0) return null;

  const totalPages = getTotalPages(total, pageSize);
  const safePage = clampPage(page, total, pageSize);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, total);
  const visiblePages = getVisiblePages(safePage, totalPages);

  return (
    <nav
      aria-label={`Paginación de ${itemLabel}`}
      className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-white dark:bg-[#161B24] border border-slate-200/90 dark:border-white/10 text-xs ${className}`}
    >
      <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-400">
        <span className="tabular-nums">
          Mostrando <strong className="text-slate-900 dark:text-white">{start}–{end}</strong> de{' '}
          <strong className="text-slate-900 dark:text-white">{total}</strong> {itemLabel}
        </span>

        {onPageSizeChange && pageSizeOptions.length > 1 && (
          <label className="inline-flex items-center gap-1.5">
            <span>Por página</span>
            <select
              aria-label={`Cantidad de ${itemLabel} por página`}
              value={pageSize}
              onChange={(e) => {
                onPageSizeChange(Number(e.target.value));
                onPageChange(1);
              }}
              className="min-h-[44px] sm:min-h-[32px] sm:h-8 px-2 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/[0.04] text-slate-800 dark:text-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#C81E2B]/30"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onPageChange(safePage - 1)}
          disabled={safePage <= 1}
          aria-label="Página anterior"
          className="inline-flex items-center justify-center gap-1 min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] sm:h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] text-slate-700 dark:text-slate-200 font-semibold hover:bg-slate-50 dark:hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <ChevronLeft size={14} aria-hidden="true" />
          <span className="hidden sm:inline">Anterior</span>
        </button>

        <div className="hidden sm:flex items-center gap-1">
          {visiblePages.map((p, idx) =>
            p === 'ellipsis' ? (
              <span key={`e-${idx}`} className="px-1.5 text-slate-400 select-none">
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => onPageChange(p)}
                aria-current={p === safePage ? 'page' : undefined}
                className={`min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] sm:h-8 px-2 rounded-lg font-semibold tabular-nums transition-colors ${
                  p === safePage
                    ? 'bg-[#C81E2B] text-white border border-[#C81E2B]'
                    : 'border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10'
                }`}
              >
                {p}
              </button>
            ),
          )}
        </div>

        <span className="sm:hidden px-2 font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
          {safePage} / {totalPages}
        </span>

        <button
          type="button"
          onClick={() => onPageChange(safePage + 1)}
          disabled={safePage >= totalPages}
          aria-label="Página siguiente"
          className="inline-flex items-center justify-center gap-1 min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] sm:h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] text-slate-700 dark:text-slate-200 font-semibold hover:bg-slate-50 dark:hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <span className="hidden sm:inline">Siguiente</span>
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
