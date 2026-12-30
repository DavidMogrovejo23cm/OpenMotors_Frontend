import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, Edit2, Check, X, RefreshCw } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { consumeNavBack } from '../../lib/navigation';
import { useIntervalosStore, type ParametroMantenimiento } from '../../lib/intervalosStore';
import { useTheme } from '../../lib/theme';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { RANGOS_CC, esTipoAceite } from '../../lib/mantenimiento';

const FALLBACK_COLORS = ['#10B981', '#3B82F6', '#F59E0B', '#E11428', '#8B5CF6'];

export default function IntervalosMantenimientoPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [theme] = useTheme();
  const isDark = theme === 'dark';
  const { isAdmin } = useAuth();
  const toast = useToast();

  const { parametros, loading, fetchParametros, updateIntervalo } = useIntervalosStore();
  const initialFetchTriggered = useRef(false);

  useEffect(() => {
    if (!initialFetchTriggered.current && parametros.length === 0 && !loading) {
      initialFetchTriggered.current = true;
      void fetchParametros();
    }
  }, [parametros.length, loading, fetchParametros]);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editValue, setEditValue] = useState<string>('');
  const [saving, setSaving] = useState(false);

  // Agrupar dinámicamente los parámetros de aceite devueltos por el backend por rango (ccMin-ccMax)
  const aceiteParams = parametros
    .filter(p => esTipoAceite(p.tipoMantenimiento))
    .sort((a, b) => a.ccMin - b.ccMin || (a.ccMax ?? Number.MAX_SAFE_INTEGER) - (b.ccMax ?? Number.MAX_SAFE_INTEGER));

  const groupedMap = new Map<
    string,
    {
      key: string;
      ccMin: number;
      ccMax: number | null;
      label: string;
      color: string;
      params: ParametroMantenimiento[];
    }
  >();

  aceiteParams.forEach((p, idx) => {
    const key = `${p.ccMin}-${p.ccMax ?? 'plus'}`;
    const existing = groupedMap.get(key);
    if (existing) {
      existing.params.push(p);
      return;
    }
    const matched = RANGOS_CC.find(r => r.ccMin === p.ccMin && (r.ccMax ?? null) === (p.ccMax ?? null));
    groupedMap.set(key, {
      key,
      ccMin: p.ccMin,
      ccMax: p.ccMax ?? null,
      label: matched?.label ?? (p.ccMax ? `Cilindraje ${p.ccMin}–${p.ccMax} cc` : `Cilindraje ${p.ccMin}+ cc`),
      color: matched?.color ?? FALLBACK_COLORS[idx % FALLBACK_COLORS.length],
      params: [p],
    });
  });

  const grouped = Array.from(groupedMap.values());

  const startEdit = (p: ParametroMantenimiento) => {
    setEditingId(p.idParametro);
    setEditValue(p.intervaloKm.toString());
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditValue('');
  };

  const saveEdit = async (id: number) => {
    const val = parseInt(editValue, 10);
    if (isNaN(val) || val <= 0) {
      toast.error('Valor de kilómetros inválido');
      return;
    }
    setSaving(true);
    try {
      await updateIntervalo(id, val);
      toast.success('Intervalo actualizado con éxito');
      setEditingId(null);
    } catch {
      toast.error('Error al actualizar el intervalo');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className={`p-8 text-center ${isDark ? 'text-white/60' : 'text-slate-600'}`}>
        Cargando parámetros...
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-10 max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-4 pt-2">
        <button
          type="button"
          aria-label="Volver"
          onClick={() => navigate(consumeNavBack(location.pathname, location.search, false))}
          className={`w-10 h-10 rounded-full flex items-center justify-center border transition-colors ${
            isDark
              ? 'bg-white/5 border-white/10 text-white hover:bg-white/10'
              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <ChevronLeft size={20} />
        </button>
        <div>
          <h1 className="text-xl font-black dark:text-white text-slate-900">
            Intervalo por defecto de aceite de motor
          </h1>
          <p className={`text-xs ${isDark ? 'text-white/60' : 'text-slate-600'}`}>
            Valor sugerido cuando el mecánico no especifica un intervalo personalizado en el cambio de aceite
          </p>
        </div>
      </div>

      {!isAdmin && (
        <div
          className={`rounded-xl px-4 py-3 text-xs border ${
            isDark
              ? 'bg-white/[0.03] border-white/10 text-slate-300'
              : 'bg-slate-50 border-slate-200 text-slate-600'
          }`}
        >
          Vista de consulta: solo el administrador puede modificar los intervalos por defecto del taller.
        </div>
      )}

      {grouped.length === 0 ? (
        <div
          className={`rounded-2xl border p-8 text-center space-y-3 ${
            isDark ? 'bg-[#17171E] border-white/10' : 'bg-white border-slate-200'
          }`}
        >
          <p className={`text-sm font-semibold ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
            No se encontraron parámetros de aceite configurados.
          </p>
          <button
            type="button"
            onClick={() => void fetchParametros()}
            className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              isDark
                ? 'border-white/15 bg-white/5 text-white hover:bg-white/10'
                : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <RefreshCw size={14} /> Reintentar
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {grouped.map(({ key, ccMin, ccMax, label, color, params }) => (
            <div
              key={key}
              className="rounded-2xl overflow-hidden border"
              style={{
                background: isDark ? '#17171E' : '#FFFFFF',
                borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#E4E7EC',
              }}
            >
              {/* Encabezado del rango */}
              <div
                className="px-4 py-3 border-b flex items-center gap-3"
                style={{
                  borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#E4E7EC',
                  background: `${color}15`,
                }}
              >
                <span className="w-3 h-3 rounded-full shrink-0" style={{ background: color }} />
                <h2 className="text-sm font-bold dark:text-white text-slate-900">{label}</h2>
                <span className={`text-[11px] ml-auto font-mono ${isDark ? 'text-white/65' : 'text-slate-600'}`}>
                  {ccMax ? `${ccMin}-${ccMax} cc` : `${ccMin} cc +`}
                </span>
              </div>

              {/* Lista de parámetros */}
              <div>
                {params.map((p, idx) => {
                  const isEditing = editingId === p.idParametro;
                  const isLast = idx === params.length - 1;
                  return (
                    <div
                      key={p.idParametro}
                      className="flex items-center justify-between px-4 py-3 border-b gap-3"
                      style={{
                        borderColor: isLast ? 'transparent' : (isDark ? 'rgba(255,255,255,0.08)' : '#E4E7EC'),
                      }}
                    >
                      <div className="flex-1 min-w-0 pr-2">
                        <p className="text-[13px] font-bold dark:text-white text-slate-900 mb-0.5">
                          {p.tipoMantenimiento.replace(/_/g, ' ')}
                        </p>
                        <p className={`text-[11px] leading-snug truncate ${isDark ? 'text-white/55' : 'text-slate-600'}`}>
                          {p.descripcion}
                        </p>
                      </div>

                      <div className="shrink-0 flex items-center gap-3">
                        {isEditing && isAdmin ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={1}
                              aria-label="Intervalo en kilómetros"
                              className="gm-input-d w-24 px-2 py-1 text-center font-mono text-sm min-h-[38px]"
                              value={editValue}
                              onChange={e => setEditValue(e.target.value)}
                              disabled={saving}
                              autoFocus
                            />
                            <span className={`text-xs ${isDark ? 'text-white/55' : 'text-slate-600'}`}>km</span>
                            <button
                              type="button"
                              aria-label="Cancelar edición"
                              onClick={cancelEdit}
                              disabled={saving}
                              className={`inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-lg transition-colors ${
                                isDark
                                  ? 'text-white/60 hover:text-white hover:bg-white/10'
                                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                              }`}
                            >
                              <X size={15} />
                            </button>
                            <button
                              type="button"
                              aria-label="Guardar intervalo"
                              onClick={() => void saveEdit(p.idParametro)}
                              disabled={saving}
                              className={`inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-lg transition-colors ${
                                isDark
                                  ? 'text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/15'
                                  : 'text-emerald-700 hover:text-emerald-900 hover:bg-emerald-50'
                              }`}
                            >
                              <Check size={16} />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-sm font-black dark:text-white/90 text-slate-900/90 tabular-nums">
                              {p.intervaloKm.toLocaleString('es-EC')}{' '}
                              <span className={`text-[11px] font-normal ${isDark ? 'text-white/50' : 'text-slate-500'}`}>
                                km
                              </span>
                            </span>
                            {isAdmin && (
                              <button
                                type="button"
                                title="Editar intervalo"
                                aria-label="Editar intervalo"
                                onClick={() => startEdit(p)}
                                className={`inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-lg transition-colors ${
                                  isDark
                                    ? 'text-white/60 hover:text-white hover:bg-white/10'
                                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                                }`}
                              >
                                <Edit2 size={14} />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
