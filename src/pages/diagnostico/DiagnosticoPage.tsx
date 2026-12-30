/* ─────────────────────────────────────────────
   OpenMotors — Diagnóstico de Vehículo
   Hallazgos, escáner y mantenimiento predictivo simple
   ───────────────────────────────────────────── */

import { useEffect, useState, useRef, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ClipboardList,
  Search,
  Car,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  Gauge,
  Save,
  Clock,
  User,
} from 'lucide-react';
import { carrosApi, diagnosticosApi, usuariosApi, registrosApi } from '../../lib/api';
import { usePolling } from '../../hooks/usePolling';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { getErrorMsg } from '../../lib/utils';
import { hasMinSearch, matchesSearch } from '../../lib/search';
import SearchMinHint from '../../components/ui/SearchMinHint';
import { Foto } from '../../components/taller/Evidencia';
import { MantenimientoPredictivoSimple } from '../../components/taller/MantenimientoPredictivoSimple';
import Button from '../../components/ui/Button';
import type { Carro, Usuario, DiagnosticoCarro, RegistroDetalle } from '../../types';

const ORIGEN_OPTIONS = [
  { value: 'CRITERIO_TECNICO', label: 'Revisión manual', shortLabel: 'Manual' },
  { value: 'ESCANER', label: 'Escáner', shortLabel: 'Escáner' },
  { value: 'AMBOS', label: 'Ambos', shortLabel: 'Ambos' },
] as const;

const ORIGEN_LABEL: Record<string, string> = {
  CRITERIO_TECNICO: 'Revisión manual',
  ESCANER: 'Escáner',
  AMBOS: 'Revisión + Escáner',
};

