/* ─────────────────────────────────────────────
   OpenMotors — Alertas de Cambio de Aceite
   Monitoreo unificado del aceite de motor por vehículo
   con el intervalo y aceite definidos por el mecánico.
   ───────────────────────────────────────────── */

import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Droplet,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Search,
  RefreshCw,
  X,
  Wrench,
  ChevronRight,
} from 'lucide-react';
import { alertasApi, type AlertaAceiteVehiculoAPI } from '../../lib/api';
import { usePolling } from '../../hooks/usePolling';
import { useAuth } from '../../contexts/AuthContext';
import { fmtDate } from '../../lib/utils';
import { hasMinSearch, matchesSearch } from '../../lib/search';
import SearchMinHint from '../../components/ui/SearchMinHint';
import { paginateItems } from '../../lib/pagination';
import Pagination from '../../components/ui/Pagination';
import { PageHeader, StateBlock } from '../../components/ui/WorkshopUI';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import { ModalRegistroAceite } from '../../components/mantenimiento/EstadoMantenimiento';

type FiltroEstado = 'all' | 'VENCIDO' | 'PROXIMO' | 'OK' | 'SIN_REGISTRO';

const ESTADO_CFG: Record<
  AlertaAceiteVehiculoAPI['estado'],
  { label: string; color: string; bg: string; border: string }
> = {
  VENCIDO: { label: 'Vencido', color: '#C81E2B', bg: 'rgba(200,30,43,0.10)', border: 'rgba(200,30,43,0.28)' },
  PROXIMO: { label: 'Próximo', color: '#D97706', bg: 'rgba(217,119,6,0.10)', border: 'rgba(217,119,6,0.28)' },
  OK: { label: 'Al día', color: '#15803D', bg: 'rgba(21,128,61,0.10)', border: 'rgba(21,128,61,0.25)' },
  SIN_REGISTRO: { label: 'Sin registro', color: '#64748B', bg: 'rgba(100,116,139,0.10)', border: 'rgba(100,116,139,0.24)' },
};

