/* ─────────────────────────────────────────────
   OpenMotors — Editor de factura de una orden
   Separa MANO DE OBRA y REPUESTOS (inventario o manual/externo).
   Calcula totales en vivo y guarda la lista completa de detalles.
   Se usa al completar una orden y para editar repuestos después
   (incluso en órdenes ya completadas).
   ───────────────────────────────────────────── */
import { useEffect, useMemo, useState } from 'react';
import { Wrench, Package, Plus, Trash2, Search, X, CheckCircle, Gift } from 'lucide-react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import { useToast } from '../ui/Toast';
import { useTheme } from '../../lib/theme';
import { registrosApi, mantenimientosApi } from '../../lib/api';
import { fmtMoney, getErrorMsg } from '../../lib/utils';
import { hasMinSearch, matchesSearch } from '../../lib/search';
import SearchMinHint from '../ui/SearchMinHint';
import {
  CATEGORIAS_REPUESTO, buildManoDescripcion, buildRepuestoDescripcion,
  buildDescuentoPuntosDescripcion, cleanDescripcion, detalleCategoria, detalleKind,
  detalleCostoManual, parseDescuentoPuntos,
} from '../../lib/detalles';
import { puntosPorDescuentoUsd } from '../../lib/puntos';
import { extraerNombreAceiteDeItems, tiposMantenimientoEnTexto } from '../../lib/mantenimiento';
import type { Carro, RegistroDetalle, Producto, Usuario } from '../../types';

interface LineItem {
  uid:        string;
  kind:       'mano' | 'repuesto' | 'descuento';
  idProducto: number | null;   // null = mano de obra, repuesto manual o descuento
  nombre:     string;
  cantidad:   number;
  precio:     number;
  costo:      number;          // solo repuesto manual/externo: costo real de compra
  categoria:  string;          // solo repuesto manual
  puntos?:    number;          // solo descuento por puntos
  foto?:      string | null;   // foto del producto de inventario
}

interface DetalleDTO {
  idDetalleFactura?: number;
  descripcion?: string | null;
  cantidad?: number;
  precioUnitario?: number;
  subtotal?: number;
  idProducto?: number | null;
}

let _uid = 0;
const nextUid = () => `li_${++_uid}`;

interface Props {
  open: boolean;
  registro: RegistroDetalle | null;
  productos: Producto[];
  usuarios?: Usuario[];
  registros?: RegistroDetalle[];
  carros?: Carro[];

  onClose: () => void;
  onSaved: (total: number, completo: boolean) => void;
}

