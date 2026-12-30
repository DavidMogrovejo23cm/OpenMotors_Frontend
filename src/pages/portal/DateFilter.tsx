import { useRef, useState } from 'react';
import { CalendarDays, X } from 'lucide-react';
import { localDay } from '../../lib/utils';

type Range = { from: string; to: string };

export function DateFilter({ value, onChange }: { value: Range; onChange: (range: Range) => void }) {
  const panel = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(value);
  const invalid = !!draft.to && draft.from > draft.to;
  const hasActive = Boolean(value.from || value.to);
  function apply(next: Range) {
    onChange(next);
    panel.current?.close();
  }
  function preset(period: 'today' | 'week' | 'month') {
    const start = new Date();
    const to = localDay(start);
    if (period === 'week') start.setDate(start.getDate() - 6);
    if (period === 'month') start.setDate(1);
    apply({ from: localDay(start), to });
  }
  return (
    <>
      <button
        type="button"
        className="inline-flex md:hidden items-center gap-1.5 min-h-[44px] px-3 text-sm font-semibold rounded-xl shrink-0 border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1C2330] text-slate-800 dark:text-slate-100"
        aria-haspopup="dialog"
        onClick={() => { setDraft(value); panel.current?.showModal(); }}
      >
        <CalendarDays size={16} aria-hidden="true" />
        <span>Fechas</span>
        {hasActive && (
          <span className="w-2 h-2 rounded-full bg-[#C81E2B]" aria-label="Filtro de fechas activo" />
        )}
      </button>
      <dialog ref={panel} aria-labelledby="dates-title" className="date-sheet om-surface text-inherit">
        <form className="grid gap-4" onSubmit={e => { e.preventDefault(); if (!invalid) apply(draft); }}>
          <div className="flex items-center justify-between gap-2">
            <h2 id="dates-title" className="font-bold text-lg text-slate-900 dark:text-white">Fechas de servicio</h2>
            <button
              type="button"
              aria-label="Cerrar fechas"
              onClick={() => panel.current?.close()}
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <X size={18} />
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="filter-chip min-h-[44px] px-3" onClick={() => preset('today')}>Hoy</button>
            <button type="button" className="filter-chip min-h-[44px] px-3" onClick={() => preset('week')}>Últimos 7 días</button>
            <button type="button" className="filter-chip min-h-[44px] px-3" onClick={() => preset('month')}>Este mes</button>
          </div>
          <label className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            Desde
            <input
              className="gm-input-d block w-full mt-1"
              type="date"
              max={draft.to}
              value={draft.from}
              onChange={e => setDraft({ ...draft, from: e.target.value })}
            />
          </label>
          <label className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            Hasta
            <input
              className="gm-input-d block w-full mt-1"
              type="date"
              min={draft.from}
              value={draft.to}
              onChange={e => setDraft({ ...draft, to: e.target.value })}
            />
          </label>
          {invalid && <p role="alert" className="text-xs font-semibold text-red-600 dark:text-red-400">Desde no puede ser posterior a Hasta.</p>}
          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={() => apply({ from: '', to: '' })}
              className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1C2330] text-slate-800 dark:text-slate-100 font-semibold text-sm"
            >
              Limpiar
            </button>
            <button
              type="submit"
              className="flex-1 min-h-[44px] px-4 rounded-xl font-bold text-sm bg-[#C81E2B] text-white disabled:opacity-50"
              disabled={invalid}
            >
              Aplicar
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
