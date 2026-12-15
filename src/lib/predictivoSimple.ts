function esTipoAceite(tipo: string | null | undefined): boolean {
  const norm = String(tipo ?? '').trim().toUpperCase().replace(/\s+/g, '_');
  return norm === 'CAMBIO_ACEITE' || norm === 'ACEITE' || norm === 'ACEITE_MOTOR' || norm === 'CAMBIO_DE_ACEITE';
}

export interface EstadoAlertApi {
  tipo: string;
  descripcion?: string;
  registrado?: boolean;
  intervaloKm?: number;
  kmActual?: number;
  ultimoCambioKm?: number | null;
  fechaUltimoCambio?: string | null;
  aceiteUtilizado?: string | null;
  observaciones?: string | null;
  proximoCambioKm?: number;
  kmRecorridos?: number;
  kmRestante?: number;
  kmExcedido?: number;
  porcentajeDesgaste?: number;
  estado?: string;
}

export interface ItemPredictivoSimple {
  tipo: string;
  titulo: string;
  registrado: boolean;
  estado: 'VENCIDO' | 'PROXIMO' | 'OK' | 'SIN_REGISTRO';
  porcentaje: number;
  kmRestante: number;
  kmExcedido: number;
  intervaloKm: number;
  ultimoCambioKm: number | null;
  proximoCambioKm: number;
  aceiteUtilizado: string | null;
  resumen: string;
  textoDiagnostico: string;
}

const ORDEN_PRIORIDAD: Record<ItemPredictivoSimple['estado'], number> = {
  VENCIDO: 0,
  PROXIMO: 1,
  OK: 2,
  SIN_REGISTRO: 3,
};

/**
 * Transforma la respuesta del servidor en el estado simple de cambio de aceite de motor.
 * Filtra únicamente el control de aceite de motor (CAMBIO_ACEITE / ACEITE).
 */
export function construirPredictivoSimple(raw: EstadoAlertApi[]): ItemPredictivoSimple[] {
  if (!Array.isArray(raw)) return [];

  const soloAceite = raw.filter((it) => esTipoAceite(it.tipo));
  const fuente = soloAceite.length > 0 ? [soloAceite[0]] : [];

  const items: ItemPredictivoSimple[] = fuente.map((it) => {
    const tipo = 'CAMBIO_ACEITE';
    const titulo = 'Cambio de aceite de motor';
    const rawEst = String(it.estado || '').toUpperCase();
    const registrado = it.registrado !== undefined ? Boolean(it.registrado) : rawEst !== 'SIN_REGISTRO';
    const porcentaje = Math.max(0, Math.min(100, Math.round(Number(it.porcentajeDesgaste ?? 0))));
    const kmRestante = Math.max(0, Math.round(Number(it.kmRestante ?? 0)));
    const kmExcedido = Math.max(0, Math.round(Number(it.kmExcedido ?? 0)));
    const intervaloKm = Math.max(0, Math.round(Number(it.intervaloKm ?? 5000)));
    const ultimoCambioKm = it.ultimoCambioKm != null ? Math.round(Number(it.ultimoCambioKm)) : null;
    const proximoCambioKm = Math.round(Number(it.proximoCambioKm ?? 0));
    const aceiteUtilizado = it.aceiteUtilizado ? String(it.aceiteUtilizado).trim() : null;

    let estado: ItemPredictivoSimple['estado'];
    if (!registrado || rawEst === 'SIN_REGISTRO') {
      estado = 'SIN_REGISTRO';
    } else if (rawEst === 'VENCIDO' || kmExcedido > 0 || (kmRestante === 0 && porcentaje >= 100)) {
      estado = 'VENCIDO';
    } else if (rawEst === 'PROXIMO' || porcentaje >= 70 || (kmRestante > 0 && kmRestante <= 500)) {
      estado = 'PROXIMO';
    } else {
      estado = 'OK';
    }

    const kmRestFmt = kmRestante.toLocaleString('es-EC');
    const kmExcFmt = kmExcedido.toLocaleString('es-EC');
    const proxFmt = proximoCambioKm.toLocaleString('es-EC');

    const resumen =
      estado === 'SIN_REGISTRO'
        ? 'Sin cambio de aceite registrado aún'
        : estado === 'VENCIDO'
          ? kmExcedido > 0
            ? `Vencido por ${kmExcFmt} km`
            : 'Toca cambio ahora'
          : estado === 'PROXIMO'
            ? `Próximo · faltan ${kmRestFmt} km`
            : `Al día · faltan ${kmRestFmt} km`;

    const aceiteDetalle = aceiteUtilizado ? ` (${aceiteUtilizado})` : '';
    const textoDiagnostico =
      estado === 'VENCIDO'
        ? `Cambio de aceite de motor pendiente${aceiteDetalle} — tocaba a los ${proxFmt} km.`
        : estado === 'PROXIMO'
          ? `Cambio de aceite de motor próximo${aceiteDetalle} — faltan ${kmRestFmt} km (toca a los ${proxFmt} km).`
          : estado === 'SIN_REGISTRO'
            ? 'Verificar estado de aceite de motor (sin registro previo de cambio).'
            : `Aceite de motor al día${aceiteDetalle} — próximo cambio a los ${proxFmt} km.`;

    return {
      tipo,
      titulo,
      registrado,
      estado,
      porcentaje: estado === 'SIN_REGISTRO' ? 0 : porcentaje,
      kmRestante,
      kmExcedido,
      intervaloKm,
      ultimoCambioKm,
      proximoCambioKm,
      aceiteUtilizado,
      resumen,
      textoDiagnostico,
    };
  });

  return items.sort((a, b) => ORDEN_PRIORIDAD[a.estado] - ORDEN_PRIORIDAD[b.estado]);
}

