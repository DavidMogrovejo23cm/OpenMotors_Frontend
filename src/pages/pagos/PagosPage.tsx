import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { finanzasApi, registrosApi, type DeudaClienteItem, type DeudaClienteOrden } from '../../lib/api';
import { ESTADO_REGISTRO, fmtMoney, fmtDate, getErrorMsg } from '../../lib/utils';
import { matchesSearch } from '../../lib/search';
import { paginateItems } from '../../lib/pagination';
import { useToast } from '../../components/ui/Toast';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import Pagination from '../../components/ui/Pagination';
import type { RegistroDetalle } from '../../types';

const PAGO_LABEL = { PENDIENTE: 'Pendiente', PARCIAL: 'Parcial', PAGADO: 'Pagado' };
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
  const [target, setTarget] = useState<{
    id_registro: number;
    placa: string;
    costo_total: number;
    saldo_pendiente?: number;
    pagos?: { id_pago: number; monto: number; fecha: string; metodo: string }[];
  } | null>(null);
  const [monto, setMonto] = useState('');
  const [metodo, setMetodo] = useState('EFECTIVO');
  const [referencia, setReferencia] = useState('');
  const [saving, setSaving] = useState(false);
  const [idOperacion, setIdOperacion] = useState('');

  const cargar = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [regRes, deuRes] = await Promise.all([
        registrosApi.list(),
        finanzasApi.deudas(),
      ]);
      setRegistros(regRes.data);
      setDeudasClientes(deuRes.data.clientes ?? []);
      setCarteraPendiente(deuRes.data.total_cartera_pendiente ?? 0);
    } catch (err) { setError(getErrorMsg(err)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const filtered = useMemo(() => registros.filter(r =>
    (pagoFiltro === 'TODOS' || r.estado_pago === pagoFiltro) &&
    (trabajoFiltro === 'TODOS' || r.estado === Number(trabajoFiltro)) &&
    matchesSearch(search, [
      r.placa,
      r.nombre_cliente,
      r.cliente_cedula,
      r.cliente_telefono,
      r.tipo_servicio,
      r.id_registro,
    ])
  ), [registros, pagoFiltro, trabajoFiltro, search]);

  const deudasFiltradas = useMemo(() => {
    if (!search.trim()) return deudasClientes;
    return deudasClientes.filter(c =>
      matchesSearch(search, [
        c.nombre_cliente,
        c.cedula,
        c.telefono,
        ...c.ordenes.map(o => o.placa),
      ])
    );
  }, [deudasClientes, search]);

  const ordenesPag = useMemo(() => paginateItems(filtered, page, pageSize), [filtered, page, pageSize]);
  const deudasPag = useMemo(() => paginateItems(deudasFiltradas, page, pageSize), [deudasFiltradas, page, pageSize]);

  const cobrado = registros.reduce((s, r) => s + (r.monto_pagado ?? 0), 0);
  const pendiente = registros.reduce((s, r) => s + (r.saldo_pendiente ?? r.costo_total), 0);

  const abrirModalPago = (ord: RegistroDetalle | DeudaClienteOrden) => {
    setTarget(ord);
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
      toast.error('Ingresa un abono mayor a cero y menor o igual al saldo pendiente.');
      return;
    }
    setSaving(true);
    try {
      await registrosApi.pagar(target.id_registro, Number(monto), metodo, referencia || undefined, idOperacion);
      setTarget(null);
      toast.success('Pago registrado');
      await cargar();
    } catch (err) { toast.error(getErrorMsg(err)); }
    finally { setSaving(false); }
  };

  return <div className="space-y-6 pb-8">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">Pagos y cuentas por cobrar</h1>
      <div className="flex rounded-xl overflow-hidden border border-slate-200 dark:border-white/10">
        <button
          type="button"
          onClick={() => { setVista('ordenes'); setPage(1); }}
          className={`min-h-[44px] sm:min-h-[36px] px-3.5 py-2 text-xs font-bold ${vista === 'ordenes' ? 'bg-gm-red text-white' : 'text-slate-700 dark:text-slate-200'}`}
        >
          Por órdenes
        </button>
        <button
          type="button"
          onClick={() => { setVista('deudas'); setPage(1); }}
          className={`min-h-[44px] sm:min-h-[36px] px-3.5 py-2 text-xs font-bold ${vista === 'deudas' ? 'bg-gm-red text-white' : 'text-slate-700 dark:text-slate-200'}`}
        >
          Deudas por cliente ({deudasClientes.length})
        </button>
      </div>
    </div>

    <div className="grid gap-4 sm:grid-cols-3">
      <div className="gm-card-d rounded-xl p-5">Total cobrado <strong className="block text-xl text-emerald-400">{fmtMoney(cobrado)}</strong></div>
      <div className="gm-card-d rounded-xl p-5">Saldo pendiente global <strong className="block text-xl text-amber-400">{fmtMoney(vista === 'deudas' ? carteraPendiente : pendiente)}</strong></div>
      <div className="gm-card-d rounded-xl p-5">Clientes con saldo <strong className="block text-xl">{deudasClientes.length}</strong></div>
    </div>

    <div className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1 w-full sm:w-80">
        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Buscar</span>
        <div className="search-d w-full">
          <Search size={14} />
          <input
            className="gm-input-d w-full"
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
            placeholder="Placa, cliente, cédula o servicio..."
          />
          {search && (
            <button type="button" onClick={() => { setSearch(''); setPage(1); }} aria-label="Limpiar búsqueda">
              <X size={14} />
            </button>
          )}
        </div>
      </div>
      {vista === 'ordenes' && (
        <>
          <label className="flex flex-col gap-1 w-full sm:w-auto text-xs font-semibold text-slate-600 dark:text-slate-300">
            <span>Pago</span>
            <select className="gm-select-d block w-full sm:w-auto" value={pagoFiltro} onChange={e => { setPagoFiltro(e.target.value); setPage(1); }}>
              <option value="TODOS">Todos</option>{Object.entries(PAGO_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 w-full sm:w-auto text-xs font-semibold text-slate-600 dark:text-slate-300">
            <span>Trabajo</span>
            <select className="gm-select-d block w-full sm:w-auto" value={trabajoFiltro} onChange={e => { setTrabajoFiltro(e.target.value); setPage(1); }}>
              <option value="TODOS">Todos</option>{Object.entries(ESTADO_REGISTRO).map(([v, c]) => <option key={v} value={v}>{c.label}</option>)}
            </select>
          </label>
        </>
      )}
    </div>

    {error && <div role="alert">{error} <Button onClick={cargar}>Reintentar</Button></div>}

    {loading ? <p role="status">Cargando pagos…</p> : vista === 'deudas' ? (
      <div className="space-y-4">
        {!deudasFiltradas.length ? (
          <div className="gm-card-d rounded-xl p-8 text-center opacity-70">
            No existen saldos pendientes registrados para la consulta actual.
          </div>
        ) : deudasPag.items.map(cli => (
          <div key={cli.id_cliente} className="gm-card-d rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
              <div>
                <h2 className="text-lg font-bold">{cli.nombre_cliente}</h2>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {cli.cedula ? `CI: ${cli.cedula} · ` : ''}{cli.telefono ? `Tel: ${cli.telefono} · ` : ''}{cli.cantidad_ordenes} orden(es) pendiente(s)
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-600 dark:text-slate-300">Saldo total adeudado</p>
                <p className="text-xl font-black text-amber-400">{fmtMoney(cli.saldo_total_pendiente)}</p>
              </div>
            </div>
            <div className="space-y-3 md:hidden">
              {cli.ordenes.map(o => (
                <article key={o.id_registro} className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02] p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link to={`/ordenes/${o.id_registro}`} className="font-bold text-sm text-gm-red hover:underline">
                        Orden #{o.id_registro} · {o.placa}
                      </Link>
                      <p className="text-xs text-slate-600 dark:text-slate-300 truncate">{o.marca_vehiculo} · {o.tipo_servicio}</p>
                    </div>
                    <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">{fmtDate(o.fecha)}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/60 dark:border-white/[0.06] text-xs">
                    <div className="min-w-0"><span className="block opacity-60">Total</span><strong className="tabular-nums">{fmtMoney(o.costo_total)}</strong></div>
                    <div className="min-w-0"><span className="block opacity-60">Abonado</span><strong className="tabular-nums">{fmtMoney(o.monto_pagado)}</strong></div>
                    <div className="text-right min-w-0"><span className="block opacity-60">Saldo</span><strong className="text-amber-500 dark:text-amber-400 tabular-nums">{fmtMoney(o.saldo_pendiente)}</strong></div>
                  </div>
                  <div className="pt-1">
                    <Button size="sm" className="w-full" onClick={() => abrirModalPago(o)}>Registrar abono</Button>
                  </div>
                </article>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="gm-table-d">
                <thead>
                  <tr><th>Orden</th><th>Fecha</th><th>Vehículo</th><th>Servicio</th><th>Total</th><th>Abonado</th><th>Saldo</th><th>Acción</th></tr>
                </thead>
                <tbody>
                  {cli.ordenes.map(o => (
                    <tr key={o.id_registro}>
                      <td><Link to={`/ordenes/${o.id_registro}`} className="font-bold text-gm-red">#{o.id_registro}</Link></td>
                      <td className="text-xs">{fmtDate(o.fecha)}</td>
                      <td>{o.placa} · {o.marca_vehiculo}</td>
                      <td>{o.tipo_servicio}</td>
                      <td>{fmtMoney(o.costo_total)}</td>
                      <td>{fmtMoney(o.monto_pagado)}</td>
                      <td className="font-bold text-amber-400">{fmtMoney(o.saldo_pendiente)}</td>
                      <td>
                        <Button size="sm" onClick={() => abrirModalPago(o)}>Registrar abono</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
        <Pagination
          total={deudasFiltradas.length}
          page={deudasPag.page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          pageSizeOptions={[10, 20, 50]}
          itemLabel="clientes con saldo"
        />
      </div>
    ) : (
      <div className="space-y-4">
        <div className="space-y-3 md:hidden">
          {!filtered.length ? (
            <div className="gm-card-d rounded-xl p-8 text-center text-sm opacity-70">
              No hay órdenes para estos filtros.
            </div>
          ) : ordenesPag.items.map(r => {
            const saldo = r.saldo_pendiente ?? r.costo_total;
            return (
              <article key={r.id_registro} className="gm-card-d rounded-xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-sm truncate">#{r.id_registro} · {r.placa}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 truncate">{r.nombre_cliente}</p>
                    {r.revision_estado && <p className="text-[11px] text-amber-500 mt-0.5">Estado histórico por revisar</p>}
                  </div>
                  <div className="text-right shrink-0 space-y-0.5 text-[11px]">
                    <span className="block font-semibold">{ESTADO_REGISTRO[r.estado]?.label}</span>
                    <span className="block opacity-70">{PAGO_LABEL[r.estado_pago ?? 'PENDIENTE']}</span>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/60 dark:border-white/[0.06] text-xs">
                  <div className="min-w-0"><span className="block opacity-60">Total</span><strong className="tabular-nums">{fmtMoney(r.costo_total)}</strong></div>
                  <div className="min-w-0"><span className="block opacity-60">Cobrado</span><strong className="tabular-nums">{fmtMoney(r.monto_pagado ?? 0)}</strong></div>
                  <div className="text-right min-w-0"><span className="block opacity-60">Saldo</span><strong className="text-amber-500 dark:text-amber-400 tabular-nums">{fmtMoney(saldo)}</strong></div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Link
                    to={`/invoice/${r.id_registro}`}
                    className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-white/10 flex-1"
                  >
                    Comprobante
                  </Link>
                  {saldo > 0 && (
                    <Button size="sm" className="flex-1 min-h-[44px] sm:min-h-[40px]" onClick={() => abrirModalPago(r)}>
                      Registrar pago
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <div className="hidden md:block gm-card-d rounded-xl overflow-x-auto">
          <table className="gm-table-d"><thead><tr><th>Orden / cliente</th><th>Trabajo</th><th>Pago</th><th>Total</th><th>Cobrado</th><th>Saldo</th><th>Acción</th></tr></thead>
            <tbody>{ordenesPag.items.map(r => <tr key={r.id_registro}>
              <td>#{r.id_registro} · {r.placa}<small className="block">{r.nombre_cliente}</small>{r.revision_estado && <small className="block text-amber-500">Estado histórico por revisar</small>}</td>
              <td>{ESTADO_REGISTRO[r.estado]?.label}</td><td>{PAGO_LABEL[r.estado_pago ?? 'PENDIENTE']}</td>
              <td>{fmtMoney(r.costo_total)}</td><td>{fmtMoney(r.monto_pagado ?? 0)}</td><td>{fmtMoney(r.saldo_pendiente ?? r.costo_total)}</td>
              <td><div className="flex flex-wrap gap-2"><Link to={`/invoice/${r.id_registro}`}>Comprobante</Link>
                {(r.saldo_pendiente ?? r.costo_total) > 0 && <Button onClick={() => abrirModalPago(r)}>Registrar pago</Button>}
              </div></td>
            </tr>)}{!filtered.length && <tr><td colSpan={7}>No hay órdenes para estos filtros.</td></tr>}</tbody>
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

    <Modal open={!!target} onClose={() => { if (!saving) setTarget(null); }} title="Registrar pago">
      <form onSubmit={pagar} onChange={() => setIdOperacion(crypto.randomUUID())} className="space-y-4">
        <p>{target?.placa} · Saldo: {fmtMoney(target?.saldo_pendiente ?? target?.costo_total ?? 0)}</p>
        <fieldset disabled={saving} className="space-y-4">
        <label className="block">Monto<input className="gm-input-d block w-full" required type="number" min="0.01" step="0.01" max={target?.saldo_pendiente ?? target?.costo_total} value={monto} onChange={e => setMonto(e.target.value)} /></label>
        <label className="block">Método<select className="gm-input-d block w-full" value={metodo} onChange={e => setMetodo(e.target.value)}><option>EFECTIVO</option><option>TRANSFERENCIA</option><option>TARJETA</option></select></label>
        <label className="block">Referencia<input className="gm-input-d block w-full" maxLength={100} value={referencia} onChange={e => setReferencia(e.target.value)} /></label>
        </fieldset>
        <p className="text-sm text-slate-700 dark:text-slate-200" aria-live="polite">
          Deuda después del abono: <strong>{fmtMoney(Math.max(0, ((target?.saldo_pendiente ?? target?.costo_total ?? 0) * 100 - Math.round((Number(monto) || 0) * 100)) / 100))}</strong>.
          Los abonos se suman a lo cobrado anteriormente.
        </p>
        <Button type="submit" loading={saving}>Confirmar pago</Button>
      </form>
      {!!target?.pagos?.length && <div className="mt-4"><h2>Pagos anteriores</h2>{target.pagos.map(p => <p key={p.id_pago}>{fmtDate(p.fecha)} · {p.metodo} · {fmtMoney(p.monto)}</p>)}</div>}
    </Modal>
  </div>;
}
