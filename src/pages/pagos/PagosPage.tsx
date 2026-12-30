import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeftRight,
  Banknote,
  CheckCircle2,
  ChevronRight,
  Clock,
  Phone,
  Receipt,
  Search,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { finanzasApi, registrosApi, type DeudaClienteItem, type DeudaClienteOrden } from '../../lib/api';
import { ESTADO_REGISTRO, fmtDate, fmtDateTime, fmtMoney, formatMetodoPago, getErrorMsg } from '../../lib/utils';
import { hasMinSearch, matchesSearch } from '../../lib/search';
import SearchMinHint from '../../components/ui/SearchMinHint';
import { paginateItems } from '../../lib/pagination';
import { useToast } from '../../components/ui/Toast';
import Badge, { type BadgeVariant } from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import Pagination from '../../components/ui/Pagination';
import { OrderStatusBadge, PageHeader, StateBlock } from '../../components/ui/WorkshopUI';
import type { RegistroDetalle } from '../../types';

const PAGO_META: Record<'PENDIENTE' | 'PARCIAL' | 'PAGADO', { label: string; variant: BadgeVariant }> = {
  PENDIENTE: { label: 'Pendiente', variant: 'warning' },
  PARCIAL: { label: 'Parcial', variant: 'info' },
  PAGADO: { label: 'Pagado', variant: 'success' },
};

const PAGO_FILTROS: { key: string; label: string }[] = [
  { key: 'TODOS', label: 'Todos' },
  { key: 'PENDIENTE', label: 'Pendientes' },
  { key: 'PARCIAL', label: 'Parciales' },
  { key: 'PAGADO', label: 'Pagados' },
];

type TargetPago = {
  id_registro: number;
  placa: string;
  nombre_cliente?: string;
  costo_total: number;
  saldo_pendiente?: number;
  pagos?: { id_pago: number; monto: number; fecha: string; metodo: string }[];
};