/* ─── Card de historial de diagnóstico ─── */
function DiagnosticoCard({
  d,
  carros,
  usuarios,
}: {
  d: DiagnosticoCarro;
  carros: Carro[];
  usuarios: Usuario[];
}) {
  const [open, setOpen] = useState(false);
  const carro = carros.find(m => m.id_vehiculo === d.id_vehiculo);
  const mec = usuarios.find(u => u.id_usuario === d.id_mecanico);
  const origenTxt = ORIGEN_LABEL[d.origen_diagnostico ?? ''] ?? d.origen_diagnostico ?? 'Revisión';

  return (
    <article className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#111117] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="w-full text-left px-4 py-3.5 flex items-center gap-3 hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors"
      >
        <div className="w-10 h-10 rounded-xl bg-gm-red/10 text-gm-red flex items-center justify-center shrink-0">
          <Car size={18} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-bold text-sm truncate">
            {carro ? `${carro.marca} ${carro.modelo}` : `Vehículo #${d.id_vehiculo}`}{' '}
            {carro?.placa && <span className="plate-tag text-[10px] ml-1">{carro.placa}</span>}
          </p>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1 text-[11px] opacity-65">
            <span className="inline-flex items-center gap-1">
              <Clock size={10} />
              {d.fecha
                ? new Date(d.fecha).toLocaleDateString('es-EC', { day: '2-digit', month: 'short', year: 'numeric' })
                : '—'}
            </span>
            {d.kilometraje_ingreso != null && (
              <span className="inline-flex items-center gap-1">
                <Gauge size={10} /> {d.kilometraje_ingreso.toLocaleString('es-EC')} km
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <User size={10} /> {mec?.nombre_completo ?? `Mec. #${d.id_mecanico}`}
            </span>
          </div>
        </div>
        <span className="hidden sm:inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-white/10 shrink-0">
          {origenTxt}
        </span>
        {open ? <ChevronUp size={15} className="opacity-50 shrink-0" /> : <ChevronDown size={15} className="opacity-50 shrink-0" />}
      </button>

      {open && (
        <div className="px-4 pb-4 pt-3 border-t border-slate-200/70 dark:border-white/10 space-y-2.5 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs opacity-70">
            <span>Orden #{d.id_registro ?? '—'}</span>
            <span>{origenTxt}</span>
          </div>
          {d.observaciones_generales && (
            <p className="whitespace-pre-line leading-relaxed">{d.observaciones_generales}</p>
          )}
          {(d.escaner_utilizado || d.codigos_dtc || d.descripcion_escaner) && (
            <div className="rounded-lg bg-slate-100/70 dark:bg-white/[0.03] p-3 text-xs space-y-1">
              {(d.escaner_utilizado || d.codigos_dtc) && (
                <p className="font-semibold">
                  {d.escaner_utilizado ? `Escáner: ${d.escaner_utilizado}` : 'Escáner'}
                  {d.codigos_dtc ? ` · Códigos: ${d.codigos_dtc}` : ''}
                </p>
              )}
              {d.descripcion_escaner && <p className="opacity-85 whitespace-pre-line">{d.descripcion_escaner}</p>}
            </div>
          )}
          {d.id_registro && (
            <Link
              to={`/ordenes/${d.id_registro}`}
              className="inline-block text-xs font-bold text-gm-red hover:underline pt-1"
            >
              Ver orden #{d.id_registro} →
            </Link>
          )}
        </div>
      )}
    </article>
  );
}

/* ══════════════════════════════════════════════════════════════ */
export default function DiagnosticoPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [params] = useSearchParams();
  const preselected = useRef(params.get('carro_id'));

  const [carros, setCarros] = useState<Carro[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [historial, setHistorial] = useState<DiagnosticoCarro[]>([]);
  const [ordenes, setOrdenes] = useState<RegistroDetalle[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [resultado, setResultado] = useState<{ carroLabel: string; placa: string; ordenId: string } | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [carroSel, setCarroSel] = useState<Carro | null>(null);
  const [ordenId, setOrdenId] = useState('');
  const [kmIngreso, setKmIngreso] = useState('');
  const [origen, setOrigen] = useState<'CRITERIO_TECNICO' | 'ESCANER' | 'AMBOS'>('CRITERIO_TECNICO');
  const [obsGen, setObsGen] = useState('');
  const [escaner, setEscaner] = useState('');
  const [dtc, setDtc] = useState('');
  const [lectura, setLectura] = useState('');
  const [foto, setFoto] = useState('');
  const [verTodosHistorial, setVerTodosHistorial] = useState(false);

  const ordenesVehiculo = ordenes.filter(o => o.id_vehiculo === carroSel?.id_vehiculo && o.estado < 2);

  useEffect(() => {
    if (!carroSel) {
      setOrdenId('');
      return;
    }
    const abiertas = ordenes.filter(o => o.id_vehiculo === carroSel.id_vehiculo && o.estado < 2);
    setOrdenId(prev => {
      if (prev && abiertas.some(o => String(o.id_registro) === prev)) return prev;
      return abiertas.length === 1 ? String(abiertas[0].id_registro) : '';
    });
  }, [carroSel, ordenes]);

  const load = useCallback(async () => {
    const [m, u, h, orders] = await Promise.allSettled([
      carrosApi.list(),
      usuariosApi.list(),
      user ? diagnosticosApi.byMecanico(user.id_usuario) : Promise.reject(),
      registrosApi.list(),
    ]);
    if (m.status === 'fulfilled') {
      const lista = m.value.data as Carro[];
      setCarros(lista);
      if (preselected.current) {
        const found = lista.find(mo => mo.id_vehiculo === parseInt(preselected.current!, 10));
        if (found) {
          setCarroSel(found);
          setKmIngreso(found.kilometraje != null ? String(found.kilometraje) : '');
          setBusqueda(`${found.marca} ${found.modelo}`);
          preselected.current = null;
        }
      }
    }
    if (orders.status === 'fulfilled') setOrdenes(orders.value.data as RegistroDetalle[]);
    if (u.status === 'fulfilled') setUsuarios(u.value.data as Usuario[]);
    if (h.status === 'fulfilled') setHistorial(h.value.data as DiagnosticoCarro[]);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  usePolling(load, { intervalMs: 30_000 });

  const busquedaActiva = hasMinSearch(busqueda);
  const carrosFiltradas = busquedaActiva
    ? carros
        .filter(m => matchesSearch(busqueda, [m.placa, m.marca, m.modelo]))
        .slice(0, 8)
    : [];

  const agregarSugerencia = (texto: string) => {
    setObsGen(prev => {
      const clean = prev.trim();
      if (clean.includes(texto)) return prev;
      return clean ? `${clean}\n• ${texto}` : `• ${texto}`;
    });
  };

  const handleGuardar = async () => {
    if (!carroSel || !user) return;
    if (!ordenId) {
      toast.error(
        ordenesVehiculo.length === 0
          ? 'Crea primero una orden para este vehículo en Órdenes.'
          : 'Selecciona la orden de trabajo',
      );
      return;
    }
    const obsClean = obsGen.trim();
    const dtcClean = dtc.trim();
    const lecturaClean = lectura.trim();
    if (!obsClean && !lecturaClean) {
      toast.error('Describe lo que se encontró en el vehículo');
      return;
    }
    if (origen !== 'CRITERIO_TECNICO' && !dtcClean && !lecturaClean) {
      toast.error('Ingresa los códigos o el resultado del escáner');
      return;
    }
    const km = Number(kmIngreso);
    if (kmIngreso.trim() === '' || !Number.isInteger(km) || km < 0) {
      toast.error('Ingresa un kilometraje válido');
      return;
    }

    setSaving(true);
    try {
      const { data } = await diagnosticosApi.create({
        id_vehiculo: carroSel.id_vehiculo,
        id_mecanico: user.id_usuario,
        id_registro: Number(ordenId),
        origen_diagnostico: origen,
        escaner_utilizado: origen !== 'CRITERIO_TECNICO' ? escaner.trim() || null : null,
        codigos_dtc: origen !== 'CRITERIO_TECNICO' ? dtcClean || null : null,
        descripcion_escaner: origen !== 'CRITERIO_TECNICO' ? lecturaClean || null : null,
        kilometraje_ingreso: km,
        observaciones_generales: obsClean || lecturaClean,
        fotos_problemas: foto || null,
        detalles: [],
      });
      setHistorial(prev => [data as DiagnosticoCarro, ...prev]);
      load();
      toast.success('Diagnóstico guardado');
      setResultado({
        carroLabel: `${carroSel.marca} ${carroSel.modelo}`,
        placa: carroSel.placa,
        ordenId,
      });
      setCarroSel(null);
      setBusqueda('');
      setKmIngreso('');
      setObsGen('');
      setOrdenId('');
      setOrigen('CRITERIO_TECNICO');
      setEscaner('');
      setDtc('');
      setLectura('');
      setFoto('');
    } catch (err) {
      toast.error(getErrorMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5 pb-10">
      {/* Encabezado */}
      <div className="flex items-center gap-3 pt-1">
        <div className="w-10 h-10 rounded-xl bg-gm-red/10 text-gm-red flex items-center justify-center shrink-0">
          <ClipboardList size={20} />
        </div>
        <div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight leading-tight">Diagnóstico</h1>
          <p className="text-xs opacity-60">Hallazgos, escáner y mantenimiento predictivo</p>
        </div>
      </div>

      {/* Confirmación de guardado */}
      {resultado && (
        <div className="gm-card-d rounded-2xl p-4 border-emerald-500/35 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm">
            <CheckCircle size={18} className="text-emerald-500 shrink-0" />
            <span>
              Diagnóstico guardado para <strong>{resultado.carroLabel}</strong> ({resultado.placa}).{' '}
              <Link to={`/ordenes/${resultado.ordenId}`} className="font-bold text-gm-red underline">
                Ir a orden #{resultado.ordenId}
              </Link>
            </span>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setResultado(null)}>
            Nuevo
          </Button>
        </div>
      )}

      {/* Formulario */}
      <section className="gm-card-d rounded-2xl p-4 sm:p-5 space-y-4">
        <h2 className="text-base font-bold">Registrar diagnóstico</h2>

        {/* Búsqueda / selección de vehículo */}
        {!carroSel ? (
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider opacity-65">
              Vehículo (placa, marca o modelo)
            </label>
            <div>
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 opacity-40 pointer-events-none" />
                <input
                  value={busqueda}
                  onChange={e => setBusqueda(e.target.value)}
                  placeholder="Ej. ABC-1234, Toyota…"
                  className="gm-input-d w-full has-prefix !pl-9 min-h-[44px]"
                />
              </div>
              <SearchMinHint query={busqueda} />
            </div>
            {busquedaActiva && (
              <div className="rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden divide-y divide-slate-200/70 dark:divide-white/10 max-h-56 overflow-y-auto">
                {carrosFiltradas.length === 0 ? (
                  <p className="px-3.5 py-3 text-xs opacity-60">Sin coincidencias</p>
                ) : (
                  carrosFiltradas.map(m => {
                    const owner = usuarios.find(u => u.id_usuario === m.id_usuario);
                    return (
                      <button
                        key={m.id_vehiculo}
                        type="button"
                        onClick={() => {
                          setCarroSel(m);
                          setKmIngreso(m.kilometraje != null ? String(m.kilometraje) : '');
                          setBusqueda('');
                        }}
                        className="w-full min-h-[44px] text-left px-3.5 py-3 flex items-center gap-3 hover:bg-slate-50 dark:hover:bg-white/[0.04]"
                      >
                        <span className="plate-tag text-xs">{m.placa}</span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold truncate">
                            {m.marca} {m.modelo}
                          </p>
                          <p className="text-xs opacity-60 truncate">
                            {m.kilometraje.toLocaleString('es-EC')} km{owner ? ` · ${owner.nombre_completo}` : ''}
                          </p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-gm-red/25 bg-gm-red/[0.06] p-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="plate-tag text-xs">{carroSel.placa}</span>
                <strong className="text-sm truncate">
                  {carroSel.marca} {carroSel.modelo}
                </strong>
              </div>
              <p className="text-xs opacity-65 mt-0.5">{carroSel.tipo_vehiculo}</p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setCarroSel(null)}>
              Cambiar
            </Button>
          </div>
        )}

        {/* Predictivo simple del vehículo seleccionado */}
        {carroSel && (
          <MantenimientoPredictivoSimple
            idVehiculo={carroSel.id_vehiculo}
            onAgregarSugerencia={agregarSugerencia}
          />
        )}

        {/* Orden asociada */}
        {carroSel && (
          <div className="space-y-2">
            <label className="block text-sm font-medium">
              Orden de trabajo *
              <select
                className="gm-input-d block w-full mt-1 min-h-[44px]"
                value={ordenId}
                onChange={e => setOrdenId(e.target.value)}
              >
                <option value="">
                  {ordenesVehiculo.length === 0 ? 'Sin órdenes abiertas' : 'Seleccionar orden'}
                </option>
                {ordenesVehiculo.map(o => (
                  <option key={o.id_registro} value={o.id_registro}>
                    Orden #{o.id_registro} · {o.descripcion || o.tipo_servicio || 'Ingreso'}
                  </option>
                ))}
              </select>
            </label>
            {ordenesVehiculo.length === 0 ? (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                No tiene orden abierta.{' '}
                <Link to="/registros" className="font-bold underline">
                  Crear orden
                </Link>
              </p>
            ) : ordenId ? (
              <p className="text-xs opacity-70">
                Requiere recepción completa.{' '}
                <Link to={`/ordenes/${ordenId}`} className="font-bold text-gm-red underline">
                  Abrir orden #{ordenId}
                </Link>
              </p>
            ) : null}
          </div>
        )}

        {/* Tipo de revisión */}
        <div className="space-y-1.5">
          <span className="block text-xs font-bold uppercase tracking-wider opacity-65">Tipo de revisión</span>
          <div className="grid grid-cols-3 gap-2">
            {ORIGEN_OPTIONS.map(opt => {
              const active = origen === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setOrigen(opt.value)}
                  className={`min-h-[44px] px-2 py-2 rounded-xl text-xs font-bold border transition-all ${
                    active
                      ? 'bg-gm-red text-white border-gm-red'
                      : 'border-slate-300 dark:border-white/15 bg-white dark:bg-white/[0.03] opacity-80 hover:opacity-100'
                  }`}
                >
                  <span className="min-[380px]:hidden">{opt.shortLabel}</span>
                  <span className="hidden min-[380px]:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Kilometraje */}
        <label className="block text-sm font-medium">
          Kilometraje *
          <input
            type="number"
            min={0}
            value={kmIngreso}
            onChange={e => setKmIngreso(e.target.value)}
            placeholder="Ej. 45000"
            className="gm-input-d block w-full mt-1 min-h-[44px]"
          />
        </label>

        {/* Hallazgos */}
        <label className="block text-sm font-medium">
          ¿Qué se encontró?
          <textarea
            value={obsGen}
            onChange={e => setObsGen(e.target.value)}
            placeholder="Describe fallas detectadas, ruidos, fugas o trabajos recomendados…"
            rows={4}
            className="gm-input-d block w-full mt-1"
          />
        </label>

        {/* Bloque escáner solo si corresponde */}
        {origen !== 'CRITERIO_TECNICO' && (
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] p-3.5 space-y-3">
            <span className="block text-xs font-bold uppercase tracking-wider opacity-70">Datos del escáner</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-sm font-medium">
                Escáner (opcional)
                <input
                  value={escaner}
                  onChange={e => setEscaner(e.target.value)}
                  placeholder="Ej. Launch, Autel, OBD2"
                  className="gm-input-d block w-full mt-1 min-h-[44px]"
                />
              </label>
              <label className="block text-sm font-medium">
                Códigos de falla (DTC)
                <input
                  value={dtc}
                  onChange={e => setDtc(e.target.value)}
                  placeholder="Ej. P0300, P0171"
                  className="gm-input-d block w-full mt-1 min-h-[44px]"
                />
              </label>
            </div>
            <label className="block text-sm font-medium">
              Resultado del escáner
              <textarea
                value={lectura}
                onChange={e => setLectura(e.target.value)}
                placeholder="Qué arrojó el escáner y su interpretación…"
                rows={3}
                className="gm-input-d block w-full mt-1"
              />
            </label>
          </div>
        )}

        <Foto
          label="Foto o reporte PDF"
          value={foto}
          onChange={setFoto}
          endpoint="/diagnosticos/fotos-evidencia?sistema=GENERAL"
          disabled={saving}
          allowPdf
        />

        <div className="flex justify-end pt-1">
          <Button
            onClick={handleGuardar}
            loading={saving}
            disabled={!carroSel || saving}
            className="w-full sm:w-auto min-h-[44px]"
            icon={<Save size={15} />}
          >
            Guardar diagnóstico
          </Button>
        </div>
      </section>

      {/* Historial */}
      <section className="gm-card-d rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">Historial</h2>
          <span className="text-xs opacity-60">{historial.length}</span>
        </div>
        {loading ? (
          <p className="text-sm opacity-60 py-6 text-center">Cargando…</p>
        ) : historial.length === 0 ? (
          <p className="text-sm opacity-60 py-6 text-center">Sin diagnósticos registrados.</p>
        ) : (
          <div className="space-y-2.5">
            {(verTodosHistorial ? historial : historial.slice(0, 5)).map(d => (
              <DiagnosticoCard key={d.id_diagnostico} d={d} carros={carros} usuarios={usuarios} />
            ))}
            {historial.length > 5 && (
              <div className="pt-1 flex justify-center">
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full sm:w-auto min-h-[44px]"
                  onClick={() => setVerTodosHistorial(v => !v)}
                >
                  {verTodosHistorial ? 'Ver menos' : 'Ver todos'}
                </Button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
