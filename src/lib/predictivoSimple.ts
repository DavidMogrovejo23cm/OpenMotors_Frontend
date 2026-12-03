export interface EstadoAlertApi {
  tipo: string;
  descripcion?: string;
  intervaloKm?: number;
  kmActual?: number;
  proximoCambioKm?: number;
  kmRestante?: number;
  porcentajeDesgaste?: number;
  estado?: string;
}

export interface ItemPredictivoSimple {
  tipo: string;
  titulo: string;
  estado: 'VENCIDO' | 'PROXIMO' | 'OK';
  porcentaje: number;
  kmRestante: number;
  intervaloKm: number;
  resumen: string;
  textoDiagnostico: string;
}

const ETIQUETAS_SIMPLES: Record<string, string> = {
  ACEITE: 'Cambio de aceite',
  FILTRO_AIRE: 'Filtro de aire',
  FRENOS: 'Revisión de frenos',
  BUJIA: 'Bujías',
  CADENA: 'Banda / transmisión',
  LLANTA_TRASERA: 'Llantas',
  REVISION_GENERAL: 'Revisión general',
};

const ORDEN_PRIORIDAD: Record<ItemPredictivoSimple['estado'], number> = {
  VENCIDO: 0,
  PROXIMO: 1,
  OK: 2,
};

const ORDEN_TIPO: Record<string, number> = {
  ACEITE: 0,
  FILTRO_AIRE: 1,
  FRENOS: 2,
  BUJIA: 3,
  LLANTA_TRASERA: 4,
  CADENA: 5,
  REVISION_GENERAL: 6,
};

/**
 * Transforma la respuesta predictiva del servidor en sugerencias simples
 * (cambio de aceite, filtros, frenos, etc.), ordenadas por urgencia.
 */
export function construirPredictivoSimple(raw: EstadoAlertApi[]): ItemPredictivoSimple[] {
  if (!Array.isArray(raw)) return [];

  const items: ItemPredictivoSimple[] = raw.map((it) => {
    const tipo = String(it.tipo || '').trim().toUpperCase();
    const titulo = ETIQUETAS_SIMPLES[tipo] ?? (it.descripcion || tipo || 'Mantenimiento');
    const porcentaje = Math.max(0, Math.min(100, Math.round(Number(it.porcentajeDesgaste ?? 0))));
    const kmRestante = Math.max(0, Math.round(Number(it.kmRestante ?? 0)));
    const intervaloKm = Math.max(0, Math.round(Number(it.intervaloKm ?? 0)));

    const rawEst = String(it.estado || '').toUpperCase();
    const estado: ItemPredictivoSimple['estado'] =
      rawEst === 'VENCIDO' || porcentaje >= 90 || kmRestante <= 0
        ? 'VENCIDO'
        : rawEst === 'PROXIMO' || porcentaje >= 70 || (kmRestante > 0 && kmRestante <= 500)
          ? 'PROXIMO'
          : 'OK';

    const kmFmt = kmRestante.toLocaleString('es-EC');
    const resumen =
      estado === 'VENCIDO'
        ? 'Toca cambio ahora'
        : estado === 'PROXIMO'
          ? `Próximo · faltan ${kmFmt} km`
          : `Al día · faltan ${kmFmt} km`;

    const textoDiagnostico =
      estado === 'VENCIDO'
        ? `${titulo} pendiente (kilometraje cumplido).`
        : estado === 'PROXIMO'
          ? `${titulo} próximo (faltan ${kmFmt} km).`
          : `${titulo} al día.`;

    return {
      tipo,
      titulo,
      estado,
      porcentaje,
      kmRestante,
      intervaloKm,
      resumen,
      textoDiagnostico,
    };
  });

  return items.sort((a, b) => {
    const diffEst = ORDEN_PRIORIDAD[a.estado] - ORDEN_PRIORIDAD[b.estado];
    if (diffEst !== 0) return diffEst;
    if (b.porcentaje !== a.porcentaje) return b.porcentaje - a.porcentaje;
    return (ORDEN_TIPO[a.tipo] ?? 99) - (ORDEN_TIPO[b.tipo] ?? 99);
  });
}
