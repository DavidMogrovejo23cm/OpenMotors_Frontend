import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { History, Package, RotateCcw, Search, X } from 'lucide-react';
import { productosApi } from '../../lib/api';
import { kardexApi, type Movimiento } from '../../lib/tallerApi';
import type { Producto } from '../../types';
import { useToast } from '../ui/Toast';
import { fmtDate, fmtMoney, getErrorMsg } from '../../lib/utils';
import { hasMinSearch, matchesSearch } from '../../lib/search';
import { ORIGEN_MOVIMIENTO_LABEL, TIPO_MOVIMIENTO_LABEL } from '../../lib/inventarioHelpers';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Modal from '../ui/Modal';
import Pagination from '../ui/Pagination';
import SearchMinHint from '../ui/SearchMinHint';
import { StateBlock } from '../ui/WorkshopUI';

const PAGE_SIZE = 10;

interface HistorialMovimientosModalProps {
  open: boolean;
  onClose: () => void;
  productosEliminados: Producto[];
  catName: (id: number) => string;
  canRecover: boolean;
  onRecovered: () => void;
}

export default function HistorialMovimientosModal({
  open,
  onClose,
  productosEliminados,
  catName,
  canRecover,
  onRecovered,
}: HistorialMovimientosModalProps) {
  const toast = useToast();
  const [tab, setTab] = useState<'movimientos' | 'eliminados'>('movimientos');
  const [movimientos, setMovimientos] = useState<Movimiento[]>([]);
  const [totalMovs, setTotalMovs] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filtroCodigo, setFiltroCodigo] = useState('');
  const [filtroTipo, setFiltroTipo] = useState('');
  const [busquedaEliminados, setBusquedaEliminados] = useState('');
  const [recoveringId, setRecoveringId] = useState<number | null>(null);
  const reqSeq = useRef(0);

  const eliminadosById = useMemo(
    () => new Map(productosEliminados.map((p) => [p.id_producto, p])),
    [productosEliminados],
  );

  const eliminadosFiltrados = useMemo(
    () =>
      productosEliminados.filter((p) =>
        matchesSearch(busquedaEliminados, [
          p.nombre,
          p.codigo_personal,
          p.codigo_barras,
          p.codigo_proveedor,
          catName(p.id_categoria),
        ]),
      ),
    [productosEliminados, busquedaEliminados, catName],
  );

  const codigoApi = hasMinSearch(filtroCodigo) ? filtroCodigo.trim() : undefined;

  const cargarMovimientos = useCallback(async (pageOffset = offset) => {
    const seq = ++reqSeq.current;
    setLoading(true);
    setError('');
    try {
      const res = await kardexApi.movimientosPaginado({
        limit: PAGE_SIZE,
        offset: pageOffset,
        tipo_movimiento: filtroTipo || undefined,
        codigo: codigoApi,
      });
      if (seq !== reqSeq.current) return;
      setMovimientos(res.data.items ?? []);
      setTotalMovs(res.data.total ?? 0);
    } catch (err) {
      if (seq !== reqSeq.current) return;
      setError(getErrorMsg(err));
    } finally {
      if (seq === reqSeq.current) setLoading(false);
    }
  }, [offset, filtroTipo, codigoApi]);

  useEffect(() => {
    if (!open || tab !== 'movimientos') return;
    const delay = codigoApi ? 220 : 0;
    const tid = window.setTimeout(() => {
      void cargarMovimientos(offset);
    }, delay);
    return () => window.clearTimeout(tid);
  }, [open, tab, cargarMovimientos, offset, codigoApi]);

  const handleRecuperar = async (idProducto: number, nombre: string) => {
    if (!canRecover || recoveringId !== null) return;
    setRecoveringId(idProducto);
    try {
      await productosApi.cambiarEstado(idProducto, true);
      toast.success(`Repuesto "${nombre}" recuperado en el inventario.`);
      onRecovered();
    } catch (err) {
      toast.error(getErrorMsg(err));
    } finally {
      setRecoveringId(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (recoveringId === null) onClose();
      }}
      dismissible={recoveringId === null}
      title="Historial de movimientos y recuperación"
      size="xl"
      footer={
        <Button type="button" variant="secondary" disabled={recoveringId !== null} onClick={onClose}>
          Cerrar
        </Button>
      }
    >
      <div className="space-y-4">
        {/* Tabs del modal */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-white/10 pb-3" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'movimientos'}
            onClick={() => setTab('movimientos')}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors ${
              tab === 'movimientos'
                ? 'bg-[#C81E2B] text-white'
                : 'bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-white/10'
            }`}
          >
            <History size={14} aria-hidden="true" />
            <span>Movimientos ({totalMovs})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'eliminados'}
            onClick={() => setTab('eliminados')}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors ${
              tab === 'eliminados'
                ? 'bg-[#C81E2B] text-white'
                : 'bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-white/10'
            }`}
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>Repuestos eliminados ({productosEliminados.length})</span>
          </button>
        </div>

        {tab === 'movimientos' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2.5 items-start">
              <div className="flex-1 min-w-0 w-full sm:w-auto sm:min-w-[220px]">
                <div className="search-d w-full">
                  <Search size={14} aria-hidden="true" />
                  <input
                    className="gm-input-d w-full"
                    placeholder="Buscar producto, código o motivo..."
                    value={filtroCodigo}
                    onChange={(e) => {
                      const next = e.target.value;
                      const prevAct = hasMinSearch(filtroCodigo);
                      const nextAct = hasMinSearch(next);
                      setFiltroCodigo(next);
                      if (prevAct || nextAct) setOffset(0);
                    }}
                  />
                  {filtroCodigo && (
                    <button
                      type="button"
                      onClick={() => {
                        const prevAct = hasMinSearch(filtroCodigo);
                        setFiltroCodigo('');
                        if (prevAct) setOffset(0);
                      }}
                      aria-label="Limpiar búsqueda de movimientos"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
                <SearchMinHint query={filtroCodigo} />
              </div>

              <select
                aria-label="Filtrar tipo de movimiento"
                className="gm-select-d w-full sm:w-40"
                value={filtroTipo}
                onChange={(e) => {
                  setFiltroTipo(e.target.value);
                  setOffset(0);
                }}
              >
                <option value="">Todos los tipos</option>
                <option value="ENTRADA">Entradas</option>
                <option value="SALIDA">Salidas</option>
                <option value="AJUSTE">Correcciones</option>
              </select>
            </div>

            {error ? (
              <StateBlock
                kind="error"
                title="No se pudo cargar el historial de movimientos"
                description={error}
                actionLabel="Reintentar"
                onAction={() => void cargarMovimientos(offset)}
              />
            ) : loading && movimientos.length === 0 ? (
              <StateBlock kind="loading" title="Cargando movimientos…" />
            ) : movimientos.length === 0 ? (
              <StateBlock
                kind="empty"
                icon={History}
                title={codigoApi || filtroTipo ? 'Sin movimientos para estos filtros' : 'Sin movimientos registrados'}
                description="Cuando ingreses, vendas o consumas repuestos aparecerán aquí."
              />
            ) : (
              <>
                {/* Vista móvil */}
                <div className="space-y-2.5 md:hidden">
                  {movimientos.map((m) => {
                    const eliminado = eliminadosById.get(m.id_producto);
                    return (
                      <article
                        key={m.id_movimiento}
                        className="rounded-xl border border-slate-200 dark:border-white/10 p-3 space-y-2 bg-slate-50/60 dark:bg-white/[0.02]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                              <span>{m.producto_nombre}</span>
                              {eliminado && <Badge variant="warning">Eliminado</Badge>}
                            </p>
                            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {m.codigo_personal || m.codigo_barras || '—'} · {fmtDate(m.fecha)}
                            </p>
                          </div>
                          <Badge variant={m.tipo_movimiento === 'ENTRADA' ? 'success' : m.tipo_movimiento === 'SALIDA' ? 'danger' : 'default'}>
                            {TIPO_MOVIMIENTO_LABEL[m.tipo_movimiento] ?? m.tipo_movimiento}
                          </Badge>
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-3 gap-y-1">
                          <span>Cant.: <strong>{m.cantidad}</strong></span>
                          <span>Stock: {m.stock_anterior} → <strong>{m.stock_nuevo}</strong></span>
                          <span>{(m.origen && ORIGEN_MOVIMIENTO_LABEL[m.origen]) || m.origen || '—'}</span>
                        </div>
                        {eliminado && canRecover && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            icon={<RotateCcw size={13} />}
                            loading={recoveringId === eliminado.id_producto}
                            disabled={recoveringId !== null}
                            onClick={() => void handleRecuperar(eliminado.id_producto, eliminado.nombre)}
                            className="w-full min-h-[40px]"
                          >
                            Recuperar repuesto
                          </Button>
                        )}
                      </article>
                    );
                  })}
                </div>

                {/* Vista escritorio */}
                <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
                  <table className="gm-table-d">
                    <thead>
                      <tr>
                        <th>Fecha</th>
                        <th>Repuesto</th>
                        <th>Tipo</th>
                        <th>Concepto</th>
                        <th>Cant.</th>
                        <th>Existencias</th>
                        <th>Acción</th>
                      </tr>
                    </thead>
                    <tbody>
                      {movimientos.map((m) => {
                        const eliminado = eliminadosById.get(m.id_producto);
                        return (
                          <tr key={m.id_movimiento}>
                            <td className="whitespace-nowrap text-xs text-slate-600 dark:text-slate-400">{fmtDate(m.fecha)}</td>
                            <td>
                              <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                                <span>{m.producto_nombre}</span>
                                {eliminado && <Badge variant="warning">Eliminado</Badge>}
                              </p>
                              {(m.codigo_personal || m.codigo_barras) && (
                                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                  {m.codigo_personal || m.codigo_barras}
                                </p>
                              )}
                            </td>
                            <td>
                              <Badge variant={m.tipo_movimiento === 'ENTRADA' ? 'success' : m.tipo_movimiento === 'SALIDA' ? 'danger' : 'default'}>
                                {TIPO_MOVIMIENTO_LABEL[m.tipo_movimiento] ?? m.tipo_movimiento}
                              </Badge>
                            </td>
                            <td className="text-xs text-slate-600 dark:text-slate-300">
                              {(m.origen && ORIGEN_MOVIMIENTO_LABEL[m.origen]) || m.origen || '—'}
                            </td>
                            <td className="font-bold tabular-nums">{m.cantidad}</td>
                            <td className="text-xs tabular-nums whitespace-nowrap">
                              {m.stock_anterior} → <strong>{m.stock_nuevo}</strong>
                            </td>
                            <td>
                              {eliminado && canRecover ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="secondary"
                                  icon={<RotateCcw size={13} />}
                                  loading={recoveringId === eliminado.id_producto}
                                  disabled={recoveringId !== null}
                                  onClick={() => void handleRecuperar(eliminado.id_producto, eliminado.nombre)}
                                >
                                  Recuperar
                                </Button>
                              ) : (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <Pagination
                  total={totalMovs}
                  page={Math.floor(offset / PAGE_SIZE) + 1}
                  pageSize={PAGE_SIZE}
                  onPageChange={(nextPage) => setOffset((nextPage - 1) * PAGE_SIZE)}
                  itemLabel="movimientos"
                />
              </>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {productosEliminados.length > 0 && (
              <div>
                <div className="search-d w-full sm:max-w-md">
                  <Search size={14} aria-hidden="true" />
                  <input
                    className="gm-input-d w-full"
                    placeholder="Buscar repuesto eliminado por nombre o código..."
                    value={busquedaEliminados}
                    onChange={(e) => setBusquedaEliminados(e.target.value)}
                  />
                  {busquedaEliminados && (
                    <button
                      type="button"
                      onClick={() => setBusquedaEliminados('')}
                      aria-label="Limpiar búsqueda de eliminados"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
                <SearchMinHint query={busquedaEliminados} />
              </div>
            )}

            {eliminadosFiltrados.length === 0 ? (
              <StateBlock
                kind="empty"
                icon={Package}
                title={
                  hasMinSearch(busquedaEliminados)
                    ? 'Sin repuestos eliminados que coincidan'
                    : 'No hay repuestos eliminados'
                }
                description={
                  hasMinSearch(busquedaEliminados)
                    ? 'Prueba con otro nombre o código.'
                    : 'Cuando elimines un repuesto del catálogo aparecerá aquí para poder recuperarlo.'
                }
              />
            ) : (
              <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
                {eliminadosFiltrados.map((p) => (
                  <div
                    key={p.id_producto}
                    className="rounded-xl border border-slate-200 dark:border-white/10 p-3.5 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-white/[0.02]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-sm text-slate-900 dark:text-white truncate">{p.nombre}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                          {p.codigo_personal || '—'}
                        </span>
                        {' · '}{catName(p.id_categoria)}
                        {' · '}Stock guardado: <strong>{p.stock}</strong>
                        {' · '}PVP: <strong>{fmtMoney(p.pvp)}</strong>
                      </p>
                    </div>
                    {canRecover && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        icon={<RotateCcw size={14} />}
                        loading={recoveringId === p.id_producto}
                        disabled={recoveringId !== null}
                        onClick={() => void handleRecuperar(p.id_producto, p.nombre)}
                        className="min-h-[40px] shrink-0"
                      >
                        Recuperar repuesto
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
