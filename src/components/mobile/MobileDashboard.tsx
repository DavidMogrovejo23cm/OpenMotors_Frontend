/* ─────────────────────────────────────────────
   OpenMotors — Dashboard móvil (Capacitor Android)
   Operativo, táctil y consistente con el tema claro/oscuro.
   ───────────────────────────────────────────── */

import { useEffect, useState, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Wrench,
  Car,
  AlertTriangle,
  ChevronRight,
  Clock,
  CheckCircle2,
  Plus,
  Globe,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { carrosApi, registrosApi, productosApi, facturasApi } from '../../lib/api';
import { cobrosDeOrdenes, fmtMoney, fmtDate, toIsoStr } from '../../lib/utils';
import { usePolling } from '../../hooks/usePolling';
import type { Factura, RegistroDetalle, Carro, Producto } from '../../types';
import Badge from '../ui/Badge';
import { OrderProgressBar, OrderStatusBadge, StateBlock, getOrderStateMeta } from '../ui/WorkshopUI';

export default function MobileDashboard() {
  const { user, isAdmin, isMecanico } = useAuth();

  const [carros, setCarros] = useState<Carro[]>([]);
  const [registros, setRegistros] = useState<RegistroDetalle[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [facturas, setFacturas] = useState<Factura[]>([]);
  const [loading, setLoading] = useState(true);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Buenos días' : hour < 18 ? 'Buenas tardes' : 'Buenas noches';
  const firstName = user?.nombre_completo?.split(' ')[0] ?? 'Equipo';
  const isOpen = hour >= 8 && hour < 18;

  const load = useCallback(async () => {
    const promises = [
      carrosApi.list(),
      registrosApi.list(),
      isAdmin || isMecanico ? productosApi.list() : Promise.resolve({ data: [] }),
      isAdmin ? facturasApi.list() : Promise.resolve({ data: [] }),
    ];
    const [m, r, p, f] = await Promise.allSettled(promises);
    if (m.status === 'fulfilled') setCarros(m.value.data);
    if (r.status === 'fulfilled') setRegistros(r.value.data);
    if (p.status === 'fulfilled') setProductos(p.value.data);
    if (f.status === 'fulfilled') setFacturas(f.value.data);
    setLoading(false);
  }, [isAdmin, isMecanico]);

  useEffect(() => {
    load();
  }, [load]);

  usePolling(load, { intervalMs: 25_000 });

  const ingresosTotal = useMemo(
    () =>
      cobrosDeOrdenes(registros).reduce((s, r) => s + r.costo_total, 0) +
      facturas
        .filter(
          (f) =>
            f.origen_venta === 'INVENTARIO' &&
            !registros.some((r) => r.id_factura === f.id_factura),
        )
        .reduce((s, f) => s + (f.costo_total ?? 0), 0),
    [registros, facturas],
  );

  const stockCritico = useMemo(
    () =>
      productos.filter(
        (p) => p.activo !== false && (p.alerta_stock_minimo ?? p.stock <= (p.stock_minimo ?? 2)),
      ).length,
    [productos],
  );

  const pendientes = useMemo(() => registros.filter((r) => r.estado === 0).length, [registros]);
  const finalizadas = useMemo(() => registros.filter((r) => r.estado === 2).length, [registros]);
  const activas = useMemo(() => registros.filter((r) => r.estado < 3).length, [registros]);

  const ordenesPrioritarias = useMemo(() => {
    const enCurso = registros
      .filter((r) => r.estado < 3)
      .sort((a, b) => a.estado - b.estado || toIsoStr(b.fecha).localeCompare(toIsoStr(a.fecha)));
    return enCurso.length > 0 ? enCurso.slice(0, 6) : registros.slice(0, 5);
  }, [registros]);

  if (loading) {
    return (
      <div className="space-y-3">
        <div className="skeleton-d h-28" />
        <div className="grid grid-cols-2 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton-d h-24" />
          ))}
        </div>
        <div className="skeleton-d h-48" />
      </div>
    );
  }

  /* ── Vista CLIENTE móvil ── */
  if (!isAdmin && !isMecanico) {
    const myCarros = carros.filter((m) => m.id_usuario === user?.id_usuario);
    const myPlacas = new Set(myCarros.map((m) => m.placa));
    const myRegs = registros
      .filter((r) => myPlacas.has(r.placa))
      .sort((a, b) => toIsoStr(b.fecha).localeCompare(toIsoStr(a.fecha)));
    const myActive = myRegs.filter((r) => r.estado < 3);

    return (
      <div className="space-y-4">
        <section className="om-surface p-4 space-y-3">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{greeting}</p>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white leading-tight">
            Hola, {firstName}
          </h1>
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <Link
              to="/portal"
              className="flex items-center justify-center gap-2 min-h-[44px] px-3 rounded-lg bg-[#C81E2B] !text-white text-sm font-semibold"
            >
              <Globe size={16} /> Mi portal
            </Link>
            <Link
              to="/mi-carro"
              className="flex items-center justify-center gap-2 min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1C2330] text-slate-800 dark:text-white text-sm font-semibold"
            >
              <Car size={16} /> Mis vehículos
            </Link>
          </div>
        </section>

        {myActive.length === 0 ? (
          <StateBlock
            kind="empty"
            icon={CheckCircle2}
            title="Sin órdenes activas"
            description="Consulta tu historial y mantenimiento en Mi portal."
            actionLabel="Abrir mi portal"
            actionTo="/portal"
          />
        ) : (
          <section className="space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">En el taller ahora</h2>
            {myActive.map((r) => (
              <Link key={r.id_registro} to={`/ordenes/${r.id_registro}`} className="om-surface p-4 block space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="plate-tag">{r.placa}</span>
                    <p className="text-sm font-bold text-slate-900 dark:text-white mt-1.5">
                      {r.marca_vehiculo} {r.modelo_vehiculo}
                    </p>
                  </div>
                  <OrderStatusBadge estado={r.estado} forClient />
                </div>
                <OrderProgressBar estado={r.estado} forClient />
                <p className="text-xs font-semibold text-[#C81E2B] dark:text-red-400">
                  Ver avance y evidencias →
                </p>
              </Link>
            ))}
          </section>
        )}
      </div>
    );
  }

  /* ── Vista ADMIN / MECÁNICO móvil ── */
  return (
    <div className="space-y-4">
      <section className="om-surface p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {greeting}, {firstName}
            </p>
            <h1 className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
              Panel del taller
            </h1>
          </div>
          <Badge variant={isOpen ? 'success' : 'default'} icon={<Clock size={12} />}>
            {isOpen ? 'Abierto' : 'Cerrado'}
          </Badge>
        </div>

        <div className="flex gap-2">
          {isAdmin ? (
            <Link
              to="/registros?nueva=1"
              className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-3 rounded-lg bg-[#C81E2B] !text-white text-sm font-semibold"
            >
              <Plus size={16} /> Crear orden
            </Link>
          ) : (
            <Link
              to="/registros"
              className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-3 rounded-lg bg-[#C81E2B] !text-white text-sm font-semibold"
            >
              <Wrench size={16} /> Ver órdenes
            </Link>
          )}
          <Link
            to="/carros"
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1C2330] text-slate-800 dark:text-white text-sm font-semibold"
          >
            <Car size={16} /> Vehículos
          </Link>
        </div>

        {isAdmin && (
          <div className="pt-2.5 border-t border-slate-200 dark:border-white/10 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">Ingresos cobrados</span>
            <strong className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
              {fmtMoney(ingresosTotal)}
            </strong>
          </div>
        )}
      </section>

      {/* Alertas accionables */}
      {(pendientes > 0 || finalizadas > 0 || stockCritico > 0) && (
        <section className="space-y-2" aria-label="Requiere atención">
          {pendientes > 0 && (
            <Link
              to="/registros?estado=0"
              className="om-surface border-l-4 border-l-amber-600 p-3.5 flex items-center gap-3"
            >
              <Clock size={18} className="text-amber-600 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {pendientes} pendiente{pendientes === 1 ? '' : 's'} de iniciar
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Toca para revisar</p>
              </div>
              <ChevronRight size={16} className="text-slate-400" />
            </Link>
          )}
          {stockCritico > 0 && (
            <Link
              to="/inventario?stock=low"
              className="om-surface border-l-4 border-l-red-600 p-3.5 flex items-center gap-3"
            >
              <AlertTriangle size={18} className="text-red-600 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {stockCritico} repuesto{stockCritico === 1 ? '' : 's'} con stock bajo
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Toca para reponer bodega</p>
              </div>
              <ChevronRight size={16} className="text-slate-400" />
            </Link>
          )}
        </section>
      )}

      {/* Métricas en 2x2 */}
      <div className="grid grid-cols-2 gap-2.5">
        <Link to="/registros" className="metric-card block">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Órdenes activas</p>
          <p className="metric-num mt-1">{activas}</p>
        </Link>
        <Link to="/registros?estado=2" className="metric-card block">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Listas entrega</p>
          <p className="metric-num mt-1">{finalizadas}</p>
        </Link>
        <Link to="/carros" className="metric-card block">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Vehículos</p>
          <p className="metric-num mt-1">{carros.length}</p>
        </Link>
        <Link to="/inventario" className="metric-card block">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Stock bajo</p>
          <p className="metric-num mt-1">{stockCritico}</p>
        </Link>
      </div>

      {/* Órdenes en curso */}
      <section className="om-surface overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            {activas > 0 ? 'Órdenes en curso' : 'Últimas órdenes'}
          </h2>
          <Link to="/registros" className="text-xs font-semibold text-[#C81E2B] dark:text-red-400">
            Ver todas
          </Link>
        </div>
        {ordenesPrioritarias.length === 0 ? (
          <p className="p-6 text-center text-sm text-slate-500">No hay órdenes registradas.</p>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-white/10">
            {ordenesPrioritarias.map((r) => {
              const meta = getOrderStateMeta(r.estado);
              return (
                <li key={r.id_registro}>
                  <Link
                    to={`/ordenes/${r.id_registro}`}
                    className="flex items-start justify-between gap-3 px-4 py-3 active:bg-slate-50 dark:active:bg-white/[0.04]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="plate-tag">{r.placa}</span>
                        <span className="text-xs text-slate-500">#{r.id_registro}</span>
                      </div>
                      <p className="text-sm font-bold text-slate-900 dark:text-white mt-1 truncate">
                        {r.nombre_cliente}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {meta.nextStep}
                      </p>
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <OrderStatusBadge estado={r.estado} />
                      <p className="text-[11px] text-slate-500">{fmtDate(r.fecha)}</p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