/**
 * Recalcula en vivo el desgaste, estado, km restante/excedido y textos de diagnóstico
 * cuando el usuario modifica el kilometraje de ingreso antes o después de guardar.
 */
export function recalcularPredictivoConKm(
  item: ItemPredictivoSimple,
  kmActual: number | null | undefined,
): ItemPredictivoSimple {
  if (!item.registrado || item.estado === 'SIN_REGISTRO') {
    return item;
  }
  if (kmActual == null || !Number.isFinite(kmActual) || kmActual < 0) {
    return item;
  }

  const km = Math.round(kmActual);
  const intervalo = Math.max(1, Math.round(item.intervaloKm || 5000));
  const ultimoKm =
    item.ultimoCambioKm != null
      ? Math.round(item.ultimoCambioKm)
      : Math.max(0, Math.round(item.proximoCambioKm || 0) - intervalo);
  const proximoKm = item.proximoCambioKm > 0 ? Math.round(item.proximoCambioKm) : ultimoKm + intervalo;

  const recorridos = Math.max(0, km - ultimoKm);
  const porcentaje = Math.max(0, Math.min(100, Math.round((recorridos / intervalo) * 100)));
  const kmRestante = Math.max(0, proximoKm - km);
  const kmExcedido = Math.max(0, km - proximoKm);

  let estado: ItemPredictivoSimple['estado'];
  if (kmExcedido > 0 || (kmRestante === 0 && porcentaje >= 100)) {
    estado = 'VENCIDO';
  } else if (porcentaje >= 70 || (kmRestante > 0 && kmRestante <= 500)) {
    estado = 'PROXIMO';
  } else {
    estado = 'OK';
  }

  const kmRestFmt = kmRestante.toLocaleString('es-EC');
  const kmExcFmt = kmExcedido.toLocaleString('es-EC');
  const proxFmt = proximoKm.toLocaleString('es-EC');

  const resumen =
    estado === 'VENCIDO'
      ? kmExcedido > 0
        ? `Vencido por ${kmExcFmt} km`
        : 'Toca cambio ahora'
      : estado === 'PROXIMO'
        ? `Próximo · faltan ${kmRestFmt} km`
        : `Al día · faltan ${kmRestFmt} km`;

  const aceiteDetalle = item.aceiteUtilizado ? ` (${item.aceiteUtilizado})` : '';
  const textoDiagnostico =
    estado === 'VENCIDO'
      ? `Cambio de aceite de motor pendiente${aceiteDetalle} — tocaba a los ${proxFmt} km.`
      : estado === 'PROXIMO'
        ? `Cambio de aceite de motor próximo${aceiteDetalle} — faltan ${kmRestFmt} km (toca a los ${proxFmt} km).`
        : `Aceite de motor al día${aceiteDetalle} — próximo cambio a los ${proxFmt} km.`;

  return {
    ...item,
    estado,
    porcentaje,
    kmRestante,
    kmExcedido,
    ultimoCambioKm: ultimoKm,
    proximoCambioKm: proximoKm,
    resumen,
    textoDiagnostico,
  };
}
