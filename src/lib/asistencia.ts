import type { MiAsistenciaAPI } from './api';

export function fechaEnTaller(fecha: Date): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(fecha);
}

/** La ventana usa el reloj del servidor y tiempo monotónico transcurrido desde la respuesta. */
export function estadoBotonAsistencia(estado: MiAsistenciaAPI, transcurridoMs: number) {
  const ahora = Date.parse(estado.ahora) + Math.max(0, transcurridoMs);
  const inicio = Date.parse(estado.habilitada_desde ?? '');
  const fin = Date.parse(estado.habilitada_hasta ?? '');
  const vigente = Number.isFinite(ahora) && transcurridoMs < 90_000;
  const permitido = vigente && estado.accion !== null && ahora >= inicio && ahora < fin;
  let mensaje = estado.mensaje;
  if (!vigente) mensaje = 'Actualiza la información para comprobar tu horario antes de marcar.';
  else if (estado.accion && ahora >= fin) mensaje = 'Estás fuera de tu horario de trabajo. Solicita al administrador cualquier corrección.';
  else if (permitido) mensaje = `Puedes registrar tu ${estado.accion === 'ENTRADA' ? 'entrada' : 'salida'} dentro del horario asignado.`;
  return { permitido, mensaje, ahora };
}
