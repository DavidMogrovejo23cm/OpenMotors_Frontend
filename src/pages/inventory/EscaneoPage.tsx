import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Download, FileText, History, Package, RotateCcw, Search, X } from 'lucide-react';
import { consumeNavBack, getPreviousNavTarget, getRouteTitle } from '../../lib/navigation';
import { productosApi } from '../../lib/api';
import { kardexApi, type Movimiento } from '../../lib/tallerApi';
import type { Producto } from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { fmtDate, fmtMoney, getErrorMsg } from '../../lib/utils';
import { hasMinSearch, matchesSearch } from '../../lib/search';
import { ORIGEN_MOVIMIENTO_LABEL, TIPO_MOVIMIENTO_LABEL } from '../../lib/inventarioHelpers';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Pagination from '../../components/ui/Pagination';
import SearchMinHint from '../../components/ui/SearchMinHint';
import { StateBlock } from '../../components/ui/WorkshopUI';
import FacturaComprobanteModal from '../../components/inventory/FacturaComprobanteModal';

const DEFAULT_MOV_PAGE_SIZE = 10;
const ORIGEN_LABEL = ORIGEN_MOVIMIENTO_LABEL;
const TIPO_LABEL = TIPO_MOVIMIENTO_LABEL;

export default function EscaneoPage() {
  const { user, isAdmin, isCliente } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const prevTarget = getPreviousNavTarget(location.pathname, location.search, isCliente);
  const prevTitle = getRouteTitle(prevTarget);

  const puedeVerMovimientos =
    isAdmin ||
    !!user?.permisos?.includes('inventario_entradas') ||
    !!user?.permisos?.includes('inventario_consumos');
  const puedeRecuperar = isAdmin || !!user?.permisos?.includes('inventario_entradas');

  const [vista, setVista] = useState<'movimientos' | 'eliminados'>('movimientos');
  const [movimientos, setMovimientos] = useState<Movimiento[]>([]);
  const [productosEliminados, setProductosEliminados] = useState<Producto[]>([]);
  const [busquedaEliminados, setBusquedaEliminados] = useState('');
  const [recoveringId, setRecoveringId] = useState<number | null>(null);
  const [totalMovs, setTotalMovs] = useState(0);
  const [offset, setOffset] = useState(0);
  const [movPageSize, setMovPageSize] = useState(DEFAULT_MOV_PAGE_SIZE);
  const [filtroTipo, setFiltroTipo] = useState('');
  const [filtroCodigo, setFiltroCodigo] = useState('');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exportandoCsv, setExportandoCsv] = useState(false);
  const [comprobanteModalMov, setComprobanteModalMov] = useState<Movimiento | null>(null);

  const codigoFiltroApi = hasMinSearch(filtroCodigo) ? filtroCodigo.trim() : undefined;
  const hayFiltrosTexto = Boolean(filtroCodigo || filtroTipo || fechaInicio || fechaFin);
  const hayFiltrosActivos = Boolean(codigoFiltroApi || filtroTipo || fechaInicio || fechaFin);

  const loadSeq = useRef(0);
  const load = useCallback(async (pageOffset = offset) => {
    if (!puedeVerMovimientos) {
      setMovimientos([]);
      setTotalMovs(0);
      setLoading(false);
      return;
    }
    const seq = ++loadSeq.current;
    setLoading(true);
    setError('');
    try {
      const movs = await kardexApi.movimientosPaginado({
        limit: movPageSize,
        offset: pageOffset,
        tipo_movimiento: filtroTipo || undefined,
        codigo: codigoFiltroApi,
        fecha_inicio: fechaInicio || undefined,
        fecha_fin: fechaFin || undefined,
      });
      if (seq !== loadSeq.current) return;
      setMovimientos(movs.data.items ?? []);
      setTotalMovs(movs.data.total ?? 0);
    } catch (e) {
      if (seq !== loadSeq.current) return;
      setError(getErrorMsg(e));
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [puedeVerMovimientos, offset, movPageSize, filtroTipo, codigoFiltroApi, fechaInicio, fechaFin]);

  const loadEliminados = useCallback(async () => {
    if (!puedeRecuperar) {
      setProductosEliminados([]);
      return;
    }
    try {
      const res = await productosApi.list({ incluir_inactivos: true });
      const all = Array.isArray(res.data) ? (res.data as Producto[]) : [];
      setProductosEliminados(all.filter(p => p.activo === false));
    } catch {
      /* si falla, mantener estado actual */
    }
  }, [puedeRecuperar]);

  useEffect(() => {
    void loadEliminados();
  }, [loadEliminados]);

  const eliminadosById = useMemo(
    () => new Map(productosEliminados.map(p => [p.id_producto, p])),
    [productosEliminados],
  );

  const eliminadosFiltrados = useMemo(
    () =>
      productosEliminados.filter(p =>
        matchesSearch(busquedaEliminados, [
          p.nombre,
          p.codigo_personal,
          p.codigo_barras,
          p.codigo_proveedor,
        ]),
      ),
    [productosEliminados, busquedaEliminados],
  );

  const recuperarProducto = async (idProducto: number, nombre: string) => {
    if (!puedeRecuperar || recoveringId !== null) return;
    setRecoveringId(idProducto);
    try {
      await productosApi.cambiarEstado(idProducto, true);
      toast.success(`Repuesto "${nombre}" recuperado en el inventario.`);
      await loadEliminados();
    } catch (e) {
      toast.error(getErrorMsg(e));
    } finally {
      setRecoveringId(null);
    }
  };

  useEffect(() => {
    const delay = codigoFiltroApi ? 220 : 0;
    const tid = window.setTimeout(() => {
      void load(offset);
    }, delay);
    return () => window.clearTimeout(tid);
  }, [load, offset, codigoFiltroApi]);

  const limpiarFiltros = () => {
    setFiltroCodigo('');
    setFiltroTipo('');
    setFechaInicio('');
    setFechaFin('');
    setOffset(0);
  };

  const exportarCsv = async () => {
    if (exportandoCsv || !puedeVerMovimientos) return;
    setExportandoCsv(true);
    try {
      const url = kardexApi.exportarCsvUrl({
        tipo_movimiento: filtroTipo || undefined,
        codigo: hasMinSearch(filtroCodigo) ? filtroCodigo.trim() : undefined,
        fecha_inicio: fechaInicio || undefined,
        fecha_fin: fechaFin || undefined,
      });
      const token = localStorage.getItem('gm_token');
      const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (res.status === 401) {
        localStorage.removeItem('gm_token');
        localStorage.removeItem('gm_user');
        window.dispatchEvent(new Event('gm:unauthorized'));
        return;
      }
      if (!res.ok) throw new Error('No se pudo descargar el historial');
      const blob = await res.blob();
      const dl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dl;
      a.download = `movimientos_inventario_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(dl);
    } catch (err) {
      toast.error(getErrorMsg(err));
    } finally {
      setExportandoCsv(false);
    }
  };

  return (
    <div className="space-y-6 pb-12 max-w-6xl mx-auto">
      {/* Cabecera */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => navigate(consumeNavBack(location.pathname, location.search, isCliente))}
            className="hidden md:inline-flex items-center gap-1.5 text-xs font-semibold text-[#C81E2B] hover:underline"
          >
            <ArrowLeft size={14} /> Volver a {prevTitle}
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Historial de inventario
            </h1>
            {puedeVerMovimientos && <Badge variant="default">{totalMovs}</Badge>}
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Historial de entradas, salidas, ventas, devoluciones y correcciones de bodega.
          </p>
        </div>

        {puedeVerMovimientos && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={exportandoCsv}
            disabled={exportandoCsv}
            icon={<Download size={14} />}
            onClick={exportarCsv}
          >
            Descargar CSV
          </Button>
        )}
      </div>

      {!puedeVerMovimientos ? (
        <StateBlock
          kind="empty"
          title="Sin permiso para consultar movimientos"
          description="Tu cuenta no tiene permisos de entradas o consumos de inventario."
        />
      ) : (
        <section className="space-y-4" aria-label="Historial de inventario">
          {puedeRecuperar && (
            <div className="flex flex-wrap gap-2" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={vista === 'movimientos'}
                onClick={() => setVista('movimientos')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors ${
                  vista === 'movimientos'
                    ? 'bg-[#C81E2B] text-white'
                    : 'bg-white dark:bg-[#161B24] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300'
                }`}
              >
                <History size={14} aria-hidden="true" />
                <span>Movimientos ({totalMovs})</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={vista === 'eliminados'}
                onClick={() => setVista('eliminados')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors ${
                  vista === 'eliminados'
                    ? 'bg-[#C81E2B] text-white'
                    : 'bg-white dark:bg-[#161B24] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300'
                }`}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>Repuestos eliminados ({productosEliminados.length})</span>
              </button>
            </div>
          )}

          {vista === 'eliminados' && puedeRecuperar ? (
            <div className="bg-white dark:bg-[#161B24] border border-slate-200/90 dark:border-white/10 rounded-xl p-4 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              {productosEliminados.length > 0 && (
                <div>
                  <div className="search-d w-full sm:max-w-md">
                    <Search size={14} aria-hidden="true" />
                    <input
                      className="gm-input-d w-full"
                      placeholder="Buscar repuesto eliminado por nombre o código..."
                      value={busquedaEliminados}
                      onChange={e => setBusquedaEliminados(e.target.value)}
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
                  description="Cuando elimines un repuesto del inventario podrás recuperarlo desde aquí."
                />
              ) : (
                <div className="space-y-2.5">
                  {eliminadosFiltrados.map(p => (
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
                          {' · '}Stock guardado: <strong>{p.stock}</strong>
                          {' · '}PVP: <strong>{fmtMoney(p.pvp)}</strong>
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        icon={<RotateCcw size={14} />}
                        loading={recoveringId === p.id_producto}
                        disabled={recoveringId !== null}
                        onClick={() => void recuperarProducto(p.id_producto, p.nombre)}
                        className="min-h-[40px] shrink-0"
                      >
                        Recuperar repuesto
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
          <>
          <div className="bg-white dark:bg-[#161B24] border border-slate-200/90 dark:border-white/10 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="p-3.5 border-b border-slate-200/80 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02] flex flex-wrap gap-3 items-start">
              <div className="flex flex-col gap-1 flex-1 min-w-0 w-full sm:w-auto sm:min-w-[220px] sm:max-w-md">
                <label htmlFor="mov-buscar-codigo" className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Buscar producto o código
                </label>
                <div className="search-d w-full">
                  <Search size={14} aria-hidden="true" />
                  <input
                    id="mov-buscar-codigo"
                    className="gm-input-d w-full"
                    value={filtroCodigo}
                    onChange={e => {
                      const next = e.target.value;
                      const prevActivo = hasMinSearch(filtroCodigo);
                      const nextActivo = hasMinSearch(next);
                      setFiltroCodigo(next);
                      if (prevActivo || nextActivo) setOffset(0);
                    }}
                    placeholder="Nombre, código o motivo..."
                  />
                  {filtroCodigo && (
                    <button
                      type="button"
                      onClick={() => {
                        const prevActivo = hasMinSearch(filtroCodigo);
                        setFiltroCodigo('');
                        if (prevActivo) setOffset(0);
                      }}
                      aria-label="Limpiar búsqueda de movimientos"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
                <SearchMinHint query={filtroCodigo} />
              </div>

              <label className="flex flex-col gap-1 w-full sm:w-auto text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <span>Tipo</span>
                <select
                  className="gm-select-d w-full sm:w-36"
                  value={filtroTipo}
                  onChange={e => {
                    setFiltroTipo(e.target.value);
                    setOffset(0);
                  }}
                >
                  <option value="">Todos</option>
                  <option value="ENTRADA">Entradas</option>
                  <option value="SALIDA">Salidas</option>
                  <option value="AJUSTE">Correcciones</option>
                </select>
              </label>

              <label className="flex flex-col gap-1 w-full sm:w-auto min-w-0 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <span>Desde</span>
                <input
                  type="date"
                  className="gm-input-d w-full sm:w-40"
                  value={fechaInicio}
                  onChange={e => {
                    setFechaInicio(e.target.value);
                    setOffset(0);
                  }}
                />
              </label>

              <label className="flex flex-col gap-1 w-full sm:w-auto min-w-0 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <span>Hasta</span>
                <input
                  type="date"
                  className="gm-input-d w-full sm:w-40"
                  value={fechaFin}
                  onChange={e => {
                    setFechaFin(e.target.value);
                    setOffset(0);
                  }}
                />
              </label>

              {hayFiltrosTexto && (
                <div className="flex flex-col gap-1">
                  <span className="hidden sm:block text-[11px] invisible" aria-hidden="true">
                    Acción
                  </span>
                  <button
                    type="button"
                    onClick={limpiarFiltros}
                    className="min-h-[44px] px-3 text-xs font-semibold text-[#C81E2B] hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg transition-colors"
                  >
                    Limpiar
                  </button>
                </div>
              )}
            </div>

            {error ? (
              <div className="p-6">
                <StateBlock
                  kind="error"
                  title="No se pudo cargar el historial de movimientos"
                  description={error}
                  actionLabel="Reintentar"
                  onAction={() => void load(offset)}
                />
              </div>
            ) : loading && movimientos.length === 0 ? (
              <div className="p-6">
                <StateBlock kind="loading" title="Cargando historial de inventario…" />
              </div>
            ) : (
              <>
                {/* Vista móvil en tarjetas */}
                <div className="space-y-3 p-3.5 md:hidden">
                  {movimientos.length === 0 ? (
                    <div className="text-center py-8 text-sm text-slate-500 dark:text-slate-400">
                      {hayFiltrosActivos ? (
                        <div className="space-y-2">
                          <p>No se encontraron movimientos para este filtro.</p>
                          <button
                            type="button"
                            onClick={limpiarFiltros}
                            className="text-xs font-semibold text-[#C81E2B] hover:underline"
                          >
                            Limpiar filtros
                          </button>
                        </div>
                      ) : (
                        'Sin movimientos registrados todavía.'
                      )}
                    </div>
                  ) : movimientos.map(m => {
                    const eliminado = eliminadosById.get(m.id_producto);
                    const tipoStyle =
                      m.tipo_movimiento === 'ENTRADA'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/25'
                        : m.tipo_movimiento === 'SALIDA'
                          ? 'bg-red-50 text-[#C81E2B] border-red-200/80 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/25'
                          : 'bg-violet-50 text-violet-700 border-violet-200/80 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/25';
                    return (
                      <article key={m.id_movimiento} className="rounded-xl border border-slate-200/90 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02] p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-bold text-sm text-slate-900 dark:text-white leading-snug flex items-center gap-1.5 flex-wrap">
                              <span>{m.producto_nombre}</span>
                              {eliminado && <Badge variant="warning">Eliminado</Badge>}
                            </p>
                            {(m.codigo_personal || m.codigo_barras) && (
                              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                                {m.codigo_personal || m.codigo_barras}
                              </p>
                            )}
                          </div>
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border shrink-0 ${tipoStyle}`}>
                            {TIPO_LABEL[m.tipo_movimiento] ?? m.tipo_movimiento}
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/70 dark:border-white/10 text-xs">
                          <div className="min-w-0">
                            <span className="block text-[11px] text-slate-500 dark:text-slate-400">Cant.</span>
                            <strong className="text-slate-900 dark:text-white tabular-nums">{m.cantidad}</strong>
                          </div>
                          <div className="min-w-0">
                            <span className="block text-[11px] text-slate-500 dark:text-slate-400">Existencias</span>
                            <span className="text-slate-700 dark:text-slate-200 tabular-nums">{m.stock_anterior} → <strong>{m.stock_nuevo}</strong></span>
                          </div>
                          <div className="text-right min-w-0">
                            <span className="block text-[11px] text-slate-500 dark:text-slate-400">Fecha</span>
                            <span className="text-slate-600 dark:text-slate-300">{fmtDate(m.fecha)}</span>
                          </div>
                        </div>

                        <div className="text-xs text-slate-600 dark:text-slate-400 space-y-0.5 pt-1 border-t border-slate-200/60 dark:border-white/[0.06]">
                          <p className="truncate">
                            <strong className="text-slate-700 dark:text-slate-300">Concepto:</strong> {(m.origen && ORIGEN_LABEL[m.origen]) || m.origen || '—'}
                          </p>
                          <p className="truncate">
                            <strong className="text-slate-700 dark:text-slate-300">Resp.:</strong> {m.id_registro ? `Orden #${m.id_registro}` : 'Mostrador'} · {m.nombre_usuario ?? '—'}
                          </p>
                          {m.numero_factura_proveedor && (
                            <p className="truncate">
                              <strong className="text-slate-700 dark:text-slate-300">N.º factura:</strong>{' '}
                              <span className="font-mono">{m.numero_factura_proveedor}</span>
                            </p>
                          )}
                          {m.motivo && (
                            <p className="line-clamp-2">
                              <strong className="text-slate-700 dark:text-slate-300">Motivo:</strong> {m.motivo}
                            </p>
                          )}
                        </div>
                        {(m.comprobante_url || (eliminado && puedeRecuperar)) && (
                          <div className="pt-1 flex flex-wrap gap-2">
                            {eliminado && puedeRecuperar && (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                icon={<RotateCcw size={14} />}
                                loading={recoveringId === eliminado.id_producto}
                                disabled={recoveringId !== null}
                                className="flex-1 min-h-[44px]"
                                onClick={() => void recuperarProducto(eliminado.id_producto, eliminado.nombre)}
                              >
                                Recuperar repuesto
                              </Button>
                            )}
                            {m.comprobante_url && (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                icon={<FileText size={14} />}
                                className="flex-1 min-h-[44px]"
                                onClick={() => setComprobanteModalMov(m)}
                              >
                                Ver factura
                              </Button>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>

                {/* Tabla de escritorio */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="gm-table-d">
                    <thead>
                      <tr>
                        <th>Fecha</th>
                        <th>Producto</th>
                        <th>Tipo</th>
                        <th>Concepto</th>
                        <th>Cant.</th>
                        <th>Existencias</th>
                        <th>Responsable</th>
                        <th>Factura</th>
                        <th>Motivo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {movimientos.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="text-center py-10 text-sm text-slate-500 dark:text-slate-400">
                            {hayFiltrosActivos ? (
                              <div className="space-y-2">
                                <p>No se encontraron movimientos para este filtro.</p>
                                <button
                                  type="button"
                                  onClick={limpiarFiltros}
                                  className="text-xs font-semibold text-[#C81E2B] hover:underline"
                                >
                                  Limpiar filtros
                                </button>
                              </div>
                            ) : (
                              'Sin movimientos registrados todavía.'
                            )}
                          </td>
                        </tr>
                      ) : movimientos.map(m => {
                        const eliminado = eliminadosById.get(m.id_producto);
                        const tipoStyle =
                          m.tipo_movimiento === 'ENTRADA'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/25'
                            : m.tipo_movimiento === 'SALIDA'
                              ? 'bg-red-50 text-[#C81E2B] border-red-200/80 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/25'
                              : 'bg-violet-50 text-violet-700 border-violet-200/80 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/25';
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
                              {eliminado && puedeRecuperar && (
                                <div className="mt-1">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    icon={<RotateCcw size={12} />}
                                    loading={recoveringId === eliminado.id_producto}
                                    disabled={recoveringId !== null}
                                    onClick={() => void recuperarProducto(eliminado.id_producto, eliminado.nombre)}
                                  >
                                    Recuperar
                                  </Button>
                                </div>
                              )}
                            </td>
                            <td>
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${tipoStyle}`}>
                                {TIPO_LABEL[m.tipo_movimiento] ?? m.tipo_movimiento}
                              </span>
                            </td>
                            <td className="text-xs text-slate-600 dark:text-slate-300">{(m.origen && ORIGEN_LABEL[m.origen]) || m.origen || '—'}</td>
                            <td className="font-bold tabular-nums">{m.cantidad}</td>
                            <td className="tabular-nums whitespace-nowrap text-xs text-slate-700 dark:text-slate-300">{m.stock_anterior} → <strong>{m.stock_nuevo}</strong></td>
                            <td className="text-xs text-slate-600 dark:text-slate-300">{m.id_registro ? `Orden #${m.id_registro}` : 'Mostrador'} · {m.nombre_usuario ?? '—'}</td>
                            <td className="text-xs text-slate-700 dark:text-slate-300">
                              {m.numero_factura_proveedor || m.comprobante_url ? (
                                <div className="flex flex-col items-start gap-1">
                                  {m.numero_factura_proveedor && (
                                    <span className="font-mono font-semibold whitespace-nowrap">
                                      {m.numero_factura_proveedor}
                                    </span>
                                  )}
                                  {m.comprobante_url && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="secondary"
                                      icon={<FileText size={13} />}
                                      className="min-h-[44px]"
                                      onClick={() => setComprobanteModalMov(m)}
                                    >
                                      Ver factura
                                    </Button>
                                  )}
                                </div>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="text-xs text-slate-600 dark:text-slate-400 max-w-[240px]">{m.motivo || '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          <Pagination
            total={totalMovs}
            page={Math.floor(offset / movPageSize) + 1}
            pageSize={movPageSize}
            onPageChange={(nextPage) => setOffset((nextPage - 1) * movPageSize)}
            onPageSizeChange={(nextSize) => {
              setMovPageSize(nextSize);
              setOffset(0);
            }}
            pageSizeOptions={[10, 20, 50]}
            itemLabel="movimientos"
          />
          </>
          )}
        </section>
      )}

      <FacturaComprobanteModal
        open={!!comprobanteModalMov}
        onClose={() => setComprobanteModalMov(null)}
        comprobanteUrl={comprobanteModalMov?.comprobante_url}
        numeroFactura={comprobanteModalMov?.numero_factura_proveedor}
        proveedor={comprobanteModalMov?.proveedor}
        productoNombre={comprobanteModalMov?.producto_nombre}
      />
    </div>
  );
}
