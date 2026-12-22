/* ─────────────────────────────────────────────
   OpenMotors — Ficha de Empleado / Mecánico
   Tabs: Resumen financiero · Pagos · Permisos
   ───────────────────────────────────────────── */

import { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { consumeNavBack, getPreviousNavTarget, getRouteTitle } from '../../lib/navigation';
import gsap from 'gsap';
import {
  ChevronLeft, Wrench, DollarSign, ShieldCheck, Plus, Trash2,
  TrendingUp, BarChart2, Calendar, FileText, CheckSquare, Square, Briefcase,
} from 'lucide-react';
import { usuariosApi, pagosEmpleadoApi, personalApi, type PagoEmpleadoAPI, type PerfilLaboralAPI } from '../../lib/api';
import { useToast } from '../../components/ui/Toast';
import { fmtDate, fmtMoney, initials, getErrorMsg } from '../../lib/utils';
import { MODULOS, type ModuloKey, type PermisosEmpleado } from '../../lib/finanzasEmpleado';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import type { Usuario } from '../../types';

type Tab = 'resumen' | 'pagos' | 'permisos' | 'laboral';

type ConceptoPago = 'Sueldo' | 'Bono' | 'Comisión' | 'Anticipo' | 'Otro';
const CONCEPTOS: ConceptoPago[] = ['Sueldo', 'Bono', 'Comisión', 'Anticipo', 'Otro'];
const MES_LABELS = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];

