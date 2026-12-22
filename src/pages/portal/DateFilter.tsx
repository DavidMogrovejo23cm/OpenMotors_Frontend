import { useRef, useState } from 'react';
import { CalendarDays, X } from 'lucide-react';
import { localDay } from '../../lib/utils';

type Range = { from: string; to: string };

export function DateFilter({ value, onChange }: { value: Range; onChange: (range: Range) => void }) {
  const panel = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(value);
  const invalid = !!draft.to && draft.from > draft.to;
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
      <button type="button" className="flex md:hidden items-center gap-1 px-2 text-sm font-semibold border rounded-xl"
        aria-haspopup="dialog" onClick={() => { setDraft(value); panel.current?.showModal(); }}>
        <CalendarDays size={16} /> Fechas{(value.from || value.to) && ' •'}
      </button>
      <dialog ref={panel} aria-labelledby="dates-title" className="date-sheet om-surface text-inherit">
        <form className="grid gap-4" onSubmit={e => { e.preventDefault(); if (!invalid) apply(draft); }}>
          <div className="flex items-center justify-between">
            <h2 id="dates-title" className="font-bold text-lg">Fechas de servicio</h2>
            <button type="button" aria-label="Cerrar fechas" onClick={() => panel.current?.close()}><X /></button>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => preset('today')}>Hoy</button>
            <button type="button" onClick={() => preset('week')}>Últimos 7 días</button>
            <button type="button" onClick={() => preset('month')}>Este mes</button>
          </div>
          <label>Desde<input className="gm-input-d block w-full" type="date" max={draft.to}
            value={draft.from} onChange={e => setDraft({ ...draft, from: e.target.value })} /></label>
          <label>Hasta<input className="gm-input-d block w-full" type="date" min={draft.from}
            value={draft.to} onChange={e => setDraft({ ...draft, to: e.target.value })} /></label>
          {invalid && <p role="alert">Desde no puede ser posterior a Hasta.</p>}
          <div className="flex gap-3">
            <button type="button" onClick={() => apply({ from: '', to: '' })}>Limpiar</button>
            <button type="submit" className="flex-1 font-bold" disabled={invalid}>Aplicar</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
