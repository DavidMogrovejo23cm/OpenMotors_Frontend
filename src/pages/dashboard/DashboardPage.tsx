/* ─────────────────────────────────────────────
   OpenMotors — Panel principal del taller
   Prioriza pendientes, órdenes activas, alertas accionables
   y accesos frecuentes según el rol y permisos reales.
   ───────────────────────────────────────────── */

import { useEffect, useState, useMemo, useCallback, useRef, useLayoutEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Wrench,
  Package,
  Car,
  Users,
  ArrowRight,
  Clock,
  AlertTriangle,
  ChevronRight,
  Printer,
  PackagePlus,
  ShoppingCart,
  ScanBarcode,
  Plus,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import ContabilidadChart from '../../components/charts/ContabilidadChart';
import { useAuth } from '../../contexts/AuthContext';
import { ArchivoPrivadoImg } from '../../components/ui/ArchivoPrivadoImg';
import { useTheme } from '../../lib/theme';
import {
  carrosApi,
  registrosApi,
  productosApi,
  pagosEmpleadoApi,
  facturasApi,
  type PagoEmpleadoAPI,
} from '../../lib/api';
import {
  canAccessModulo,
  cobrosDeOrdenes,
  fmtDate,
  fmtMoney,
  escapeHtml,
  localDay,
  toIsoStr,
} from '../../lib/utils';
import { imagenCarro } from '../../lib/fotos';
import { usePolling } from '../../hooks/usePolling';
import type { Factura, RegistroDetalle, Carro, Producto } from '../../types';
import { isNativeApp } from '../../lib/platform';
import MobileDashboard from '../../components/mobile/MobileDashboard';
import TermsModal from '../../components/ui/TermsModal';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import {
  PageHeader,
  StateBlock,
  OrderStatusBadge,
  OrderProgressBar,
  ORDER_STATES,
  getOrderStateMeta,
} from '../../components/ui/WorkshopUI';

function ChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { name: string; value: number; color: string }[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg px-3 py-2 text-xs bg-white dark:bg-[#161B24] border border-slate-200 dark:border-white/15 shadow-md">
      {label && <p className="text-slate-500 dark:text-slate-400 font-semibold mb-1">{label}</p>}
      {payload.map((p) => (
        <p key={p.name} className="font-bold tabular-nums" style={{ color: p.color }}>
          {p.name}: {p.name.includes('$') ? fmtMoney(p.value) : p.value}
        </p>
      ))}
    </div>
  );
}

function useChartWidth() {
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
    const t = setTimeout(measure, 120);
    return () => {
      ro.disconnect();
      clearTimeout(t);
    };
  }, []);
  return { wrapRef, cw };
}

function ActivityAreaChart({
  data,
  isDark,
}: {
  data: { day: string; ordenes: number }[];
  isDark: boolean;
}) {
  const { wrapRef, cw } = useChartWidth();
  const tickColor = isDark ? '#9CA3AF' : '#5A6475';
  const gridColor = isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB';
  const H = 196;
  return (
    <div ref={wrapRef} className="recharts-custom" style={{ width: '100%', height: H }}>
      {cw > 0 && (
        <AreaChart width={cw} height={H} data={data} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
          <XAxis dataKey="day" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip content={<ChartTooltip />} />
          <Area
            type="monotone"
            dataKey="ordenes"
            name="Órdenes"
            stroke="#C81E2B"
            strokeWidth={2}
            fill={isDark ? 'rgba(225, 45, 57, 0.16)' : 'rgba(200, 30, 43, 0.08)'}
            dot={{ r: 3, fill: '#C81E2B', strokeWidth: 0 }}
          />
        </AreaChart>
      )}
    </div>
  );
}

export default function DashboardPage() {
  const { user, isAdmin } = useAuth();
  const [showTerms, setShowTerms] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 767px)').matches
      : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
    setIsMobileViewport(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (user && !isAdmin) {
      try {
        const accepted = localStorage.getItem(`terms_accepted_${user.id_usuario}`);
        if (!accepted) setShowTerms(true);
      } catch {
        setShowTerms(true);
      }
    }
  }, [user, isAdmin]);

  const handleAcceptTerms = () => {
    if (user) {
      try {
        localStorage.setItem(`terms_accepted_${user.id_usuario}`, 'true');
      } catch {
        // Ignorar si el navegador bloquea almacenamiento local
      }
    }
    setShowTerms(false);
  };

  return (
    <>
      {isNativeApp || isMobileViewport ? <MobileDashboard /> : <WebDashboard />}
      {showTerms && <TermsModal onAccept={handleAcceptTerms} />}
    </>
  );
}

