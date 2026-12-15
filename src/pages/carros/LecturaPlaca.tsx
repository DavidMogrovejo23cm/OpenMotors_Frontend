import { useEffect, useRef, useState } from 'react';
import { carrosApi } from '../../lib/api';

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

  return <fieldset className="space-y-2">
    <legend>Leer matrícula desde una foto</legend>
    <label>Seleccionar imagen <input type="file" accept="image/*" onChange={e => {
      void leer(e.target.files?.[0]); e.target.value = '';
    }} /></label>
    <label>Tomar foto <input type="file" accept="image/*" capture="environment" onChange={e => {
      void leer(e.target.files?.[0]); e.target.value = '';
    }} /></label>
    <p role="status">{mensaje}</p>
    {propuesta !== null && <div>
      {alternativas.map(valor => <button key={valor} type="button" onClick={() => setPropuesta(valor)}>Usar alternativa {valor}</button>)}
      <label>Lectura propuesta <input value={propuesta} maxLength={10} onChange={e => setPropuesta(e.target.value.toUpperCase())} /></label>
      <button type="button" disabled={!propuesta.trim()} onClick={() => {
        aplicar(propuesta); setPropuesta(null); setMensaje('Placa confirmada en el formulario. Guarda para registrar el cambio.');
      }}>Confirmar placa</button>
    </div>}
  </fieldset>;
}
