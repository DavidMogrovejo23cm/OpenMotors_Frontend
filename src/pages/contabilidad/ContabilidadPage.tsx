import { cobrosDeOrdenes } from '../../lib/utils';
import { distribuirCobro } from '../../lib/cobros';
/* ─────────────────────────────────────────────
   OpenMotors — Contabilidad del Negocio
   Filtros: Día · Semana · Mes · Año · Todo
   ───────────────────────────────────────────── */

import { useEffect, useState, useMemo, useCallback, useRef, useLayoutEffect } from 'react';
import { sanitizarMatrizAoa } from '../../lib/excelSafe';
import {
  TrendingUp, DollarSign, Wallet, Plus, Trash2,
  ArrowUpRight, ArrowDownRight, BarChart2, Receipt, Calendar,
  Download, TrendingDown, Target, Activity, Printer, MoreVertical, AlertTriangle,
} from 'lucide-react';
import {
  ComposedChart, Bar, Line, XAxis, YAxis, Tooltip,
  CartesianGrid, ReferenceLine,
} from 'recharts';
import { registrosApi, pagosEmpleadoApi, usuariosApi, productosApi, detallesFacturaApi, facturasApi, proveedorContactosApi, finanzasApi, type PagoEmpleadoAPI, type CategoriaMovimientoAPI } from '../../lib/api';
import CajaPanel from '../../components/contabilidad/CajaPanel';
import { useAuth } from '../../contexts/AuthContext';
import { detalleCostoManual, detalleKind, type DetalleLike } from '../../lib/detalles';

type DetalleFila = DetalleLike;
import { fmtMoney, fmtDate, fmtDateTime, getErrorMsg, localDay, toIsoStr, escapeHtml, formatMetodoPago, normalizeMetodoPago, compararMovimientosCronologicoDesc } from '../../lib/utils';
import { hasMinSearch, matchesSearch } from '../../lib/search';
import SearchMinHint from '../../components/ui/SearchMinHint';
import { useToast } from '../../components/ui/Toast';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import { StateBlock } from '../../components/ui/WorkshopUI';
import type { RegistroDetalle, Usuario, Producto, Factura } from '../../types';
import { usePageEntrance } from '../../hooks/useGsap';
import { useTheme } from '../../lib/theme';

const MES_LABELS = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const MES_SHORT  = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
const CONCEPTOS_GASTO = ['Servicio externo', 'Alquiler', 'Sueldo', 'Bono', 'Anticipo', 'Otro'];
const esCompraInventario = (nombre: string) => nombre.trim().toLowerCase() === 'compra inventario';

type FiltroTipo = 'dia' | 'semana' | 'mes' | 'anio' | 'todo';
type ProveedorContacto = { codigo: string; nombre?: string | null; telefono?: string | null; email?: string | null; producto?: string | null };
type VentaDirectaInfo = { resumen: string; detalle: string; producto: string; proveedor: string; cantidad: number; codigoProducto: string };

function detalleIdProducto(d: DetalleFila): number | null {
  const id = d.idProducto ?? (d as { id_producto?: number | null }).id_producto ?? null;
  return id == null ? null : Number(id);
}

