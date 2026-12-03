import { useEffect, useState } from 'react';
import { Sparkles, CheckCircle2, Plus, ChevronDown, ChevronUp } from 'lucide-react';
import { alertasApi } from '../../lib/api';
import {
  construirPredictivoSimple,
  type EstadoAlertApi,
  type ItemPredictivoSimple,
} from '../../lib/predictivoSimple';

export function MantenimientoPredictivoSimple({
  idVehiculo,
  onAgregarSugerencia,
}: {
  idVehiculo?: number | null;
  onAgregarSugerencia?: (texto: string) => void;
}) {
  const [items, setItems] = useState<ItemPredictivoSimple[]>([]);
  const [loading, setLoading] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    if (!idVehiculo || idVehiculo <= 0) {
      setItems([]);
      return;
    }
    let active = true;
    setLoading(true);
    alertasApi
      .estadoCarro(idVehiculo)
      .then((res) => {
        if (!active) return;
        const data = Array.isArray(res.data) ? (res.data as EstadoAlertApi[]) : [];
        setItems(construirPredictivoSimple(data));
      })
      .catch(() => {
        if (active) setItems([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [idVehiculo]);

  if (!idVehiculo || (loading && items.length === 0)) {
    return null;
  }

  if (items.length === 0) {
    return null;
  }

  const urgentes = items.filter((i) => i.estado !== 'OK');
  const visibles = showAll ? items : (urgentes.length > 0 ? urgentes : items.slice(0, 3));

  return (
    <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.025] p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles size={15} className="text-gm-red shrink-0" />
          <span className="text-xs font-bold uppercase tracking-wide opacity-80">
            Predictivo de mantenimiento
          </span>
        </div>
        {urgentes.length > 0 ? (
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 shrink-0">
            {urgentes.length} sugerido{urgentes.length === 1 ? '' : 's'}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shrink-0">
            <CheckCircle2 size={12} /> Al día
          </span>
        )}
      </div>

      <div className="space-y-2">
        {visibles.map((item) => {
          const barColor =
            item.estado === 'VENCIDO'
              ? 'bg-red-500'
              : item.estado === 'PROXIMO'
                ? 'bg-amber-500'
                : 'bg-emerald-500';
          const textColor =
            item.estado === 'VENCIDO'
              ? 'text-red-600 dark:text-red-400'
              : item.estado === 'PROXIMO'
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400';

          return (
            <div
              key={item.tipo}
              className="rounded-lg bg-white dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.06] px-3 py-2 flex items-center justify-between gap-2.5"
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold truncate">{item.titulo}</span>
                  <span className={`text-[11px] font-bold whitespace-nowrap ${textColor}`}>
                    {item.resumen}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${barColor}`}
                    style={{ width: `${Math.max(8, item.porcentaje)}%` }}
                  />
                </div>
              </div>

              {onAgregarSugerencia && item.estado !== 'OK' && (
                <button
                  type="button"
                  onClick={() => onAgregarSugerencia(item.textoDiagnostico)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border border-gm-red/30 bg-gm-red/10 text-gm-red hover:bg-gm-red/20 shrink-0"
                  title="Añadir al diagnóstico"
                >
                  <Plus size={13} /> Añadir
                </button>
              )}
            </div>
          );
        })}
      </div>

      {items.length > visibles.length || showAll ? (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="inline-flex items-center gap-1 text-xs font-semibold opacity-70 hover:opacity-100"
        >
          {showAll ? (
            <>
              <ChevronUp size={13} /> Mostrar menos
            </>
          ) : (
            <>
              <ChevronDown size={13} /> Ver todo ({items.length})
            </>
          )}
        </button>
      ) : null}
    </div>
  );
}
