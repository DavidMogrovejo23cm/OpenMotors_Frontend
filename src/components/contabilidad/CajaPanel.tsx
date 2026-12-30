import { useCallback, useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Lock, Unlock, Wallet, RefreshCw } from 'lucide-react';
import {
  cajaApi,
  type CierreCajaAPI,
  type MovimientoCajaAPI,
  type ResumenCajaResp,
} from '../../lib/api';
import { fmtDate, fmtMoney, getErrorMsg } from '../../lib/utils';
import { useToast } from '../ui/Toast';
import Button from '../ui/Button';
import Modal from '../ui/Modal';

export default function CajaPanel() {
  const toast = useToast();
  const [resumen, setResumen] = useState<ResumenCajaResp | null>(null);
  const [movimientos, setMovimientos] = useState<MovimientoCajaAPI[]>([]);
  const [cierres, setCierres] = useState<CierreCajaAPI[]>([]);
  const [loading, setLoading] = useState(true);

  const [tipoFiltro, setTipoFiltro] = useState('');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [cajaTab, setCajaTab] = useState<'movimientos' | 'cierres'>('movimientos');

  const [openModal, setOpenModal] = useState<'apertura' | 'movimiento' | 'cierre' | null>(null);
  const [saving, setSaving] = useState(false);

  const [montoInicial, setMontoInicial] = useState('0');
  const [obsApertura, setObsApertura] = useState('');

  const [movTipo, setMovTipo] = useState<'INGRESO' | 'RETIRO'>('INGRESO');
  const [movMonto, setMovMonto] = useState('');
  const [movMotivo, setMovMotivo] = useState('');
  const [movRef, setMovRef] = useState('');

  const [montoFisico, setMontoFisico] = useState('');
  const [obsCierre, setObsCierre] = useState('');

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const [resR, movR, cieR] = await Promise.all([
        cajaApi.resumen(),
        cajaApi.movimientos({
          fecha_inicio: fechaInicio || undefined,
          fecha_fin: fechaFin || undefined,
          tipo: tipoFiltro || undefined,
        }),
        cajaApi.cierres(),
      ]);
      setResumen(resR.data);
      setMovimientos(movR.data);
      setCierres(cieR.data);
    } catch (err) {
      toast.error(getErrorMsg(err) || 'Error al cargar caja');
    } finally {
      setLoading(false);
    }
  }, [fechaInicio, fechaFin, tipoFiltro, toast]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const resetApertura = () => {
    setMontoInicial('0');
    setObsApertura('');
  };

  const resetMovimiento = () => {
    setMovMonto('');
    setMovMotivo('');
    setMovRef('');
  };

  const resetCierre = (saldoInicial = '') => {
    setMontoFisico(saldoInicial);
    setObsCierre('');
  };

  const cerrarModal = () => {
    if (saving) return;
    setOpenModal(null);
    resetApertura();
    resetMovimiento();
    resetCierre('');
  };

  const abrirModalApertura = () => {
    resetApertura();
    setOpenModal('apertura');
  };

  const abrirModalMovimiento = (tipo: 'INGRESO' | 'RETIRO') => {
    resetMovimiento();
    setMovTipo(tipo);
    setOpenModal('movimiento');
  };

  const abrirModalCierre = () => {
    resetCierre(resumen ? String(resumen.saldo_actual) : '');
    setOpenModal('cierre');
  };

  const limpiarFiltros = () => {
    setFechaInicio('');
    setFechaFin('');
    setTipoFiltro('');
  };

  const handleAbrir = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await cajaApi.abrir(Number(montoInicial || 0), obsApertura || undefined);
      toast.success('Caja abierta correctamente');
      setOpenModal(null);
      resetApertura();
      void cargar();
    } catch (err) {
      toast.error(getErrorMsg(err) || 'No se pudo abrir caja');
    } finally {
      setSaving(false);
    }
  };

  const handleMovimiento = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const montoNum = Number(movMonto);
    if (!Number.isFinite(montoNum) || montoNum <= 0) {
      toast.error('Ingresa un monto mayor a cero');
      return;
    }
    if (movMotivo.trim().length < 3) {
      toast.error('El motivo es obligatorio (mínimo 3 caracteres)');
      return;
    }
    setSaving(true);
    try {
      await cajaApi.registrarMovimiento({
        tipo: movTipo,
        monto: montoNum,
        motivo: movMotivo.trim(),
        referencia: movRef.trim() || undefined,
      });
      toast.success(movTipo === 'INGRESO' ? 'Ingreso a caja registrado' : 'Retiro de caja registrado');
      setOpenModal(null);
      resetMovimiento();
      void cargar();
    } catch (err) {
      toast.error(getErrorMsg(err) || 'No se pudo registrar el movimiento');
    } finally {
      setSaving(false);
    }
  };

  const handleCerrar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const { data } = await cajaApi.cerrar(Number(montoFisico || 0), obsCierre || undefined);
      toast.success(`Arqueo registrado (Diferencia: ${fmtMoney(data.diferencia ?? 0)})`);
      setOpenModal(null);
      resetCierre('');
      void cargar();
    } catch (err) {
      toast.error(getErrorMsg(err) || 'Error al cerrar caja');
    } finally {
      setSaving(false);
    }
  };

  const activeFilterCount = [fechaInicio, fechaFin, tipoFiltro].filter(Boolean).length;
  const hasActiveFilters = activeFilterCount > 0;

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* KPIs de Caja */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="gm-card-d rounded-2xl p-4 sm:p-5 min-w-0 col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs uppercase font-bold text-[var(--om-muted)] flex items-center gap-1.5">
              <Wallet size={16} className="text-emerald-700 dark:text-emerald-400 shrink-0" />
              Saldo en caja
            </span>
            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
              resumen?.caja_abierta
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                : 'bg-slate-200/80 dark:bg-white/10 text-[var(--om-muted)]'
            }`}>
              {resumen?.caja_abierta ? 'Abierta' : 'Cerrada'}
            </span>
          </div>
          <p className="text-xl sm:text-2xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums min-w-0 break-words">
            {fmtMoney(resumen?.saldo_actual ?? 0)}
          </p>
        </div>

        <div className="gm-card-d rounded-2xl p-4 sm:p-5 min-w-0 col-span-1">
          <div className="flex items-center justify-between gap-1.5 mb-2">
            <span className="text-xs uppercase font-bold text-[var(--om-muted)]">Ingresos hoy</span>
            <ArrowUpRight size={16} className="text-blue-700 dark:text-blue-400 shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-blue-700 dark:text-blue-400 tabular-nums min-w-0 break-words">
            {fmtMoney(resumen?.ingresos_hoy ?? 0)}
          </p>
        </div>

        <div className="gm-card-d rounded-2xl p-4 sm:p-5 min-w-0 col-span-1">
          <div className="flex items-center justify-between gap-1.5 mb-2">
            <span className="text-xs uppercase font-bold text-[var(--om-muted)]">Retiros hoy</span>
            <ArrowDownRight size={16} className="text-red-700 dark:text-rose-400 shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-red-700 dark:text-rose-400 tabular-nums min-w-0 break-words">
            {fmtMoney(resumen?.retiros_hoy ?? 0)}
          </p>
        </div>

        <div className="gm-card-d rounded-2xl p-4 sm:p-5 flex flex-col justify-center gap-2 min-w-0 col-span-2 sm:col-span-1">
          {!resumen?.caja_abierta ? (
            <>
              <Button className="w-full min-h-[44px]" onClick={abrirModalApertura} icon={<Unlock size={14} />}>
                Abrir caja
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full min-h-[44px]"
                  onClick={() => abrirModalMovimiento('INGRESO')}
                >
                  + Ingreso
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full min-h-[44px]"
                  onClick={() => abrirModalMovimiento('RETIRO')}
                >
                  - Retiro
                </Button>
              </div>
            </>
          ) : (
            <>
              <Button
                variant="secondary"
                className="w-full min-h-[44px]"
                onClick={abrirModalCierre}
                icon={<Lock size={14} />}
              >
                Cerrar / Arqueo
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full min-h-[44px]"
                  onClick={() => abrirModalMovimiento('INGRESO')}
                >
                  + Ingreso
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  className="w-full min-h-[44px]"
                  onClick={() => abrirModalMovimiento('RETIRO')}
                >
                  - Retiro
                </Button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Filtros de movimientos de caja (móvil colapsado + desktop completo) */}
      <div className="flex items-start gap-2 md:hidden">
        <details className="gm-card-d rounded-2xl overflow-hidden md:hidden flex-1 min-w-0">
          <summary className="min-h-[44px] px-4 py-2.5 flex items-center justify-between gap-2 cursor-pointer text-xs font-bold text-[var(--om-ink)] select-none list-none">
            <span>Filtros de caja</span>
            {hasActiveFilters ? (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gm-red/15 text-[#B91C1C] dark:text-rose-300">
                {activeFilterCount} activo{activeFilterCount > 1 ? 's' : ''}
              </span>
            ) : (
              <span className="text-[11px] font-medium text-[var(--om-muted)]">Todos</span>
            )}
          </summary>
          <div className="p-3.5 pt-2.5 border-t border-[var(--om-border)] grid grid-cols-1 gap-3">
            <label className="text-xs font-semibold block">
              <span className="block mb-1 text-[var(--om-muted)]">Desde</span>
              <input type="date" className="gm-input-d w-full min-h-[44px]" value={fechaInicio} onChange={e => setFechaInicio(e.target.value)} />
            </label>
            <label className="text-xs font-semibold block">
              <span className="block mb-1 text-[var(--om-muted)]">Hasta</span>
              <input type="date" className="gm-input-d w-full min-h-[44px]" value={fechaFin} onChange={e => setFechaFin(e.target.value)} />
            </label>
            <label className="text-xs font-semibold block">
              <span className="block mb-1 text-[var(--om-muted)]">Tipo</span>
              <select className="gm-select-d w-full min-h-[44px]" value={tipoFiltro} onChange={e => setTipoFiltro(e.target.value)}>
                <option value="">Todos</option>
                <option value="APERTURA">Apertura</option>
                <option value="INGRESO">Ingreso</option>
                <option value="RETIRO">Retiro</option>
                <option value="CIERRE">Cierre / Arqueo</option>
              </select>
            </label>
            {hasActiveFilters && (
              <Button type="button" variant="secondary" size="sm" className="w-full min-h-[44px]" onClick={limpiarFiltros}>
                Limpiar
              </Button>
            )}
          </div>
        </details>
        <Button
          variant="secondary"
          size="sm"
          className="min-h-[44px] shrink-0"
          onClick={() => void cargar()}
          icon={<RefreshCw size={13} />}
          aria-label="Actualizar movimientos de caja"
        >
          Actualizar
        </Button>
      </div>

      <div className="gm-card-d rounded-2xl p-4 hidden md:flex flex-wrap gap-3 items-end">
        <label className="text-xs font-semibold w-full sm:w-auto">
          <span className="block mb-1 text-[var(--om-muted)]">Desde</span>
          <input type="date" className="gm-input-d w-full sm:w-auto" value={fechaInicio} onChange={e => setFechaInicio(e.target.value)} />
        </label>
        <label className="text-xs font-semibold w-full sm:w-auto">
          <span className="block mb-1 text-[var(--om-muted)]">Hasta</span>
          <input type="date" className="gm-input-d w-full sm:w-auto" value={fechaFin} onChange={e => setFechaFin(e.target.value)} />
        </label>
        <label className="text-xs font-semibold w-full sm:w-auto">
          <span className="block mb-1 text-[var(--om-muted)]">Tipo</span>
          <select className="gm-select-d w-full sm:w-auto" value={tipoFiltro} onChange={e => setTipoFiltro(e.target.value)}>
            <option value="">Todos</option>
            <option value="APERTURA">Apertura</option>
            <option value="INGRESO">Ingreso</option>
            <option value="RETIRO">Retiro</option>
            <option value="CIERRE">Cierre / Arqueo</option>
          </select>
        </label>
        <Button variant="secondary" size="sm" className="w-full sm:w-auto" onClick={() => void cargar()} icon={<RefreshCw size={13} />}>
          Actualizar
        </Button>
        {hasActiveFilters && (
          <Button type="button" variant="secondary" size="sm" className="w-full sm:w-auto" onClick={limpiarFiltros}>
            Limpiar
          </Button>
        )}
      </div>

      {/* Sub-pestañas móviles */}
      <div className="tab-nav w-full md:hidden" role="tablist" aria-label="Secciones de caja">
        <button
          type="button"
          role="tab"
          aria-selected={cajaTab === 'movimientos'}
          onClick={() => setCajaTab('movimientos')}
          className={`tab-btn min-h-[44px] text-xs whitespace-nowrap ${cajaTab === 'movimientos' ? 'active' : ''}`}
        >
          Movimientos ({movimientos.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={cajaTab === 'cierres'}
          onClick={() => setCajaTab('cierres')}
          className={`tab-btn min-h-[44px] text-xs whitespace-nowrap ${cajaTab === 'cierres' ? 'active' : ''}`}
        >
          Arqueos ({cierres.length})
        </button>
      </div>

      {/* Historial de movimientos de caja */}
      <div className={`gm-card-d rounded-2xl overflow-hidden ${cajaTab === 'movimientos' ? 'block' : 'hidden md:block'}`}>
        <div className="px-5 py-3.5 border-b border-white/[0.06] flex items-center justify-between">
          <h3 className="text-sm font-bold">Movimientos auditados de caja</h3>
          <span className="text-xs text-[var(--om-muted)]">{movimientos.length} registros</span>
        </div>
        <div className="space-y-3 p-3.5 md:hidden">
          {loading ? (
            <p className="text-center py-6 text-[var(--om-muted)] text-sm">Cargando movimientos…</p>
          ) : !movimientos.length ? (
            <p className="text-center py-8 text-[var(--om-muted)] text-sm">No hay movimientos de caja registrados.</p>
          ) : movimientos.map(m => (
            <article key={m.id_movimiento} className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02] p-3.5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs text-[var(--om-muted)]">{fmtDate(m.fecha)} {m.fecha.slice(11, 16)}</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  m.tipo === 'INGRESO' || m.tipo === 'APERTURA'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                    : m.tipo === 'RETIRO'
                      ? 'bg-rose-500/15 text-red-700 dark:text-rose-400'
                      : 'bg-blue-500/15 text-blue-700 dark:text-blue-400'
                }`}>
                  {m.tipo}
                </span>
              </div>
              <p className="text-sm font-semibold break-words">{m.motivo}</p>
              {m.referencia && <p className="text-xs text-[var(--om-muted)]">Ref.: {m.referencia}</p>}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/60 dark:border-white/[0.06] text-xs">
                <div>
                  <span className="block text-[var(--om-muted)]">Monto</span>
                  <strong className={`text-sm font-bold tabular-nums ${m.tipo === 'RETIRO' ? 'text-red-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                    {m.tipo === 'RETIRO' ? '-' : '+'}{fmtMoney(m.monto)}
                  </strong>
                </div>
                <div className="text-right">
                  <span className="block text-[var(--om-muted)]">Saldo resultante</span>
                  <strong className="text-sm font-black tabular-nums">{fmtMoney(m.saldo_resultante)}</strong>
                </div>
              </div>
            </article>
          ))}
        </div>
        <div className="hidden md:block overflow-x-auto">
          <table className="gm-table-d">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Tipo</th>
                <th>Motivo</th>
                <th>Ref.</th>
                <th className="text-right">Monto</th>
                <th className="text-right">Saldo resultante</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} className="text-center py-6 text-[var(--om-muted)]">Cargando movimientos…</td></tr>
              ) : !movimientos.length ? (
                <tr><td colSpan={6} className="text-center py-8 text-[var(--om-muted)]">No hay movimientos de caja registrados.</td></tr>
              ) : movimientos.map(m => (
                <tr key={m.id_movimiento}>
                  <td className="text-xs whitespace-nowrap">{fmtDate(m.fecha)} {m.fecha.slice(11, 16)}</td>
                  <td>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      m.tipo === 'INGRESO' || m.tipo === 'APERTURA'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                        : m.tipo === 'RETIRO'
                          ? 'bg-rose-500/15 text-red-700 dark:text-rose-400'
                          : 'bg-blue-500/15 text-blue-700 dark:text-blue-400'
                    }`}>
                      {m.tipo}
                    </span>
                  </td>
                  <td className="text-sm">{m.motivo}</td>
                  <td className="text-xs text-[var(--om-muted)]">{m.referencia ?? '—'}</td>
                  <td className={`text-right font-bold tabular-nums ${m.tipo === 'RETIRO' ? 'text-red-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                    {m.tipo === 'RETIRO' ? '-' : '+'}{fmtMoney(m.monto)}
                  </td>
                  <td className="text-right font-black tabular-nums">{fmtMoney(m.saldo_resultante)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Historial de cierres / arqueos */}
      {cierres.length > 0 ? (
        <div className={`gm-card-d rounded-2xl overflow-hidden ${cajaTab === 'cierres' ? 'block' : 'hidden md:block'}`}>
          <div className="px-5 py-3.5 border-b border-white/[0.06]">
            <h3 className="text-sm font-bold">Historial de aperturas y arqueos</h3>
          </div>
          <div className="space-y-3 p-3.5 md:hidden">
            {cierres.map(c => (
              <article key={c.id_cierre} className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02] p-3.5 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold">Apertura: {fmtDate(c.fecha_apertura)}</p>
                    <p className="text-[var(--om-muted)]">Cierre: {c.fecha_cierre ? fmtDate(c.fecha_cierre) : '—'}</p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full font-bold bg-slate-200/70 dark:bg-white/10">{c.estado}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-200/60 dark:border-white/[0.06]">
                  <div><span className="block text-[var(--om-muted)]">Inicial</span><strong>{fmtMoney(c.monto_inicial)}</strong></div>
                  <div><span className="block text-[var(--om-muted)]">Ingresos</span><strong className="text-emerald-700 dark:text-emerald-400">{fmtMoney(c.total_ingresos)}</strong></div>
                  <div><span className="block text-[var(--om-muted)]">Retiros</span><strong className="text-red-700 dark:text-rose-400">{fmtMoney(c.total_retiros)}</strong></div>
                  <div><span className="block text-[var(--om-muted)]">Esperado</span><strong>{fmtMoney(c.saldo_esperado)}</strong></div>
                  <div><span className="block text-[var(--om-muted)]">Contado</span><strong>{c.monto_fisico_contado != null ? fmtMoney(c.monto_fisico_contado) : '—'}</strong></div>
                  <div>
                    <span className="block text-[var(--om-muted)]">Diferencia</span>
                    <strong className={c.diferencia != null && c.diferencia < 0 ? 'text-red-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}>
                      {c.diferencia != null ? fmtMoney(c.diferencia) : '—'}
                    </strong>
                  </div>
                </div>
              </article>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="gm-table-d">
              <thead>
                <tr>
                  <th>Apertura</th><th>Cierre</th><th>Inicial</th><th>Ingresos</th><th>Retiros</th><th>Esperado</th><th>Contado</th><th>Diferencia</th><th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {cierres.map(c => (
                  <tr key={c.id_cierre}>
                    <td className="text-xs">{fmtDate(c.fecha_apertura)}</td>
                    <td className="text-xs">{c.fecha_cierre ? fmtDate(c.fecha_cierre) : '—'}</td>
                    <td>{fmtMoney(c.monto_inicial)}</td>
                    <td className="text-emerald-700 dark:text-emerald-400">{fmtMoney(c.total_ingresos)}</td>
                    <td className="text-red-700 dark:text-rose-400">{fmtMoney(c.total_retiros)}</td>
                    <td className="font-bold">{fmtMoney(c.saldo_esperado)}</td>
                    <td>{c.monto_fisico_contado != null ? fmtMoney(c.monto_fisico_contado) : '—'}</td>
                    <td className={c.diferencia != null && c.diferencia < 0 ? 'text-red-700 dark:text-rose-400 font-bold' : 'text-emerald-700 dark:text-emerald-400 font-bold'}>
                      {c.diferencia != null ? fmtMoney(c.diferencia) : '—'}
                    </td>
                    <td>{c.estado}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className={`gm-card-d rounded-2xl p-6 text-center text-sm text-[var(--om-muted)] ${cajaTab === 'cierres' ? 'block md:hidden' : 'hidden'}`}>
          No hay aperturas ni arqueos registrados.
        </div>
      )}

      {/* Modal Abrir Caja */}
      <Modal
        open={openModal === 'apertura'}
        onClose={cerrarModal}
        dismissible={!saving}
        title="Apertura de caja"
        size="sm"
        footer={
          <>
            <Button type="button" variant="secondary" disabled={saving} onClick={cerrarModal}>Cancelar</Button>
            <Button form="caja-apertura-form" type="submit" loading={saving}>Confirmar apertura</Button>
          </>
        }
      >
        <form id="caja-apertura-form" onSubmit={handleAbrir} className="space-y-4">
          <label className="block text-sm">
            Monto inicial de efectivo ($)
            <input type="number" min={0} step="0.01" required className="gm-input-d w-full mt-1" value={montoInicial} onChange={e => setMontoInicial(e.target.value)} />
          </label>
          <label className="block text-sm">
            Observaciones (opcional)
            <input type="text" className="gm-input-d w-full mt-1" value={obsApertura} onChange={e => setObsApertura(e.target.value)} placeholder="Ej. Turno mañana" />
          </label>
        </form>
      </Modal>

      {/* Modal Movimiento (Ingreso / Retiro) */}
      <Modal
        open={openModal === 'movimiento'}
        onClose={cerrarModal}
        dismissible={!saving}
        title={movTipo === 'INGRESO' ? 'Registrar ingreso a caja' : 'Registrar retiro de efectivo'}
        size="sm"
        footer={
          <>
            <Button type="button" variant="secondary" disabled={saving} onClick={cerrarModal}>Cancelar</Button>
            <Button form="caja-movimiento-form" type="submit" variant={movTipo === 'RETIRO' ? 'danger' : 'primary'} loading={saving}>
              Confirmar {movTipo === 'INGRESO' ? 'ingreso' : 'retiro'}
            </Button>
          </>
        }
      >
        <form id="caja-movimiento-form" onSubmit={handleMovimiento} className="space-y-4">
          <label className="block text-sm">
            Tipo de movimiento
            <select className="gm-select-d w-full mt-1" value={movTipo} onChange={e => setMovTipo(e.target.value as 'INGRESO' | 'RETIRO')}>
              <option value="INGRESO">Ingreso de efectivo</option>
              <option value="RETIRO">Retiro de efectivo</option>
            </select>
          </label>
          <label className="block text-sm">
            Monto ($) *
            <input type="number" min="0.01" step="0.01" required className="gm-input-d w-full mt-1" value={movMonto} onChange={e => setMovMonto(e.target.value)} />
          </label>
          <label className="block text-sm">
            Motivo obligatorio *
            <input type="text" required minLength={3} className="gm-input-d w-full mt-1" value={movMotivo} onChange={e => setMovMotivo(e.target.value)} placeholder="Ej. Compra menor de insumos / Fondo de cambio" />
          </label>
          <label className="block text-sm">
            Referencia / Comprobante (opcional)
            <input type="text" className="gm-input-d w-full mt-1" value={movRef} onChange={e => setMovRef(e.target.value)} />
          </label>
        </form>
      </Modal>

      {/* Modal Cierre / Arqueo */}
      <Modal
        open={openModal === 'cierre'}
        onClose={cerrarModal}
        dismissible={!saving}
        title="Arqueo y cierre de caja"
        size="sm"
        footer={
          <>
            <Button type="button" variant="secondary" disabled={saving} onClick={cerrarModal}>Cancelar</Button>
            <Button form="caja-cierre-form" type="submit" loading={saving}>Cerrar caja</Button>
          </>
        }
      >
        <form id="caja-cierre-form" onSubmit={handleCerrar} className="space-y-4">
          <p className="text-sm text-[var(--om-muted)]">
            Saldo esperado en sistema: <strong>{fmtMoney(resumen?.saldo_actual ?? 0)}</strong>
          </p>
          <label className="block text-sm">
            Efectivo físico contado ($) *
            <input type="number" min="0" step="0.01" required className="gm-input-d w-full mt-1" value={montoFisico} onChange={e => setMontoFisico(e.target.value)} />
          </label>
          {montoFisico !== '' && (
            <p className="text-xs font-bold">
              Diferencia estimada: {fmtMoney(Number(montoFisico || 0) - (resumen?.saldo_actual ?? 0))}
            </p>
          )}
          <label className="block text-sm">
            Observaciones de cierre
            <input type="text" className="gm-input-d w-full mt-1" value={obsCierre} onChange={e => setObsCierre(e.target.value)} />
          </label>
        </form>
      </Modal>
    </div>
  );
}