function redondearDinero(valor: number): number {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

function totalCanonico(detalles: DetalleFila[] | undefined, respaldo: number | null | undefined): number {
  if (detalles?.length) {
    return redondearDinero(detalles.reduce((s, d) => s + Number(d.subtotal ?? 0), 0));
  }
  return redondearDinero(Number(respaldo ?? 0));
}

function productoVentaLabel(p?: Producto | null, fallback?: string | null): string {
  return (p?.nombre || fallback || 'Producto sin nombre').trim();
}

function proveedorVentaLabel(p: Producto | undefined, proveedores: Map<string, ProveedorContacto>): string {
  const codigo = (p?.codigo_proveedor || '').trim();
  if (!codigo) return 'Proveedor sin codigo';
  const contacto = proveedores.get(codigo);
  const nombre = (contacto?.nombre || '').trim();
  return nombre ? `${nombre} (${codigo})` : `Proveedor ${codigo}`;
}

function codigoProductoLabel(p?: Producto): string {
  return (p?.codigo_personal || p?.codigo_proveedor || '').trim();
}

function ventaDirectaInfo(
  idFactura: number,
  detalles: DetalleFila[] | undefined,
  productos: Producto[],
  proveedores: Map<string, ProveedorContacto>
): VentaDirectaInfo {
  const detalle = detalles?.[0];
  const idProd = detalle ? detalleIdProducto(detalle) : null;
  const producto = idProd != null ? productos.find(p => p.id_producto === idProd) : undefined;
  const cantidad = Number(detalle?.cantidad ?? 1);
  const nombreProducto = productoVentaLabel(producto, detalle?.descripcion);
  const proveedor = proveedorVentaLabel(producto, proveedores);
  const codigo = codigoProductoLabel(producto);
  const ref = `FAC-${String(idFactura).padStart(5, '0')}`;
  const piezas = [
    'Venta mostrador',
    `${cantidad}x ${nombreProducto}`,
    proveedor,
    codigo ? `Cod. ${codigo}` : '',
    `Ref. ${ref}`,
  ].filter(Boolean);
  return {
    resumen: piezas.join(' · '),
    detalle: piezas.join(' | '),
    producto: nombreProducto,
    proveedor,
    cantidad,
    codigoProducto: codigo,
  };
}

function getWeekRange(dateStr: string): [string, string] {
  const safe = /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr : localDay(new Date());
  const d   = new Date(safe + 'T12:00:00');
  if (Number.isNaN(d.getTime())) {
    const today = localDay(new Date());
    return [today, today];
  }
  const day = d.getDay();
  const mon = new Date(d);
  mon.setDate(d.getDate() - (day === 0 ? 6 : day - 1));
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  return [localDay(mon), localDay(sun)];
}

function weekLabel(dateStr: string): string {
  const [mon, sun] = getWeekRange(dateStr);
  const fm = new Date(mon + 'T12:00:00');
  const fs = new Date(sun + 'T12:00:00');
  const opts: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short' };
  return `${fm.toLocaleDateString('es-EC', opts)} – ${fs.toLocaleDateString('es-EC', opts)}`;
}

/* ─── Tooltip personalizado ─── */
function ChartTip({ active, payload, label, isDark }: {
  active?:boolean; payload?:{name:string;value:number;color:string}[]; label?:string; isDark?:boolean;
}) {
  if (!active || !payload?.length) return null;
  const ing = payload.find(p => p.name === 'Ingresos');
  const gas = payload.find(p => p.name === 'Gastos');
  const bal = payload.find(p => p.name === 'Balance');
  const dark = isDark !== false;
  return (
    <div className="rounded-xl px-4 py-3 text-xs font-semibold"
         style={{
           background:   dark ? '#1A1A24' : '#FFFFFF',
           border:       dark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #E4E7EC',
           boxShadow:    dark ? '0 8px 24px rgba(0,0,0,0.4)' : '0 8px 24px rgba(0,0,0,0.12)',
           color:        dark ? 'rgba(255,255,255,0.7)' : 'rgba(21,21,27,0.7)',
         }}>
      <p className="font-black mb-2 uppercase tracking-widest text-[10px]">{label}</p>
      {ing && <p style={{ color:'var(--om-success)' }}>↑ Ingresos: {fmtMoney(ing.value)}</p>}
      {gas && <p style={{ color:'var(--om-danger)' }}>↓ Gastos: {fmtMoney(gas.value)}</p>}
      {bal && (
        <p
          className={`mt-1.5 pt-1.5 border-t ${(bal.value ?? 0) >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-rose-400'}`}
          style={{ borderColor: dark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)' }}
        >
          = Balance: {fmtMoney(bal.value)}
        </p>
      )}
    </div>
  );
}

type MetodoKey = ReturnType<typeof normalizeMetodoPago>;

function MetodoPagoBadge({ metodo, metodoRaw }: { metodo: string; metodoRaw: MetodoKey }) {
  const cls =
    metodoRaw === 'EFECTIVO'
      ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
      : metodoRaw === 'TRANSFERENCIA'
        ? 'bg-blue-500/12 text-blue-700 dark:text-blue-300 border-blue-500/25'
        : metodoRaw === 'TARJETA'
          ? 'bg-purple-500/12 text-purple-700 dark:text-purple-300 border-purple-500/25'
          : 'bg-slate-500/10 text-[var(--om-muted)] border-[var(--om-border)]';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${cls}`}>
      {metodo}
    </span>
  );
}

type MovimientoRow = {
  tipo: 'ingreso' | 'gasto';
  categoria: string;
  fecha: string;
  desc: string;
  cliente?: string;
  monto: number;
  id: number;
  ordenTie?: number;
  id_pago?: number;
  metodoRaw: MetodoKey;
  metodo: string;
};

function MovimientoMobileCard({
  m,
  onDelete,
  deleting = false,
}: {
  m: MovimientoRow;
  onDelete?: (idPago: number) => void;
  deleting?: boolean;
}) {
  return (
    <article className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02] p-3.5 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-[var(--om-muted)]">{fmtDateTime(m.fecha)} · {m.categoria}</p>
          <p className="text-sm font-semibold dark:text-white/90 text-slate-900 mt-0.5 break-words">{m.desc}</p>
          {m.cliente && (
            <p className="text-xs text-[var(--om-muted)] mt-0.5 truncate">{m.cliente}</p>
          )}
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          {m.tipo === 'ingreso' ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
              <ArrowUpRight size={10}/> Ingreso
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-red-700 dark:text-rose-400 bg-red-500/10 px-2 py-0.5 rounded-full">
              <ArrowDownRight size={10}/> Gasto
            </span>
          )}
          <MetodoPagoBadge metodo={m.metodo} metodoRaw={m.metodoRaw} />
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/60 dark:border-white/[0.06]">
        <span className={`font-black tabular-nums text-base ${m.tipo==='ingreso'?'text-emerald-700 dark:text-emerald-400':'text-red-700 dark:text-rose-400'}`}>
          {m.tipo==='ingreso'?'+':'-'}{fmtMoney(m.monto)}
        </span>
        {onDelete && m.id_pago != null && (
          <button
            type="button"
            disabled={deleting}
            onClick={() => onDelete(m.id_pago!)}
            className="icon-btn danger min-h-[44px] min-w-[44px] disabled:opacity-40"
            title="Eliminar gasto"
            aria-label="Eliminar gasto"
          >
            <Trash2 size={14}/>
          </button>
        )}
      </div>
    </article>
  );
}

/* ─── Gráfica de negocio profesional con Recharts ───
   Usa ancho explícito medido con ResizeObserver para garantizar
   visibilidad en Android WebView (Capacitor APK) donde
   ResponsiveContainer a veces recibe ancho 0 del layout.         */
function BusinessChart({ ingresos, gastos, labels, isDark, active = true }: {
  ingresos: number[]; gastos: number[]; labels: string[]; isDark: boolean; active?: boolean;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [cw, setCw] = useState(0);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || el.offsetWidth || el.getBoundingClientRect().width;
      if (w > 0) setCw(Math.floor(w));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    /* Fallback: si el layout del WebView no dispara ResizeObserver de inmediato */
    const t = setTimeout(measure, 120);
    return () => { ro.disconnect(); clearTimeout(t); };
  }, [active]);

  const data = labels.map((name, i) => ({
    name,
    Ingresos: ingresos[i] ?? 0,
    Gastos:   gastos[i]   ?? 0,
    Balance:  (ingresos[i] ?? 0) - (gastos[i] ?? 0),
  }));
  const hasData = data.some(d => d.Ingresos > 0 || d.Gastos > 0);
  const tickColor = 'var(--om-muted)';
  const gridColor = isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
  const zeroColor = isDark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.12)';
  const isNarrow = cw > 0 && cw < 420;
  const chartHeight = isNarrow ? 200 : 240;
  const chartMargin = isNarrow ? { top: 8, right: 6, left: 0, bottom: 0 } : { top: 8, right: 12, left: 4, bottom: 0 };
  const yAxisWidth = isNarrow ? 36 : 44;
  const barSize = isNarrow ? 20 : 32;

  return (
    <div ref={wrapRef} style={{ width: '100%', height: chartHeight, minHeight: chartHeight }}>
      {!hasData ? (
        <div className="flex flex-col items-center justify-center h-full gap-3">
          <BarChart2 size={28} style={{ color: tickColor, opacity: 0.4 }}/>
          <p style={{ color: tickColor, fontSize: 12 }}>Sin datos para este período</p>
        </div>
      ) : cw > 0 ? (
        <ComposedChart width={cw} height={chartHeight} data={data} margin={chartMargin}>
          <defs>
            <linearGradient id="gm-gradIng" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%"   stopColor="#10B981" stopOpacity={0.9}/>
              <stop offset="100%" stopColor="#059669" stopOpacity={0.55}/>
            </linearGradient>
            <linearGradient id="gm-gradGas" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%"   stopColor="#F43F5E" stopOpacity={0.9}/>
              <stop offset="100%" stopColor="#E11428" stopOpacity={0.55}/>
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke={gridColor} strokeDasharray="3 3"/>
          <XAxis dataKey="name" tick={{ fill: tickColor, fontSize: 10, fontWeight: 700 }} axisLine={false} tickLine={false}/>
          <YAxis
            tick={{ fill: tickColor, fontSize: 10 }}
            axisLine={false} tickLine={false}
            tickFormatter={v => `$${v >= 1000 ? `${(v/1000).toFixed(0)}k` : v}`}
            width={yAxisWidth}
          />
          <Tooltip
            content={(props) => <ChartTip {...(props as unknown as { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string })} isDark={isDark}/>}
            cursor={{ fill: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.03)' }}
          />
          <ReferenceLine y={0} stroke={zeroColor} strokeWidth={1}/>
          <Bar dataKey="Ingresos" fill="url(#gm-gradIng)" radius={[4,4,0,0]} maxBarSize={barSize}/>
          <Bar dataKey="Gastos"   fill="url(#gm-gradGas)" radius={[4,4,0,0]} maxBarSize={barSize}/>
          <Line
            type="monotone" dataKey="Balance" stroke="#F59E0B" strokeWidth={2}
            dot={{ fill:'#F59E0B', r:3, strokeWidth:0 }}
            activeDot={{ r:5, fill:'#F59E0B', strokeWidth:0 }}
          />
        </ComposedChart>
      ) : null}
    </div>
  );
}

/* ─── Helpers de estilo para xlsx-js-style ─── */
// Colores ARGB: sin transparencia (FF = opaco)
const XS = {
  headerGreen:  { fill:{patternType:'solid',fgColor:{rgb:'FF0F7A4E'}}, font:{bold:true,color:{rgb:'FFFFFFFF'},sz:10}, border:{bottom:{style:'medium',color:{rgb:'FF10B981'}}}, alignment:{horizontal:'center'} },
  headerRed:    { fill:{patternType:'solid',fgColor:{rgb:'FF8B0000'}}, font:{bold:true,color:{rgb:'FFFFFFFF'},sz:10}, border:{bottom:{style:'medium',color:{rgb:'FFF43F5E'}}}, alignment:{horizontal:'center'} },
  headerGray:   { fill:{patternType:'solid',fgColor:{rgb:'FF1F2937'}}, font:{bold:true,color:{rgb:'FFFFFFFF'},sz:10}, border:{bottom:{style:'medium',color:{rgb:'FF6B7280'}}}, alignment:{horizontal:'center'} },
  headerAmber:  { fill:{patternType:'solid',fgColor:{rgb:'FF92400E'}}, font:{bold:true,color:{rgb:'FFFFFFFF'},sz:10}, border:{bottom:{style:'medium',color:{rgb:'FFF59E0B'}}}, alignment:{horizontal:'center'} },
  title:        { font:{bold:true,sz:13,color:{rgb:'FF111827'}}, fill:{patternType:'solid',fgColor:{rgb:'FFEEF2FF'}} },
  totRow:       { font:{bold:true,sz:10,color:{rgb:'FF111827'}}, fill:{patternType:'solid',fgColor:{rgb:'FFFEF3C7'}}, border:{top:{style:'medium',color:{rgb:'FFF59E0B'}}} },
  totRowGreen:  { font:{bold:true,sz:10,color:{rgb:'FF065F46'}}, fill:{patternType:'solid',fgColor:{rgb:'FFD1FAE5'}}, border:{top:{style:'medium',color:{rgb:'FF10B981'}}} },
  totRowRed:    { font:{bold:true,sz:10,color:{rgb:'FF7F1D1D'}}, fill:{patternType:'solid',fgColor:{rgb:'FFFEE2E2'}}, border:{top:{style:'medium',color:{rgb:'FFF43F5E'}}} },
  rowEven:      { fill:{patternType:'solid',fgColor:{rgb:'FFF9FAFB'}}, font:{sz:9} },
  rowOdd:       { fill:{patternType:'solid',fgColor:{rgb:'FFFFFFFF'}}, font:{sz:9} },
  numCell:      { alignment:{horizontal:'right'}, numFmt:'"$"#,##0.00', font:{sz:9} },
  numCellGreen: { alignment:{horizontal:'right'}, numFmt:'"$"#,##0.00', font:{bold:true,color:{rgb:'FF065F46'},sz:9}, fill:{patternType:'solid',fgColor:{rgb:'FFF0FDF4'}} },
  numCellRed:   { alignment:{horizontal:'right'}, numFmt:'"$"#,##0.00', font:{bold:true,color:{rgb:'FF7F1D1D'},sz:9}, fill:{patternType:'solid',fgColor:{rgb:'FFFEF2F2'}} },
};
type CellStyle = Record<string, unknown>;
type XlsxModule = typeof import('xlsx-js-style');

/* ─── Helper: construye una WorkSheet para un sub-período de datos ─── */
function buildReportSheet(
  XLSX: XlsxModule,
  ingresos: RegistroDetalle[],
  gastos:   PagoEmpleadoAPI[],
  empleados: Usuario[],
  label:     string,
  detallesMap?: Map<number, DetalleFila[]>,
  productos:  Producto[] = [],
  mode: 'all' | 'resumen' | 'ingresos' | 'gastos' | 'inventario' | 'pendientes' | 'activas' = 'all',
  proveedores: Map<string, ProveedorContacto> = new Map()
): Record<string, { v: unknown; t: string; s?: CellStyle }> {
  const hoy    = new Date().toISOString().slice(0, 10);
  const nombreEmp = (id: number) => {
    if (id === 0) return 'Gasto general';
    const u = empleados.find(e => e.id_usuario === id);
    return u ? u.nombre_completo.split(' ').slice(0, 3).join(' ') : `Empleado #${id}`;
  };
  const costoProducto = (idProd?: number | null) => {
    if (idProd == null) return null;
    const p = productos.find(pp => pp.id_producto === idProd);
    return p ? Number(p.costo ?? 0) : null;
  };
  const num = (v: unknown) => { const n = typeof v === 'string' ? parseFloat(v) : Number(v ?? 0); return isNaN(n) ? 0 : n; };
  const montoIngreso = (r: RegistroDetalle) => mode === 'pendientes'
    ? (r.saldo_pendiente ?? r.costo_total)
    : (r.monto_pagado ?? r.costo_total);

  const totalIng = redondearDinero(ingresos.reduce((s, r) => s + montoIngreso(r), 0));
  const gasEmpl  = gastos.filter(g => g.id_empleado > 0).reduce((s, g) => s + Number(g.monto), 0);
  const gasGen   = gastos.filter(g => g.id_empleado === 0).reduce((s, g) => s + Number(g.monto), 0);
  const totalGas = gasEmpl + gasGen;
  const balance  = totalIng - totalGas;

  let manoRev = 0, repInvRev = 0, repInvCost = 0, piezaExtraRev = 0, piezaExtraCost = 0, descuentosRev = 0;
  const gananciaRows: (string | number)[][] = [];
  if (detallesMap) {
    for (const r of ingresos) {
      const items = detallesMap.get(r.id_registro) ?? [];
      let rMano = 0, rInvRev = 0, rInvCost = 0, rExtra = 0, rExtraCost = 0, rDescuento = 0;
      const totalItems = items.reduce((sum, d) => sum + num(d.subtotal), 0);
      const factor = totalItems > 0 ? montoIngreso(r) / totalItems : 0;
      for (const d of items) {
        const sub = num(d.subtotal) * factor;
        const idProd = d.idProducto ?? null;
        const kind = detalleKind(d);
        if (kind === 'mano') { rMano += sub; continue; }
        if (kind === 'descuento') { rDescuento += sub; continue; }
        if (idProd != null) {
          const c = costoProducto(idProd);
          rInvRev += sub;
          rInvCost += (c ?? 0) * (d.cantidad ?? 1) * factor;
        } else {
          rExtra += sub;
          rExtraCost += detalleCostoManual(d.descripcion) * (d.cantidad ?? 1) * factor;
        }
      }
      manoRev += rMano; repInvRev += rInvRev; repInvCost += rInvCost; piezaExtraRev += rExtra; piezaExtraCost += rExtraCost; descuentosRev += rDescuento;
      if (rMano || rInvRev || rExtra || rDescuento) {
        gananciaRows.push([
          toIsoStr(r.fecha), r.placa ?? '', r.tipo_servicio ?? 'Servicio',
          +rMano.toFixed(2),
          +rInvRev.toFixed(2), +rInvCost.toFixed(2), +(rInvRev - rInvCost).toFixed(2),
          +rExtra.toFixed(2),
          +rDescuento.toFixed(2),
          +(rMano + (rInvRev - rInvCost) + (rExtra - rExtraCost) + rDescuento).toFixed(2),
        ]);
      }
    }
  }
  const repInvProfit  = repInvRev - repInvCost;
  const piezaExtraProfit = piezaExtraRev - piezaExtraCost;
  const gananciaBruta = manoRev + repInvProfit + piezaExtraProfit + descuentosRev;
  const gananciaNeta  = gananciaBruta - totalGas;
  const margenPct     = totalIng > 0 ? ((gananciaBruta / totalIng) * 100).toFixed(1) : '0';

  const COLS = 10;
  const sub  = { font: { sz: 10, italic: true, color: { rgb: 'FF6B7280' } } };
  type RowMeta = {
    cells: (string | number)[];
    kind: 'title' | 'subtitle' | 'banner' | 'header' | 'data' | 'total' | 'blank';
    headerStyles?: CellStyle[];
    bannerStyle?: CellStyle;
    numCols?: number[];
    totStyle?: CellStyle;
  };
  const R: RowMeta[] = [];
  const blank = () => R.push({ cells: [], kind: 'blank' });

  R.push({ cells: ['OpenMotors — Reporte Contable'], kind: 'title' });
  R.push({ cells: [`Período: ${label}`], kind: 'subtitle' });
  R.push({ cells: [`Generado: ${hoy}`], kind: 'subtitle' });
  blank();

  if (mode === 'all' || mode === 'resumen') {
    R.push({ cells: ['RESUMEN GENERAL'], kind: 'banner' });
    R.push({ cells: ['Concepto', 'Monto (USD)'], kind: 'header', headerStyles: [XS.headerGray, XS.headerGray] });
    R.push({ cells: ['Ingresos totales (facturado)', +totalIng.toFixed(2)], kind: 'data', numCols: [1] });
    R.push({ cells: ['Ganancia bruta', +gananciaBruta.toFixed(2)], kind: 'total', totStyle: XS.totRowGreen, numCols: [1] });
    R.push({ cells: ['Total gastos', +totalGas.toFixed(2)], kind: 'total', totStyle: XS.totRowRed, numCols: [1] });
    R.push({ cells: ['GANANCIA NETA', +gananciaNeta.toFixed(2)], kind: 'total', totStyle: gananciaNeta >= 0 ? XS.totRowGreen : XS.totRowRed, numCols: [1] });
    R.push({ cells: ['Margen sobre ingresos', `${margenPct}%`], kind: 'data' });
    blank();

    R.push({ cells: ['GANANCIA POR FUENTE'], kind: 'banner' });
    R.push({ cells: ['Fuente', 'Venta ($)', 'Costo ($)', 'Ganancia ($)'], kind: 'header', headerStyles: [XS.headerGray, XS.headerGreen, XS.headerRed, XS.headerGreen] });
    R.push({ cells: ['Mano de obra', +manoRev.toFixed(2), 0, +manoRev.toFixed(2)], kind: 'data', numCols: [1, 2, 3] });
    R.push({ cells: ['Repuestos inventario', +repInvRev.toFixed(2), +repInvCost.toFixed(2), +repInvProfit.toFixed(2)], kind: 'data', numCols: [1, 2, 3] });
    R.push({ cells: ['Piezas extras (manual)', +piezaExtraRev.toFixed(2), +piezaExtraCost.toFixed(2), +piezaExtraProfit.toFixed(2)], kind: 'data', numCols: [1, 2, 3] });
    if (descuentosRev !== 0) R.push({ cells: ['Descuentos', +descuentosRev.toFixed(2), 0, +descuentosRev.toFixed(2)], kind: 'data', numCols: [1, 2, 3] });
    R.push({ cells: ['GANANCIA BRUTA', +(manoRev + repInvRev + piezaExtraRev + descuentosRev).toFixed(2), +(repInvCost + piezaExtraCost).toFixed(2), +gananciaBruta.toFixed(2)], kind: 'total', totStyle: XS.totRowGreen, numCols: [1, 2, 3] });
    blank();
  }

  if ((mode === 'all' || mode === 'inventario') && gananciaRows.length > 0) {
    R.push({ cells: ['DETALLE POR SERVICIO'], kind: 'banner' });
    R.push({
      cells: ['Fecha', 'Placa', 'Servicio', 'Mano obra ($)', 'Rep. venta ($)', 'Rep. costo ($)', 'Rep. ganancia ($)', 'Piezas extras ($)', 'Descuentos ($)', 'Ganancia total ($)'],
      kind: 'header',
      headerStyles: [XS.headerGray, XS.headerGray, XS.headerGray, XS.headerAmber, XS.headerGreen, XS.headerRed, XS.headerGreen, XS.headerGreen, XS.headerRed, XS.headerGreen],
    });
    gananciaRows.forEach(row => R.push({ cells: row, kind: 'data', numCols: [3, 4, 5, 6, 7, 8, 9] }));
    R.push({
      cells: ['', '', 'TOTALES', +manoRev.toFixed(2), +repInvRev.toFixed(2), +repInvCost.toFixed(2), +repInvProfit.toFixed(2), +piezaExtraRev.toFixed(2), +descuentosRev.toFixed(2), +gananciaBruta.toFixed(2)],
      kind: 'total', totStyle: XS.totRow, numCols: [3, 4, 5, 6, 7, 8, 9],
    });
    blank();
  }

  if ((mode === 'all' || mode === 'inventario' || mode === 'ingresos') && detallesMap) {
    const productosVendidos: (string | number)[][] = [];
    for (const r of ingresos.filter((r, i, all) => r.estado_pago === "PAGADO" && all.findIndex(x => x.id_registro === r.id_registro) === i)) {
      const items = detallesMap.get(r.id_registro) ?? [];
      for (const d of items) {
        const kind = detalleKind(d);
        if (kind !== 'repuesto') continue; // Solo mostrar repuestos (inventario o manuales) en esta tabla
        const idProd = detalleIdProducto(d);
        const prod = idProd != null ? productos.find(p => p.id_producto === idProd) : undefined;
        const cantidad = Number(d.cantidad ?? 1);
        const venta = num(d.subtotal);
        const costo = idProd == null
          ? detalleCostoManual(d.descripcion) * cantidad
          : (prod?.costo ?? 0) * cantidad;
        const info = ventaDirectaInfo(r.id_factura, [d], productos, proveedores);
        productosVendidos.push([
          toIsoStr(r.fecha),
          r.placa || 'Venta directa',
          info.producto,
          info.codigoProducto || (idProd == null ? '[Manual]' : ''),
          info.proveedor || (idProd == null ? '(Repuesto externo)' : ''),
          cantidad,
          +venta.toFixed(2),
          +costo.toFixed(2),
          +(venta - costo).toFixed(2),
        ]);
      }
    }
    if (productosVendidos.length > 0) {
      R.push({ cells: ['PRODUCTOS VENDIDOS'], kind: 'banner', bannerStyle: XS.headerAmber });
      R.push({
        cells: ['Fecha', 'Origen', 'Producto', 'Codigo', 'Proveedor', 'Cant.', 'Venta ($)', 'Costo ($)', 'Ganancia ($)'],
        kind: 'header',
        headerStyles: [XS.headerGray, XS.headerGray, XS.headerGray, XS.headerGray, XS.headerGray, XS.headerAmber, XS.headerGreen, XS.headerRed, XS.headerGreen],
      });
      productosVendidos.forEach(row => R.push({ cells: row, kind: 'data', numCols: [5, 6, 7, 8] }));
      blank();
    }
  }

  if (mode === 'all' || mode === 'ingresos' || mode === 'pendientes' || mode === 'activas') {
    let bannerTitle = 'INGRESOS (COBRADOS)';
    let bStyle = XS.headerGreen;
    if (mode === 'pendientes') { bannerTitle = 'CARROS PENDIENTES DE PAGO / ENTREGA'; bStyle = XS.headerAmber; }
    if (mode === 'activas') { bannerTitle = 'CARROS ACTIVAS EN TALLER'; bStyle = XS.headerRed; }

    R.push({ cells: [bannerTitle], kind: 'banner', bannerStyle: bStyle });
    R.push({ cells: ['Fecha', 'Placa', 'Tipo de servicio', 'Estado', 'Método', 'Monto (USD)'], kind: 'header', headerStyles: [XS.headerGray, XS.headerGray, XS.headerGray, XS.headerGray, XS.headerGray, XS.headerGreen] });
    
    let subTotal = 0;
    ingresos.forEach(r => {
      const estStr = ['Pendiente','En proceso','Finalizada','Entregada'][r.estado] ?? 'Desconocido';
      const monto = montoIngreso(r);
      subTotal += monto;
      R.push({
        cells: [toIsoStr(r.fecha), r.placa ?? '', r.tipo_servicio ?? 'Servicio general', estStr, formatMetodoPago(r.metodo_pago), monto],
        kind: 'data', numCols: [5],
      });
    });
    R.push({ cells: ['', '', '', '', 'TOTAL', +subTotal.toFixed(2)], kind: 'total', totStyle: XS.totRowGreen, numCols: [5] });
    blank();
  }

  if (mode === 'all' || mode === 'gastos') {
    R.push({ cells: ['GASTOS'], kind: 'banner', bannerStyle: XS.headerRed });
    R.push({ cells: ['Fecha', 'Concepto', 'Empleado / Proveedor', 'Categoría', 'Método', 'Monto (USD)'], kind: 'header', headerStyles: [XS.headerGray, XS.headerRed, XS.headerGray, XS.headerGray, XS.headerGray, XS.headerRed] });
    gastos.forEach(g => R.push({
      cells: [toIsoStr(g.fecha), g.concepto, nombreEmp(g.id_empleado), g.id_empleado > 0 ? 'Pago empleado' : 'Gasto general', formatMetodoPago(g.metodo_pago), +Number(g.monto).toFixed(2)],
      kind: 'data', numCols: [5],
    }));
    R.push({ cells: ['', '', '', '', 'TOTAL GASTOS', +totalGas.toFixed(2)], kind: 'total', totStyle: XS.totRowRed, numCols: [5] });
    R.push({ cells: ['', '', '', '', 'Empleados', +gasEmpl.toFixed(2)], kind: 'data', numCols: [5] });
    R.push({ cells: ['', '', '', '', 'Generales', +gasGen.toFixed(2)], kind: 'data', numCols: [5] });
    blank();
  }

  if (mode === 'all' || mode === 'resumen') {
    R.push({ cells: ['RESULTADO FINAL'], kind: 'banner' });
    R.push({ cells: ['Balance neto (ingresos − gastos)', +balance.toFixed(2)], kind: 'total', totStyle: balance >= 0 ? XS.totRowGreen : XS.totRowRed, numCols: [1] });
    R.push({ cells: ['GANANCIA NETA (bruta − gastos)', +gananciaNeta.toFixed(2)], kind: 'total', totStyle: gananciaNeta >= 0 ? XS.totRowGreen : XS.totRowRed, numCols: [1] });
  }

  const aoa = sanitizarMatrizAoa(R.map(m => { const p = [...m.cells]; while (p.length < COLS) p.push(''); return p; }));
  const ws = XLSX.utils.aoa_to_sheet(aoa) as unknown as Record<string, { v: unknown; t: string; s?: CellStyle }>;
  const merges: { s: { r: number; c: number }; e: { r: number; c: number } }[] = [];
  R.forEach((m, r) => {
    if (m.kind === 'title' || m.kind === 'subtitle' || m.kind === 'banner') {
      merges.push({ s: { r, c: 0 }, e: { r, c: COLS - 1 } });
    }
    for (let c = 0; c < COLS; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      if (!ws[addr]) continue;
      const isNum = m.numCols?.includes(c);
      if (m.kind === 'title')          ws[addr].s = XS.title;
      else if (m.kind === 'subtitle')  ws[addr].s = sub as CellStyle;
      else if (m.kind === 'banner')    ws[addr].s = m.bannerStyle ?? XS.headerGray;
      else if (m.kind === 'header')    ws[addr].s = m.headerStyles?.[c] ?? XS.headerGray;
      else if (m.kind === 'total')     ws[addr].s = isNum ? { ...(m.totStyle ?? XS.totRow), alignment: { horizontal: 'right' }, numFmt: '"$"#,##0.00' } as CellStyle : (m.totStyle ?? XS.totRow);
      else if (m.kind === 'data') {
        const base = r % 2 === 0 ? XS.rowEven : XS.rowOdd;
        ws[addr].s = isNum ? { ...XS.numCell, fill: base.fill } as CellStyle : base;
      }
    }
  });
  (ws as unknown as { ['!merges']: typeof merges })['!merges'] = merges;
  (ws as unknown as { ['!cols']: { wch: number }[] })['!cols'] = [{ wch: 13 }, { wch: 13 }, { wch: 24 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 16 }, { wch: 15 }, { wch: 15 }, { wch: 16 }];
  return ws;
}

/* ─── Exportar datos filtrados a Excel (.xlsx) ─── */
/* Cuando filtroTipo === 'anio' → hoja "Resumen" + una hoja por mes con datos.
   Cuando filtroTipo === 'semana' → hoja "Resumen" + una hoja por día con datos.
   Demás filtros → solo hoja "Resumen". */
async function exportarExcel(
  ingresos: RegistroDetalle[], gastos: PagoEmpleadoAPI[],
  empleados: Usuario[], label: string,
  detallesMap?: Map<number, DetalleFila[]>,
  productos: Producto[] = [],
  proveedores: Map<string, ProveedorContacto> = new Map(),
  filtroTipo: FiltroTipo = 'mes',
  filtroAnio: number = new Date().getFullYear(),
  filtroFecha: string = '',
  movimientosCobro: RegistroDetalle[] = cobrosDeOrdenes(ingresos)
) {
  const mod = await import('xlsx-js-style');
  const XLSX: XlsxModule = (mod as unknown as { default?: XlsxModule }).default ?? mod;
  const hoy = new Date().toISOString().slice(0, 10);
  const wb  = XLSX.utils.book_new();

  const cobrados = movimientosCobro;
  const pendientes = ingresos.filter(r => (r.saldo_pendiente ?? r.costo_total) > 0);
  const activas = ingresos.filter(r => r.estado < 3);

  XLSX.utils.book_append_sheet(wb, buildReportSheet(XLSX, cobrados, gastos, empleados, label, detallesMap, productos, 'resumen', proveedores), 'Resumen');
  XLSX.utils.book_append_sheet(wb, buildReportSheet(XLSX, cobrados, gastos, empleados, label, detallesMap, productos, 'ingresos', proveedores), 'Ingresos');
  XLSX.utils.book_append_sheet(wb, buildReportSheet(XLSX, cobrados, gastos, empleados, label, detallesMap, productos, 'gastos', proveedores), 'Gastos');
  XLSX.utils.book_append_sheet(wb, buildReportSheet(XLSX, cobrados, gastos, empleados, label, detallesMap, productos, 'inventario', proveedores), 'Inventario');

  if (pendientes.length > 0) {
    XLSX.utils.book_append_sheet(wb, buildReportSheet(XLSX, pendientes, [], empleados, label, detallesMap, productos, 'pendientes', proveedores), 'Pendientes');
  }
  if (activas.length > 0) {
    XLSX.utils.book_append_sheet(wb, buildReportSheet(XLSX, activas, [], empleados, label, detallesMap, productos, 'activas', proveedores), 'Vehículos activos');
  }

  if (filtroTipo === 'anio') {
    for (let m = 1; m <= 12; m++) {
      const mStr = String(m).padStart(2, '0');
      const mIng = cobrados.filter(r => toIsoStr(r.fecha).slice(5, 7) === mStr);
      const mGas = gastos.filter(g  => toIsoStr(g.fecha).slice(5, 7) === mStr);
      if (!mIng.length && !mGas.length) continue;
      XLSX.utils.book_append_sheet(wb,
        buildReportSheet(XLSX, mIng, mGas, empleados, `${MES_LABELS[m - 1]} ${filtroAnio}`, detallesMap, productos, 'all', proveedores),
        MES_SHORT[m - 1]
      );
    }
  } else if (filtroTipo === 'semana') {
    const [wMon] = getWeekRange(filtroFecha || hoy);
    const DIA_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
    const DIA_FULL  = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
    for (let d = 0; d < 7; d++) {
      const dayDate = new Date(wMon + 'T12:00:00');
      dayDate.setDate(dayDate.getDate() + d);
      const dayStr = dayDate.toISOString().slice(0, 10);
      const dIng   = cobrados.filter(r => toIsoStr(r.fecha) === dayStr);
      const dGas   = gastos.filter(g  => toIsoStr(g.fecha) === dayStr);
      if (!dIng.length && !dGas.length) continue;
      XLSX.utils.book_append_sheet(wb,
        buildReportSheet(XLSX, dIng, dGas, empleados, `${DIA_FULL[d]} ${dayStr}`, detallesMap, productos, 'all', proveedores),
        `${DIA_SHORT[d]} ${dayStr.slice(8)}`
      );
    }
  }

  const filename = `open_motors_${label.replace(/[\s/\\:*?"<>|]/g, '-')}_${hoy}.xlsx`;
  XLSX.writeFile(wb, filename);
}

/* ─── Label del filtro activo ─── */
function filtroLabel(tipo: FiltroTipo, fecha: string, mes: number, anio: number): string {
  const safeFecha = /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : localDay(new Date());
  switch (tipo) {
    case 'dia':    return new Date(safeFecha + 'T12:00:00').toLocaleDateString('es-EC', { weekday:'long', day:'2-digit', month:'long', year:'numeric' });
    case 'semana': return `Semana del ${weekLabel(safeFecha)}`;
    case 'mes':    return `${MES_LABELS[mes-1]} ${anio}`;
    case 'anio':   return `Año ${anio}`;
    case 'todo':   return 'Todos los registros';
  }
}

export default function ContabilidadPage() {
  const toast   = useToast();
  const pageRef = usePageEntrance();
  const [theme] = useTheme();
  const isDark = theme !== 'light';
  const { user, isAdmin } = useAuth();

  const [registros,   setRegistros]   = useState<RegistroDetalle[]>([]);
  const [facturas,    setFacturas]    = useState<Factura[]>([]);
  const [gastos,      setGastos]      = useState<PagoEmpleadoAPI[]>([]);
  const [empleados,   setEmpleados]   = useState<Usuario[]>([]);
  const [productos,   setProductos]   = useState<Producto[]>([]);
  const [proveedores, setProveedores] = useState<Map<string, ProveedorContacto>>(new Map());
  const [detallesDirectos, setDetallesDirectos] = useState<Map<number, DetalleFila[]>>(new Map());
  const [loading,       setLoading]       = useState(true);
  const [loadError,     setLoadError]     = useState('');
  const [exportLoading,  setExportLoading]  = useState(false);
  const [desglose, setDesglose] = useState<{ mano: number; rep: number } | null>(null);
  const [desgloseLoading, setDesgloseLoading] = useState(false);

  interface CierreResult {
    manoRevenue: number;
    repRevenue:  number;
    repCosto:    number;
    repProfit:   number;
    repMargen:   number;
    totalRevenue: number;
    totalCosto:   number;
    gananciaReal: number;
    margenReal:   number;
    label: string;
  }
  const [cierre, setCierre] = useState<CierreResult | null>(null);
  const [cierreLoading, setCierreLoading] = useState(false);
  /* Una vez el usuario calcula el cierre, se recalcula solo al cambiar el filtro (día/semana/mes/año). */
  const cierreActivoRef = useRef(false);
  const [modalGasto,    setModalGasto]    = useState(false);
  const [savingGasto,   setSavingGasto]   = useState(false);
  const [deletingGastoId, setDeletingGastoId] = useState<number | null>(null);
  const [vistaContab,   setVistaContab]   = useState<'finanzas' | 'caja'>('finanzas');
  const [mobileTab,     setMobileTab]     = useState<'resumen' | 'movimientos' | 'caja' | 'analisis'>('resumen');
  const [masAccionesOpen, setMasAccionesOpen] = useState(false);

  const selectMobileTab = (tab: 'resumen' | 'movimientos' | 'caja' | 'analisis') => {
    setMobileTab(tab);
    setVistaContab(tab === 'caja' ? 'caja' : 'finanzas');
  };

  const selectVistaContab = (vista: 'finanzas' | 'caja') => {
    setVistaContab(vista);
    if (vista === 'caja') {
      setMobileTab('caja');
    } else {
      setMobileTab(prev => (prev === 'caja' ? 'resumen' : prev));
    }
  };
  const masAccionesRef = useRef<HTMLDivElement>(null);
  const masAccionesBtnRef = useRef<HTMLButtonElement>(null);
  const [categoriasApi, setCategoriasApi] = useState<CategoriaMovimientoAPI[]>([]);
  const [categoriaFiltro, setCategoriaFiltro] = useState<string>('TODAS');
  const [metodoFiltro, setMetodoFiltro] = useState<string>('TODOS');

  const hoy  = new Date();
  const anioActual = hoy.getFullYear();
  const mesActual  = hoy.getMonth() + 1;
  const hoyStr     = localDay(hoy);

  const [filtroTipo, setFiltroTipo] = useState<FiltroTipo>('mes');
  const [filtroFecha, setFiltroFecha] = useState(hoyStr);
  const [filtroMes,   setFiltroMes]   = useState(mesActual);
  const [filtroAnio,  setFiltroAnio]  = useState(anioActual);

  const [form, setForm] = useState({
    concepto:    CONCEPTOS_GASTO[0],
    fecha:       hoyStr,
    monto:       '',
    metodo_pago: 'EFECTIVO',
    notas:       '',
    empleadoId:  0,
    empSearch:   '',
  });

  const fetchData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [rRes, gRes, uRes, pRes, fRes, provRes, catRes] = await Promise.all([
        registrosApi.list(),
        pagosEmpleadoApi.listAll(),
        usuariosApi.list(),
        productosApi.list(),
        facturasApi.list(),
        proveedorContactosApi.list(),
        finanzasApi.categorias('EGRESO').catch(() => ({ data: [] as CategoriaMovimientoAPI[] })),
      ]);
      const cats = Array.isArray(catRes.data) ? catRes.data : [];
      setCategoriasApi(cats);
      const nombresCat = cats.map(c => c.nombre).filter(n => !esCompraInventario(n));
      if (nombresCat.length > 0) {
        setForm(prev => (
          nombresCat.includes(prev.concepto)
            ? prev
            : { ...prev, concepto: nombresCat[0], empleadoId: 0, empSearch: '' }
        ));
      }
      const allRegistros: RegistroDetalle[] = Array.isArray(rRes.data) ? rRes.data : [];
      const allFacturas: Factura[] = Array.isArray(fRes.data) ? fRes.data : [];
      const directas = allFacturas.filter(f => !allRegistros.some(r => r.id_factura === f.id_factura));
      const detallesResults = await Promise.allSettled(
        directas.map(f => detallesFacturaApi.byFactura(f.id_factura).then(res => ({ id: f.id_factura, d: res.data as DetalleFila[] })))
      );
      const directDetailsMap = new Map(
        detallesResults.flatMap(res => res.status === 'fulfilled' ? [[res.value.id, res.value.d] as [number, DetalleFila[]]] : [])
      );
      const registrosNormalizados = allRegistros.map(r => ({
        ...r,
        costo_total: r.costo_total,
      }));
      const facturasNormalizadas = allFacturas.map(f => ({
        ...f,
        costo_total: totalCanonico(directDetailsMap.get(f.id_factura), f.costo_total),
      }));
      /* Mecánico ve solo sus propias órdenes */
      const myId = user?.id_usuario;
      setRegistros(isAdmin || !myId ? registrosNormalizados : registrosNormalizados.filter(r => r.id_encargado === myId));
      setFacturas(facturasNormalizadas);
      setGastos(Array.isArray(gRes.data) ? gRes.data : []);
      setEmpleados(Array.isArray(uRes.data) ? uRes.data : []);
      setProductos(Array.isArray(pRes.data) ? pRes.data : []);
      setProveedores(new Map((Array.isArray(provRes.data) ? provRes.data : []).map((p: ProveedorContacto) => [p.codigo, p])));
      setDetallesDirectos(directDetailsMap);
    } catch (err) {
      setLoadError(getErrorMsg(err) || 'No se pudieron cargar los datos financieros. Revisa tu conexión e intenta nuevamente.');
    } finally { setLoading(false); }
  }, [isAdmin, user?.id_usuario]);

  useEffect(() => { fetchData(); }, [fetchData]);

  /* ── filtrado por periodo ── */
  const filtrar = useCallback(<T extends { fecha: unknown }>(arr: T[]): T[] => {
    switch (filtroTipo) {
      case 'todo': return arr;
      case 'dia':  return arr.filter(x => toIsoStr(x.fecha) === filtroFecha);
      case 'semana': {
        const [mon, sun] = getWeekRange(filtroFecha);
        return arr.filter(x => { const f = toIsoStr(x.fecha); return f >= mon && f <= sun; });
      }
      case 'mes':  return arr.filter(x => {
        const [y, m] = toIsoStr(x.fecha).split('-').map(Number);
        return y === filtroAnio && m === filtroMes;
      });
      case 'anio': return arr.filter(x => toIsoStr(x.fecha).startsWith(String(filtroAnio)));
    }
  }, [filtroTipo, filtroFecha, filtroMes, filtroAnio]);

  /* ── KPIs ── */
  const ingresosPeriodo = useMemo(() => {
    const cobrados = cobrosDeOrdenes(registros);
    const facturasDirectas = facturas.filter(f => f.origen_venta === 'INVENTARIO' && !registros.some(r => r.id_factura === f.id_factura));
    
    const sumaRegistros = filtrar(cobrados.map(r => ({ ...r }))).reduce((s, r) => s + (r.costo_total ?? 0), 0);
    const sumaDirectas = filtrar(facturasDirectas.map(f => ({ ...f, fecha: f.fecha_emision || f.fecha }))).reduce((s, f) => s + (f.costo_total ?? 0), 0);
    return sumaRegistros + sumaDirectas;
  }, [registros, facturas, filtrar]);

  const gastosEmpleados = useMemo(
    () => filtrar(gastos.filter(g => g.id_empleado > 0)).reduce((s, g) => s + Number(g.monto), 0),
    [gastos, filtrar]
  );
  const gastosGenerales = useMemo(
    () => filtrar(gastos.filter(g => g.id_empleado === 0)).reduce((s, g) => s + Number(g.monto), 0),
    [gastos, filtrar]
  );
  const totalGastos = gastosEmpleados + gastosGenerales;
  const balance     = ingresosPeriodo - totalGastos;

  /* ── Chart adaptable al filtro activo ── */
  const { chartIngresos, chartGastos, chartLabels } = useMemo(() => {
    const cobrados = cobrosDeOrdenes(registros);
    const facturasDirectas = facturas.filter(f => f.origen_venta === 'INVENTARIO' && !registros.some(r => r.id_factura === f.id_factura));
    
    const todosIngresos = [
      ...cobrados.map(r => ({ fecha: toIsoStr(r.fecha), costo_total: r.costo_total })),
      ...facturasDirectas.map(f => ({ fecha: toIsoStr(f.fecha_emision || f.fecha), costo_total: f.costo_total }))
    ];

    if (filtroTipo === 'dia') {
      // Últimos 7 días desde la fecha seleccionada
      const base = new Date(filtroFecha + 'T12:00:00');
      const dias = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(base); d.setDate(base.getDate() - 6 + i);
        return d.toISOString().slice(0, 10);
      });
      const ing = dias.map(d => todosIngresos.filter(r => toIsoStr(r.fecha) === d).reduce((s,r) => s+(r.costo_total??0), 0));
      const gas = dias.map(d => gastos.filter(g => toIsoStr(g.fecha) === d).reduce((s,g) => s+Number(g.monto), 0));
      return { chartIngresos: ing, chartGastos: gas, chartLabels: dias.map(d => { const dd = new Date(d+'T12:00:00'); return `${dd.getDate()}/${dd.getMonth()+1}`; }) };
    }

    if (filtroTipo === 'semana') {
      // Últimas 4 semanas desde la semana activa
      const [wMon] = getWeekRange(filtroFecha);
      const semanas = Array.from({ length: 4 }, (_, i) => {
        const d = new Date(wMon + 'T12:00:00'); d.setDate(d.getDate() - (3 - i) * 7);
        const mon = d.toISOString().slice(0,10);
        const sun = new Date(d); sun.setDate(d.getDate() + 6);
        return { mon, sun: sun.toISOString().slice(0,10) };
      });
      const ing = semanas.map(({ mon, sun }) => todosIngresos.filter(r => { const f=toIsoStr(r.fecha); return f>=mon && f<=sun; }).reduce((s,r) => s+(r.costo_total??0), 0));
      const gas = semanas.map(({ mon, sun }) => gastos.filter(g => { const f=toIsoStr(g.fecha); return f>=mon && f<=sun; }).reduce((s,g) => s+Number(g.monto), 0));
      const labels = semanas.map(({ mon }) => { const d=new Date(mon+'T12:00:00'); return `S${d.getDate()}/${d.getMonth()+1}`; });
      return { chartIngresos: ing, chartGastos: gas, chartLabels: labels };
    }

    if (filtroTipo === 'mes') {
      // Últimos 6 meses desde el mes seleccionado
      const meses = Array.from({ length: 6 }, (_, i) => {
        let m = filtroMes - 5 + i; let y = filtroAnio;
        if (m <= 0) { m += 12; y -= 1; }
        return { m, y };
      });
      const ing = meses.map(({ m, y }) => todosIngresos.filter(r => { const f=toIsoStr(r.fecha); return f.startsWith(`${y}-${String(m).padStart(2,'0')}`); }).reduce((s,r) => s+(r.costo_total??0), 0));
      const gas = meses.map(({ m, y }) => gastos.filter(g => { const f=toIsoStr(g.fecha); return f.startsWith(`${y}-${String(m).padStart(2,'0')}`); }).reduce((s,g) => s+Number(g.monto), 0));
      return { chartIngresos: ing, chartGastos: gas, chartLabels: meses.map(({ m }) => MES_SHORT[m-1]) };
    }

    if (filtroTipo === 'anio') {
      const año = filtroAnio;
      const cobradosAnio = todosIngresos.filter(r => toIsoStr(r.fecha).startsWith(String(año)));
      const ing = Array.from({ length: 12 }, (_, m) => cobradosAnio.filter(r => Number(toIsoStr(r.fecha).slice(5,7)) === m+1).reduce((s,r) => s+(r.costo_total??0), 0));
      const gas = Array.from({ length: 12 }, (_, m) => gastos.filter(g => toIsoStr(g.fecha).startsWith(String(año)) && Number(toIsoStr(g.fecha).slice(5,7)) === m+1).reduce((s,g) => s+Number(g.monto), 0));
      return { chartIngresos: ing, chartGastos: gas, chartLabels: MES_SHORT };
    }

    // todo: últimos 3 años, por año
    const años = [anioActual - 2, anioActual - 1, anioActual];
    const ing = años.map(y => todosIngresos.filter(r => toIsoStr(r.fecha).startsWith(String(y))).reduce((s,r) => s+(r.costo_total??0), 0));
    const gas = años.map(y => gastos.filter(g => toIsoStr(g.fecha).startsWith(String(y))).reduce((s,g) => s+Number(g.monto), 0));
    return { chartIngresos: ing, chartGastos: gas, chartLabels: años.map(String) };
  }, [registros, facturas, gastos, anioActual, filtroTipo, filtroFecha, filtroMes, filtroAnio]);

  const nombreEmpleado = (idEmp: number) => {
    if (idEmp === 0) return 'Gasto general';
    const u = empleados.find(e => e.id_usuario === idEmp);
    return u ? u.nombre_completo.split(' ').slice(0,2).join(' ') : `Empleado #${idEmp}`;
  };

  const conceptosDisponibles = useMemo(() => {
    const lista = categoriasApi.length ? categoriasApi.map(c => c.nombre) : CONCEPTOS_GASTO;
    const filtrados = lista.filter(n => !esCompraInventario(n));
    return filtrados.length ? filtrados : CONCEPTOS_GASTO;
  }, [categoriasApi]);
  const categoriasFiltroOpciones = useMemo(() => {
    const set = new Set<string>(['Servicio de taller', 'Venta mostrador', ...conceptosDisponibles]);
    gastos.forEach(g => {
      const cat = (g.categoria || g.concepto || '').trim();
      if (cat) set.add(cat);
    });
    if (categoriaFiltro !== 'TODAS') set.add(categoriaFiltro);
    return Array.from(set);
  }, [conceptosDisponibles, gastos, categoriaFiltro]);
  const CONCEPTOS_EMPLEADO = useMemo(() => {
    const emp = categoriasApi.filter(c => c.es_personal).map(c => c.nombre);
    return emp.length ? emp : ['Sueldo', 'Bono', 'Comisión', 'Anticipo'];
  }, [categoriasApi]);

  const handleGuardarGasto = async () => {
    if (savingGasto) return;
    const monto = parseFloat(form.monto);
    if (isNaN(monto) || monto <= 0) { toast.error('Ingresa un monto válido'); return; }
    const necesitaEmpleado = CONCEPTOS_EMPLEADO.includes(form.concepto);
    if (necesitaEmpleado && form.empleadoId === 0) { toast.error('Selecciona un empleado'); return; }
    const idEmp = necesitaEmpleado ? form.empleadoId : 0;
    setSavingGasto(true);
    try {
      await pagosEmpleadoApi.create({
        id_empleado: idEmp,
        fecha: form.fecha,
        concepto: form.concepto,
        categoria: form.concepto,
        monto,
        metodo_pago: form.metodo_pago,
        notas: form.notas || undefined,
      });
      toast.success('Gasto registrado');
      setModalGasto(false);
      setForm({ concepto: conceptosDisponibles[0] ?? CONCEPTOS_GASTO[0], fecha: hoyStr, monto: '', metodo_pago: 'EFECTIVO', notas: '', empleadoId: 0, empSearch: '' });
      fetchData();
    } catch (err) { toast.error(getErrorMsg(err)); }
    finally { setSavingGasto(false); }
  };

  const handleEliminarGasto = async (id: number) => {
    if (deletingGastoId !== null) return;
    if (!window.confirm('¿Eliminar este gasto?')) return;
    setDeletingGastoId(id);
    try {
      await pagosEmpleadoApi.remove(id);
      setGastos(prev => prev.filter(g => g.id_pago !== id));
      toast.success('Gasto eliminado');
    } catch (err) { toast.error(getErrorMsg(err)); }
    finally { setDeletingGastoId(null); }
  };

  const movimientos = useMemo<MovimientoRow[]>(() => {
    const ing: MovimientoRow[] = filtrar(cobrosDeOrdenes(registros))
      .map(r => {
        const metodoRaw = normalizeMetodoPago(r.metodo_pago);
        const clienteNombre = (r.nombre_cliente || '').trim();
        return {
          tipo: 'ingreso',
          categoria: 'Servicio de taller',
          fecha: typeof r.fecha === 'string' && r.fecha ? r.fecha : toIsoStr(r.fecha),
          desc: `Servicio · ${r.placa}`,
          cliente: clienteNombre || undefined,
          monto: r.costo_total ?? 0,
          id: r.id_registro,
          ordenTie: r.id_pago_orden ?? r.id_registro,
          metodoRaw,
          metodo: formatMetodoPago(r.metodo_pago),
        };
      });
    
    const facturasDirectas = filtrar(facturas.filter(f => f.origen_venta === 'INVENTARIO' && !registros.some(r => r.id_factura === f.id_factura))
      .map(f => ({ ...f, fecha: f.fecha_emision || f.fecha })));
    const ingDir: MovimientoRow[] = facturasDirectas.map(f => {
      const info = ventaDirectaInfo(f.id_factura, detallesDirectos.get(f.id_factura), productos, proveedores);
      const metodoRaw = normalizeMetodoPago(f.metodo_pago);
      return {
        tipo: 'ingreso',
        categoria: 'Venta mostrador',
        fecha: String(f.fecha_emision || f.fecha || ''),
        desc: info.resumen,
        monto: f.costo_total ?? 0,
        id: -f.id_factura,
        ordenTie: f.id_factura,
        metodoRaw,
        metodo: formatMetodoPago(f.metodo_pago),
      };
    });
    
    const gas: MovimientoRow[] = filtrar(gastos)
      .map(g => {
        const metodoRaw = normalizeMetodoPago(g.metodo_pago);
        const fechaGasto =
          g.fecha_registro && toIsoStr(g.fecha_registro) === toIsoStr(g.fecha)
            ? g.fecha_registro
            : toIsoStr(g.fecha);
        return {
          tipo: 'gasto',
          categoria: g.categoria || g.concepto,
          fecha: fechaGasto,
          desc: `${g.concepto} — ${nombreEmpleado(g.id_empleado)}`,
          monto: Number(g.monto),
          id: g.id_pago,
          ordenTie: g.id_pago,
          id_pago: g.id_pago,
          metodoRaw,
          metodo: formatMetodoPago(g.metodo_pago),
        };
      });
    return [...ing, ...ingDir, ...gas]
      .filter(m => (categoriaFiltro === 'TODAS' || m.categoria === categoriaFiltro) && (metodoFiltro === 'TODOS' || m.metodoRaw === metodoFiltro))
      .sort(compararMovimientosCronologicoDesc);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registros, facturas, gastos, empleados, productos, proveedores, detallesDirectos, filtrar, categoriaFiltro, metodoFiltro]);

  /* ── KPIs de negocio ampliados ── */
  const serviciosPeriodo = useMemo(
    () => filtrar(cobrosDeOrdenes(registros)).length,
    [registros, filtrar]
  );
  const ticketPromedio   = serviciosPeriodo > 0 ? ingresosPeriodo / serviciosPeriodo : 0;
  const margenNeto       = ingresosPeriodo > 0 ? ((balance / ingresosPeriodo) * 100) : 0;

  /* Crecimiento vs período anterior (solo para filtro mes) */
  const crecimientoMes = useMemo(() => {
    if (filtroTipo !== 'mes') return null;
    let prevM = filtroMes - 1, prevY = filtroAnio;
    if (prevM === 0) { prevM = 12; prevY -= 1; }
    const cobradosPrev = cobrosDeOrdenes(registros).filter(r => (() => {
      const f = toIsoStr(r.fecha);
      return f.startsWith(`${prevY}-${String(prevM).padStart(2,'0')}`);
    })()).reduce((s, r) => s + (r.costo_total ?? 0), 0);
    if (cobradosPrev === 0) return null;
    return ((ingresosPeriodo - cobradosPrev) / cobradosPrev) * 100;
  }, [filtroTipo, filtroMes, filtroAnio, registros, ingresosPeriodo]);

  const KPIs = [
    {
      label:'Ingresos', value:fmtMoney(ingresosPeriodo),
      sub: crecimientoMes != null
        ? `${crecimientoMes >= 0 ? '▲' : '▼'} ${Math.abs(crecimientoMes).toFixed(1)}% vs mes anterior`
        : 'Cobros registrados',
      icon: crecimientoMes != null && crecimientoMes < 0 ? TrendingDown : TrendingUp,
      color:'var(--om-success)', bg:'rgba(16,185,129,0.08)', border:'rgba(16,185,129,0.2)',
    },
    { label:'Gastos totales',  value:fmtMoney(totalGastos),    sub:`Empleados ${fmtMoney(gastosEmpleados)} + gral. ${fmtMoney(gastosGenerales)}`, icon:DollarSign, color:'var(--om-danger)', bg:'rgba(244,63,94,0.08)',  border:'rgba(244,63,94,0.2)'   },
    { label:'Balance neto',    value:fmtMoney(balance),         sub:`Margen: ${margenNeto.toFixed(1)}%`,
      icon: balance >= 0 ? ArrowUpRight : ArrowDownRight,
      color: balance >= 0 ? 'var(--om-success)' : 'var(--om-danger)',
      bg: balance >= 0 ? 'rgba(16,185,129,0.08)' : 'rgba(225,20,40,0.08)',
      border: balance >= 0 ? 'rgba(16,185,129,0.2)' : 'rgba(225,20,40,0.2)',
    },
    { label:'Ticket promedio', value:fmtMoney(ticketPromedio),  sub:`${serviciosPeriodo} cobros registrados`, icon:Target, color: isDark ? '#C4B5FD' : '#6D28D9', bg:'rgba(139,92,246,0.08)', border:'rgba(139,92,246,0.2)' },
  ];

  /* ── Calcular cierre de caja del período ── */
  const calcularCierre = useCallback(async () => {
    cierreActivoRef.current = true;
    setCierreLoading(true);
    try {
      const ordered = filtrar(cobrosDeOrdenes(registros));
      const facturasDirectas = filtrar(facturas.filter(f => f.origen_venta === 'INVENTARIO' && !registros.some(r => r.id_factura === f.id_factura)).map(f => ({ ...f, fecha: f.fecha_emision || f.fecha })));
      
      const movimientos = [
        ...ordered.map(r => ({ monto: r.costo_total, total: registros.find(o => o.id_registro === r.id_registro)?.costo_total ?? r.costo_total, detalles: r.detalles ?? [] })),
        ...await Promise.all(facturasDirectas.map(async f => ({
          monto: f.costo_total,
          total: f.costo_total,
          detalles: (await detallesFacturaApi.byFactura(f.id_factura)).data as DetalleFila[],
        }))),
      ];
      const prodMap = new Map(productos.map(p => [p.id_producto, p]));
      let manoRevenue = 0, repRevenue = 0, repCosto = 0;
      for (const m of movimientos) {
        const d = distribuirCobro(m.monto, m.total, m.detalles, id => prodMap.get(id)?.costo ?? 0);
        manoRevenue += d.mano;
        repRevenue += d.repuestos;
        repCosto += d.costoRepuestos;
      }

      const repProfit   = repRevenue - repCosto;
      const repMargen   = repRevenue > 0 ? (repProfit / repRevenue) * 100 : 0;
      const totalRevenue = manoRevenue + repRevenue;
      const totalCosto  = repCosto;
      const gananciaReal = totalRevenue - totalCosto;
      const margenReal  = totalRevenue > 0 ? (gananciaReal / totalRevenue) * 100 : 0;

      setCierre({
        manoRevenue, repRevenue, repCosto, repProfit, repMargen,
        totalRevenue, totalCosto, gananciaReal, margenReal,
        label: filtroLabel(filtroTipo, filtroFecha, filtroMes, filtroAnio),
      });
    } catch (err) { setCierre(null); toast.error(getErrorMsg(err)); } finally { setCierreLoading(false); }
  }, [filtrar, registros, facturas, productos, filtroTipo, filtroFecha, filtroMes, filtroAnio, toast]);

  /* Recalcular el cierre automáticamente al cambiar el filtro (si ya estaba activo) y limpiar desglose previo. */
  useEffect(() => {
    setDesglose(null);
    if (cierreActivoRef.current) calcularCierre();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtroTipo, filtroFecha, filtroMes, filtroAnio]);

  useEffect(() => {
    if (!masAccionesOpen) return;
    const firstItem = masAccionesRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
    firstItem?.focus();
    const onMouseDown = (e: MouseEvent) => {
      if (masAccionesRef.current && !masAccionesRef.current.contains(e.target as Node)) {
        setMasAccionesOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMasAccionesOpen(false);
        masAccionesBtnRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [masAccionesOpen]);

  const FILTROS: { key: FiltroTipo; label: string }[] = [
    { key:'dia',    label:'Día'    },
    { key:'semana', label:'Semana' },
    { key:'mes',    label:'Mes'    },
    { key:'anio',   label:'Año'    },
    { key:'todo',   label:'Todo'   },
  ];

  const yearsOpts = useMemo(() => {
    const set = new Set<number>([anioActual - 2, anioActual - 1, anioActual, anioActual + 1]);
    registros.forEach(r => {
      const y = Number(toIsoStr(r.fecha).slice(0, 4));
      if (y >= 2000) set.add(y);
    });
    facturas.forEach(f => {
      const y = Number(toIsoStr(f.fecha_emision || f.fecha).slice(0, 4));
      if (y >= 2000) set.add(y);
    });
    gastos.forEach(g => {
      const y = Number(toIsoStr(g.fecha).slice(0, 4));
      if (y >= 2000) set.add(y);
    });
    return Array.from(set).sort((a, b) => a - b);
  }, [anioActual, registros, facturas, gastos]);

  const handleImprimirPdf = () => {
    const w = window.open('', '_blank', 'width=900,height=760');
    if (!w) { toast.error('Activa las ventanas emergentes para imprimir el reporte PDF'); return; }
    const labelPeriodo = filtroLabel(filtroTipo, filtroFecha, filtroMes, filtroAnio);
    const rowsHtml = movimientos.map(m =>
      `<tr><td>${escapeHtml(fmtDateTime(m.fecha))}</td><td>${escapeHtml(m.categoria)}</td><td>${escapeHtml(m.desc)}${m.cliente ? ` <span style="color:#64748b;font-size:11px">(${escapeHtml(m.cliente)})</span>` : ''}</td><td>${escapeHtml(m.metodo)}</td><td style="text-align:right;font-weight:700;color:${m.tipo === 'ingreso' ? '#059669' : '#dc2626'}">${m.tipo === 'ingreso' ? '+' : '-'}${escapeHtml(fmtMoney(m.monto))}</td></tr>`
    ).join('');
    w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Reporte Financiero OpenMotors — ${escapeHtml(labelPeriodo)}</title><style>body{font-family:Arial,sans-serif;padding:28px;color:#0f172a}h1{margin:0;font-size:22px}.sub{color:#64748b;margin:4px 0 18px}.kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:20px}.kpi{padding:12px;border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc}.kpi small{display:block;color:#64748b;font-size:11px;text-transform:uppercase}.kpi b{font-size:18px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:left}th{background:#f1f5f9;font-size:11px;text-transform:uppercase}</style></head><body><h1>OpenMotors — Reporte Financiero</h1><p class="sub">Período: ${escapeHtml(labelPeriodo)} · Emitido: ${escapeHtml(fmtDate(hoyStr))}</p><div class="kpis"><div class="kpi"><small>Ingresos totales</small><b>${escapeHtml(fmtMoney(ingresosPeriodo))}</b></div><div class="kpi"><small>Gastos totales</small><b>${escapeHtml(fmtMoney(totalGastos))}</b></div><div class="kpi"><small>Balance neto</small><b>${escapeHtml(fmtMoney(balance))}</b></div></div><table><thead><tr><th>Fecha</th><th>Categoría</th><th>Descripción</th><th>Método</th><th style="text-align:right">Monto</th></tr></thead><tbody>${rowsHtml || '<tr><td colspan="5">Sin movimientos en el período</td></tr>'}</tbody></table></body></html>`);
    w.document.close(); w.focus(); setTimeout(() => w.print(), 400);
  };

  const handleExportarExcel = async () => {
    if (exportLoading) return;
    const ordered = filtrar(cobrosDeOrdenes(registros));
    const facturasDirectas = filtrar(facturas.filter(f => f.origen_venta === 'INVENTARIO' && !registros.some(r => r.id_factura === f.id_factura)).map(f => ({ ...f, fecha: f.fecha_emision || f.fecha })));
    setExportLoading(true);
    try {
      const results = await Promise.allSettled([
        ...ordered.map(r => r.id_factura
          ? detallesFacturaApi.byFactura(r.id_factura).then(res => ({ id: r.id_registro, d: res.data as DetalleFila[] }))
          : Promise.resolve({ id: r.id_registro, d: r.detalles ?? [] as DetalleFila[] })
        ),
        ...facturasDirectas.map(f => detallesFacturaApi.byFactura(f.id_factura).then(res => ({ id: -f.id_factura, d: res.data as DetalleFila[] })))
      ]);
      if (results.some(res => res.status === 'rejected')) {
        throw new Error('No se pudieron cargar todos los detalles del reporte. Intenta de nuevo.');
      }
      const detallesMap = new Map<number, DetalleFila[]>(
        results.flatMap(res => res.status === 'fulfilled' ? [[res.value.id, res.value.d]] : [])
      );

      const mockRegistros = facturasDirectas.map(f => {
        const info = ventaDirectaInfo(f.id_factura, detallesMap.get(-f.id_factura), productos, proveedores);
        return {
          id_registro: -f.id_factura,
          id_cliente: 0,
          id_vehiculo: 0,
          id_encargado: 0,
          id_factura: f.id_factura,
          fecha: f.fecha,
          estado: 3,
          estado_pago: 'PAGADO' as const,
          monto_pagado: f.costo_total,
          tipo: 0,
          observaciones: info.detalle,
          kilometraje: 0,
          nivel_gasolina: '',
          costo_total: f.costo_total,
          placa: 'Venta directa',
          tipo_servicio: info.detalle,
          nombre_cliente: f.cliente_nombre || 'Consumidor final',
          marca_vehiculo: 'OpenMotors',
          modelo_vehiculo: 'Inventario',
          ruta_imagen_vehiculo: null,
          descripcion: info.detalle,
          metodo_pago: f.metodo_pago ?? undefined,
        } as RegistroDetalle;
      });

      const ordenTieCobro = (r: RegistroDetalle) =>
        (r as RegistroDetalle & { id_pago_orden?: number }).id_pago_orden ?? r.id_registro;
      const cobradosOrdenados = [...filtrar(cobrosDeOrdenes(registros)), ...mockRegistros].sort((a, b) =>
        compararMovimientosCronologicoDesc(
          { fecha: a.fecha, id: a.id_registro, ordenTie: ordenTieCobro(a) },
          { fecha: b.fecha, id: b.id_registro, ordenTie: ordenTieCobro(b) },
        ),
      );
      await exportarExcel([...filtrar(registros), ...mockRegistros], filtrar(gastos), empleados,
        filtroLabel(filtroTipo, filtroFecha, filtroMes, filtroAnio), detallesMap, productos, proveedores,
        filtroTipo, filtroAnio, filtroFecha, cobradosOrdenados);
    } catch (err) {
      toast.error(getErrorMsg(err));
    } finally {
      setExportLoading(false);
    }
  };

  return (
    <div ref={pageRef} className="space-y-7 pb-10">

      {/* ─── Encabezado + Filtros ─── */}
      <div className={`header-enter relative flex flex-col gap-4 ${masAccionesOpen ? 'z-30' : 'z-10'}`}>
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <p className="text-[10px] tracking-[0.3em] text-gm-red font-black uppercase mb-1">Taller · Finanzas</p>
            <h1 className="text-2xl sm:text-3xl font-black dark:text-white text-slate-900">Finanzas y reportes</h1>
            <p className="hidden sm:block text-[var(--om-muted)] text-sm mt-1">Ingresos, gastos, caja diaria y reportes para descargar o imprimir</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="tab-nav w-full overflow-x-auto no-scrollbar md:hidden" role="tablist" aria-label="Vistas de finanzas">
              {(
                [
                  { key: 'resumen', label: 'Resumen' },
                  { key: 'movimientos', label: 'Movimientos' },
                  { key: 'caja', label: 'Caja' },
                  { key: 'analisis', label: 'Análisis' },
                ] as const
              ).map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={mobileTab === key}
                  onClick={() => selectMobileTab(key)}
                  className={`tab-btn min-h-[44px] flex-1 px-1.5 text-[11px] sm:text-xs whitespace-nowrap ${mobileTab === key ? 'active' : ''}`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="hidden md:flex w-auto rounded-xl overflow-hidden border border-slate-200 dark:border-white/10">
              <button
                type="button"
                onClick={() => selectVistaContab('finanzas')}
                className={`flex-none min-h-[36px] px-3 py-2 text-xs font-bold transition-colors ${vistaContab === 'finanzas' ? 'bg-gm-red text-white' : 'text-[var(--om-muted)] bg-[var(--om-surface)]'}`}
              >
                Resumen financiero
              </button>
              <button
                type="button"
                onClick={() => selectVistaContab('caja')}
                className={`flex-none min-h-[36px] px-3 py-2 text-xs font-bold transition-colors ${vistaContab === 'caja' ? 'bg-gm-red text-white' : 'text-[var(--om-muted)] bg-[var(--om-surface)]'}`}
              >
                Caja y efectivo
              </button>
            </div>
            {vistaContab === 'finanzas' && (
              <>
                <div className="hidden sm:flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleImprimirPdf}
                    className="flex items-center gap-1.5 text-[11px] font-bold px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 hover:opacity-85"
                    title="Generar vista imprimible / PDF del reporte financiero"
                  >
                    <Printer size={13} /> Imprimir / PDF
                  </button>
                  <button
                    type="button"
                    disabled={exportLoading}
                    onClick={handleExportarExcel}
                    className="flex items-center gap-1.5 text-[11px] font-bold px-3 py-2 rounded-xl transition-all"
                    style={{ background: exportLoading ? 'rgba(16,185,129,0.04)' : 'rgba(16,185,129,0.1)',
                             color: isDark ? '#34D399' : '#047857',
                             border:'1px solid rgba(16,185,129,0.2)', cursor: exportLoading ? 'wait' : 'pointer' }}
                    title="Exportar a Excel con desglose mano de obra vs repuestos"
                  >
                    <Download size={13}/> {exportLoading ? 'Cargando...' : 'Exportar Excel'}
                  </button>
                </div>

                <Button
                  icon={<Plus size={14}/>}
                  onClick={() => setModalGasto(true)}
                  className="flex-1 sm:flex-none min-h-[44px] order-1 sm:order-none"
                >
                  Registrar gasto
                </Button>

                <div className="relative sm:hidden order-2" ref={masAccionesRef}>
                  <Button
                    ref={masAccionesBtnRef}
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="min-h-[44px]"
                    icon={<MoreVertical size={15} />}
                    aria-haspopup="menu"
                    aria-expanded={masAccionesOpen}
                    onClick={() => setMasAccionesOpen(v => !v)}
                  >
                    Más acciones
                  </Button>
                  {masAccionesOpen && (
                    <div
                      role="menu"
                      className="absolute right-0 top-full mt-2 w-52 max-w-[calc(100vw-2rem)] rounded-xl bg-white dark:bg-[#161B24] border border-slate-200 dark:border-white/10 shadow-modal py-1.5 z-40"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => { setMasAccionesOpen(false); handleImprimirPdf(); }}
                        className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 text-left"
                      >
                        <Printer size={14} className="shrink-0" />
                        <span>Imprimir / PDF</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={exportLoading}
                        onClick={() => { setMasAccionesOpen(false); void handleExportarExcel(); }}
                        className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-50 text-left"
                      >
                        <Download size={14} className="shrink-0" />
                        <span>{exportLoading ? 'Cargando...' : 'Exportar Excel'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {vistaContab === 'finanzas' && (
        <div className="flex flex-wrap items-center gap-3">
          {/* Tabs de tipo */}
          <div className="grid grid-cols-5 sm:inline-flex w-full sm:w-auto rounded-xl overflow-hidden"
               style={{ border: `1px solid ${isDark ? 'rgba(255,255,255,0.08)' : '#E4E7EC'}` }}>
            {FILTROS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                aria-pressed={filtroTipo === key}
                onClick={() => setFiltroTipo(key)}
                className="min-h-[44px] px-1.5 sm:px-3 py-2 text-xs sm:text-sm font-semibold transition-colors text-center"
                style={{
                  background: filtroTipo === key
                    ? isDark ? 'rgba(225,20,40,0.18)' : 'rgba(225,20,40,0.12)'
                    : 'transparent',
                  color: filtroTipo === key
                    ? isDark ? '#fff' : '#C8001A'
                    : 'var(--om-muted)',
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Selector de fecha específica (día / semana) */}
          {(filtroTipo === 'dia' || filtroTipo === 'semana') && (
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Calendar size={14} className="text-[var(--om-muted)] shrink-0" />
              <input
                type="date"
                value={filtroFecha}
                onChange={e => setFiltroFecha(e.target.value || hoyStr)}
                className="gm-select-d text-sm min-h-[44px] sm:h-9 sm:min-h-[36px] px-2.5 flex-1 sm:flex-none"
              />
              {filtroTipo === 'semana' && (
                <span className="text-[11px] text-[var(--om-muted)] font-semibold shrink-0">{weekLabel(filtroFecha)}</span>
              )}
            </div>
          )}

          {/* Selector mes + año */}
          {filtroTipo === 'mes' && (
            <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
              <select
                value={filtroMes}
                onChange={e => setFiltroMes(Number(e.target.value))}
                className="gm-select-d text-sm min-h-[44px] sm:h-9 sm:min-h-[36px] w-full sm:min-w-[110px] sm:w-auto"
              >
                {MES_LABELS.map((m, i) => <option key={i} value={i+1}>{m}</option>)}
              </select>
              <select
                value={filtroAnio}
                onChange={e => setFiltroAnio(Number(e.target.value))}
                className="gm-select-d text-sm min-h-[44px] sm:h-9 sm:min-h-[36px] w-full sm:w-24"
              >
                {yearsOpts.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
          )}

          {/* Selector año */}
          {filtroTipo === 'anio' && (
            <select
              value={filtroAnio}
              onChange={e => setFiltroAnio(Number(e.target.value))}
              className="gm-select-d text-sm min-h-[44px] sm:h-9 sm:min-h-[36px] w-full sm:w-24"
            >
              {yearsOpts.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          )}

          {/* Label del filtro activo */}
          <span
            className={`${filtroTipo === 'semana' ? 'inline-flex' : 'hidden sm:inline-flex'} text-[11px] font-semibold px-3 py-1.5 rounded-lg`}
            style={{
              background: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)',
              color:      'var(--om-muted)',
              border:     `1px solid ${isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)'}`,
            }}
          >
            {filtroLabel(filtroTipo, filtroFecha, filtroMes, filtroAnio)}
          </span>
        </div>
        )}
      </div>

      {vistaContab === 'caja' ? <CajaPanel /> : !loading && loadError && registros.length === 0 && facturas.length === 0 && gastos.length === 0 ? (
        <StateBlock
          kind="error"
          icon={AlertTriangle}
          title="No pudimos cargar finanzas"
          description={loadError}
          actionLabel="Reintentar"
          onAction={() => void fetchData()}
        />
      ) : (
        <>
      {loadError && (
        <div role="alert" className="rounded-xl border border-red-300 dark:border-red-500/35 bg-red-50 dark:bg-red-500/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle size={17} className="text-[#C81E2B] dark:text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-xs font-medium text-slate-800 dark:text-slate-200">{loadError}</p>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={() => void fetchData()}>
            Reintentar
          </Button>
        </div>
      )}

      {/* ─── KPI cards + Accesos rápidos móviles (Resumen) ─── */}
      <div className={mobileTab === 'resumen' ? 'space-y-4' : 'hidden md:block'}>
        {loading ? (
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
            {[1,2,3,4].map(i => <div key={i} className="gm-card-d rounded-2xl p-6 h-28 skeleton-d"/>)}
          </div>
        ) : (
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
            {KPIs.map(({ label, value, sub, icon: Icon, color, bg, border }) => (
              <div key={label} className="rounded-2xl p-4 sm:p-5 flex flex-col gap-3 min-w-0"
                   style={{ background:bg, border:`1px solid ${border}` }}>
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <p className="text-[10px] tracking-[0.2em] uppercase font-black text-[var(--om-muted)] truncate">{label}</p>
                  <Icon size={16} className="shrink-0" style={{ color }}/>
                </div>
                <p className="text-lg sm:text-2xl font-black tabular-nums min-w-0 break-words" style={{ color }}>{value}</p>
                <p className="text-[11px] text-[var(--om-muted)] break-words">{sub}</p>
              </div>
            ))}
          </div>
        )}

        <div className="md:hidden space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => selectMobileTab('movimientos')}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--om-border)] bg-[var(--om-surface)] text-xs font-bold text-[var(--om-ink)] flex items-center justify-center hover:bg-[var(--om-surface-hover)] transition-colors"
            >
              Ver movimientos ({movimientos.length})
            </button>
            <button
              type="button"
              onClick={() => selectMobileTab('analisis')}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--om-border)] bg-[var(--om-surface)] text-xs font-bold text-[var(--om-ink)] flex items-center justify-center hover:bg-[var(--om-surface-hover)] transition-colors"
            >
              Ver análisis
            </button>
          </div>

          <details className="gm-card-d rounded-2xl overflow-hidden">
            <summary className="min-h-[44px] px-4 py-3 flex items-center justify-between gap-2 cursor-pointer text-xs font-bold text-[var(--om-ink)] select-none list-none">
              <span>Últimos 5 movimientos</span>
              <span className="text-[11px] font-semibold text-[var(--om-muted)]">
                {movimientos.slice(0, 5).length} recientes
              </span>
            </summary>
            <div className="space-y-3 p-3.5 pt-2 border-t border-[var(--om-border)]">
              {loading ? (
                [1,2,3].map(i => (
                  <div key={i} className="rounded-xl p-4 border border-slate-200/80 dark:border-white/10 space-y-2">
                    <div className="skeleton-d h-3.5 w-24 rounded" />
                    <div className="skeleton-d h-4 w-48 rounded" />
                    <div className="skeleton-d h-3.5 w-20 rounded" />
                  </div>
                ))
              ) : movimientos.length === 0 ? (
                <div className="py-8 text-center flex flex-col items-center gap-2">
                  <Wallet size={24} className="text-[var(--om-muted)] opacity-40"/>
                  <p className="text-xs text-[var(--om-muted)]">Sin movimientos para este período</p>
                </div>
              ) : movimientos.slice(0, 5).map((m, idx) => (
                <MovimientoMobileCard
                  key={`resumen-${m.tipo}-${m.id}-${idx}`}
                  m={m}
                  onDelete={handleEliminarGasto}
                  deleting={deletingGastoId === m.id_pago}
                />
              ))}
            </div>
          </details>
        </div>
      </div>

      {/* ─── Desglose Mano de Obra vs Repuestos ─── */}
      <div className="section-enter rounded-2xl p-5 hidden md:flex flex-wrap gap-4 items-center"
           style={{ background: isDark ? 'rgba(255,255,255,0.025)' : '#F8F9FC',
                    border: `1px solid ${isDark ? 'rgba(255,255,255,0.06)' : '#E4E7EC'}` }}>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] tracking-[0.2em] uppercase font-black mb-1"
             style={{ color: 'var(--om-muted)' }}>
            Desglose del período
          </p>
          {desglose ? (
            <div className="flex flex-wrap gap-6">
              <div>
                <p className="text-[10px] text-blue-700 dark:text-blue-300 uppercase font-bold mb-0.5">Mano de obra</p>
                <p className="text-xl font-black text-blue-700 dark:text-blue-400">{fmtMoney(desglose.mano)}</p>
                {(desglose.mano + desglose.rep) > 0 &&
                  <p className="text-[10px]" style={{ color: 'var(--om-muted)' }}>
                    {((desglose.mano / (desglose.mano + desglose.rep)) * 100).toFixed(1)}% del total
                  </p>}
              </div>
              <div>
                <p className="text-[10px] text-amber-700 dark:text-amber-300 uppercase font-bold mb-0.5">Repuestos</p>
                <p className="text-xl font-black text-amber-700 dark:text-amber-400">{fmtMoney(desglose.rep)}</p>
                {(desglose.mano + desglose.rep) > 0 &&
                  <p className="text-[10px]" style={{ color: 'var(--om-muted)' }}>
                    {((desglose.rep / (desglose.mano + desglose.rep)) * 100).toFixed(1)}% del total
                  </p>}
              </div>
            </div>
          ) : (
            <p className="text-[11px]" style={{ color: 'var(--om-muted)' }}>
              Calcula cuánto viene de mano de obra y cuánto de repuestos.
            </p>
          )}
        </div>
        <button
          type="button"
          disabled={desgloseLoading}
          onClick={async () => {
            const ordered = filtrar(cobrosDeOrdenes(registros));
            const facturasDirectas = filtrar(facturas.filter(f => f.origen_venta === 'INVENTARIO' && !registros.some(r => r.id_factura === f.id_factura)).map(f => ({ ...f, fecha: f.fecha_emision || f.fecha })));
            setDesgloseLoading(true);
            try {
              const movimientos = [
                ...ordered.map(r => ({ monto: r.costo_total, total: registros.find(o => o.id_registro === r.id_registro)?.costo_total ?? r.costo_total, detalles: r.detalles ?? [] })),
                ...await Promise.all(facturasDirectas.map(async f => ({
                  monto: f.costo_total,
                  total: f.costo_total,
                  detalles: (await detallesFacturaApi.byFactura(f.id_factura)).data as DetalleFila[],
                }))),
              ];
              let mano = 0, rep = 0;
              for (const m of movimientos) {
                const d = distribuirCobro(m.monto, m.total, m.detalles);
                mano += d.mano; rep += d.repuestos;
              }
              setDesglose({ mano, rep });
            } catch (err) { setDesglose(null); toast.error(getErrorMsg(err)); } finally {
              setDesgloseLoading(false);
            }
          }}
          className="flex items-center gap-1.5 min-h-[44px] text-[11px] font-bold px-4 py-2.5 rounded-xl transition-all shrink-0"
          style={{
            background: desgloseLoading ? 'rgba(59,130,246,0.04)' : 'rgba(59,130,246,0.1)',
            color: 'var(--om-info)',
            border: '1px solid rgba(59,130,246,0.2)',
            cursor: desgloseLoading ? 'wait' : 'pointer',
          }}>
          <Activity size={13}/> {desgloseLoading ? 'Calculando...' : desglose ? 'Recalcular' : 'Calcular desglose'}
        </button>
      </div>

      {/* ─── RENTABILIDAD Y MÁRGENES ─── */}
      <div className={`section-enter rounded-2xl overflow-hidden ${mobileTab === 'analisis' ? 'block' : 'hidden md:block'}`}
           style={{ border: `1px solid ${isDark ? 'rgba(225,20,40,0.15)' : 'rgba(225,20,40,0.2)'}` }}>
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
             style={{ background: isDark ? 'rgba(225,20,40,0.08)' : 'rgba(225,20,40,0.06)' }}>
          <div>
            <p className="text-[10px] tracking-[0.2em] uppercase font-black text-gm-red">Rentabilidad y márgenes</p>
            <p className="text-sm font-bold mt-0.5" style={{ color: isDark ? 'rgba(255,255,255,0.75)' : '#15151B' }}>
              Mano de obra vs Repuestos · {cierre ? cierre.label : filtroLabel(filtroTipo, filtroFecha, filtroMes, filtroAnio)}
            </p>
          </div>
          <button
            type="button"
            disabled={cierreLoading}
            onClick={calcularCierre}
            className="flex items-center gap-1.5 min-h-[44px] text-[11px] font-bold px-4 py-2.5 rounded-xl transition-all"
            style={{
              background: cierreLoading ? 'rgba(225,20,40,0.04)' : 'rgba(225,20,40,0.12)',
              color: cierreLoading
                ? (isDark ? 'rgba(252,165,165,0.5)' : 'rgba(185,28,28,0.5)')
                : (isDark ? '#FCA5A5' : '#B91C1C'),
              border: '1px solid rgba(225,20,40,0.25)',
              cursor: cierreLoading ? 'wait' : 'pointer',
            }}>
            <Receipt size={13}/> {cierreLoading ? 'Calculando...' : cierre ? 'Recalcular' : 'Calcular márgenes'}
          </button>
        </div>

        {cierre ? (() => {
          const moPC  = cierre.totalRevenue > 0 ? (cierre.manoRevenue / cierre.totalRevenue) * 100 : 0;
          const repPC = cierre.totalRevenue > 0 ? (cierre.repRevenue  / cierre.totalRevenue) * 100 : 0;
          const moHealth  = moPC  >= 40 ? 'good' : moPC  >= 20 ? 'mid' : 'low';
          const repHealth = cierre.repMargen >= 30 ? 'good' : cierre.repMargen >= 15 ? 'mid' : 'low';
          const hColor = (h: 'good'|'mid'|'low') => h === 'good' ? '#10B981' : h === 'mid' ? '#F59E0B' : '#F43F5E';
          const hBadgeClass = (h: 'good'|'mid'|'low') =>
            h === 'good'
              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
              : h === 'mid'
                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                : 'bg-red-500/15 text-red-700 dark:text-rose-400';
          const hTextClass = (h: 'good'|'mid'|'low') =>
            h === 'good'
              ? 'text-emerald-700 dark:text-emerald-400'
              : h === 'mid'
                ? 'text-amber-700 dark:text-amber-300'
                : 'text-red-700 dark:text-rose-400';
          const hLabel = (h: 'good'|'mid'|'low', type: 'mo'|'rep') =>
            type === 'mo'
              ? h === 'good' ? '✓ Buena participación' : h === 'mid' ? '⚠ Puede subir' : '✗ Poca mano de obra'
              : h === 'good' ? '✓ Buen margen' : h === 'mid' ? '⚠ Margen ajustado' : '✗ Revisa tus precios';

          return (
            <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* MANO DE OBRA */}
              <div className="rounded-xl p-4 min-w-0" style={{ background: isDark ? 'rgba(59,130,246,0.07)' : 'rgba(59,130,246,0.05)', border: '1px solid rgba(59,130,246,0.15)' }}>
                <div className="flex items-center justify-between mb-3 gap-2">
                  <p className="text-[10px] font-black uppercase tracking-wider text-blue-700 dark:text-blue-400">💪 Mano de obra</p>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${hBadgeClass(moHealth)}`}>
                    {hLabel(moHealth, 'mo')}
                  </span>
                </div>
                <p className="text-lg sm:text-2xl font-black text-blue-700 dark:text-blue-400 tabular-nums min-w-0 break-words">{fmtMoney(cierre.manoRevenue)}</p>
                <p className="text-[11px] text-blue-700 dark:text-blue-300 mt-1">100% margen — costo $0.00</p>
                {/* Barra de participación */}
                <div className="mt-3">
                  <div className="flex justify-between text-[10px] mb-1" style={{ color: 'var(--om-muted)' }}>
                    <span>% del ingreso total</span>
                    <span className="font-bold text-blue-700 dark:text-blue-400">{moPC.toFixed(1)}%</span>
                  </div>
                  <div className="h-2 rounded-full overflow-hidden" style={{ background: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)' }}>
                    <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(moPC, 100)}%`, background: 'linear-gradient(90deg,#3B82F6,#60A5FA)' }}/>
                  </div>
                </div>
              </div>

              {/* REPUESTOS */}
              <div className="rounded-xl p-4 min-w-0" style={{ background: isDark ? 'rgba(245,158,11,0.07)' : 'rgba(245,158,11,0.05)', border: '1px solid rgba(245,158,11,0.15)' }}>
                <div className="flex items-center justify-between mb-3 gap-2">
                  <p className="text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">🔧 Repuestos</p>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${hBadgeClass(repHealth)}`}>
                    {hLabel(repHealth, 'rep')}
                  </span>
                </div>
                <p className="text-lg sm:text-2xl font-black text-amber-700 dark:text-amber-400 tabular-nums min-w-0 break-words">{fmtMoney(cierre.repRevenue)}</p>
                <div className="flex gap-4 mt-1">
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">Costo: {fmtMoney(cierre.repCosto)}</p>
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">Ganancia: {fmtMoney(cierre.repProfit)}</p>
                </div>
                {/* Barra de margen */}
                <div className="mt-3">
                  <div className="flex justify-between text-[10px] mb-1" style={{ color: 'var(--om-muted)' }}>
                    <span>Margen de ganancia</span>
                    <span className={`font-bold ${hTextClass(repHealth)}`}>{cierre.repMargen.toFixed(1)}%</span>
                  </div>
                  <div className="h-2 rounded-full overflow-hidden" style={{ background: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)' }}>
                    <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(cierre.repMargen, 100)}%`, background: `linear-gradient(90deg,${hColor(repHealth)},${hColor(repHealth)}88)` }}/>
                  </div>
                </div>
                {/* Split participación */}
                <div className="mt-2 flex justify-between text-[10px]" style={{ color: 'var(--om-muted)' }}>
                  <span>% del ingreso total</span>
                  <span className="font-bold text-amber-700 dark:text-amber-300">{repPC.toFixed(1)}%</span>
                </div>
              </div>

              {/* RESUMEN TOTAL */}
              <div className="md:col-span-2 rounded-xl p-4"
                   style={{ background: isDark ? 'rgba(255,255,255,0.03)' : '#F8F9FC', border: `1px solid ${isDark ? 'rgba(255,255,255,0.07)' : '#E4E7EC'}` }}>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div>
                    <p className="text-[10px] uppercase font-bold mb-1" style={{ color: 'var(--om-muted)' }}>Ingreso bruto</p>
                    <p className="text-lg font-black text-emerald-700 dark:text-emerald-400 tabular-nums">{fmtMoney(cierre.totalRevenue)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase font-bold mb-1" style={{ color: 'var(--om-muted)' }}>Costo repuestos</p>
                    <p className="text-lg font-black text-red-700 dark:text-rose-400 tabular-nums">{fmtMoney(cierre.totalCosto)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase font-bold mb-1" style={{ color: 'var(--om-muted)' }}>Ganancia real</p>
                    <p className={`text-lg font-black tabular-nums ${cierre.gananciaReal >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-rose-400'}`}>{fmtMoney(cierre.gananciaReal)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase font-bold mb-1" style={{ color: 'var(--om-muted)' }}>Margen neto</p>
                    <p className={`text-lg font-black tabular-nums ${cierre.margenReal >= 40 ? 'text-emerald-700 dark:text-emerald-400' : cierre.margenReal >= 20 ? 'text-amber-700 dark:text-amber-300' : 'text-red-700 dark:text-rose-400'}`}>
                      {cierre.margenReal.toFixed(1)}%
                    </p>
                  </div>
                </div>
                {/* Barra visual mano vs repuesto */}
                <div className="mt-4">
                  <p className="text-[10px] mb-2 font-semibold" style={{ color: 'var(--om-muted)' }}>Composición del ingreso</p>
                  <div className="h-3 rounded-full overflow-hidden flex">
                    {cierre.manoRevenue > 0 && (
                      <div style={{ width: `${moPC}%`, background: 'linear-gradient(90deg,#3B82F6,#60A5FA)', flexShrink: 0 }}/>
                    )}
                    {cierre.repRevenue > 0 && (
                      <div style={{ width: `${repPC}%`, background: 'linear-gradient(90deg,#F59E0B,#FCD34D)', flexShrink: 0 }}/>
                    )}
                  </div>
                  <div className="flex gap-4 mt-1.5">
                    <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-blue-400"/><span className="text-[10px]" style={{ color: 'var(--om-muted)' }}>Mano de obra {moPC.toFixed(0)}%</span></div>
                    <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-amber-400"/><span className="text-[10px]" style={{ color: 'var(--om-muted)' }}>Repuestos {repPC.toFixed(0)}%</span></div>
                  </div>
                </div>
              </div>
            </div>
          );
        })() : (
          <div className="px-5 py-8 text-center">
            <p className="text-[11px]" style={{ color: 'var(--om-muted)' }}>
              Presiona "Calcular márgenes" para ver tus márgenes reales por mano de obra y repuestos.
            </p>
            <p className="text-[10px] mt-1" style={{ color: 'var(--om-muted)' }}>
              Usa el margen de repuestos para saber si estás ganando bien o mal con cada producto.
            </p>
          </div>
        )}
      </div>

      {/* ─── Gráfico de negocio profesional ─── */}
      <div className={`section-enter gm-card-d rounded-2xl p-4 sm:p-6 ${mobileTab === 'analisis' ? 'block' : 'hidden md:block'}`}>
        <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
          <div>
            <p className="text-sm font-bold dark:text-white/85 text-slate-900/85 flex items-center gap-2">
              <Activity size={15} className="text-gm-red"/>
              {filtroTipo === 'dia'    ? `Últimos 7 días` :
               filtroTipo === 'semana' ? `Últimas 4 semanas` :
               filtroTipo === 'mes'   ? `Últimos 6 meses` :
               filtroTipo === 'anio'  ? `Análisis financiero ${filtroAnio}` :
               `Resumen histórico`}
            </p>
            <p className="text-[11px] text-[var(--om-muted)] mt-0.5">
              Barras: ingresos / gastos · Línea amarilla: balance neto por período
            </p>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-sm" style={{ background:'#10B981' }}/><span className="text-[10px] text-[var(--om-muted)] font-semibold">Ingresos</span></div>
              <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-sm" style={{ background:'#F43F5E' }}/><span className="text-[10px] text-[var(--om-muted)] font-semibold">Gastos</span></div>
              <div className="flex items-center gap-1"><div className="w-5 h-0.5 rounded-full" style={{ background:'#F59E0B' }}/><span className="text-[10px] text-[var(--om-muted)] font-semibold">Balance</span></div>
            </div>
          </div>
        </div>
        <BusinessChart ingresos={chartIngresos} gastos={chartGastos} labels={chartLabels} isDark={isDark} active={mobileTab === 'analisis'}/>

        {/* ── Análisis de tendencia por período ── */}
        {!loading && (() => {
          const nonZero = chartIngresos.filter(v => v > 0);
          if (nonZero.length < 2) return null;
          const last3Avg = nonZero.slice(-3).reduce((s,v)=>s+v,0) / Math.min(3, nonZero.length);
          const first3Avg = nonZero.slice(0,3).reduce((s,v)=>s+v,0) / Math.min(3, nonZero.length);
          const tendencia = last3Avg > first3Avg * 1.05 ? 'creciente' : last3Avg < first3Avg * 0.95 ? 'decreciente' : 'estable';
          const tendClass = tendencia === 'creciente' ? 'text-emerald-700 dark:text-emerald-400' : tendencia === 'decreciente' ? 'text-red-700 dark:text-rose-400' : 'text-amber-700 dark:text-amber-300';
          const maxMes = chartLabels[chartIngresos.indexOf(Math.max(...chartIngresos))];
          const totalIng = chartIngresos.reduce((s,v)=>s+v,0);
          const totalGas = chartGastos.reduce((s,v)=>s+v,0);
          const rentabilidad = totalIng > 0 ? ((totalIng - totalGas) / totalIng * 100) : 0;
          return (
            <div className="mt-5 pt-5 border-t grid grid-cols-3 gap-2 sm:gap-4"
                 style={{ borderColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)' }}>
              <div className="text-center">
                <p className="text-[10px] text-[var(--om-muted)] uppercase tracking-widest mb-1">Tendencia</p>
                <p className={`text-sm font-black capitalize ${tendClass}`}>
                  {tendencia === 'creciente' ? '▲' : tendencia === 'decreciente' ? '▼' : '→'} {tendencia}
                </p>
              </div>
              <div className="text-center">
                <p className="text-[10px] text-[var(--om-muted)] uppercase tracking-widest mb-1">Mejor mes</p>
                <p className="text-sm font-black dark:text-white/80 text-slate-900/80">{maxMes}</p>
              </div>
              <div className="text-center">
                <p className="text-[10px] text-[var(--om-muted)] uppercase tracking-widest mb-1">Rentabilidad</p>
                <p className={`text-sm font-black ${rentabilidad >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-rose-400'}`}>
                  {rentabilidad.toFixed(1)}%
                </p>
              </div>
            </div>
          );
        })()}
      </div>

      {/* ─── Tabla de movimientos ─── */}
      <div className={`section-enter gm-card-d rounded-2xl overflow-hidden ${mobileTab === 'movimientos' ? 'block' : 'hidden md:block'}`}>
        <div className="px-4 sm:px-5 py-4 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold dark:text-white/80 text-slate-900/80">Movimientos</p>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <select
              aria-label="Filtrar movimientos por categoría"
              className="gm-select-d text-xs w-full sm:w-auto min-h-[44px] sm:min-h-[40px]"
              value={categoriaFiltro}
              onChange={e => setCategoriaFiltro(e.target.value)}
            >
              <option value="TODAS">Todas las categorías</option>
              {categoriasFiltroOpciones.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <select
              aria-label="Filtrar movimientos por método de pago"
              className="gm-select-d text-xs w-full sm:w-auto min-h-[44px] sm:min-h-[40px]"
              value={metodoFiltro}
              onChange={e => setMetodoFiltro(e.target.value)}
            >
              <option value="TODOS">Todos los métodos</option>
              <option value="EFECTIVO">Efectivo</option>
              <option value="TRANSFERENCIA">Transferencia</option>
              <option value="TARJETA">Tarjeta</option>
              <option value="OTRO">Otro</option>
              <option value="SIN_ESPECIFICAR">Sin especificar</option>
            </select>
            <span className="text-[10px] text-[var(--om-muted)] font-semibold">{movimientos.length} registros</span>
          </div>
        </div>
        {/* Vista móvil en tarjetas */}
        <div className="space-y-3 p-3.5 md:hidden">
          {loading ? (
            [1,2,3].map(i => (
              <div key={i} className="rounded-xl p-4 border border-slate-200/80 dark:border-white/10 space-y-2">
                <div className="skeleton-d h-3.5 w-24 rounded" />
                <div className="skeleton-d h-4 w-48 rounded" />
                <div className="skeleton-d h-3.5 w-20 rounded" />
              </div>
            ))
          ) : movimientos.length === 0 ? (
            <div className="py-12 text-center flex flex-col items-center gap-3">
              <Wallet size={28} className="text-[var(--om-muted)] opacity-40"/>
              <p className="text-sm text-[var(--om-muted)]">Sin movimientos para este período</p>
            </div>
          ) : movimientos.map((m, idx) => (
            <MovimientoMobileCard
              key={`${m.tipo}-${m.id}-${idx}`}
              m={m}
              onDelete={handleEliminarGasto}
              deleting={deletingGastoId === m.id_pago}
            />
          ))}
        </div>
        <div className="hidden md:block overflow-x-auto dark-scroll">
          <table className="gm-table-d">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Descripción</th>
                <th>Tipo</th>
                <th>Método</th>
                <th className="text-right">Monto</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [1,2,3,4,5].map(i => (
                  <tr key={i}>{[70,160,80,90,80,30].map((w,j) => (
                    <td key={j} className="px-4 py-3.5"><div className="skeleton-d h-3.5 rounded" style={{width:w}}/></td>
                  ))}</tr>
                ))
              ) : movimientos.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <div className="py-14 text-center flex flex-col items-center gap-3">
                      <Wallet size={28} className="dark:text-white/12 text-slate-900/12"/>
                      <p className="text-sm dark:text-white/25 text-slate-900/25">Sin movimientos para este período</p>
                    </div>
                  </td>
                </tr>
              ) : movimientos.map((m, idx) => (
                <tr key={`${m.tipo}-${m.id}-${idx}`}>
                  <td className="dark:text-white/35 text-slate-900/35 text-xs whitespace-nowrap">{fmtDateTime(m.fecha)}</td>
                  <td className="dark:text-white/70 text-slate-900/70 text-sm max-w-[240px]">
                    <p className="truncate">{m.desc}</p>
                    {m.cliente && <p className="text-[11px] text-[var(--om-muted)] truncate">{m.cliente}</p>}
                  </td>
                  <td>
                    {m.tipo === 'ingreso' ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                        <ArrowUpRight size={10}/> Ingreso
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-red-700 dark:text-red-400 bg-red-500/10 px-2 py-0.5 rounded-full">
                        <ArrowDownRight size={10}/> Gasto
                      </span>
                    )}
                  </td>
                  <td>
                    <MetodoPagoBadge metodo={m.metodo} metodoRaw={m.metodoRaw} />
                  </td>
                  <td className={`text-right font-black tabular-nums text-sm ${m.tipo==='ingreso'?'text-emerald-700 dark:text-emerald-400':'text-red-700 dark:text-red-400'}`}>
                    {m.tipo==='ingreso'?'+':'-'}{fmtMoney(m.monto)}
                  </td>
                  <td>
                    {m.id_pago != null && (
                      <button
                        type="button"
                        disabled={deletingGastoId === m.id_pago}
                        onClick={() => void handleEliminarGasto(m.id_pago!)}
                        className="icon-btn danger disabled:opacity-40"
                        title="Eliminar gasto"
                        aria-label="Eliminar gasto"
                      >
                        <Trash2 size={12}/>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ─── Modal: registrar gasto ─── */}
      <Modal open={modalGasto} onClose={() => { if (!savingGasto) setModalGasto(false); }} dismissible={!savingGasto} title="Registrar gasto / compra" size="sm"
        footer={<>
          <Button variant="secondary" disabled={savingGasto} onClick={() => setModalGasto(false)}>Cancelar</Button>
          <Button loading={savingGasto} onClick={handleGuardarGasto}>Guardar</Button>
        </>}
      >
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">Categoría / Concepto</label>
            <select className="gm-select-d w-full" value={form.concepto}
              onChange={e => setForm(f => ({ ...f, concepto: e.target.value, empleadoId: 0, empSearch: '' }))}>
              {conceptosDisponibles.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          {/* Selector de empleado — solo para Sueldo, Bono, Anticipo */}
          {CONCEPTOS_EMPLEADO.includes(form.concepto) && (() => {
            const mecYAdmin = empleados.filter(e =>
              !e.roles?.length ||
              e.roles.some(r => ['MECANICO','ADMIN'].includes(r.rol?.nombre ?? ''))
            );
            const filtrados = hasMinSearch(form.empSearch)
              ? mecYAdmin.filter(e => matchesSearch(form.empSearch, [e.nombre_completo, e.nombre_usuario, e.correo, e.cedula]))
              : mecYAdmin;
            const selEmp = empleados.find(e => e.id_usuario === form.empleadoId);
            return (
              <div>
                <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">
                  Empleado <span className="text-gm-red">*</span>
                </label>
                {selEmp ? (
                  <div className="flex items-center justify-between px-3 py-1.5 rounded-xl"
                       style={{ background:'rgba(16,185,129,0.08)', border:'1px solid rgba(16,185,129,0.25)' }}>
                    <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400">{selEmp.nombre_completo.split(' ').slice(0,3).join(' ')}</span>
                    <button
                      type="button"
                      aria-label="Quitar empleado seleccionado"
                      className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-white/50 dark:hover:text-white text-sm ml-2"
                      onClick={() => setForm(f => ({ ...f, empleadoId: 0, empSearch: '' }))}>✕</button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div>
                      <input
                        type="text"
                        className="gm-input-d w-full"
                        placeholder="Buscar empleado..."
                        value={form.empSearch}
                        onChange={e => setForm(f => ({ ...f, empSearch: e.target.value }))}
                      />
                      <SearchMinHint query={form.empSearch} />
                    </div>
                    <div className="max-h-36 overflow-y-auto rounded-xl divide-y divide-slate-200 dark:divide-white/[0.06] om-surface-alt">
                      {filtrados.length === 0
                        ? <p className="px-3 py-2 text-xs text-slate-500 dark:text-white/40">{hasMinSearch(form.empSearch) ? 'Sin coincidencias' : 'Sin empleados disponibles'}</p>
                        : filtrados.map(e => (
                          <button
                            type="button"
                            key={e.id_usuario}
                            className="w-full min-h-[44px] text-left px-3 py-2 text-sm hover:bg-slate-200/60 dark:hover:bg-white/[0.06] transition-colors"
                            onClick={() => setForm(f => ({ ...f, empleadoId: e.id_usuario!, empSearch: '' }))}
                          >
                            <span className="font-semibold text-slate-900 dark:text-white/85">{e.nombre_completo.split(' ').slice(0,3).join(' ')}</span>
                          </button>
                        ))
                      }
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          <div>
            <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">Fecha</label>
            <input type="date" className="gm-input-d" value={form.fecha} onChange={e => setForm(f => ({...f,fecha:e.target.value}))}/>
          </div>
          <div>
            <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">Monto ($)</label>
            <input type="number" className="gm-input-d" placeholder="0.00" step="0.01" value={form.monto} onChange={e => setForm(f => ({...f,monto:e.target.value}))}/>
          </div>
          <div>
            <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">Método de pago</label>
            <select
              className="gm-select-d w-full min-h-[44px]"
              value={form.metodo_pago}
              onChange={e => setForm(f => ({ ...f, metodo_pago: e.target.value }))}
            >
              <option value="EFECTIVO">Efectivo</option>
              <option value="TRANSFERENCIA">Transferencia</option>
              <option value="OTRO">Otro</option>
            </select>
          </div>
          <div>
            <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">Descripción (opcional)</label>
            <input type="text" className="gm-input-d" placeholder="Ej: Aceite 10W40 x5 litros" value={form.notas} onChange={e => setForm(f => ({...f,notas:e.target.value}))}/>
          </div>
        </div>
      </Modal>
        </>
        )}
    </div>
  );
}
