import { useCallback, useEffect, useRef, useState } from 'react';
import { Clock, RefreshCw } from 'lucide-react';
import { personalApi, type MiAsistenciaAPI } from '../../lib/api';
import { estadoBotonAsistencia } from '../../lib/asistencia';
import { getErrorMsg, fmtDate } from '../../lib/utils';
import Button from '../ui/Button';
import { useToast } from '../ui/Toast';

export default function MiAsistenciaCard({ onSaved }: { onSaved: () => Promise<void> }) {
  const toast = useToast();
  const [snapshot, setSnapshot] = useState<{ data: MiAsistenciaAPI; recibida: number } | null>(null);
  const [ahora, setAhora] = useState(() => performance.now());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const sequence = useRef(0);

  const actualizar = useCallback(async () => {
    if (lock.current) return;
    const request = ++sequence.current;
    try {
      const { data } = await personalApi.miAsistencia();
      if (request !== sequence.current) return;
      const recibida = performance.now();
      setSnapshot({ data, recibida });
      setAhora(recibida);
      setError('');
    } catch (err) {
      if (request === sequence.current) setError(getErrorMsg(err) || 'No se pudo consultar tu horario.');
    }
  }, []);

  useEffect(() => {
    void actualizar();
    const alVolver = () => { if (document.visibilityState === 'visible') void actualizar(); };
    const consulta = window.setInterval(alVolver, 30_000);
    const reloj = window.setInterval(() => setAhora(performance.now()), 1000);
    window.addEventListener('focus', alVolver);
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      sequence.current += 1;
      window.clearInterval(consulta);
      window.clearInterval(reloj);
      window.removeEventListener('focus', alVolver);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [actualizar]);

  const estado = snapshot ? estadoBotonAsistencia(snapshot.data, ahora - snapshot.recibida) : null;
  const accion = snapshot?.data.accion;
  const marcar = async () => {
    if (lock.current || error || !estado?.permitido || !accion) return;
    lock.current = true;
    setBusy(true);
    const request = ++sequence.current;
    try {
      const { data } = await personalApi.marcarMiAsistencia(accion);
      if (request !== sequence.current) return;
      const recibida = performance.now();
      setSnapshot({ data, recibida });
      setAhora(recibida);
      setError('');
      toast.success(accion === 'ENTRADA' ? 'Entrada registrada' : 'Salida registrada');
      await onSaved();
    } catch (err) {
      if (request === sequence.current) setError(getErrorMsg(err) || 'No se pudo registrar la asistencia.');
    } finally {
      lock.current = false;
      if (request === sequence.current) {
        setBusy(false);
        // Un reintento consulta primero el resultado real; nunca cambia automáticamente de acción.
        void actualizar();
      }
    }
  };
  const horario = snapshot?.data.horario;
  const asistencia = snapshot?.data.asistencia;

  return (
    <section aria-label="Mi asistencia" className="gm-card-d rounded-2xl p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold flex items-center gap-2"><Clock size={18} aria-hidden="true" /> Mi asistencia</h2>
          {snapshot && <p className="text-xs opacity-70 mt-1">{fmtDate(snapshot.data.fecha)} · Hora de Ecuador</p>}
        </div>
        <Button variant="secondary" size="sm" disabled={busy} onClick={() => void actualizar()} icon={<RefreshCw size={14} aria-hidden="true" />}>Actualizar</Button>
      </div>
      {horario?.es_laborable && (
        <p className="text-sm">Horario de hoy: <strong>{horario.hora_entrada}–{horario.hora_salida}</strong> · Descanso: {horario.minutos_descanso} min</p>
      )}
      {estado && Number.isFinite(estado.ahora) && (
        <p className="text-xs opacity-70 tabular-nums">Hora del taller: {new Intl.DateTimeFormat('es-EC', {
          timeZone: 'America/Guayaquil', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
        }).format(estado.ahora)}</p>
      )}
      {asistencia && (
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <p>Entrada: <strong>{asistencia.hora_entrada ?? '—'}</strong></p>
          <p>Salida: <strong>{asistencia.hora_salida ?? 'Pendiente'}</strong></p>
          <p>Estado: <strong>{asistencia.estado === 'TARDANZA' ? 'Tardanza' : asistencia.estado === 'PRESENTE' ? 'Presente' : asistencia.estado.toLowerCase()}</strong></p>
        </div>
      )}
      <p id="mi-asistencia-ayuda" role={error ? 'alert' : 'status'} className={`text-sm ${error ? 'text-red-700 dark:text-red-300' : 'text-slate-600 dark:text-slate-300'}`}>
        {error || estado?.mensaje || 'Consultando tu horario…'}
      </p>
      <Button className="w-full sm:w-auto" loading={busy} disabled={!estado?.permitido || !!error}
        aria-describedby="mi-asistencia-ayuda" onClick={() => void marcar()}>
        {accion === 'SALIDA' ? 'Registrar salida' : 'Registrar asistencia'}
      </Button>
      {asistencia?.hora_entrada && !asistencia.hora_salida && (
        <p className="text-xs opacity-70">Las horas se calculan al registrar la salida y se descuenta el descanso asignado.</p>
      )}
    </section>
  );
}