/* ─── Mini bar chart SVG ─── */
function BarChart({ data }: { data: { mes: number; total: number }[] }) {
  const max = Math.max(...data.map((d) => d.total), 1);
  return (
    <div className="flex items-end gap-1 h-20">
      {data.map(({ mes, total }) => {
        const h = Math.max((total / max) * 100, total > 0 ? 8 : 2);
        return (
          <div key={mes} className="flex-1 flex flex-col items-center gap-1 group" title={`${MES_LABELS[mes]}: ${fmtMoney(total)}`}>
            <div
              className="w-full rounded-t-sm transition-all duration-700"
              style={{
                height: `${h}%`,
                background: total > 0
                  ? 'linear-gradient(to top, rgba(225,20,40,0.8), rgba(225,20,40,0.3))'
                  : 'rgba(255,255,255,0.04)',
                boxShadow: total > 0 ? '0 0 8px rgba(225,20,40,0.3)' : undefined,
              }}
            />
            <span className="text-[9px] dark:text-white/20 text-slate-900/20 group-hover:dark:text-white/50 text-slate-900/50 transition-colors">
              {MES_LABELS[mes].slice(0, 1)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/* ─── Tab: Resumen ─── */
function TabResumen({ idEmpleado }: { idEmpleado: number }) {
  const [pagos, setPagos] = useState<PagoEmpleadoAPI[]>([]);
  const [loading, setLoading] = useState(true);
  const anio = new Date().getFullYear();

  useEffect(() => {
    pagosEmpleadoApi.listByEmployee(idEmpleado)
      .then(({ data }) => setPagos(Array.isArray(data) ? data : []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [idEmpleado]);

  const delAnio = pagos.filter(p => p.fecha.startsWith(String(anio)));
  const porMes  = Array.from({ length: 12 }, (_, m) => ({
    mes: m,
    total: delAnio
      .filter(p => Number(p.fecha.slice(5, 7)) === m + 1)
      .reduce((s, p) => s + Number(p.monto), 0),
  }));
  const totalYTD       = delAnio.reduce((s, p) => s + Number(p.monto), 0);
  const mesActual      = new Date().getMonth() + 1;
  const totalMesActual = delAnio
    .filter(p => Number(p.fecha.slice(5, 7)) === mesActual)
    .reduce((s, p) => s + Number(p.monto), 0);
  const promedio       = delAnio.length ? totalYTD / delAnio.length : 0;
  const ultimo         = pagos[0] ?? null;

  if (loading) {
    return (
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {[1,2,3,4].map(i => <div key={i} className="gm-card-d rounded-2xl p-5 h-20 skeleton-d" />)}
      </div>
    );
  }

  const KPIs = [
    { label: 'Total YTD',    value: fmtMoney(totalYTD),       icon: TrendingUp, color: 'text-emerald-400' },
    { label: 'Mes actual',   value: fmtMoney(totalMesActual), icon: Calendar,   color: 'text-blue-400'    },
    { label: 'Nº de pagos',  value: String(delAnio.length),   icon: FileText,   color: 'text-amber-400'   },
    { label: 'Promedio',     value: fmtMoney(promedio),       icon: BarChart2,  color: 'text-violet-400'  },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {KPIs.map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="gm-card-d rounded-2xl p-5">
            <Icon size={16} className={`${color} mb-3`} />
            <p className="text-xl font-black dark:text-white/90 text-slate-900/90 tabular-nums">{value}</p>
            <p className="text-[11px] dark:text-white/35 text-slate-900/35 mt-0.5">{label}</p>
          </div>
        ))}
      </div>

      <div className="gm-card-d rounded-2xl p-5">
        <div className="flex items-center justify-between mb-5">
          <div>
            <p className="text-sm font-bold dark:text-white/85 text-slate-900/85">Distribución {anio}</p>
            <p className="text-[11px] dark:text-white/30 text-slate-900/30 mt-0.5">Total pagado por mes</p>
          </div>
          <span className="text-[10px] tracking-[0.25em] uppercase dark:text-white/25 text-slate-900/25 font-semibold">12 meses</span>
        </div>
        <BarChart data={porMes} />
      </div>

      {ultimo && (
        <div className="gm-card-d rounded-2xl p-5 flex items-center gap-4">
          <div className="w-10 h-10 rounded-xl bg-gm-red/10 border border-gm-red/20 flex items-center justify-center shrink-0">
            <DollarSign size={16} className="text-gm-red" />
          </div>
          <div className="flex-1">
            <p className="text-[11px] dark:text-white/30 text-slate-900/30 mb-0.5">Último pago registrado</p>
            <p className="text-sm font-bold dark:text-white/85 text-slate-900/85">
              {fmtMoney(Number(ultimo.monto))} — {ultimo.concepto}
            </p>
            <p className="text-[11px] dark:text-white/35 text-slate-900/35">{fmtDate(ultimo.fecha)}</p>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Tab: Pagos ─── */
function TabPagos({ idEmpleado }: { idEmpleado: number }) {
  const toast   = useToast();
  const [pagos, setPagos]   = useState<PagoEmpleadoAPI[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal]   = useState(false);
  const [saving, setSaving] = useState(false);
  const [filtroInicio, setFiltroInicio] = useState('');
  const [filtroFin, setFiltroFin] = useState('');
  const [filtroPeriodo, setFiltroPeriodo] = useState('');
  const [form, setForm] = useState({
    fecha:    new Date().toISOString().slice(0, 10),
    concepto: 'Sueldo' as ConceptoPago,
    monto:    '',
    metodo_pago: 'TRANSFERENCIA',
    periodo_cubierto: '',
    comprobante_ref: '',
    notas:    '',
  });

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await pagosEmpleadoApi.listByEmployee(idEmpleado, {
        fecha_inicio: filtroInicio || undefined,
        fecha_fin: filtroFin || undefined,
        periodo_cubierto: filtroPeriodo || undefined,
      });
      setPagos(Array.isArray(data) ? data : []);
    } catch { /* silencioso */ }
    finally { setLoading(false); }
  }, [idEmpleado, filtroInicio, filtroFin, filtroPeriodo]);

  useEffect(() => { cargar(); }, [cargar]);

  const handleGuardar = async () => {
    const monto = parseFloat(form.monto);
    if (isNaN(monto) || monto <= 0) { toast.error('Ingresa un monto válido'); return; }
    setSaving(true);
    try {
      await pagosEmpleadoApi.create({
        id_empleado: idEmpleado,
        fecha:    form.fecha,
        concepto: form.concepto,
        categoria: form.concepto,
        monto,
        metodo_pago: form.metodo_pago || undefined,
        periodo_cubierto: form.periodo_cubierto.trim() || undefined,
        comprobante_ref: form.comprobante_ref.trim() || undefined,
        notas: form.notas || undefined,
      });
      toast.success('Pago registrado');
      setModal(false);
      setForm({
        fecha: new Date().toISOString().slice(0, 10),
        concepto: 'Sueldo',
        monto: '',
        metodo_pago: 'TRANSFERENCIA',
        periodo_cubierto: '',
        comprobante_ref: '',
        notas: '',
      });
      cargar();
    } catch (err) { toast.error(getErrorMsg(err)); }
    finally { setSaving(false); }
  };

  const handleEliminar = async (id: number) => {
    if (!window.confirm('¿Anular este pago?')) return;
    try {
      await pagosEmpleadoApi.remove(id);
      setPagos(prev => prev.filter(p => p.id_pago !== id));
      toast.success('Pago eliminado');
    } catch (err) { toast.error(getErrorMsg(err)); }
  };

  const VARIANT_CONCEPTO: Record<string, string> = {
    Sueldo:   'text-emerald-400',
    Bono:     'text-amber-400',
    Comisión: 'text-blue-400',
    Anticipo: 'text-violet-400',
    Otro:     'dark:text-white/45 text-slate-900/45',
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-2 items-end">
          <div>
            <label className="text-[11px] dark:text-white/40 text-slate-500 block mb-1">Desde</label>
            <input type="date" className="gm-input-d text-xs" value={filtroInicio} onChange={e => setFiltroInicio(e.target.value)} />
          </div>
          <div>
            <label className="text-[11px] dark:text-white/40 text-slate-500 block mb-1">Hasta</label>
            <input type="date" className="gm-input-d text-xs" value={filtroFin} onChange={e => setFiltroFin(e.target.value)} />
          </div>
          <div>
            <label className="text-[11px] dark:text-white/40 text-slate-500 block mb-1">Período</label>
            <input type="text" className="gm-input-d text-xs w-40" placeholder="Ej. 2026-11" value={filtroPeriodo} onChange={e => setFiltroPeriodo(e.target.value)} />
          </div>
        </div>
        <Button icon={<Plus size={14} />} onClick={() => setModal(true)}>Registrar pago</Button>
      </div>

      <div className="gm-card-d rounded-2xl overflow-hidden">
        <div className="space-y-3 p-3.5 md:hidden">
          {loading ? (
            [1,2,3].map(i => (
              <div key={i} className="rounded-xl p-4 border border-slate-200/80 dark:border-white/10 space-y-2">
                <div className="skeleton-d h-3.5 w-24 rounded" />
                <div className="skeleton-d h-4 w-40 rounded" />
              </div>
            ))
          ) : pagos.length === 0 ? (
            <div className="py-12 text-center flex flex-col items-center gap-3">
              <DollarSign size={28} className="dark:text-white/12 text-slate-900/12" />
              <p className="text-sm dark:text-white/25 text-slate-900/25">Sin pagos registrados</p>
            </div>
          ) : pagos.map((p) => (
            <article key={p.id_pago} className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02] p-3.5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className={`text-sm font-bold ${VARIANT_CONCEPTO[p.concepto] ?? 'dark:text-white/75 text-slate-800'}`}>
                    {p.concepto}
                  </span>
                  <p className="text-xs dark:text-white/45 text-slate-500">{fmtDate(p.fecha)}</p>
                </div>
                <span className="font-black dark:text-white/90 text-slate-900 tabular-nums text-base">
                  {fmtMoney(Number(p.monto))}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/60 dark:border-white/[0.06] text-xs">
                <div>
                  <span className="block dark:text-white/40 text-slate-500">Período</span>
                  <strong className="dark:text-white/80 text-slate-800">{p.periodo_cubierto ?? '—'}</strong>
                </div>
                <div className="text-right">
                  <span className="block dark:text-white/40 text-slate-500">Método</span>
                  <strong className="dark:text-white/80 text-slate-800">{p.metodo_pago ?? '—'}</strong>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1">
                <p className="text-xs dark:text-white/45 text-slate-500 truncate">{p.notas ?? 'Sin notas'}</p>
                <button
                  type="button"
                  onClick={() => handleEliminar(p.id_pago)}
                  className="icon-btn danger !w-10 !h-10 shrink-0"
                  title="Anular pago"
                  aria-label="Anular pago"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </article>
          ))}
        </div>
        <div className="hidden md:block overflow-x-auto dark-scroll">
          <table className="gm-table-d">
            <thead>
              <tr>
                <th>Fecha</th><th>Concepto</th><th>Período</th><th>Método</th><th>Monto</th><th>Notas</th><th></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [1,2,3].map(i => (
                  <tr key={i}>{[60,80,90,80,80,120,40].map((w,j) => (
                    <td key={j} className="px-4 py-3.5"><div className="skeleton-d h-3.5 rounded" style={{width:w}} /></td>
                  ))}</tr>
                ))
              ) : pagos.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <div className="py-14 text-center flex flex-col items-center gap-3">
                      <DollarSign size={28} className="dark:text-white/12 text-slate-900/12" />
                      <p className="text-sm dark:text-white/25 text-slate-900/25">Sin pagos registrados</p>
                    </div>
                  </td>
                </tr>
              ) : pagos.map((p) => (
                <tr key={p.id_pago}>
                  <td className="dark:text-white/35 text-slate-900/35 text-xs whitespace-nowrap">{fmtDate(p.fecha)}</td>
                  <td>
                    <span className={`text-sm font-semibold ${VARIANT_CONCEPTO[p.concepto] ?? 'dark:text-white/45 text-slate-900/45'}`}>
                      {p.concepto}
                    </span>
                  </td>
                  <td className="dark:text-white/55 text-slate-600 text-xs">{p.periodo_cubierto ?? '—'}</td>
                  <td className="dark:text-white/55 text-slate-600 text-xs">{p.metodo_pago ?? '—'}</td>
                  <td className="font-black dark:text-white/85 text-slate-900/85 tabular-nums">{fmtMoney(Number(p.monto))}</td>
                  <td className="dark:text-white/35 text-slate-900/35 text-xs max-w-[180px] truncate">{p.notas ?? '—'}</td>
                  <td>
                    <button
                      onClick={() => handleEliminar(p.id_pago)}
                      className="icon-btn danger"
                      title="Anular pago"
                    >
                      <Trash2 size={12} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title="Registrar pago"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(false)}>Cancelar</Button>
            <Button loading={saving} onClick={handleGuardar}>Guardar</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">Concepto</label>
            <select
              className="gm-select-d w-full"
              value={form.concepto}
              onChange={e => setForm(f => ({ ...f, concepto: e.target.value as ConceptoPago }))}
            >
              {CONCEPTOS.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">Fecha</label>
              <input
                type="date"
                className="gm-input-d"
                value={form.fecha}
                onChange={e => setForm(f => ({ ...f, fecha: e.target.value }))}
              />
            </div>
            <div>
              <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">Método de pago</label>
              <select
                className="gm-select-d w-full"
                value={form.metodo_pago}
                onChange={e => setForm(f => ({ ...f, metodo_pago: e.target.value }))}
              >
                <option value="EFECTIVO">Efectivo</option>
                <option value="TRANSFERENCIA">Transferencia</option>
                <option value="TARJETA">Tarjeta</option>
                <option value="OTRO">Otro</option>
              </select>
            </div>
          </div>
          <div>
            <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">Período cubierto</label>
            <input
              type="text"
              className="gm-input-d"
              placeholder="Ej. 2026-11 Quincena 2"
              value={form.periodo_cubierto}
              onChange={e => setForm(f => ({ ...f, periodo_cubierto: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">Monto ($)</label>
              <input
                type="number"
                className="gm-input-d"
                placeholder="0.00"
                step="0.01"
                value={form.monto}
                onChange={e => setForm(f => ({ ...f, monto: e.target.value }))}
              />
            </div>
            <div>
              <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">Comprobante / Ref.</label>
              <input
                type="text"
                className="gm-input-d"
                placeholder="TRF-001"
                value={form.comprobante_ref}
                onChange={e => setForm(f => ({ ...f, comprobante_ref: e.target.value }))}
              />
            </div>
          </div>
          <div>
            <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">Notas (opcional)</label>
            <input
              type="text"
              className="gm-input-d"
              placeholder="Nota interna..."
              value={form.notas}
              onChange={e => setForm(f => ({ ...f, notas: e.target.value }))}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}

/* ─── Tab: Permisos ─── */
function TabPermisos({
  empleado,
  onUpdate,
}: {
  empleado: Usuario;
  onUpdate: (desc: string) => void;
}) {
  const toast    = useToast();
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);

  /* Leer permisos actuales desde descripcion del backend */
  const getInitial = (): PermisosEmpleado => {
    const lista = empleado.permisos ?? [];
    const base  = {} as PermisosEmpleado;
    for (const { key } of MODULOS) {
      base[key as ModuloKey] = lista.includes(key);
    }
    return base;
  };
  const [permisos, setPermisoState] = useState<PermisosEmpleado>(getInitial);

  const todosActivos   = MODULOS.every(({ key }) => permisos[key as ModuloKey]);
  const ningunoActivo  = MODULOS.every(({ key }) => !permisos[key as ModuloKey]);

  const handleGuardar = async () => {
    setSaving(true);
    try {
      const autorizados = MODULOS.filter(({ key }) => permisos[key]).map(m => m.key);
      await usuariosApi.guardarPermisos(empleado.id_usuario, autorizados);
      onUpdate(empleado.descripcion ?? '');
      toast.success('Autorizaciones guardadas');
      navigate('/usuarios');
    } catch (err) {
      toast.error(getErrorMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm dark:text-white/40 text-slate-900/40">
          El mecánico puede atender sus órdenes asignadas. Activa aquí las tareas adicionales que podrá realizar.
        </p>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              const all = {} as PermisosEmpleado;
              MODULOS.forEach(({ key }) => { all[key as ModuloKey] = true; });
              setPermisoState(all);
            }}
            className="flex items-center gap-1.5 min-h-[44px] text-xs font-bold text-slate-700 dark:text-white/70 hover:text-slate-950 dark:hover:text-white transition-colors px-3 py-2 rounded-lg border border-slate-300 dark:border-white/[0.12] hover:border-slate-400 dark:hover:border-white/[0.22]"
          >
            <CheckSquare size={12} /> Seleccionar todo
          </button>
          <button
            type="button"
            onClick={() => {
              const none = {} as PermisosEmpleado;
              MODULOS.forEach(({ key }) => { none[key as ModuloKey] = false; });
              setPermisoState(none);
            }}
            className="flex items-center gap-1.5 min-h-[44px] text-xs font-bold text-slate-700 dark:text-white/70 hover:text-slate-950 dark:hover:text-white transition-colors px-3 py-2 rounded-lg border border-slate-300 dark:border-white/[0.12] hover:border-slate-400 dark:hover:border-white/[0.22]"
          >
            <Square size={12} /> Quitar todo
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {MODULOS.map(({ key, label }) => {
          const enabled = permisos[key as ModuloKey];
          return (
            <button
              type="button"
              key={key}
              onClick={() => setPermisoState(p => ({ ...p, [key as ModuloKey]: !p[key as ModuloKey] }))}
              className={`gm-card-d rounded-xl p-4 flex items-center gap-4 text-left transition-all duration-200 ${
                enabled ? 'border-gm-red/35 bg-gm-red/[0.05]' : 'hover:border-white/[0.1]'
              }`}
            >
              <div className={`w-10 h-6 rounded-full relative shrink-0 transition-all duration-300 ${
                enabled ? 'bg-gm-red shadow-[0_0_12px_rgba(225,20,40,0.5)]' : 'bg-slate-300 dark:bg-white/[0.14]'
              }`}>
                <div className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow-md transition-all duration-300 ${
                  enabled ? 'left-5' : 'left-1'
                }`} />
              </div>
              <div>
                <p className={`text-sm font-bold ${enabled ? 'dark:text-white/90 text-slate-900/90' : 'dark:text-white/40 text-slate-900/40'}`}>{label}</p>
                <p className="text-[11px] dark:text-white/25 text-slate-900/25">{enabled ? 'Con acceso' : 'Sin acceso'}</p>
              </div>
            </button>
          );
        })}
      </div>

      {(todosActivos || ningunoActivo) && (
        <div className={`rounded-xl px-4 py-2.5 text-[11px] font-semibold ${
          ningunoActivo
            ? 'bg-red-500/10 border border-red-500/20 text-red-400'
            : 'bg-amber-500/10 border border-amber-500/20 text-amber-400'
        }`}>
          {ningunoActivo
            ? 'Sin autorizaciones adicionales: conserva el acceso a sus órdenes asignadas.'
            : 'Las tres autorizaciones adicionales están activadas.'}
        </div>
      )}

      <div className="flex justify-end pt-2">
        <Button loading={saving} onClick={handleGuardar}>
          <ShieldCheck size={14} /> Guardar permisos
        </Button>
      </div>
    </div>
  );
}

/* ─── Tab Ficha Laboral (RF-40) ─── */
const MODALIDADES_PAGO: { value: PerfilLaboralAPI['modalidad_pago']; label: string }[] = [
  { value: 'HORA',        label: 'Por hora'         },
  { value: 'DIA',         label: 'Por día'          },
  { value: 'SUELDO',      label: 'Sueldo fijo'      },
  { value: 'POR_TRABAJO', label: 'Por trabajo'      },
  { value: 'COMISION',    label: 'Por comisión (%)' },
];

const TIPOS_CONTRATO = [
  { value: 'INDEFINIDO', label: 'Indefinido'         },
  { value: 'PLAZO_FIJO', label: 'Plazo fijo'         },
  { value: 'SERVICIOS',  label: 'Servicios / Free'   },
  { value: 'POR_HORAS',  label: 'Por horas'          },
];

function TabLaboral({ idEmpleado }: { idEmpleado: number }) {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [saving,  setSaving]  = useState(false);
  const [actualizado, setActualizado] = useState<string | null>(null);
  const [cargo, setCargo] = useState('Mecánico');
  const [especialidad, setEspecialidad] = useState('');
  const [fechaIngreso, setFechaIngreso] = useState('');
  const [tipoContrato, setTipoContrato] = useState('INDEFINIDO');
  const [modalidadPago, setModalidadPago] = useState<PerfilLaboralAPI['modalidad_pago']>('HORA');
  const [tarifaHora, setTarifaHora] = useState('0');
  const [salarioBase, setSalarioBase] = useState('0');
  const [contactoEmergencia, setContactoEmergencia] = useState('');
  const [observaciones, setObservaciones] = useState('');

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    personalApi.perfil(idEmpleado)
      .then(({ data }) => {
        if (!mounted) return;
        const p = data.perfil_laboral;
        if (p) {
          setCargo(p.cargo || 'Mecánico');
          setEspecialidad(p.especialidad || '');
          setFechaIngreso(p.fecha_ingreso || '');
          setTipoContrato(p.tipo_contrato || 'INDEFINIDO');
          setModalidadPago(p.modalidad_pago || 'HORA');
          setTarifaHora(String(p.tarifa_hora ?? 0));
          setSalarioBase(String(p.salario_base ?? 0));
          setContactoEmergencia(p.contacto_emergencia || '');
          setObservaciones(p.observaciones || '');
          setActualizado(p.actualizado_en || null);
        }
      })
      .catch(err => toast.error(getErrorMsg(err)))
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [idEmpleado, toast]);

  const guardar = async () => {
    if (!cargo.trim()) {
      toast.error('Ingresa el cargo del empleado');
      return;
    }
    setSaving(true);
    try {
      const { data } = await personalApi.guardarPerfil(idEmpleado, {
        cargo: cargo.trim(),
        especialidad: especialidad.trim() || null,
        fecha_ingreso: fechaIngreso || null,
        tipo_contrato: tipoContrato,
        modalidad_pago: modalidadPago,
        tarifa_hora: Number(tarifaHora) || 0,
        salario_base: Number(salarioBase) || 0,
        contacto_emergencia: contactoEmergencia.trim() || null,
        observaciones: observaciones.trim() || null,
      });
      setActualizado(data.actualizado_en || null);
      toast.success('Ficha laboral guardada');
    } catch (err) {
      toast.error(getErrorMsg(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="gm-card-d rounded-2xl p-5 h-44 skeleton-d" />;
  }

  return (
    <div className="gm-card-d rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold dark:text-white text-slate-900">
            Ficha laboral y modalidad de pago
          </h3>
          <p className="text-xs dark:text-white/45 text-slate-500">
            Define cargo, especialidad técnica, contrato y tarifas base del colaborador.
          </p>
        </div>
        {actualizado && (
          <span className="text-[11px] dark:text-white/40 text-slate-500">
            Actualizado: {fmtDate(actualizado)}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div>
          <label className="block text-[11px] uppercase tracking-wider dark:text-white/50 text-slate-500 mb-1">
            Cargo *
          </label>
          <input
            type="text"
            value={cargo}
            onChange={e => setCargo(e.target.value)}
            className="gm-input-d w-full text-sm"
            placeholder="Ej. Mecánico senior"
          />
        </div>

        <div>
          <label className="block text-[11px] uppercase tracking-wider dark:text-white/50 text-slate-500 mb-1">
            Especialidad
          </label>
          <input
            type="text"
            value={especialidad}
            onChange={e => setEspecialidad(e.target.value)}
            className="gm-input-d w-full text-sm"
            placeholder="Ej. Motores / Electricidad / Frenos"
          />
        </div>

        <div>
          <label className="block text-[11px] uppercase tracking-wider dark:text-white/50 text-slate-500 mb-1">
            Fecha de ingreso
          </label>
          <input
            type="date"
            value={fechaIngreso}
            onChange={e => setFechaIngreso(e.target.value)}
            className="gm-input-d w-full text-sm"
          />
        </div>

        <div>
          <label className="block text-[11px] uppercase tracking-wider dark:text-white/50 text-slate-500 mb-1">
            Tipo de contrato
          </label>
          <select
            value={tipoContrato}
            onChange={e => setTipoContrato(e.target.value)}
            className="gm-select-d w-full text-sm"
          >
            {TIPOS_CONTRATO.map(opt => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] uppercase tracking-wider dark:text-white/50 text-slate-500 mb-1">
            Modalidad de pago
          </label>
          <select
            value={modalidadPago}
            onChange={e => setModalidadPago(e.target.value as PerfilLaboralAPI['modalidad_pago'])}
            className="gm-select-d w-full text-sm"
          >
            {MODALIDADES_PAGO.map(opt => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] uppercase tracking-wider dark:text-white/50 text-slate-500 mb-1">
            Tarifa por hora ($)
          </label>
          <input
            type="number"
            min="0"
            step="0.01"
            value={tarifaHora}
            onChange={e => setTarifaHora(e.target.value)}
            className="gm-input-d w-full text-sm"
          />
        </div>

        <div>
          <label className="block text-[11px] uppercase tracking-wider dark:text-white/50 text-slate-500 mb-1">
            Salario / Base mensual ($)
          </label>
          <input
            type="number"
            min="0"
            step="0.01"
            value={salarioBase}
            onChange={e => setSalarioBase(e.target.value)}
            className="gm-input-d w-full text-sm"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="block text-[11px] uppercase tracking-wider dark:text-white/50 text-slate-500 mb-1">
            Contacto de emergencia
          </label>
          <input
            type="text"
            value={contactoEmergencia}
            onChange={e => setContactoEmergencia(e.target.value)}
            className="gm-input-d w-full text-sm"
            placeholder="Nombre y teléfono de contacto"
          />
        </div>
      </div>

      <div>
        <label className="block text-[11px] uppercase tracking-wider dark:text-white/50 text-slate-500 mb-1">
          Observaciones laborales
        </label>
        <textarea
          rows={3}
          value={observaciones}
          onChange={e => setObservaciones(e.target.value)}
          className="gm-input-d w-full text-sm"
          placeholder="Notas sobre certificaciones, horario especial o acuerdos..."
        />
      </div>

      <div className="flex justify-end pt-1">
        <Button onClick={guardar} loading={saving}>
          Guardar ficha laboral
        </Button>
      </div>
    </div>
  );
}

/* ─── Página principal ─── */
export default function EmpleadoDetailPage() {
  const { id }   = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const toast    = useToast();
  const pageRef  = useRef<HTMLDivElement>(null);

  const idEmpleado = Number(id);
  const [empleado, setEmpleado] = useState<Usuario | null>(null);
  const [loading,  setLoading]  = useState(true);
  const [tab,      setTab]      = useState<Tab>('resumen');

  useEffect(() => {
    usuariosApi.get(idEmpleado)
      .then(({ data }) => setEmpleado(data as Usuario))
      .catch(() => { toast.error('Empleado no encontrado'); navigate('/usuarios'); })
      .finally(() => setLoading(false));
  }, [idEmpleado, navigate, toast]);

  useEffect(() => {
    if (loading) return;
    const ctx = gsap.context(() => {
      gsap.fromTo('.header-enter', { y: -16, opacity: 0 }, { y: 0, opacity: 1, duration: 0.55, stagger: 0.06, ease: 'power3.out', overwrite: 'auto' });
      gsap.fromTo('.section-enter', { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, stagger: 0.08, ease: 'power3.out', delay: 0.2, overwrite: 'auto' });
    }, pageRef);
    return () => ctx.revert();
  }, [loading]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center space-y-3">
          <Wrench size={28} className="mx-auto text-gm-red animate-spin" />
          <p className="dark:text-white/30 text-slate-900/30 text-sm">Cargando ficha...</p>
        </div>
      </div>
    );
  }

  if (!empleado) return null;

  const TABS: { id: Tab; label: string; icon: typeof Wrench }[] = [
    { id: 'resumen',  label: 'Resumen',       icon: BarChart2   },
    { id: 'pagos',    label: 'Pagos',         icon: DollarSign  },
    { id: 'permisos', label: 'Permisos',      icon: ShieldCheck },
    { id: 'laboral',  label: 'Ficha laboral', icon: Briefcase   },
  ];

  return (
    <div ref={pageRef} className="space-y-7 pb-8">

      {/* ─── Back + Header ─── */}
      <div className="header-enter">
        <button
          type="button"
          onClick={() => navigate(consumeNavBack(location.pathname, location.search, false))}
          className="hidden md:inline-flex items-center gap-1.5 text-[11px] dark:text-white/30 text-slate-900/30 hover:dark:text-white/60 hover:text-slate-900/60 transition-colors font-semibold tracking-wide mb-4"
        >
          <ChevronLeft size={13} /> Volver a {getRouteTitle(getPreviousNavTarget(location.pathname, location.search, false))}
        </button>

        <div className="flex items-center gap-4">
          <div
            className="w-16 h-16 rounded-2xl flex items-center justify-center text-xl font-black border shrink-0"
            style={{
              background: 'rgba(225,20,40,0.12)',
              borderColor: 'rgba(225,20,40,0.3)',
              color: '#E11428',
              boxShadow: '0 0 30px rgba(225,20,40,0.15)',
            }}
          >
            {initials(empleado.nombre_completo)}
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-[10px] tracking-[0.3em] uppercase dark:text-white/25 text-slate-900/25 font-semibold mb-1">Ficha de empleado</p>
            <h1 className="text-2xl font-black dark:text-white text-slate-900 leading-tight">{empleado.nombre_completo}</h1>
            <p className="dark:text-white/40 text-slate-900/40 text-sm mt-0.5 flex items-start gap-2 min-w-0">
              <Wrench size={11} className="text-gm-red shrink-0 mt-1" />
              <span className="min-w-0 break-all">Mecánico · {empleado.correo}</span>
            </p>
          </div>
        </div>
      </div>

      {/* ─── Tabs ─── */}
      <div className="section-enter tab-nav grid grid-cols-2 sm:flex w-full max-w-full sm:max-w-lg gap-1">
        {TABS.map(({ id: tabId, label, icon: Icon }) => (
          <button
            type="button"
            key={tabId}
            onClick={() => setTab(tabId)}
            className={`tab-btn flex items-center justify-center gap-1.5 min-h-[44px] whitespace-nowrap ${tab === tabId ? 'active' : ''}`}
          >
            <Icon size={13} />
            {label}
          </button>
        ))}
      </div>

      {/* ─── Contenido de tab ─── */}
      <div className="section-enter">
        {tab === 'resumen'  && <TabResumen  idEmpleado={idEmpleado} />}
        {tab === 'pagos'    && <TabPagos    idEmpleado={idEmpleado} />}
        {tab === 'permisos' && (
          <TabPermisos
            empleado={empleado}
            onUpdate={desc => setEmpleado(e => e ? { ...e, descripcion: desc } : e)}
          />
        )}
        {tab === 'laboral'  && <TabLaboral  idEmpleado={idEmpleado} />}
      </div>
    </div>
  );
}
