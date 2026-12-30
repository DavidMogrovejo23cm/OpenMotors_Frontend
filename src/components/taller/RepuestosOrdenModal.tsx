import { useEffect, useMemo, useRef, useState } from 'react';
import { Package, ScanBarcode, Search, X } from 'lucide-react';
import { productosApi } from '../../lib/api';
import { kardexApi, tallerApi, type Flujo } from '../../lib/tallerApi';
import { filtrarRepuestosOrden, sanitizeNumericInput } from '../../lib/ordenFormHelpers';
import { hasMinSearch } from '../../lib/search';
import type { Producto } from '../../types';
import { getErrorMsg, fmtMoney } from '../../lib/utils';
import BarcodeCamera from '../inventory/BarcodeCamera';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import SearchMinHint from '../ui/SearchMinHint';

type RepuestosOrdenModalProps = {
  flow: Flujo;
  productos?: Producto[];
  onClose: () => void;
} & (
  | {
      modo: 'agregar';
      onSelect: (producto: Producto, cantidad: number) => void;
      onSaved?: never;
    }
  | {
      modo: 'agregar' | 'salida' | 'devolucion';
      onSelect?: never;
      onSaved: () => Promise<void>;
    }
);

export default function RepuestosOrdenModal({
  flow,
  modo,
  productos: productosProp,
  onClose,
  onSaved,
  onSelect,
}: RepuestosOrdenModalProps) {
  const [codigo, setCodigo] = useState('');
  const [producto, setProducto] = useState<Producto | null>(null);
  const [cantidad, setCantidad] = useState('1');
  const [motivo, setMotivo] = useState('');
  const [camara, setCamara] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [catalogoLocal, setCatalogoLocal] = useState<Producto[]>(productosProp ?? []);
  const lock = useRef(false);
  const operacion = useRef(crypto.randomUUID());

  const reg = flow.registro;
  const budget = flow.presupuestos[0];

  useEffect(() => {
    if (productosProp && productosProp.length > 0) {
      setCatalogoLocal(productosProp);
      return;
    }
    let cancelled = false;
    productosApi
      .list()
      .then(res => {
        if (!cancelled && Array.isArray(res.data)) {
          setCatalogoLocal(res.data as Producto[]);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [productosProp]);

  const consumidosMap = useMemo(() => {
    const map = new Map<number, number>();
    (flow.repuestos_consumidos ?? []).forEach(it => {
      if (it.cantidad_consumida > 0) map.set(it.id_producto, it.cantidad_consumida);
    });
    return map;
  }, [flow.repuestos_consumidos]);

  const aprobadosPendientesIds = useMemo(() => {
    const ids = new Set<number>();
    const aprobadosPorProd = new Map<number, number>();
    if (budget && ['APROBADO_TOTAL', 'APROBADO_PARCIAL'].includes(budget.estado)) {
      budget.items
        .filter(it => it.id_producto && it.estado_aprobacion === 'APROBADO')
        .forEach(it => {
          const pid = it.id_producto!;
          aprobadosPorProd.set(pid, (aprobadosPorProd.get(pid) ?? 0) + Number(it.cantidad));
        });
    }
    flow.danos
      .filter(it => it.id_producto && it.estado === 'APROBADO')
      .forEach(it => {
        const pid = it.id_producto!;
        aprobadosPorProd.set(pid, (aprobadosPorProd.get(pid) ?? 0) + 1);
      });
    aprobadosPorProd.forEach((cant, pid) => {
      if (cant - (consumidosMap.get(pid) ?? 0) > 0) ids.add(pid);
    });
    return ids;
  }, [budget, flow.danos, consumidosMap]);

  const consumidosIds = useMemo(() => new Set(consumidosMap.keys()), [consumidosMap]);

  const sugerenciasYResultados = useMemo(
    () =>
      filtrarRepuestosOrden(catalogoLocal, codigo, {
        modo,
        consumidosIds,
        aprobadosPendientesIds,
        sugerenciasLimite: 3,
        resultadosLimite: 8,
      }),
    [catalogoLocal, codigo, modo, consumidosIds, aprobadosPendientesIds],
  );

  const consumido = producto ? (consumidosMap.get(producto.id_producto) ?? 0) : 0;
  const aprobado =
    producto && budget && ['APROBADO_TOTAL', 'APROBADO_PARCIAL'].includes(budget.estado)
      ? budget.items
          .filter(it => it.id_producto === producto.id_producto && it.estado_aprobacion === 'APROBADO')
          .reduce((s, it) => s + Number(it.cantidad), 0)
      : 0;
  const adicionales = producto
    ? flow.danos.filter(it => it.id_producto === producto.id_producto && it.estado === 'APROBADO').length
    : 0;
  const disponible = Math.max(0, aprobado + adicionales - consumido);

  const seleccionarProducto = (p: Producto) => {
    setError('');
    setCamara(false);
    setProducto(p);
    setCodigo(p.codigo_barras?.trim() || p.codigo_personal?.trim() || p.nombre);
    setCantidad('1');
    operacion.current = crypto.randomUUID();
  };

  const buscar = async (texto: string, desdeEscaner = false) => {
    const q = texto.trim();
    if (!q || lock.current) return;

    // Si el usuario escribió nombre o código desde el teclado y hay coincidencia exacta/única en catálogo local
    if (!desdeEscaner) {
      const qLower = q.toLowerCase();
      const exacto = catalogoLocal.find(
        p =>
          p.activo !== false &&
          ((p.codigo_barras && p.codigo_barras.trim().toLowerCase() === qLower) ||
            (p.codigo_personal && p.codigo_personal.trim().toLowerCase() === qLower)),
      );
      if (exacto) {
        seleccionarProducto(exacto);
        return;
      }
      if (hasMinSearch(q) && sugerenciasYResultados.length === 1) {
        seleccionarProducto(sugerenciasYResultados[0]);
        return;
      }
      if (hasMinSearch(q) && sugerenciasYResultados.length > 1) {
        // Hay varias coincidencias por nombre/código: el usuario elige en la lista visible
        setError('');
        setProducto(null);
        return;
      }
    }

    lock.current = true;
    setBusy(true);
    setError('');
    setProducto(null);
    setCamara(false);
    try {
      const { data } = await kardexApi.buscar(q);
      if (!data.producto || !data.encontrado || data.desactivado) {
        throw new Error(data.mensaje || 'No se encontró un repuesto activo con ese código o nombre.');
      }
      setCodigo(q);
      setProducto(data.producto);
      setCantidad('1');
      operacion.current = crypto.randomUUID();
    } catch (e) {
      setError(getErrorMsg(e));
    } finally {
      setBusy(false);
      lock.current = false;
    }
  };

  const guardar = async (nuevo: boolean) => {
    if (lock.current || !producto) return;
    const n = Number(cantidad);
    if (!Number.isSafeInteger(n) || n <= 0) {
      setError('Ingresa una cantidad entera mayor a cero.');
      return;
    }
    if (onSelect) {
      onSelect(producto, n);
      onClose();
      return;
    }
    if (modo === 'devolucion' && n > consumido) {
      setError(`Puedes devolver hasta ${consumido} unidades.`);
      return;
    }
    if (!nuevo && modo !== 'devolucion' && n > disponible) {
      setError(`Quedan ${disponible} unidades aprobadas por retirar.`);
      return;
    }
    if (modo === 'devolucion' && motivo.trim().length < 2) {
      setError('Indica el motivo de la devolución.');
      return;
    }
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      if (nuevo) {
        await tallerApi.utilizarRepuesto(reg.id_registro, {
          id_producto: producto.id_producto,
          cantidad: n,
          id_operacion: operacion.current,
        });
      } else {
        const codigoEnvio =
          producto.codigo_barras?.trim() || producto.codigo_personal?.trim() || codigo.trim();
        await kardexApi.mover(modo === 'devolucion', {
          codigo_barras: codigoEnvio,
          cantidad: n,
          id_registro: reg.id_registro,
          origen: modo === 'devolucion' ? 'DEVOLUCION_TALLER' : 'TALLER_ORDEN',
          motivo: motivo.trim() || 'Repuesto utilizado en orden de trabajo',
          id_operacion: operacion.current,
        });
      }
      await onSaved?.();
      onClose();
    } catch (e) {
      setError(getErrorMsg(e));
    } finally {
      setBusy(false);
      lock.current = false;
    }
  };

  const stockDisponibleProd = (p: Producto) =>
    p.stock_disponible ?? Math.max(0, Number(p.stock ?? 0) - Number(p.stock_reservado ?? 0));

  const mostrandoSugerencias = !hasMinSearch(codigo);

  return (
    <Modal
      open
      dismissible={!busy}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={
        modo === 'devolucion'
          ? 'Devolver repuestos'
          : modo === 'salida'
            ? 'Retirar repuestos aprobados'
            : 'Agregar repuestos al trabajo'
      }
      description="Busca por nombre, código personal o código de barras, o escanea con la cámara."
      size="md"
    >
      <div className="space-y-4">
        {!camara && (
          <>
            <form
              className="flex flex-col min-[360px]:flex-row gap-2"
              onSubmit={e => {
                e.preventDefault();
                void buscar(codigo, false);
              }}
            >
              <div className="search-d flex-1 min-w-0">
                <Search size={14} aria-hidden="true" />
                <input
                  className="gm-input-d w-full"
                  aria-label="Buscar repuesto por nombre, código personal o código de barras"
                  placeholder="Nombre, código personal o código de barras…"
                  value={codigo}
                  disabled={busy}
                  onChange={e => {
                    setCodigo(e.target.value);
                    setProducto(null);
                    setError('');
                  }}
                />
                {codigo && !busy && (
                  <button
                    type="button"
                    onClick={() => {
                      setCodigo('');
                      setProducto(null);
                      setError('');
                    }}
                    aria-label="Limpiar búsqueda"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
              <Button type="submit" disabled={busy || !codigo.trim()}>
                Buscar
              </Button>
            </form>
            <SearchMinHint query={codigo} className="!mt-0" />

            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              icon={<ScanBarcode size={16} />}
              onClick={() => setCamara(true)}
            >
              Escanear código
            </Button>
          </>
        )}

        {camara && (
          <BarcodeCamera
            onRead={code => {
              setCodigo(code);
              void buscar(code, true);
            }}
            onClose={() => setCamara(false)}
          />
        )}

        {error && (
          <p
            role="alert"
            className="text-xs font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/30 rounded-lg px-3 py-2"
          >
            {error}
          </p>
        )}

        {/* Sugerencias iniciales (3 opciones) o coincidencias de búsqueda */}
        {!producto && !camara && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {mostrandoSugerencias
                ? 'Sugerencias de repuestos en bodega'
                : `Coincidencias (${sugerenciasYResultados.length})`}
            </p>
            {sugerenciasYResultados.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 rounded-xl border border-dashed border-slate-300 dark:border-white/15 px-3.5 py-3">
                {mostrandoSugerencias
                  ? 'No hay repuestos disponibles para sugerir en este modo.'
                  : 'Sin coincidencias en bodega. Puedes pulsar Buscar o escanear el código.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden bg-white dark:bg-[#1C2330]">
                {sugerenciasYResultados.map(p => {
                  const disp = stockDisponibleProd(p);
                  return (
                    <button
                      key={p.id_producto}
                      type="button"
                      disabled={busy}
                      onClick={() => seleccionarProducto(p)}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-white/[0.06] transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex items-start gap-2.5">
                        <Package size={15} className="text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {p.nombre}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                            {p.codigo_personal || 'SIN CÓD.'}
                            {p.codigo_barras ? ` · Barras: ${p.codigo_barras}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          {fmtMoney(p.pvp)}
                        </p>
                        <p className={`text-[11px] font-semibold ${disp > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                          Disp: {disp}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Repuesto seleccionado */}
        {producto && (
          <div className="space-y-3 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/70 dark:bg-white/[0.03] p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold text-slate-900 dark:text-white">
                  {producto.nombre} · {fmtMoney(producto.pvp)}
                </p>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {producto.codigo_personal}
                  {producto.codigo_barras ? ` · Barras: ${producto.codigo_barras}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setProducto(null);
                  setCodigo('');
                  setError('');
                }}
                className="min-h-[44px] px-3 inline-flex items-center rounded-lg text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/10 shrink-0"
              >
                Cambiar
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300">
              Disponibles en bodega: <strong>{stockDisponibleProd(producto)}</strong> · Utilizados:{' '}
              <strong>{consumido}</strong> · Aprobados pendientes de retiro: <strong>{disponible}</strong>
            </p>

            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Cantidad
              <input
                className="gm-input-d block w-full mt-1"
                type="text"
                inputMode="numeric"
                placeholder="1"
                value={cantidad}
                disabled={busy}
                onChange={e => {
                  setCantidad(sanitizeNumericInput(e.target.value, false));
                  operacion.current = crypto.randomUUID();
                }}
              />
            </label>

            {modo === 'devolucion' && (
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Motivo de devolución
                <input
                  className="gm-input-d block w-full mt-1"
                  value={motivo}
                  disabled={busy}
                  placeholder="Ej. Repuesto sobrante o no compatible"
                  onChange={e => {
                    setMotivo(e.target.value);
                    operacion.current = crypto.randomUUID();
                  }}
                />
              </label>
            )}

            {onSelect ? (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                El repuesto se agregará al borrador. Las existencias se actualizan al guardar y aprobar el presupuesto.
              </p>
            ) : modo === 'agregar' && (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Agregar unidades nuevas las aprueba, las retira de bodega y las suma al presupuesto. Si ya están aprobadas, usa «Retirar aprobadas».
              </p>
            )}
            {modo === 'devolucion' && (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                La devolución reintegra las existencias y descuenta estas unidades del presupuesto.
              </p>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              {onSelect && (
                <Button onClick={() => guardar(true)}>Agregar al presupuesto</Button>
              )}
              {!onSelect && (modo !== 'agregar' || disponible > 0) && (
                <Button loading={busy} onClick={() => guardar(false)}>
                  {modo === 'devolucion' ? 'Confirmar devolución' : 'Retirar aprobadas'}
                </Button>
              )}
              {!onSelect && modo === 'agregar' && (
                <Button
                  loading={busy}
                  variant={disponible > 0 ? 'secondary' : 'primary'}
                  onClick={() => guardar(true)}
                >
                  Agregar unidades nuevas y utilizar
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
