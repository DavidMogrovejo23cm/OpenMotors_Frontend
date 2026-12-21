import { useEffect, useRef, useState } from 'react';
import { Camera, ImageIcon } from 'lucide-react';
import { carrosApi } from '../../lib/api';
import Button from '../../components/ui/Button';

export function LecturaPlaca({ aplicar }: { aplicar: (placa: string) => void }) {
  const [propuesta, setPropuesta] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState('');
  const [alternativas, setAlternativas] = useState<string[]>([]);
  const solicitud = useRef<AbortController | null>(null);
  useEffect(() => () => solicitud.current?.abort(), []);

  async function leer(archivo?: File) {
    if (!archivo) return;
    solicitud.current?.abort();
    const control = new AbortController();
    solicitud.current = control;
    setPropuesta(null);
    setAlternativas([]);
    setMensaje('Leyendo matrícula…');
    try {
      const { data } = await carrosApi.proponerPlaca(archivo, control.signal);
      if (control.signal.aborted) return;
      setPropuesta(data.placa);
      setAlternativas(data.alternativas ?? []);
      const confianza = data.confianza == null ? 'Puntuación del motor no disponible.' : `Puntuación del motor: ${Math.round(data.confianza * 100)}/100.`;
      setMensaje([...(data.avisos ?? []), confianza, 'Compara la lectura con la matrícula antes de confirmarla.'].join(' '));
    } catch {
      if (!control.signal.aborted) setMensaje('No se pudo leer la matrícula. Repite la foto o escribe la placa en el formulario.');
    }
  }

  return (
    <fieldset className="om-surface-alt p-3.5 sm:p-4 rounded-xl space-y-3">
      <legend className="text-xs font-bold text-slate-700 dark:text-slate-200 px-1">
        Leer matrícula desde una foto
      </legend>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1C2330] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#242D3D] cursor-pointer transition-colors">
          <ImageIcon size={15} aria-hidden="true" />
          <span>Seleccionar imagen</span>
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={e => {
              void leer(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>

        <label className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1C2330] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#242D3D] cursor-pointer transition-colors">
          <Camera size={15} aria-hidden="true" />
          <span>Tomar foto</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={e => {
              void leer(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      <p
        role="status"
        className={mensaje ? 'text-xs text-slate-600 dark:text-slate-300 leading-relaxed' : 'sr-only'}
      >
        {mensaje}
      </p>

      {propuesta !== null && (
        <div className="space-y-3 pt-1">
          {alternativas.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {alternativas.map(valor => (
                <button
                  key={valor}
                  type="button"
                  onClick={() => setPropuesta(valor)}
                  className="inline-flex items-center min-h-[44px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#161B24] text-xs font-mono font-bold text-slate-800 dark:text-slate-100 hover:border-[#C81E2B] transition-colors"
                >
                  Usar alternativa {valor}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
            <label className="flex-1 min-w-0 block space-y-1">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Lectura propuesta
              </span>
              <input
                className="gm-input-d font-mono uppercase min-h-[44px]"
                value={propuesta}
                maxLength={10}
                onChange={e => setPropuesta(e.target.value.toUpperCase())}
              />
            </label>
            <Button
              variant="primary"
              size="md"
              className="w-full sm:w-auto"
              disabled={!propuesta.trim()}
              onClick={() => {
                aplicar(propuesta);
                setPropuesta(null);
                setMensaje('Placa confirmada en el formulario. Guarda para registrar el cambio.');
              }}
            >
              Confirmar placa
            </Button>
          </div>
        </div>
      )}
    </fieldset>
  );
}