export default function FacturaEditor({
  open, registro, productos,
  onClose, onSaved,
}: Props) {
  const [theme] = useTheme();
  const isDark = theme === 'dark';
  const toast = useToast();

  const [items, setItems]     = useState<LineItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving]   = useState(false);
  const [prodOpen, setProdOpen] = useState(false);
  const [prodQuery, setProdQuery] = useState('');

  /* Los importes quedan bloqueados cuando hay pagos o la orden fue entregada. */
  const readOnly = (registro?.monto_pagado ?? 0) > 0 || registro?.estado === 3;

  /* Cargar los detalles existentes al abrir */
  useEffect(() => {
    if (!open || !registro) return;
    setItems([]);
    setProdOpen(false);
    setProdQuery('');
    const idFactura = registro.id_factura;
    if (!idFactura) return;
    setLoading(true);
    registrosApi.detalles(idFactura)
      .then(({ data }) => {
        const dtos = (data as DetalleDTO[]) ?? [];
        const mapped: LineItem[] = dtos.map(d => {
          const kind = detalleKind(d);
          const puntos = parseDescuentoPuntos(d.descripcion);
          return {
            uid: nextUid(),
            kind,
            idProducto: d.idProducto ?? null,
            nombre: cleanDescripcion(d.descripcion) || (kind === 'descuento' ? 'Descuento histórico' : kind === 'mano' ? 'Mano de obra' : 'Repuesto'),
            cantidad: d.cantidad ?? 1,
            precio: Number(d.precioUnitario ?? 0),
            costo: detalleCostoManual(d.descripcion),
            categoria: detalleCategoria(d.descripcion) ?? '',
            puntos,
          };
        });
        setItems(mapped);
      })
      .catch(() => { /* sin detalles aún → lista vacía */ })
      .finally(() => setLoading(false));
  }, [open, registro]);

  const totalMano = useMemo(
    () => items.filter(i => i.kind === 'mano').reduce((s, i) => s + i.precio * i.cantidad, 0),
    [items],
  );
  const totalRep = useMemo(
    () => items.filter(i => i.kind === 'repuesto').reduce((s, i) => s + i.precio * i.cantidad, 0),
    [items],
  );
  const totalDesc = useMemo(
    () => items.filter(i => i.kind === 'descuento').reduce((s, i) => s + i.precio * i.cantidad, 0),
    [items],
  );
  const subtotalAntesDescuento = totalMano + totalRep;
  const total = subtotalAntesDescuento + totalDesc;

  /* ── Helpers de edición ── */
  const addMano = () =>
    setItems(p => [...p, { uid: nextUid(), kind: 'mano', idProducto: null, nombre: '', cantidad: 1, precio: 0, costo: 0, categoria: '' }]);
  const addManual = () =>
    setItems(p => [...p, { uid: nextUid(), kind: 'repuesto', idProducto: null, nombre: '', cantidad: 1, precio: 0, costo: 0, categoria: 'nuevo' }]);
  const addProducto = (prod: Producto) => {
    setItems(p => [...p, {
      uid: nextUid(), kind: 'repuesto', idProducto: prod.id_producto,
      nombre: prod.nombre || prod.descripcion || 'Repuesto', cantidad: 1,
      precio: Number(prod.pvp ?? 0), costo: Number(prod.costo ?? 0), categoria: '',
      foto: prod.ruta_imagenproductos ?? null,
    }]);
    setProdOpen(false); setProdQuery('');
  };
  const patch = (uid: string, upd: Partial<LineItem>) =>
    setItems(p => p.map(i => i.uid === uid ? { ...i, ...upd } : i));
  const remove = (uid: string) => setItems(p => p.filter(i => i.uid !== uid));
  const prodsFiltrados = useMemo(() => {
    const searchActive = hasMinSearch(prodQuery);
    const base = productos.filter(p => p.activo !== false && ((p.stock_disponible ?? p.stock ?? 0) > 0 || searchActive));
    if (!searchActive) return base.slice(0, 30);
    return base.filter(p =>
      matchesSearch(prodQuery, [
        p.nombre,
        p.descripcion,
        p.codigo_personal,
        p.codigo_barras,
        p.codigo_distribuidor,
      ]),
    ).slice(0, 30);
  }, [productos, prodQuery]);

  /* ── Guardar ── */
  const guardar = async () => {
    if (!registro || readOnly) return;
    const limpios = items.filter(i => i.kind === 'descuento' || i.precio > 0 || i.idProducto != null);
    const cobrables = limpios.filter(i => i.kind !== 'descuento');
    if (cobrables.length === 0) {
      toast.error('Agrega al menos un ítem con precio (mano de obra o repuesto).');
      return;
    }
    for (const i of limpios) {
      if (i.cantidad <= 0) { toast.error('La cantidad debe ser mayor a 0.'); return; }
      if (i.kind === 'descuento') {
        if (i.precio >= 0 || (i.puntos ?? 0) < 100) {
          toast.error('El descuento histórico no es válido.');
          return;
        }
        continue;
      }
      if (i.idProducto == null && !i.nombre.trim()) {
        toast.error('Cada ítem manual necesita una descripción.'); return;
      }
    }
    if (total < 0) {
      toast.error('El cupón no puede dejar la factura en negativo.');
      return;
    }
    const dtos = limpios.map(i => {
      if (i.idProducto != null) {
        return {
          id_producto: i.idProducto,
          descripcion: i.nombre || 'Repuesto',
          cantidad: i.cantidad,
          precio_unitario: i.precio,
        };
      }
      if (i.kind === 'descuento') {
        const puntos = i.puntos ?? puntosPorDescuentoUsd(Math.abs(i.precio));
        return {
          id_producto: null,
          cantidad: 1,
          precio_unitario: i.precio,
          descripcion: buildDescuentoPuntosDescripcion(puntos),
        };
      }
      const descripcion = i.kind === 'mano'
        ? buildManoDescripcion(i.nombre || 'Mano de obra')
        : buildRepuestoDescripcion(i.nombre || 'Repuesto', i.categoria, i.costo);
      return { id_producto: null, cantidad: i.cantidad, precio_unitario: i.precio, descripcion };
    });

    setSaving(true);
    try {
      await registrosApi.guardarDetalles(registro.id_registro, dtos);

      /* Auto-registro de cambio de aceite al completar el trabajo si incluye aceite. */
      const idCarro = registro.id_vehiculo;
      const km = registro.kilometraje;
      const servicioQuedaCompletado = registro.estado >= 2;
      if (servicioQuedaCompletado && idCarro && km != null) {
        const nombresItems = items.map(item => {
          const prod = item.idProducto == null
            ? null
            : productos.find(p => p.id_producto === item.idProducto);
          return `${item.nombre} ${prod?.nombre ?? ''}`.trim();
        });
        const textoServicio = [
          ...nombresItems,
          registro.descripcion,
          registro.observaciones,
          registro.tipo_servicio,
        ].filter(Boolean).join(' ');
        const tiposARegistrar = tiposMantenimientoEnTexto(textoServicio);
        const aceiteUsado = extraerNombreAceiteDeItems(nombresItems);
        await Promise.all(tiposARegistrar.map(tipo =>
          mantenimientosApi.registrar({
            id_vehiculo: idCarro,
            tipo,
            km_servicio: km,
            aceite_utilizado: aceiteUsado,
            id_registro: registro.id_registro,
          })
        ));
      }

      toast.success('Comprobante actualizado');
      onSaved(total, false);
    } catch (err) {
      toast.error(getErrorMsg(err));
    } finally {
      setSaving(false);
    }
  };

  /* ── Tokens de tema ── */
  const surface = isDark ? 'rgba(255,255,255,0.03)' : '#F8F9FB';
  const border  = isDark ? 'rgba(255,255,255,0.08)' : '#E4E7EC';
  const txt     = isDark ? '#EBEBEB' : '#15151B';
  const muted   = isDark ? 'rgba(255,255,255,0.45)' : 'rgba(21,21,27,0.55)';

  const renderRow = (i: LineItem) => {
    const esInv = i.idProducto != null;
    const esDesc = i.kind === 'descuento';
    const showCosto = i.kind === 'repuesto' && !esInv && !esDesc;
    const sub = i.precio * i.cantidad;
    const rowColor = esDesc ? '#10B981' : i.kind === 'mano' ? '#3B82F6' : '#F59E0B';
    return (
      <div key={i.uid} className="rounded-xl p-3 mb-2 border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03]">
        <div className="flex items-center gap-2 mb-2">
          {esDesc
            ? <Gift size={14} color="#10B981" />
            : i.kind === 'mano'
              ? <Wrench size={14} color="#3B82F6" />
              : <Package size={14} color="#F59E0B" />}
          <span style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: rowColor }}>
            {esDesc ? `Descuento histórico` : i.kind === 'mano' ? 'Mano de obra' : esInv ? 'Repuesto · inventario' : 'Repuesto manual'}
          </span>
          {!readOnly && (
            <button
              type="button"
              onClick={() => { if (window.confirm('¿Quitar este ítem?')) remove(i.uid); }}
              className="ml-auto inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors cursor-pointer"
              title="Quitar"
              aria-label="Quitar ítem"
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>

        {/* Descripción */}
        {esInv ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            {i.foto ? (
              <img src={i.foto} alt={i.nombre}
                style={{ width: 44, height: 44, borderRadius: 8, objectFit: 'cover', flexShrink: 0, border: `1px solid ${border}` }} />
            ) : (
              <div style={{ width: 44, height: 44, borderRadius: 8, background: isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Package size={18} color={muted} />
              </div>
            )}
            <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: txt }}>{i.nombre}</p>
          </div>
        ) : esDesc ? (
          <div style={{ background: isDark ? 'rgba(16,185,129,0.08)' : '#ECFDF5', border: `1px solid ${isDark ? 'rgba(16,185,129,0.2)' : '#BBF7D0'}`, borderRadius: 8, padding: '8px 10px', marginBottom: 8 }}>
            <p style={{ margin: 0, fontSize: 13, fontWeight: 800, color: rowColor }}>{i.nombre}</p>
            <p style={{ margin: '2px 0 0', fontSize: 11, color: muted }}>Canje aplicado a esta factura</p>
          </div>
        ) : (
          <input
            value={i.nombre}
            disabled={readOnly}
            onChange={e => patch(i.uid, { nombre: e.target.value })}
            placeholder={i.kind === 'mano' ? 'Ej. Mano de obra: cambio de aceite' : 'Ej. Pastillas de freno (compra externa)'}
            className="gm-input-d w-full min-h-[44px] mb-2"
          />
        )}

        {/* Categoría (solo repuesto manual) */}
        {i.kind === 'repuesto' && !esInv && (
          <select
            aria-label="Categoría del repuesto"
            value={i.categoria}
            disabled={readOnly}
            onChange={e => patch(i.uid, { categoria: e.target.value })}
            className="gm-select-d w-full min-h-[44px] mb-2"
          >
            {i.categoria === '' && <option value="">Sin categoría</option>}
            {CATEGORIAS_REPUESTO.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        )}

        {/* Cantidad · costo · PVP · subtotal */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-end">
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 min-w-0">
            <span>Cant.</span>
            <input
              type="number" min={1} value={i.cantidad}
              disabled={readOnly || esDesc}
              onChange={e => patch(i.uid, { cantidad: Math.max(1, parseInt(e.target.value) || 1) })}
              className="gm-input-d w-full min-h-[44px] mt-1 tabular-nums"
            />
          </label>
          {showCosto && (
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 min-w-0">
              <span>Costo</span>
              <input
                type="number" min={0} step="0.01" value={i.costo}
                disabled={readOnly}
                onChange={e => patch(i.uid, { costo: Math.max(0, parseFloat(e.target.value) || 0) })}
                className="gm-input-d w-full min-h-[44px] mt-1 tabular-nums"
                title="Cuanto te cuesta comprar este repuesto"
              />
            </label>
          )}
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 min-w-0">
            <span>{i.kind === 'repuesto' && !esInv ? 'PVP' : '$ c/u'}</span>
            <input
              type="number" min={0} step="0.01" value={i.precio}
              disabled={esInv || readOnly || esDesc}
              onChange={e => patch(i.uid, { precio: Math.max(0, parseFloat(e.target.value) || 0) })}
              className="gm-input-d w-full min-h-[44px] mt-1 tabular-nums"
              title={esInv ? 'Precio tomado del inventario (PVP)' : undefined}
            />
          </label>
          <div className={`flex flex-col justify-center text-right min-w-0 min-h-[44px] ${showCosto ? '' : 'col-span-2 sm:col-span-2'}`}>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Subtotal</span>
            <span className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">{fmtMoney(sub)}</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={readOnly ? 'Comprobante · solo lectura' : 'Mano de obra y repuestos'}
      size="lg"
      footer={
        readOnly ? (
          <Button onClick={onClose}>Cerrar</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>Cancelar</Button>
            <Button onClick={guardar} loading={saving} disabled={items.length === 0}>
              <CheckCircle size={14} /> Guardar comprobante
            </Button>
          </>
        )
      }
    >
      {registro && (
        <div className="space-y-3">
          {/* Cabecera de la orden */}
          <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: 10, padding: '10px 12px' }}>
            <p style={{ margin: 0, fontSize: 13, fontWeight: 800, color: txt }}>{registro.marca_vehiculo} {registro.modelo_vehiculo}</p>
            <p style={{ margin: '2px 0 0', fontSize: 11, color: muted }}>
              <span className="plate-tag">{registro.placa}</span> · {registro.tipo_servicio} · {registro.nombre_cliente}
            </p>
          </div>

          {(registro.descripcion || registro.observaciones || registro.kilometraje != null) && (
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: 10, padding: '10px 12px' }}>
              <p style={{ margin: '0 0 6px', fontSize: 10, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.12em', color: muted }}>
                Ingreso y observaciones
              </p>
              {registro.descripcion && (
                <p style={{ margin: 0, fontSize: 12, lineHeight: 1.45, color: txt }}>{registro.descripcion}</p>
              )}
              {registro.observaciones && registro.observaciones !== registro.descripcion && (
                <p style={{ margin: '5px 0 0', fontSize: 12, lineHeight: 1.45, color: txt }}>{registro.observaciones}</p>
              )}
              {registro.kilometraje != null && (
                <p style={{ margin: '6px 0 0', fontSize: 11, color: muted }}>Km de ingreso: {registro.kilometraje.toLocaleString('es-EC')} km</p>
              )}
            </div>
          )}

          {/* Aviso de factura emitida */}
          {readOnly && (
            <div style={{ background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.25)', borderRadius: 10, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
              <CheckCircle size={15} color="#10B981" />
              <span style={{ fontSize: 12, color: isDark ? 'rgba(255,255,255,0.7)' : 'rgba(21,21,27,0.7)' }}>
                Esta factura ya fue emitida. Solo puedes ver el detalle; no se puede modificar.
              </span>
            </div>
          )}



          {/* Botones para agregar */}
          {!readOnly && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={addMano}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold border border-blue-500/35 bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 transition-colors cursor-pointer"
              >
                <Wrench size={14} /> Mano de obra
              </button>
              <button
                type="button"
                onClick={() => { setProdOpen(v => !v); setProdQuery(''); }}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold border border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-400 hover:bg-amber-500/20 transition-colors cursor-pointer"
              >
                <Package size={14} /> Repuesto inventario
              </button>
              <button
                type="button"
                onClick={addManual}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors cursor-pointer"
              >
                <Plus size={14} /> Repuesto manual
              </button>
            </div>
          )}

          {/* Buscador de productos del inventario */}
          {prodOpen && (
            <div className="rounded-xl p-2.5 border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03]">
              <div className="mb-2">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    autoFocus value={prodQuery} onChange={e => setProdQuery(e.target.value)}
                    placeholder="Buscar repuesto por nombre o código…"
                    className="gm-input-d w-full min-h-[44px] has-prefix has-suffix"
                  />
                  <button
                    type="button"
                    onClick={() => setProdOpen(false)}
                    aria-label="Cerrar buscador de repuestos"
                    className="absolute right-0.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    <X size={15} />
                  </button>
                </div>
                <SearchMinHint query={prodQuery} />
              </div>
              <div style={{ maxHeight: 200, overflowY: 'auto' }}>
                {prodsFiltrados.length === 0 ? (
                  <p style={{ fontSize: 12, color: muted, textAlign: 'center', padding: '12px 0' }}>
                    {hasMinSearch(prodQuery) ? 'Sin coincidencias en inventario' : 'Sin productos disponibles'}
                  </p>
                ) : prodsFiltrados.map(p => (
                  <button
                    type="button"
                    key={p.id_producto}
                    onClick={() => addProducto(p)}
                    className="w-full text-left flex items-center gap-2.5 px-2.5 py-2.5 min-h-[44px] border-b border-slate-200 dark:border-white/10 last:border-b-0 hover:bg-slate-100 dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
                  >
                    {p.ruta_imagenproductos ? (
                      <img src={p.ruta_imagenproductos} alt={p.nombre}
                        style={{ width: 40, height: 40, borderRadius: 8, objectFit: 'cover', flexShrink: 0, border: `1px solid ${border}` }} />
                    ) : (
                      <div style={{ width: 40, height: 40, borderRadius: 8, background: isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <Package size={16} color={muted} />
                      </div>
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: txt, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.nombre || p.descripcion}</p>
                      <p style={{ margin: 0, fontSize: 11, color: muted }}>
                        {p.codigo_personal} · Disp. {p.stock_disponible ?? Math.max(0, (p.stock ?? 0) - (p.stock_reservado ?? 0))}
                        {(p.stock_reservado ?? 0) > 0 ? ` (Res. ${p.stock_reservado})` : ''}
                      </p>
                    </div>
                    <span style={{ fontSize: 13, fontWeight: 800, color: '#10B981' }}>{fmtMoney(Number(p.pvp ?? 0))}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Lista de ítems */}
          {loading ? (
            <p style={{ fontSize: 13, color: muted, textAlign: 'center', padding: '16px 0' }}>Cargando factura…</p>
          ) : items.length === 0 ? (
            <p style={{ fontSize: 13, color: muted, textAlign: 'center', padding: '16px 0' }}>
              {readOnly ? 'Esta factura no tiene ítems registrados.' : 'Agrega mano de obra y repuestos. El total se calcula solo.'}
            </p>
          ) : (
            <div>{items.map(renderRow)}</div>
          )}

          {/* Totales separados */}
          <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: 10, padding: '12px 14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ fontSize: 12, color: muted, display: 'flex', alignItems: 'center', gap: 6 }}><Wrench size={12} color="#3B82F6" /> Mano de obra</span>
              <span style={{ fontSize: 13, fontWeight: 700, color: txt }}>{fmtMoney(totalMano)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontSize: 12, color: muted, display: 'flex', alignItems: 'center', gap: 6 }}><Package size={12} color="#F59E0B" /> Repuestos</span>
              <span style={{ fontSize: 13, fontWeight: 700, color: txt }}>{fmtMoney(totalRep)}</span>
            </div>
            {totalDesc !== 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 12, color: muted, display: 'flex', alignItems: 'center', gap: 6 }}><Gift size={12} color="#10B981" /> Descuento histórico</span>
                <span style={{ fontSize: 13, fontWeight: 800, color: '#10B981' }}>{fmtMoney(totalDesc)}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 8, borderTop: `1px solid ${border}` }}>
              <span style={{ fontSize: 13, fontWeight: 800, color: txt }}>TOTAL</span>
              <span style={{ fontSize: 18, fontWeight: 900, color: '#E11428' }}>{fmtMoney(total)}</span>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
