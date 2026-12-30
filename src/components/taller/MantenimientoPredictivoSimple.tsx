import { useEffect, useState, useCallback, useMemo } from 'react';
import { Droplet, CheckCircle2, Plus, Wrench, AlertTriangle, Clock } from 'lucide-react';
import { alertasApi } from '../../lib/api';
import {
  construirPredictivoSimple,
  recalcularPredictivoConKm,
  type EstadoAlertApi,
  type ItemPredictivoSimple,
} from '../../lib/predictivoSimple';
import { ModalRegistroAceite } from '../mantenimiento/EstadoMantenimiento';

export function MantenimientoPredictivoSimple({
  idVehiculo,
  placa,
  kmActual,
  idRegistro,
  canEditAceite = false,
  onAgregarSugerencia,
  cambioSolicitado = false,
  cambioRegistrado = false,
  onAceiteSaved,
}: {
  cambioSolicitado?: boolean;
  cambioRegistrado?: boolean;
  onAceiteSaved?: () => void;
  idVehiculo?: number | null;
  placa?: string;
  kmActual?: number;
  idRegistro?: number;
  canEditAceite?: boolean;
  onAgregarSugerencia?: (texto: string) => void;
}) {
  const [item, setItem] = useState<ItemPredictivoSimple | null>(null);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  const cargar = useCallback(() => {
    if (!idVehiculo || idVehiculo <= 0) {
      setItem(null);
      return;
    }
    setLoading(true);
    alertasApi
      .estadoCarro(idVehiculo)
      .then((res) => {
        const data = Array.isArray(res.data) ? (res.data as EstadoAlertApi[]) : [];
        const parsed = construirPredictivoSimple(data);
        setItem(parsed[0] ?? null);
      })
      .catch(() => {
        setItem(null);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [idVehiculo]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const itemVivo = useMemo(
    () => (item ? recalcularPredictivoConKm(item, kmActual) : null),
    [item, kmActual],
  );

  if (!idVehiculo || (loading && !itemVivo) || !itemVivo) {
    return null;
  }

  const barColor =
    itemVivo.estado === 'VENCIDO'
      ? 'bg-red-500'
      : itemVivo.estado === 'PROXIMO'
        ? 'bg-amber-500'
        : itemVivo.estado === 'OK'
          ? 'bg-emerald-500'
          : 'bg-slate-400';

  const badgeCls =
    itemVivo.estado === 'VENCIDO'
      ? 'bg-red-500/12 text-red-700 dark:text-red-300'
      : itemVivo.estado === 'PROXIMO'
        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
        : itemVivo.estado === 'OK'
          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
          : 'bg-slate-500/15 text-slate-600 dark:text-slate-300';

  return (
    <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.025] p-3.5 space-y-2.5">
      {(cambioSolicitado || cambioRegistrado) && <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900 dark:bg-sky-500/10 dark:text-sky-200 dark:border-sky-500/30">
        <strong>{cambioRegistrado ? 'Cambio de aceite registrado en esta orden' : 'Cambio de aceite solicitado en esta orden'}</strong>
        <p className="text-xs mt-1">{cambioRegistrado
          ? 'La predicción ya usa el kilometraje, el aceite y el intervalo registrados.'
          : canEditAceite
            ? 'Al realizarlo, registra el aceite utilizado y el intervalo para calcular el próximo cambio. Seleccionar el servicio conserva la predicción del cambio anterior hasta que se realice.'
            : 'Este servicio fue incluido en tu orden. Cuando el taller lo complete verás aquí la fecha y el próximo cambio recomendado.'}</p>
      </div>}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <Droplet size={15} className="text-[#C81E2B] shrink-0" />
          <span className="text-xs font-bold uppercase tracking-wide opacity-80">
            Control de aceite de motor
          </span>
        </div>
        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${badgeCls}`}>
          {itemVivo.estado === 'VENCIDO' ? (
            <AlertTriangle size={12} />
          ) : itemVivo.estado === 'PROXIMO' ? (
            <Clock size={12} />
          ) : itemVivo.estado === 'OK' ? (
            <CheckCircle2 size={12} />
          ) : (
            <Droplet size={12} />
          )}
          {itemVivo.resumen}
        </span>
      </div>

      <div className="rounded-lg bg-white dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.06] px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 flex-wrap">
            <span>
              {itemVivo.registrado ? (
                <>
                  {itemVivo.aceiteUtilizado ? <strong>{itemVivo.aceiteUtilizado}</strong> : 'Aceite de motor'}
                  {' · '}cada <strong>{itemVivo.intervaloKm.toLocaleString('es-EC')} km</strong>
                  {itemVivo.proximoCambioKm > 0 && ` · próximo a los ${itemVivo.proximoCambioKm.toLocaleString('es-EC')} km`}
                </>
              ) : (
                'Aún no se ha registrado un cambio de aceite para este vehículo.'
              )}
            </span>
            {itemVivo.registrado && (
              <span className="font-bold tabular-nums">{itemVivo.porcentaje}%</span>
            )}
          </div>
          {itemVivo.registrado && (
            <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${barColor}`}
                style={{ width: `${itemVivo.porcentaje}%` }}
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto shrink-0 flex-wrap">
          {onAgregarSugerencia && (itemVivo.estado === 'VENCIDO' || itemVivo.estado === 'PROXIMO') && (
            <button
              type="button"
              onClick={() => onAgregarSugerencia(itemVivo.textoDiagnostico)}
              className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[36px] w-full sm:w-auto px-3 py-1.5 rounded-lg text-xs font-bold border border-[#C81E2B]/30 bg-[#C81E2B]/10 text-[#C81E2B] dark:text-red-300 hover:bg-[#C81E2B]/20"
              title="Añadir al diagnóstico"
            >
              <Plus size={13} /> Añadir al diagnóstico
            </button>
          )}
          {canEditAceite && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] w-full sm:w-auto px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-300 dark:border-white/15 bg-white dark:bg-white/[0.05] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <Wrench size={12} /> Registrar cambio de aceite
            </button>
          )}
        </div>
      </div>

      {canEditAceite && (
        <ModalRegistroAceite
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          idVehiculo={idVehiculo}
          placa={placa}
          kmActual={kmActual ?? 0}
          intervaloInicial={itemVivo.intervaloKm}
          aceiteInicial={itemVivo.aceiteUtilizado}
          idRegistro={idRegistro}
          onSaved={() => { cargar(); onAceiteSaved?.(); }}
        />
      )}
    </div>
  );
}