export default function PagosPage() {
  const toast = useToast();
  const [vista, setVista] = useState<'ordenes' | 'deudas'>('ordenes');
  const [registros, setRegistros] = useState<RegistroDetalle[]>([]);
  const [deudasClientes, setDeudasClientes] = useState<DeudaClienteItem[]>([]);
  const [carteraPendiente, setCarteraPendiente] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [pagoFiltro, setPagoFiltro] = useState('TODOS');
  const [trabajoFiltro, setTrabajoFiltro] = useState('TODOS');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [target, setTarget] = useState<TargetPago | null>(null);
  const [monto, setMonto] = useState('');
  const [metodo, setMetodo] = useState<'EFECTIVO' | 'TRANSFERENCIA'>('EFECTIVO');
  const [referencia, setReferencia] = useState('');
  const [saving, setSaving] = useState(false);
  const [idOperacion, setIdOperacion] = useState('');

  const cargar = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [regRes, deuRes] = await Promise.all([
        registrosApi.list(),
        finanzasApi.deudas(),
      ]);
      setRegistros(regRes.data);
      setDeudasClientes(deuRes.data.clientes ?? []);
      setCarteraPendiente(deuRes.data.total_cartera_pendiente ?? 0);
    } catch (err) {
      setError(getErrorMsg(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const filtered = useMemo(
    () =>
      registros.filter(
        (r) =>
          (pagoFiltro === 'TODOS' || r.estado_pago === pagoFiltro) &&
          (trabajoFiltro === 'TODOS' || r.estado === Number(trabajoFiltro)) &&
          matchesSearch(search, [
            r.placa,
            r.nombre_cliente,
            r.cliente_cedula,
            r.cliente_telefono,
            r.tipo_servicio,
            r.id_registro,
          ]),
      ),
    [registros, pagoFiltro, trabajoFiltro, search],
  );

  const deudasFiltradas = useMemo(() => {
    if (!hasMinSearch(search)) return deudasClientes;
    return deudasClientes.filter((c) =>
      matchesSearch(search, [
        c.nombre_cliente,
        c.cedula,
        c.telefono,
        ...c.ordenes.map((o) => o.placa),
      ]),
    );
  }, [deudasClientes, search]);

  const ordenesPag = useMemo(() => paginateItems(filtered, page, pageSize), [filtered, page, pageSize]);
  const deudasPag = useMemo(() => paginateItems(deudasFiltradas, page, pageSize), [deudasFiltradas, page, pageSize]);

  const cobrado = registros.reduce((s, r) => s + (r.monto_pagado ?? 0), 0);
  const pendiente = registros.reduce((s, r) => s + (r.saldo_pendiente ?? r.costo_total), 0);
  const deudaGlobal = vista === 'deudas' ? carteraPendiente : pendiente;

  const hayFiltrosActivos =
    hasMinSearch(search) ||
    (vista === 'ordenes' && (pagoFiltro !== 'TODOS' || trabajoFiltro !== 'TODOS'));

  const limpiarFiltros = () => {
    setSearch('');
    setPagoFiltro('TODOS');
    setTrabajoFiltro('TODOS');
    setPage(1);
  };

  const abrirModalPago = (ord: RegistroDetalle | DeudaClienteOrden, nombreCliente?: string) => {
    const cliente = nombreCliente ?? ('nombre_cliente' in ord ? ord.nombre_cliente : undefined);
    setTarget({
      id_registro: ord.id_registro,
      placa: ord.placa,
      nombre_cliente: cliente,
      costo_total: ord.costo_total,
      saldo_pendiente: ord.saldo_pendiente,
      pagos: ord.pagos,
    });
    setMonto(String(ord.saldo_pendiente ?? ord.costo_total));
    setMetodo('EFECTIVO');
    setReferencia('');
    setIdOperacion(crypto.randomUUID());
  };

  const pagar = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!target || saving) return;
    const valor = Number(monto);
    const saldo = target.saldo_pendiente ?? target.costo_total;
    if (!Number.isFinite(valor) || valor <= 0 || Math.round(valor * 100) > Math.round(saldo * 100)) {
      toast.error('Ingresa un abono mayor a cero y menor o igual a la deuda pendiente.');
      return;
    }
    setSaving(true);
    try {
      await registrosApi.pagar(
        target.id_registro,
        Number(monto),
        metodo,
        referencia || undefined,
        idOperacion,
      );
      setTarget(null);
      toast.success('Pago registrado');
      await cargar();
    } catch (err) {
      toast.error(getErrorMsg(err));
    } finally {
      setSaving(false);
    }
  };

  const saldoTarget = target?.saldo_pendiente ?? target?.costo_total ?? 0;
  const deudaRestantePreview = Math.max(
    0,
    (saldoTarget * 100 - Math.round((Number(monto) || 0) * 100)) / 100,
  );

  return (
    <div className="space-y-5 sm:space-y-6 pb-8">
      <PageHeader
        section="Finanzas"
        title="Pagos y cuentas por cobrar"
        description="Registra cobros de órdenes de trabajo y haz seguimiento a clientes con deuda."
        actions={
          <div
            role="tablist"
            aria-label="Vista de cobros y pagos"
            className="tab-nav w-full sm:w-auto grid grid-cols-2 sm:inline-flex"
          >
            <button
              type="button"
              role="tab"
              aria-selected={vista === 'ordenes'}
              onClick={() => {
                setVista('ordenes');
                setPage(1);
              }}
              className={`tab-btn min-h-[44px] sm:min-h-[38px] text-xs whitespace-nowrap ${
                vista === 'ordenes' ? 'active' : ''
              }`}
            >
              Por órdenes
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={vista === 'deudas'}
              onClick={() => {
                setVista('deudas');
                setPage(1);
              }}
              className={`tab-btn min-h-[44px] sm:min-h-[38px] text-xs whitespace-nowrap ${
                vista === 'deudas' ? 'active' : ''
              }`}
            >
              Por cliente ({deudasClientes.length})
            </button>
          </div>
        }
      />

      {/* KPIs compactos para móvil y escritorio */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="om-surface p-3.5 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Total cobrado
            </span>
            <CheckCircle2 size={16} className="text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
          </div>
          <strong className="block text-lg sm:text-2xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums break-words">
            {fmtMoney(cobrado)}
          </strong>
        </div>

        <div className="om-surface p-3.5 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Deuda pendiente global
            </span>
            <Clock size={16} className="text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
          </div>
          <strong className="block text-lg sm:text-2xl font-black text-amber-700 dark:text-amber-400 tabular-nums break-words">
            {fmtMoney(deudaGlobal)}
          </strong>
        </div>

        <button
          type="button"
          onClick={() => {
            setVista('deudas');
            setPage(1);
          }}
          className="om-surface col-span-2 sm:col-span-1 p-3.5 sm:p-5 min-w-0 text-left flex sm:block items-center justify-between gap-3 hover:border-[#C81E2B]/40 transition-colors cursor-pointer"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 sm:justify-between mb-0.5 sm:mb-1.5">
              <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Clientes con deuda
              </span>
              <Users size={16} className="text-[#C81E2B] dark:text-red-400 shrink-0 hidden sm:block" aria-hidden="true" />
            </div>
            <strong className="block text-lg sm:text-2xl font-black text-slate-900 dark:text-white tabular-nums">
              {deudasClientes.length}
            </strong>
          </div>
          <span className="sm:hidden inline-flex items-center gap-1 text-xs font-semibold text-[#C81E2B] dark:text-red-400 shrink-0">
            Ver lista <ChevronRight size={14} aria-hidden="true" />
          </span>
        </button>
      </div>

      {/* Búsqueda y filtros fáciles de usar */}
      <div className="om-surface p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-start gap-2.5">
          <div className="flex-1 min-w-0">
            <label htmlFor="pagos-search" className="sr-only">
              Buscar por placa, cliente, cédula o servicio
            </label>
            <div className="search-d w-full">
              <Search size={15} />
              <input
                id="pagos-search"
                className="gm-input-d w-full"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Placa, cliente, cédula o servicio..."
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setPage(1);
                  }}
                  className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center"
                  aria-label="Limpiar búsqueda"
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <SearchMinHint query={search} />
          </div>

          {vista === 'ordenes' && (
            <label className="flex items-center gap-2 sm:w-56 text-xs font-semibold text-slate-600 dark:text-slate-300 shrink-0">
              <span className="shrink-0 sm:sr-only">Trabajo:</span>
              <select
                aria-label="Filtrar por estado de trabajo"
                className="gm-select-d w-full min-h-[44px] sm:min-h-[40px]"
                value={trabajoFiltro}
                onChange={(e) => {
                  setTrabajoFiltro(e.target.value);
                  setPage(1);
                }}
              >
                <option value="TODOS">Todos los trabajos</option>
                {Object.entries(ESTADO_REGISTRO).map(([v, c]) => (
                  <option key={v} value={v}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {vista === 'ordenes' && (
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por estado de pago">
            {PAGO_FILTROS.map((f) => {
              const active = pagoFiltro === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => {
                    setPagoFiltro(f.key);
                    setPage(1);
                  }}
                  aria-pressed={active}
                  className={`min-h-[38px] px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-[#C81E2B] border-[#C81E2B] text-white'
                      : 'bg-slate-50 dark:bg-white/[0.04] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08]'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {error && (
        <StateBlock
          kind="error"
          title="No pudimos cargar los cobros y pagos"
          description={error}
          actionLabel="Reintentar"
          onAction={cargar}
        />
      )}

      {loading ? (
        <StateBlock kind="loading" title="Cargando cobros y pagos…" />
      ) : vista === 'deudas' ? (
        <div className="space-y-4">
          {!deudasFiltradas.length ? (
            <StateBlock
              kind="empty"
              icon={Users}
              title="Sin clientes con deuda"
              description={
                hayFiltrosActivos
                  ? 'No encontramos clientes con deuda que coincidan con tu búsqueda.'
                  : 'Todas las órdenes están al día.'
              }
              actionLabel={hayFiltrosActivos ? 'Limpiar búsqueda' : undefined}
              onAction={hayFiltrosActivos ? limpiarFiltros : undefined}
            />
          ) : (
            deudasPag.items.map((cli) => (
              <section
                key={cli.id_cliente}
                className="om-surface overflow-hidden"
                aria-label={`Deuda de ${cli.nombre_cliente}`}
              >
                <div className="px-4 sm:px-5 py-3.5 bg-slate-50/80 dark:bg-white/[0.03] border-b border-slate-200 dark:border-white/10 flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug">
                        {cli.nombre_cliente}
                      </h2>
                      <Badge variant="warning">
                        {cli.cantidad_ordenes} {cli.cantidad_ordenes === 1 ? 'orden' : 'órdenes'}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {cli.cedula && <span>CI: {cli.cedula}</span>}
                      {cli.telefono && (
                        <a
                          href={`tel:${cli.telefono}`}
                          className="inline-flex items-center gap-1 font-semibold text-[#C81E2B] dark:text-red-400 hover:underline"
                        >
                          <Phone size={12} aria-hidden="true" />
                          {cli.telefono}
                        </a>
                      )}
                    </div>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Deuda total
                    </p>
                    <p className="text-xl font-black text-amber-700 dark:text-amber-400 tabular-nums">
                      {fmtMoney(cli.saldo_total_pendiente)}
                    </p>
                  </div>
                </div>

                {/* Tarjetas móviles de órdenes del cliente */}
                <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06] md:hidden">
                  {cli.ordenes.map((o) => (
                    <article key={o.id_registro} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="plate-tag">{o.placa}</span>
                            <Link
                              to={`/ordenes/${o.id_registro}`}
                              className="font-bold text-xs text-[#C81E2B] dark:text-red-400 hover:underline"
                            >
                              Orden #{o.id_registro}
                            </Link>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                            {o.marca_vehiculo} · {o.tipo_servicio}
                          </p>
                        </div>
                        <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                          {fmtDate(o.fecha)}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] px-3 py-2 text-center text-xs">
                        <div className="min-w-0">
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400">Total</span>
                          <strong className="text-slate-900 dark:text-white tabular-nums">{fmtMoney(o.costo_total)}</strong>
                        </div>
                        <div className="min-w-0">
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400">Abonado</span>
                          <strong className="text-emerald-700 dark:text-emerald-400 tabular-nums">{fmtMoney(o.monto_pagado)}</strong>
                        </div>
                        <div className="min-w-0">
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400">Debe</span>
                          <strong className="text-[#C81E2B] dark:text-red-400 tabular-nums">{fmtMoney(o.saldo_pendiente)}</strong>
                        </div>
                      </div>

                      <Button
                        size="sm"
                        className="w-full min-h-[44px]"
                        icon={<Wallet size={14} />}
                        onClick={() => abrirModalPago(o, cli.nombre_cliente)}
                      >
                        Registrar abono
                      </Button>
                    </article>
                  ))}
                </div>

                {/* Tabla escritorio */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="gm-table-d">
                    <thead>
                      <tr>
                        <th>Orden</th>
                        <th>Fecha</th>
                        <th>Vehículo</th>
                        <th>Servicio</th>
                        <th>Total</th>
                        <th>Abonado</th>
                        <th>Debe</th>
                        <th>Acción</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cli.ordenes.map((o) => (
                        <tr key={o.id_registro}>
                          <td>
                            <Link to={`/ordenes/${o.id_registro}`} className="font-bold text-[#C81E2B] dark:text-red-400 hover:underline">
                              #{o.id_registro}
                            </Link>
                          </td>
                          <td className="text-xs">{fmtDate(o.fecha)}</td>
                          <td>
                            {o.placa} · {o.marca_vehiculo}
                          </td>
                          <td>{o.tipo_servicio}</td>
                          <td className="tabular-nums">{fmtMoney(o.costo_total)}</td>
                          <td className="tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                            {fmtMoney(o.monto_pagado)}
                          </td>
                          <td className="font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                            {fmtMoney(o.saldo_pendiente)}
                          </td>
                          <td>
                            <Button size="sm" onClick={() => abrirModalPago(o, cli.nombre_cliente)}>
                              Registrar abono
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))
          )}

          <Pagination
            total={deudasFiltradas.length}
            page={deudasPag.page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            pageSizeOptions={[10, 20, 50]}
            itemLabel="clientes con deuda"
          />
        </div>
      ) : (
        <div className="space-y-4">
          {/* Tarjetas móviles por orden */}
          <div className="space-y-3 md:hidden">
            {!filtered.length ? (
              <StateBlock
                kind="empty"
                icon={Wallet}
                title={hayFiltrosActivos ? 'Sin órdenes para estos filtros' : 'Aún no hay órdenes registradas'}
                description={
                  hayFiltrosActivos
                    ? 'Prueba cambiando la búsqueda o los filtros de pago y trabajo.'
                    : 'Cuando existan órdenes de trabajo aparecerán aquí para gestionar sus cobros.'
                }
                actionLabel={hayFiltrosActivos ? 'Limpiar filtros' : undefined}
                onAction={hayFiltrosActivos ? limpiarFiltros : undefined}
              />
            ) : (
              ordenesPag.items.map((r) => {
                const saldo = r.saldo_pendiente ?? r.costo_total;
                const pagoMeta = PAGO_META[r.estado_pago ?? 'PENDIENTE'];
                return (
                  <article key={r.id_registro} className="om-surface p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="plate-tag">{r.placa}</span>
                          <Link
                            to={`/ordenes/${r.id_registro}`}
                            className="text-xs font-bold text-slate-600 dark:text-slate-300 hover:underline"
                          >
                            #{r.id_registro}
                          </Link>
                        </div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white leading-snug truncate">
                          {r.nombre_cliente}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                          {r.tipo_servicio || 'Servicio de taller'} · {fmtDate(r.fecha)}
                        </p>
                        {r.revision_estado && (
                          <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                            Estado histórico por revisar
                          </p>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <OrderStatusBadge estado={r.estado} />
                        <Badge variant={pagoMeta.variant}>{pagoMeta.label}</Badge>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200/80 dark:border-white/10 bg-slate-50/75 dark:bg-white/[0.03] px-3 py-2 text-center text-xs">
                      <div className="min-w-0">
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">Total</span>
                        <strong className="text-slate-900 dark:text-white tabular-nums">
                          {fmtMoney(r.costo_total)}
                        </strong>
                      </div>
                      <div className="min-w-0">
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">Cobrado</span>
                        <strong className="text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {fmtMoney(r.monto_pagado ?? 0)}
                        </strong>
                      </div>
                      <div className="min-w-0">
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">Debe</span>
                        <strong
                          className={`tabular-nums ${
                            saldo > 0
                              ? 'text-[#C81E2B] dark:text-red-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {fmtMoney(saldo)}
                        </strong>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-0.5">
                      <Link
                        to={`/invoice/${r.id_registro}`}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 flex-1"
                      >
                        <Receipt size={14} aria-hidden="true" />
                        Comprobante
                      </Link>
                      {saldo > 0 && (
                        <Button
                          size="sm"
                          className="flex-1 min-h-[44px]"
                          icon={<Wallet size={14} />}
                          onClick={() => abrirModalPago(r)}
                        >
                          Cobrar
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>

          {/* Tabla escritorio */}
          <div className="hidden md:block om-surface overflow-x-auto">
            <table className="gm-table-d">
              <thead>
                <tr>
                  <th>Orden / cliente</th>
                  <th>Trabajo</th>
                  <th>Pago</th>
                  <th>Total</th>
                  <th>Cobrado</th>
                  <th>Debe</th>
                  <th>Acción</th>
                </tr>
              </thead>
              <tbody>
                {ordenesPag.items.map((r) => {
                  const saldo = r.saldo_pendiente ?? r.costo_total;
                  const pagoMeta = PAGO_META[r.estado_pago ?? 'PENDIENTE'];
                  return (
                    <tr key={r.id_registro}>
                      <td>
                        <Link to={`/ordenes/${r.id_registro}`} className="font-bold hover:underline">
                          #{r.id_registro} · {r.placa}
                        </Link>
                        <small className="block text-slate-500 dark:text-slate-400">{r.nombre_cliente}</small>
                        {r.revision_estado && (
                          <small className="block text-amber-700 dark:text-amber-400">
                            Estado histórico por revisar
                          </small>
                        )}
                      </td>
                      <td>
                        <OrderStatusBadge estado={r.estado} />
                      </td>
                      <td>
                        <Badge variant={pagoMeta.variant}>{pagoMeta.label}</Badge>
                      </td>
                      <td className="tabular-nums">{fmtMoney(r.costo_total)}</td>
                      <td className="tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                        {fmtMoney(r.monto_pagado ?? 0)}
                      </td>
                      <td className={`tabular-nums font-bold ${saldo > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-400'}`}>
                        {fmtMoney(saldo)}
                      </td>
                      <td>
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/invoice/${r.id_registro}`}
                            className="text-xs font-semibold text-slate-700 dark:text-slate-200 hover:underline"
                          >
                            Comprobante
                          </Link>
                          {saldo > 0 && (
                            <Button size="sm" onClick={() => abrirModalPago(r)}>
                              Registrar pago
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!filtered.length && (
                  <tr>
                    <td colSpan={7} className="text-center py-8 text-slate-500 dark:text-slate-400">
                      <div className="space-y-2.5">
                        <p>{hayFiltrosActivos ? 'No hay órdenes para estos filtros.' : 'Aún no hay órdenes registradas.'}</p>
                        {hayFiltrosActivos && (
                          <Button type="button" variant="secondary" size="sm" onClick={limpiarFiltros}>
                            Limpiar filtros
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <Pagination
            total={filtered.length}
            page={ordenesPag.page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            pageSizeOptions={[10, 20, 50]}
            itemLabel="órdenes"
          />
        </div>
      )}

      <Modal
        open={!!target}
        onClose={() => {
          if (!saving) setTarget(null);
        }}
        dismissible={!saving}
        title="Registrar pago"
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={saving}
              onClick={() => setTarget(null)}
              className="min-h-[44px]"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              form="form-registrar-pago"
              loading={saving}
              className="min-h-[44px]"
            >
              Confirmar pago
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.04] p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="plate-tag">{target?.placa}</span>
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Orden #{target?.id_registro}
                </span>
              </div>
              {target?.nombre_cliente && (
                <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                  {target.nombre_cliente}
                </p>
              )}
            </div>
            <div className="text-right shrink-0">
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Debe actual
              </span>
              <strong className="text-base font-black text-amber-700 dark:text-amber-400 tabular-nums">
                {fmtMoney(saldoTarget)}
              </strong>
            </div>
          </div>

          <form
            id="form-registrar-pago"
            onSubmit={pagar}
            onChange={() => setIdOperacion(crypto.randomUUID())}
            className="space-y-4"
          >
            <fieldset disabled={saving} className="space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label htmlFor="pago-monto" className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Monto a cobrar ($)
                  </label>
                  {saldoTarget > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setMonto(String(saldoTarget));
                        setIdOperacion(crypto.randomUUID());
                      }}
                      className="text-xs font-semibold text-[#C81E2B] dark:text-red-400 hover:underline"
                    >
                      Pagar total ({fmtMoney(saldoTarget)})
                    </button>
                  )}
                </div>
                <input
                  id="pago-monto"
                  className="gm-input-d block w-full min-h-[44px] text-base font-bold tabular-nums"
                  required
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  max={saldoTarget}
                  value={monto}
                  onChange={(e) => setMonto(e.target.value)}
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Método de pago
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={metodo === 'EFECTIVO'}
                    onClick={() => {
                      setMetodo('EFECTIVO');
                      setIdOperacion(crypto.randomUUID());
                    }}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      metodo === 'EFECTIVO'
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-slate-50 dark:bg-white/[0.04] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <Banknote size={15} aria-hidden="true" />
                    Efectivo
                  </button>
                  <button
                    type="button"
                    aria-pressed={metodo === 'TRANSFERENCIA'}
                    onClick={() => {
                      setMetodo('TRANSFERENCIA');
                      setIdOperacion(crypto.randomUUID());
                    }}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      metodo === 'TRANSFERENCIA'
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-slate-50 dark:bg-white/[0.04] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <ArrowLeftRight size={15} aria-hidden="true" />
                    Transferencia
                  </button>
                </div>
              </div>

              <label className="block">
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Referencia (opcional)
                </span>
                <input
                  className="gm-input-d block w-full min-h-[44px]"
                  maxLength={100}
                  placeholder="N° de comprobante, transferencia…"
                  value={referencia}
                  onChange={(e) => setReferencia(e.target.value)}
                />
              </label>
            </fieldset>

            <div
              className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/75 dark:bg-white/[0.03] px-3.5 py-2.5 text-xs flex items-center justify-between gap-2"
              aria-live="polite"
            >
              <span className="text-slate-600 dark:text-slate-300">Deuda después del abono</span>
              <strong
                className={`text-sm font-black tabular-nums ${
                  deudaRestantePreview === 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {fmtMoney(deudaRestantePreview)}
              </strong>
            </div>
          </form>

          {!!target?.pagos?.length && (
            <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Pagos anteriores ({target.pagos.length})
              </h3>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {target.pagos.map((p) => (
                  <div
                    key={p.id_pago}
                    className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-white/[0.03] px-3 py-2 text-xs"
                  >
                    <span className="text-slate-600 dark:text-slate-300">
                      {fmtDateTime(p.fecha)} · {formatMetodoPago(p.metodo)}
                    </span>
                    <strong className="text-emerald-700 dark:text-emerald-400 tabular-nums">
                      +{fmtMoney(p.monto)}
                    </strong>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