export default function AlertasPage() {
  const { user, isAdmin, isMecanico } = useAuth();
  const canManage = isAdmin || isMecanico;

  const [alertas, setAlertas] = useState<AlertaAceiteVehiculoAPI[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FiltroEstado>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [modalTarget, setModalTarget] = useState<AlertaAceiteVehiculoAPI | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!user) return;
    if (!silent) {
      setLoading(true);
      setLoadError(false);
    }
    try {
      const { data } = await alertasApi.aceite();
      setAlertas(Array.isArray(data) ? data : []);
      setLastUpdated(new Date());
      setLoadError(false);
    } catch {
      if (!silent) {
        setAlertas([]);
        setLoadError(true);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load(false);
  }, [load]);

  usePolling(() => void load(true), { intervalMs: 30_000 });

  useEffect(() => {
    setPage(1);
  }, [search, filter]);

  const counts = {
    VENCIDO: alertas.filter((a) => a.estado === 'VENCIDO').length,
    PROXIMO: alertas.filter((a) => a.estado === 'PROXIMO').length,
    OK: alertas.filter((a) => a.estado === 'OK').length,
    SIN_REGISTRO: alertas.filter((a) => a.estado === 'SIN_REGISTRO').length,
  };

  const visible = alertas
    .filter((a) => filter === 'all' || a.estado === filter)
    .filter((a) =>
      matchesSearch(search, [
        a.placa,
        a.marca,
        a.modelo,
        a.propietario,
        a.aceiteUtilizado,
      ]),
    );

  const pag = paginateItems(visible, page, pageSize);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="skeleton-d h-12 w-64 rounded-xl" />
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="skeleton-d h-24 rounded-2xl" />
        ))}
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="space-y-6 pb-8">
        <PageHeader
          section="Mantenimiento · Aceite de motor"
          title="Alertas de cambio de aceite"
          description="Seguimiento del cambio de aceite según el kilometraje, tipo de aceite e intervalo configurado por el mecánico."
        />
        <StateBlock
          kind="error"
          title="No se pudieron cargar las alertas de aceite"
          description="Verifica tu conexión e inténtalo nuevamente."
          actionLabel="Reintentar"
          onAction={() => void load(false)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        section="Mantenimiento · Aceite de motor"
        title="Alertas de cambio de aceite"
        description="Seguimiento del cambio de aceite según el kilometraje, tipo de aceite e intervalo configurado por el mecánico."
        meta={<Badge variant="default">{alertas.length} vehículos</Badge>}
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void load(false)}
            icon={<RefreshCw size={14} />}
          >
            {lastUpdated
              ? `Actualizado ${lastUpdated.toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' })}`
              : 'Actualizar'}
          </Button>
        }
      />

      {/* Resumen por estado */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {(
          [
            ['VENCIDO', 'Vencidos', counts.VENCIDO, '#C81E2B'],
            ['PROXIMO', 'Próximos', counts.PROXIMO, '#D97706'],
            ['OK', 'Al día', counts.OK, '#15803D'],
            ['SIN_REGISTRO', 'Sin registro', counts.SIN_REGISTRO, '#64748B'],
          ] as const
        ).map(([key, lbl, cnt, col]) => {
          const active = filter === key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(active ? 'all' : key)}
              className={`om-surface p-4 text-left transition-colors ${
                active ? 'ring-2 ring-[#C81E2B]/50' : 'hover:border-slate-300 dark:hover:border-white/20'
              }`}
            >
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{lbl}</p>
              <p className="text-2xl font-black mt-1 tabular-nums" style={{ color: col }}>
                {cnt}
              </p>
            </button>
          );
        })}
      </div>

      {/* Búsqueda y filtros */}
      <div className="flex items-start gap-3 flex-wrap">
        <div className="w-full sm:w-80">
          <div className="search-d w-full">
            <Search size={14} />
            <input
              className="gm-input-d w-full !pr-11"
              placeholder="Buscar placa, vehículo, cliente o aceite…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Limpiar búsqueda"
                className="!right-0 min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <SearchMinHint query={search} />
        </div>
        <div className="flex items-center gap-1.5 flex-wrap sm:min-h-[40px]">
          {(
            [
              ['all', 'Todos'],
              ['VENCIDO', 'Vencidos'],
              ['PROXIMO', 'Próximos'],
              ['OK', 'Al día'],
              ['SIN_REGISTRO', 'Sin registro'],
            ] as const
          ).map(([val, lbl]) => (
            <button
              key={val}
              type="button"
              onClick={() => setFilter(val)}
              className={`filter-chip ${filter === val ? 'active' : ''}`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* Lista paginada */}
      <div className="space-y-3">
        {pag.items.length === 0 ? (
          <div className="om-surface py-14 text-center space-y-3">
            <CheckCircle2 size={30} className="mx-auto text-emerald-500/50" />
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">
              {hasMinSearch(search)
                ? 'Sin coincidencias para tu búsqueda'
                : filter !== 'all'
                  ? 'No hay vehículos en esta categoría'
                  : 'No hay vehículos registrados'}
            </p>
            {(search.trim() !== '' || filter !== 'all') && (
              <div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearch('');
                    setFilter('all');
                    setPage(1);
                  }}
                >
                  Limpiar filtros
                </Button>
              </div>
            )}
          </div>
        ) : (
          pag.items.map((a) => {
            const cfg = ESTADO_CFG[a.estado];
            const pct = Math.max(0, Math.min(100, a.porcentajeDesgaste));

            return (
              <div
                key={a.id_vehiculo}
                className="om-surface p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center gap-4"
                style={{ borderColor: a.estado === 'VENCIDO' || a.estado === 'PROXIMO' ? cfg.border : undefined }}
              >
                {/* Vehículo y cliente */}
                <div className="flex items-center gap-3.5 flex-1 min-w-0">
                  <div
                    className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
                    style={{ background: cfg.bg, border: `1px solid ${cfg.border}` }}
                  >
                    {a.estado === 'VENCIDO' ? (
                      <AlertTriangle size={19} style={{ color: cfg.color }} />
                    ) : a.estado === 'PROXIMO' ? (
                      <Clock size={19} style={{ color: cfg.color }} />
                    ) : (
                      <Droplet size={19} style={{ color: cfg.color }} />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span className="plate-tag">{a.placa}</span>
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-bold"
                        style={{ background: cfg.bg, color: cfg.color, border: `1px solid ${cfg.border}` }}
                      >
                        {cfg.label}
                      </span>
                      {a.aceiteUtilizado && (
                        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate max-w-[220px]">
                          · {a.aceiteUtilizado}
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {a.marca} {a.modelo} {a.anio}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {a.propietario}
                      {a.fechaUltimoCambio ? ` · Último cambio: ${fmtDate(a.fechaUltimoCambio)}` : ''}
                    </p>
                  </div>
                </div>

                {/* Progreso de aceite */}
                <div className="flex-1 min-w-0 lg:max-w-[300px]">
                  {a.registrado ? (
                    <>
                      <div className="flex justify-between text-xs mb-1.5 gap-2">
                        <span className="text-slate-600 dark:text-slate-300 truncate tabular-nums">
                          {a.estado === 'VENCIDO'
                            ? a.kmExcedido > 0
                              ? `Excedido por ${a.kmExcedido.toLocaleString('es-EC')} km`
                              : 'Kilometraje cumplido'
                            : `Faltan ${a.kmRestante.toLocaleString('es-EC')} km`}
                        </span>
                        <span className="font-bold shrink-0 tabular-nums" style={{ color: cfg.color }}>
                          {pct}%
                        </span>
                      </div>
                      <div className="prog-bar">
                        <div
                          className="prog-bar-fill"
                          style={{ width: `${pct}%`, backgroundColor: cfg.color }}
                        />
                      </div>
                      <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
                        <span>Último: {(a.ultimoCambioKm ?? 0).toLocaleString('es-EC')} km</span>
                        <span>Próximo: {a.proximoCambioKm.toLocaleString('es-EC')} km (c/{a.intervaloKm.toLocaleString('es-EC')})</span>
                      </div>
                    </>
                  ) : (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Sin cambio de aceite registrado. Regístralo para activar el seguimiento cada {a.intervaloKm.toLocaleString('es-EC')} km.
                    </p>
                  )}
                </div>

                {/* Odómetro y acciones */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between lg:justify-end gap-3 shrink-0">
                  <div className="text-left lg:text-right">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Odómetro</p>
                    <p className="text-base font-black text-slate-900 dark:text-white tabular-nums">
                      {a.kilometraje.toLocaleString('es-EC')} km
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {canManage && (
                      <Button
                        size="sm"
                        variant={a.estado === 'VENCIDO' || a.estado === 'PROXIMO' ? 'primary' : 'secondary'}
                        icon={<Wrench size={13} />}
                        onClick={() => setModalTarget(a)}
                      >
                        Registrar cambio
                      </Button>
                    )}
                    <Link
                      to={canManage ? `/carros/${a.id_vehiculo}` : '/mi-carro'}
                      className="inline-flex items-center justify-center gap-1 min-h-[44px] min-w-[44px] px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                    >
                      Ver <ChevronRight size={13} />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <Pagination
        total={visible.length}
        page={pag.page}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        pageSizeOptions={[10, 20, 50]}
        itemLabel="vehículos"
      />

      {canManage && modalTarget && (
        <ModalRegistroAceite
          open={Boolean(modalTarget)}
          onClose={() => setModalTarget(null)}
          idVehiculo={modalTarget.id_vehiculo}
          placa={modalTarget.placa}
          kmActual={modalTarget.kilometraje}
          intervaloInicial={modalTarget.intervaloKm}
          aceiteInicial={modalTarget.aceiteUtilizado}
          observacionesInicial={modalTarget.observaciones}
          onSaved={() => void load(true)}
        />
      )}
    </div>
  );
}