function WebDashboard() {
  const [theme] = useTheme();
  const isDark = theme === 'dark';
  const { user, isAdmin, isMecanico } = useAuth();

  const [carros, setCarros] = useState<Carro[]>([]);
  const [registros, setRegistros] = useState<RegistroDetalle[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [gastos, setGastos] = useState<PagoEmpleadoAPI[]>([]);
  const [facturas, setFacturas] = useState<Factura[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Buenos días' : hour < 18 ? 'Buenas tardes' : 'Buenas noches';
  const firstName = user?.nombre_completo?.split(' ')[0] ?? 'Equipo';
  const isOpen = hour >= 8 && hour < 18;

  const load = useCallback(async () => {
    setLoadError('');
    const isStaff = isAdmin || isMecanico;
    const carrosReq = isStaff
      ? carrosApi.list()
      : user?.id_usuario
        ? carrosApi.byUser(user.id_usuario)
        : Promise.resolve({ data: [] as Carro[] });
    const registrosReq = isStaff
      ? registrosApi.list()
      : user?.id_usuario
        ? registrosApi.byClient(user.id_usuario)
        : Promise.resolve({ data: [] as RegistroDetalle[] });
    const promises = [
      carrosReq,
      registrosReq,
      isStaff ? productosApi.list() : Promise.resolve({ data: [] as Producto[] }),
      isAdmin ? pagosEmpleadoApi.listAll() : Promise.resolve({ data: [] as PagoEmpleadoAPI[] }),
      isAdmin ? facturasApi.list() : Promise.resolve({ data: [] as Factura[] }),
    ];
    const [m, r, p, g, f] = await Promise.allSettled(promises);

    if (m.status === 'fulfilled') setCarros(m.value.data as Carro[]);
    if (r.status === 'fulfilled') setRegistros(r.value.data as RegistroDetalle[]);
    if (p.status === 'fulfilled') setProductos(p.value.data as Producto[]);
    if (g.status === 'fulfilled') setGastos(g.value.data as PagoEmpleadoAPI[]);
    if (f.status === 'fulfilled') setFacturas(f.value.data as Factura[]);

    if (m.status === 'rejected' && r.status === 'rejected') {
      setLoadError('No se pudo cargar el resumen del taller. Revisa tu conexión e intenta de nuevo.');
    }

    setLoading(false);
  }, [isAdmin, isMecanico, user?.id_usuario]);

  useEffect(() => {
    load();
  }, [load]);

  usePolling(load, { intervalMs: 25_000 });

  const mesActual = localDay(new Date()).slice(0, 7);

  const cobrosMes = useMemo(
    () => cobrosDeOrdenes(registros).filter((r) => toIsoStr(r.fecha).startsWith(mesActual)),
    [registros, mesActual],
  );

  const ingresosTotal = useMemo(
    () =>
      cobrosMes.reduce((s, r) => s + r.costo_total, 0) +
      facturas
        .filter(
          (f) =>
            f.origen_venta === 'INVENTARIO' &&
            !registros.some((r) => r.id_factura === f.id_factura) &&
            toIsoStr(f.fecha_emision || f.fecha).startsWith(mesActual),
        )
        .reduce((s, f) => s + (f.costo_total ?? 0), 0),
    [cobrosMes, registros, facturas, mesActual],
  );

  const productosBajos = useMemo(
    () =>
      productos
        .filter((p) => p.activo !== false && (p.alerta_stock_minimo ?? p.stock <= (p.stock_minimo ?? 2)))
        .sort((a, b) => a.stock - b.stock),
    [productos],
  );
  const stockCritico = productosBajos.length;
  const sinStock = productosBajos.filter((p) => p.stock <= 0).length;

  const pendientes = useMemo(() => registros.filter((r) => r.estado === 0), [registros]);
  const enProceso = useMemo(() => registros.filter((r) => r.estado === 1), [registros]);
  const finalizadas = useMemo(() => registros.filter((r) => r.estado === 2), [registros]);
  const activas = pendientes.length + enProceso.length + finalizadas.length;

  const ordenesPrioritarias = useMemo(() => {
    const enCurso = registros
      .filter((r) => r.estado < 3)
      .sort((a, b) => a.estado - b.estado || toIsoStr(b.fecha).localeCompare(toIsoStr(a.fecha)));
    return enCurso.length > 0 ? enCurso.slice(0, 8) : registros.slice(0, 6);
  }, [registros]);

  const areaData = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (6 - i));
      return localDay(d);
    });
    return days.map((day) => ({
      day: day.slice(5),
      ordenes: registros.filter((r) => toIsoStr(r.fecha).startsWith(day)).length,
    }));
  }, [registros]);

  const contabilidadData = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (6 - i));
      return localDay(d);
    });
    return days.map((day) => {
      const dayRegs = cobrosDeOrdenes(registros).filter((r) => toIsoStr(r.fecha).startsWith(day));
      const dayGastos = gastos.filter((g) => toIsoStr(g.fecha).startsWith(day));
      const ingresosDia = dayRegs.reduce((s, r) => s + (r.costo_total ?? 0), 0);
      const gastosDia = dayGastos.reduce((s, g) => s + (g.monto ?? 0), 0);
      return {
        name: day.slice(5),
        Ingresos: ingresosDia,
        Gastos: gastosDia,
        Balance: ingresosDia - gastosDia,
      };
    });
  }, [registros, gastos]);

  const estadoResumen = useMemo(
    () =>
      ORDER_STATES.map((st) => {
        const count = registros.filter((r) => r.estado === st.value).length;
        const pct = registros.length > 0 ? Math.round((count / registros.length) * 100) : 0;
        return { ...st, count, pct };
      }),
    [registros],
  );

  const printWeeklyReport = () => {
    const hoy = new Date();
    const hace7 = new Date();
    hace7.setDate(hoy.getDate() - 6);
    const inicioStr = localDay(hace7);
    const enRango = (f: unknown) => toIsoStr(f) >= inicioStr;

    const regsWeek = registros.filter((r) => enRango(r.fecha));
    const completadas = regsWeek.filter((r) => r.estado >= 2).length;
    const facturadas = cobrosDeOrdenes(registros).filter((r) => enRango(r.fecha));
    const ingresosWeek = facturadas.reduce((s, r) => s + (r.costo_total ?? 0), 0);
    const ticketProm = facturadas.length ? ingresosWeek / facturadas.length : 0;

    const tiposWeek: Record<string, number> = {};
    regsWeek.forEach((r) => {
      const t = r.tipo_servicio ?? 'Otro';
      tiposWeek[t] = (tiposWeek[t] ?? 0) + 1;
    });
    const topTipos = Object.entries(tiposWeek)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    const rango = `${hace7.toLocaleDateString('es-EC', { day: 'numeric', month: 'short' })} – ${hoy.toLocaleDateString('es-EC', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    const w = window.open('', '_blank', 'width=900,height=760');
    if (!w) return;
    const kpi = (label: string, val: string, color: string) =>
      `<div style="flex:1;min-width:120px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:12px 14px">
        <p style="margin:0;font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:#64748B;font-weight:700">${label}</p>
        <p style="margin:6px 0 0;font-size:22px;font-weight:800;color:${color}">${val}</p>
      </div>`;
    w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
      <title>OpenMotors — Reporte semanal ${rango}</title>
      <style>
        *{box-sizing:border-box;margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        body{font-family:'Inter','Segoe UI',Arial,sans-serif;color:#111827;background:#fff;padding:28px}
        .head{background:#111827;border-radius:12px;padding:20px 24px;color:#fff;display:flex;justify-content:space-between;align-items:center}
        .brand{font-size:24px;font-weight:800}.brand span{color:#C81E2B}
        .tag{font-size:11px;color:#9CA3AF;margin-top:4px}
        .badge{background:rgba(200,30,43,.2);border:1px solid rgba(200,30,43,.4);border-radius:8px;padding:8px 12px;text-align:right}
        .badge p{font-size:10px;font-weight:700;color:#FCA5A5;text-transform:uppercase}
        .badge span{font-size:12px;font-weight:600;color:#fff}
        h3{font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:#64748B;margin:22px 0 10px}
        table{width:100%;border-collapse:collapse;font-size:13px}
        th{text-align:left;color:#475569;font-size:11px;text-transform:uppercase;padding:8px 10px;border-bottom:2px solid #E2E8F0}
        td{padding:8px 10px;border-bottom:1px solid #F1F5F9}
        .r{text-align:right}.b{font-weight:700}
        .foot{margin-top:26px;text-align:center;font-size:11px;color:#94A3B8;border-top:1px solid #E2E8F0;padding-top:12px}
        @media print{body{padding:12px}}
      </style></head><body>
      <div class="head">
        <div><div class="brand">Open<span>Motors</span></div><div class="tag">Reporte semanal del taller · Cuenca, Ecuador</div></div>
        <div class="badge"><p>Periodo</p><span>${rango}</span></div>
      </div>
      <h3>Resumen de la semana</h3>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        ${kpi('Órdenes', String(regsWeek.length), '#111827')}
        ${kpi('Completadas', String(completadas), '#15803D')}
        ${kpi('Cobros', String(facturadas.length), '#1D4ED8')}
        ${kpi('Ingresos', fmtMoney(ingresosWeek), '#C81E2B')}
        ${kpi('Ticket promedio', fmtMoney(ticketProm), '#6D28D9')}
        ${kpi('Vehículos registrados', String(carros.length), '#334155')}
      </div>
      <h3>Servicios de la semana (${regsWeek.length})</h3>
      <table><thead><tr><th>Fecha</th><th>Cliente</th><th>Placa</th><th>Servicio</th><th class="r">Total</th></tr></thead><tbody>
        ${regsWeek
          .slice(0, 30)
          .map(
            (r) => `<tr>
          <td>${escapeHtml(fmtDate(r.fecha))}</td>
          <td>${escapeHtml(r.nombre_cliente ?? '—')}</td>
          <td>${escapeHtml(r.placa ?? '—')}</td>
          <td>${escapeHtml(r.tipo_servicio ?? '—')}</td>
          <td class="r b">${escapeHtml(fmtMoney(r.costo_total ?? 0))}</td></tr>`,
          )
          .join('') || '<tr><td colspan="5" style="text-align:center;color:#64748B;padding:16px">Sin servicios esta semana</td></tr>'}
      </tbody></table>
      <div style="display:flex;gap:24px;flex-wrap:wrap">
        <div style="flex:1;min-width:240px">
          <h3>Servicios más solicitados</h3>
          <table><tbody>${topTipos.map(([t, n]) => `<tr><td>${escapeHtml(t)}</td><td class="r b">${n}</td></tr>`).join('') || '<tr><td style="color:#64748B">—</td></tr>'}</tbody></table>
        </div>
        <div style="flex:1;min-width:240px">
          <h3>Stock bajo mínimo</h3>
          <table><tbody>${productosBajos
            .slice(0, 8)
            .map(
              (p) =>
                `<tr><td>${escapeHtml(p.nombre)}</td><td class="r b" style="color:${p.stock <= 0 ? '#C81E2B' : '#B45309'}">${p.stock} u.</td></tr>`,
            )
            .join('') || '<tr><td style="color:#15803D">Todo en orden</td></tr>'}</tbody></table>
        </div>
      </div>
      <div class="foot">Generado el ${hoy.toLocaleString('es-EC')} · OpenMotors</div>
    </body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 400);
  };

  /* ── Vista CLIENTE ── */
  if (!isAdmin && !isMecanico) {
    const myCarros = carros.filter((m) => m.id_usuario === user?.id_usuario);
    const myPlacas = new Set(myCarros.map((m) => m.placa));
    const myRegs = registros
      .filter((r) => myPlacas.has(r.placa))
      .sort((a, b) => toIsoStr(b.fecha).localeCompare(toIsoStr(a.fecha)));
    const myActive = myRegs.filter((r) => r.estado < 3);

    return (
      <div className="space-y-6">
        <PageHeader
          section={`${greeting}, ${firstName}`}
          title="Resumen de tus vehículos"
          description="Revisa el estado actual de tus reparaciones, consulta evidencias y mantén el control de tu mantenimiento."
          actions={
            <Link
              to="/portal"
              className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-lg text-sm font-semibold bg-[#C81E2B] !text-white hover:bg-[#A11520] transition-colors"
            >
              <Wrench size={16} /> Ver mis servicios
            </Link>
          }
        />

        {/* Órdenes en curso del cliente */}
        <section className="space-y-3" aria-label="Trabajos activos">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {myActive.length > 0 ? 'Tus vehículos en el taller' : 'Estado actual'}
          </h2>
          {myActive.length === 0 ? (
            <StateBlock
              kind="empty"
              icon={CheckCircle2}
              title="No tienes órdenes activas en este momento"
              description="Cuando ingreses tu vehículo al taller, aquí verás cada avance paso a paso junto con fotos y reportes."
              actionLabel="Ver mi historial de servicios"
              actionTo="/portal"
            />
          ) : (
            <div className="space-y-3">
              {myActive.map((r) => {
                const meta = getOrderStateMeta(r.estado);
                return (
                  <article key={r.id_registro} className="om-surface p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="plate-tag">{r.placa}</span>
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            Orden #{r.id_registro} · Ingreso {fmtDate(r.fecha)}
                          </span>
                        </div>
                        <p className="text-base font-bold text-slate-900 dark:text-white">
                          {r.marca_vehiculo} {r.modelo_vehiculo} — {r.tipo_servicio || 'Servicio de taller'}
                        </p>
                        <p className="text-sm text-slate-600 dark:text-slate-300">{meta.clientExplain}</p>
                      </div>
                      <OrderStatusBadge estado={r.estado} forClient />
                    </div>
                    <OrderProgressBar estado={r.estado} forClient />
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {r.fecha_entrega_estimada
                          ? `Entrega estimada: ${fmtDate(r.fecha_entrega_estimada)}`
                          : 'Te avisaremos apenas esté listo para retirar.'}
                      </span>
                      <Link
                        to={`/ordenes/${r.id_registro}`}
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#C81E2B] dark:text-red-400 hover:underline"
                      >
                        Ver avance y evidencias <ArrowRight size={15} />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Mis vehículos */}
        <section className="space-y-3" aria-label="Mis vehículos">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Mis vehículos ({myCarros.length})
            </h2>
            <Link to="/mi-carro" className="text-xs font-semibold text-[#C81E2B] dark:text-red-400 hover:underline">
              Gestionar vehículos →
            </Link>
          </div>
          {myCarros.length === 0 ? (
            <div className="om-surface p-6 text-center text-sm text-slate-500 dark:text-slate-400">
              Aún no tienes vehículos vinculados a tu cuenta.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {myCarros.map((c) => {
                const foto = imagenCarro(c);
                return (
                  <Link
                    key={c.id_vehiculo}
                    to="/mi-carro"
                    className="om-surface overflow-hidden hover:border-slate-300 dark:hover:border-white/20 transition-colors flex flex-col"
                  >
                    {foto ? (
                      <img
                        src={foto}
                        alt={`${c.marca} ${c.modelo} (${c.placa})`}
                        className="h-36 w-full object-cover border-b border-slate-200 dark:border-white/10"
                      />
                    ) : null}
                    <div className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <span className="plate-tag">{c.placa}</span>
                        <p className="text-sm font-bold text-slate-900 dark:text-white mt-2 truncate">
                          {c.marca} {c.modelo}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {c.anio} · {(c.kilometraje ?? 0).toLocaleString('es-EC')} km
                        </p>
                      </div>
                      <ChevronRight size={16} className="text-slate-400 shrink-0" />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }

  /* ── Vista ADMIN / MECÁNICO ── */
  if (loading) {
    return (
      <div className="space-y-5">
        <div className="h-14 w-72 skeleton-d" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton-d h-24" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 skeleton-d h-72" />
          <div className="skeleton-d h-72" />
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <StateBlock
        kind="error"
        title="No pudimos cargar el panel"
        description={loadError}
        actionLabel="Reintentar"
        onAction={load}
      />
    );
  }

  const canManageCarros = isAdmin || (isMecanico && Boolean(user?.permisos?.includes('recepcion')));
  const puede = (mod: string) => canAccessModulo(user?.permisos, mod, isAdmin, isMecanico);

  const attentionItems = [
    ...(pendientes.length > 0
      ? [
          {
            id: 'pendientes',
            tone: 'warning' as const,
            title: `${pendientes.length} orden${pendientes.length === 1 ? '' : 'es'} pendiente${pendientes.length === 1 ? '' : 's'} de iniciar`,
            desc: 'Falta completar recepción o pasar a revisión.',
            cta: 'Atender pendientes',
            to: '/registros?estado=0',
            icon: Clock,
          },
        ]
      : []),
    ...(finalizadas.length > 0
      ? [
          {
            id: 'finalizadas',
            tone: 'success' as const,
            title: `${finalizadas.length} vehículo${finalizadas.length === 1 ? '' : 's'} listo${finalizadas.length === 1 ? '' : 's'} para entrega`,
            desc: 'Confirma cobro, avisa al cliente y registra la entrega.',
            cta: 'Ver listas',
            to: '/registros?estado=2',
            icon: CheckCircle2,
          },
        ]
      : []),
    ...(stockCritico > 0
      ? [
          {
            id: 'stock',
            tone: 'danger' as const,
            title: `${stockCritico} repuesto${stockCritico === 1 ? '' : 's'} con stock bajo${sinStock > 0 ? ` (${sinStock} agotado${sinStock === 1 ? '' : 's'})` : ''}`,
            desc: 'Revisa existencias antes de comprometer repuestos en una orden.',
            cta: 'Revisar bodega',
            to: '/inventario?stock=low',
            icon: AlertTriangle,
          },
        ]
      : []),
  ];

  const tareasFrecuentes = [
    ...(isAdmin
      ? [
          {
            to: '/registros?nueva=1',
            label: 'Crear orden de trabajo',
            desc: 'Ingresar vehículo al taller',
            icon: Plus,
            highlight: true,
          },
        ]
      : [
          {
            to: '/registros',
            label: 'Ver órdenes del taller',
            desc: `${activas} activa${activas === 1 ? '' : 's'} en este momento`,
            icon: Wrench,
            highlight: true,
          },
        ]),
    ...(canManageCarros
      ? [
          {
            to: '/carros?nuevo=1',
            label: 'Registrar vehículo',
            desc: 'Alta rápida con placa y dueño',
            icon: Car,
            highlight: false,
          },
        ]
      : []),
    ...(puede('inventario')
      ? [
          {
            to: '/inventario',
            label: 'Consultar inventario',
            desc: `${productos.length} repuestos en catálogo`,
            icon: Package,
            highlight: false,
          },
        ]
      : []),
    ...(isAdmin
      ? [
          {
            to: '/inventario/escaneo?tipo=entrada',
            label: 'Recibir mercadería',
            desc: 'Sumar compras por código',
            icon: PackagePlus,
            highlight: false,
          },
          {
            to: '/inventario/escaneo?tipo=venta',
            label: 'Venta directa',
            desc: 'Vender repuestos en mostrador',
            icon: ShoppingCart,
            highlight: false,
          },
          {
            to: '/inventario/escaneo?tipo=salida',
            label: 'Descontar para orden',
            desc: 'Apartar o consumir por código',
            icon: ScanBarcode,
            highlight: false,
          },
        ]
      : []),
    ...(puede('clientes')
      ? [
          {
            to: '/clientes',
            label: 'Directorio de clientes',
            desc: 'Teléfono, historial y vehículos',
            icon: Users,
            highlight: false,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      {/* Cabecera con ubicación y acción principal */}
      <PageHeader
        section={`${greeting}, ${firstName} · ${new Date().toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        title="Panel del taller"
        description="Revisa qué requiere atención ahora, sigue el avance de las órdenes activas y accede a las tareas frecuentes."
        meta={
          <Badge variant={isOpen ? 'success' : 'default'} icon={<Clock size={12} />}>
            {isOpen ? 'Taller abierto' : 'Fuera de horario'}
          </Badge>
        }
        actions={
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={load}
              icon={<RefreshCw size={14} />}
              className="px-2.5 text-xs md:px-3 md:text-[13px]"
            >
              <span className="hidden sm:inline">Actualizar</span>
              <span className="sr-only sm:hidden">Actualizar</span>
            </Button>
            {isAdmin && (
              <Button
                variant="secondary"
                size="sm"
                onClick={printWeeklyReport}
                icon={<Printer size={15} />}
                className="px-2.5 text-xs md:min-h-[44px] md:px-4 md:py-2 md:text-sm"
              >
                Reporte semanal
              </Button>
            )}
            {isAdmin ? (
              <Link
                to="/registros?nueva=1"
                className="inline-flex items-center justify-center gap-1.5 md:gap-2 min-h-[40px] px-3 py-1.5 md:px-4 md:py-2 rounded-lg text-xs md:text-[13.5px] font-semibold bg-[#C81E2B] !text-white hover:bg-[#A11520] transition-colors"
              >
                <Plus size={16} /> Crear orden
              </Link>
            ) : (
              <Link
                to="/registros"
                className="inline-flex items-center justify-center gap-1.5 md:gap-2 min-h-[40px] px-3 py-1.5 md:px-4 md:py-2 rounded-lg text-xs md:text-[13.5px] font-semibold bg-[#C81E2B] !text-white hover:bg-[#A11520] transition-colors"
              >
                <Wrench size={15} /> Ver órdenes
              </Link>
            )}
          </>
        }
      />

      {/* 1. Qué requiere atención ahora */}
      <section aria-label="Requiere atención ahora" className="space-y-2.5">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Requiere atención ahora
        </h2>
        {attentionItems.length === 0 ? (
          <div className="om-surface px-4 py-3.5 flex items-center gap-3 text-sm text-emerald-800 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30">
            <CheckCircle2 size={18} className="shrink-0" aria-hidden="true" />
            <span className="font-medium">
              No hay pendientes urgentes: todas las órdenes están encaminadas y el inventario está en orden.
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {attentionItems.map((item) => {
              const Icon = item.icon;
              const toneStyles =
                item.tone === 'danger'
                  ? 'border-l-red-600 bg-red-50/40 dark:bg-red-500/10'
                  : item.tone === 'warning'
                    ? 'border-l-amber-600 bg-amber-50/40 dark:bg-amber-500/10'
                    : 'border-l-emerald-600 bg-emerald-50/40 dark:bg-emerald-500/10';
              const iconColor =
                item.tone === 'danger'
                  ? 'text-red-700 dark:text-red-300'
                  : item.tone === 'warning'
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-emerald-700 dark:text-emerald-300';
              return (
                <Link
                  key={item.id}
                  to={item.to}
                  className={`om-surface border-l-4 p-4 flex flex-col justify-between gap-3 hover:border-slate-300 dark:hover:border-white/20 transition-colors ${toneStyles}`}
                >
                  <div className="flex items-start gap-3">
                    <Icon size={18} className={`shrink-0 mt-0.5 ${iconColor}`} aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white leading-snug">{item.title}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{item.desc}</p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[#C81E2B] dark:text-red-400">
                    {item.cta} <ArrowRight size={13} />
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. Indicadores clave en una tira compacta */}
      <section aria-label="Resumen numérico" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Link to="/registros" className="metric-card block">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Órdenes activas</span>
            <Wrench size={16} className="text-[#C81E2B]" aria-hidden="true" />
          </div>
          <p className="metric-num mt-2">{activas}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {pendientes.length} pend. · {enProceso.length} en proceso
          </p>
        </Link>

        <Link to="/registros?estado=2" className="metric-card block">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Listas para entregar</span>
            <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          </div>
          <p className="metric-num mt-2">{finalizadas.length}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Esperando retiro del cliente</p>
        </Link>

        <Link to="/inventario?stock=low" className="metric-card block">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Stock bajo mínimo</span>
            <Package size={16} className="text-amber-600 dark:text-amber-400" aria-hidden="true" />
          </div>
          <p className="metric-num mt-2">{stockCritico}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            de {productos.length} repuestos registrados
          </p>
        </Link>

        {isAdmin ? (
          <Link to="/pagos" className="metric-card block">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Ingresos cobrados este mes</span>
              <Car size={16} className="text-slate-500" aria-hidden="true" />
            </div>
            <p className="metric-num mt-2">{fmtMoney(ingresosTotal)}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {cobrosMes.length} {cobrosMes.length === 1 ? 'cobro' : 'cobros'} este mes
            </p>
          </Link>
        ) : (
          <Link to="/carros" className="metric-card block">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Vehículos en sistema</span>
              <Car size={16} className="text-blue-600 dark:text-blue-400" aria-hidden="true" />
            </div>
            <p className="metric-num mt-2">{carros.length}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Historial técnico disponible</p>
          </Link>
        )}
      </section>

      {/* 3. Órdenes en curso + Accesos frecuentes */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* Lista operativa de órdenes */}
        <section className="lg:col-span-2 om-surface overflow-hidden" aria-label="Órdenes en curso">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {activas > 0 ? 'Trabajo pendiente y en curso' : 'Últimas órdenes registradas'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Toca cualquier orden para ver evidencias, presupuesto o avanzar la etapa.
              </p>
            </div>
            <Link
              to="/registros"
              className="text-xs font-semibold text-[#C81E2B] dark:text-red-400 hover:underline inline-flex items-center gap-1"
            >
              Ver todas ({registros.length}) <ArrowRight size={13} />
            </Link>
          </div>

          {ordenesPrioritarias.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Todavía no hay órdenes registradas
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Crea la primera orden cuando ingrese un vehículo al taller.
              </p>
              {isAdmin && (
                <Link
                  to="/registros?nueva=1"
                  className="inline-flex items-center gap-1.5 mt-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#C81E2B] !text-white"
                >
                  <Plus size={14} /> Crear orden
                </Link>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-white/10">
              {ordenesPrioritarias.map((r) => {
                const meta = getOrderStateMeta(r.estado);
                return (
                  <li key={r.id_registro}>
                    <Link
                      to={`/ordenes/${r.id_registro}`}
                      className="flex flex-col sm:flex-row sm:items-center gap-3 px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {r.ruta_imagen_vehiculo ? (
                          <ArchivoPrivadoImg
                            src={r.ruta_imagen_vehiculo}
                            alt={`${r.marca_vehiculo} ${r.modelo_vehiculo}`}
                            className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-white/10 shrink-0"
                            fallback={(
                              <div className="w-12 h-12 rounded-lg bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-500 shrink-0">
                                <Car size={20} aria-hidden="true" />
                              </div>
                            )}
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-lg bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-500 shrink-0">
                            <Car size={20} aria-hidden="true" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="plate-tag">{r.placa}</span>
                            <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                              {r.marca_vehiculo} {r.modelo_vehiculo}
                            </span>
                            <span className="text-xs text-slate-500 dark:text-slate-400">#{r.id_registro}</span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 truncate">
                            {r.nombre_cliente} · {r.tipo_servicio || 'Servicio general'}
                            {r.nombre_encargado ? ` · Resp: ${r.nombre_encargado}` : ''}
                          </p>
                          <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                            Siguiente paso: <strong className="font-semibold text-slate-700 dark:text-slate-200">{meta.nextStep}</strong>
                          </p>
                        </div>
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1.5 shrink-0 pl-0">
                        <OrderStatusBadge estado={r.estado} />
                        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span>{fmtDate(r.fecha)}</span>
                          {isAdmin && (
                            <span className="font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                              {fmtMoney(r.costo_total ?? 0)}
                            </span>
                          )}
                        </div>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Columna derecha: tareas frecuentes + estado del taller */}
        <div className="space-y-5">
          <section className="om-surface p-4 sm:p-5 space-y-3" aria-label="Tareas frecuentes">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Tareas frecuentes</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Accesos directos según tus permisos.
              </p>
            </div>
            <div className="space-y-2">
              {tareasFrecuentes.map(({ to, label, desc, icon: Icon, highlight }) => (
                <Link
                  key={to}
                  to={to}
                  className={`flex items-center gap-3 p-3 rounded-lg border transition-colors ${
                    highlight
                      ? 'bg-[#FDF2F2] border-[#F5C2C7] hover:border-[#C81E2B] dark:bg-[#C81E2B]/15 dark:border-[#C81E2B]/40'
                      : 'bg-slate-50/70 dark:bg-white/[0.02] border-slate-200 dark:border-white/10 hover:bg-slate-100/80 dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      highlight
                        ? 'bg-[#C81E2B] text-white'
                        : 'bg-white dark:bg-[#1C2330] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <Icon size={17} aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white leading-tight">{label}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{desc}</p>
                  </div>
                  <ChevronRight size={15} className="text-slate-400 shrink-0" aria-hidden="true" />
                </Link>
              ))}
            </div>
          </section>

          {/* Distribución real de estados de órdenes */}
          <section className="om-surface p-4 sm:p-5 space-y-3" aria-label="Estado de órdenes">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Estado de las órdenes</h2>
            <div className="space-y-3">
              {estadoResumen.map((st) => {
                const Icon = st.icon;
                return (
                  <Link key={st.value} to={`/registros?estado=${st.value}`} className="block group">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200 group-hover:text-[#C81E2B]">
                        <Icon size={13} aria-hidden="true" />
                        {st.label}
                      </span>
                      <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                        {st.count} <span className="font-normal text-slate-500">({st.pct}%)</span>
                      </span>
                    </div>
                    <div className="prog-bar">
                      <div
                        className="prog-bar-fill"
                        style={{
                          width: `${st.count > 0 ? Math.max(st.pct, 4) : 0}%`,
                          backgroundColor:
                            st.value === 0
                              ? '#D97706'
                              : st.value === 1
                                ? '#2563EB'
                                : st.value === 2
                                  ? '#15803D'
                                  : '#7C3AED',
                        }}
                      />
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {/* 4. Gráficos útiles para seguimiento semanal */}
      <div className={`grid grid-cols-1 ${isAdmin ? 'xl:grid-cols-2' : ''} gap-5`}>
        <section className="om-surface p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Órdenes recibidas (últimos 7 días)</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Carga diaria de trabajo en el taller</p>
            </div>
            <Link to="/registros" className="text-xs font-semibold text-[#C81E2B] dark:text-red-400 hover:underline">
              Ver órdenes
            </Link>
          </div>
          <ActivityAreaChart data={areaData} isDark={isDark} />
        </section>

        {isAdmin && (
          <section className="om-surface p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Ingresos vs. gastos (7 días)</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">Cobros registrados frente a pagos de personal</p>
              </div>
              <Link to="/contabilidad" className="text-xs font-semibold text-[#C81E2B] dark:text-red-400 hover:underline">
                Ver finanzas
              </Link>
            </div>
            <ContabilidadChart data={contabilidadData} isDark={isDark} />
          </section>
        )}
      </div>

      {/* Repuestos con stock bajo (si existen, lista rápida accionable) */}
      {productosBajos.length > 0 && (
        <section className="om-surface overflow-hidden" aria-label="Repuestos por reponer">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Repuestos por reponer ({productosBajos.length})
              </h2>
            </div>
            <Link to="/inventario?stock=low" className="text-xs font-semibold text-[#C81E2B] dark:text-red-400 hover:underline">
              Gestionar inventario →
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:gap-px bg-slate-200 dark:bg-white/10">
            {productosBajos.slice(0, 4).map((p) => (
              <Link
                key={p.id_producto}
                to="/inventario?stock=low"
                className="bg-white dark:bg-[#161B24] p-4 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-white/[0.03]"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{p.nombre}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Mínimo: {p.stock_minimo ?? 2} {p.unidad_medida ?? 'u.'}
                  </p>
                </div>
                <Badge variant={p.stock <= 0 ? 'danger' : 'warning'}>
                  {p.stock <= 0 ? 'Agotado' : `${p.stock} disp.`}
                </Badge>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
