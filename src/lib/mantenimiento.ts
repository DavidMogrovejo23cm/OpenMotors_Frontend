/* ─────────────────────────────────────────────
   OpenMotors — Control de Cambio de Aceite de Motor
   Fuente de verdad compartida para cálculos locales de apoyo,
   sugerencias de intervalo/aceite y detección en órdenes.
   El estado real por vehículo siempre viene del backend
   (/api/alertas/vehiculo/{id} y /api/alertas/aceite).
   ───────────────────────────────────────────── */

export interface RangoCC {
  ccMin: number;
  ccMax: number | null;
  label: string;
  color: string;
  ejemplos: string;
}

export interface ParametroRef {
  tipo: string;
  label: string;
  intervaloKm: number;
  descripcion: string;
}

export const TIPO_ACEITE = 'CAMBIO_ACEITE';
export const INTERVALO_ACEITE_DEFAULT_KM = 5000;
export const INTERVALOS_ACEITE_SUGERIDOS = [3000, 5000, 7500, 10000];
export const ACEITES_SUGERIDOS = [
  '5W-30 Full Sintético',
  '5W-40 Full Sintético',
  '10W-30 Semisintético',
  '10W-40 Semisintético',
  '15W-40 Mineral',
  '20W-50 Mineral',
];

export const RANGOS_CC: RangoCC[] = [
  { ccMin: 50, ccMax: 125, label: 'Motor compacto', color: '#10B981', ejemplos: 'Vehículos compactos y urbanos' },
  { ccMin: 126, ccMax: 200, label: 'Motor ligero', color: '#3B82F6', ejemplos: 'Motores ligeros' },
  { ccMin: 201, ccMax: 400, label: 'Motor mediano', color: '#F59E0B', ejemplos: 'Motores medianos' },
  { ccMin: 401, ccMax: 650, label: 'Motor intermedio', color: '#FF8C00', ejemplos: 'Motores intermedios' },
  { ccMin: 651, ccMax: null, label: 'Automóvil / SUV / Camioneta', color: '#E11428', ejemplos: 'Autos, SUV y camionetas' },
];

export const TIPO_LABEL: Record<string, string> = {
  CAMBIO_ACEITE: 'Aceite de motor',
  ACEITE: 'Aceite de motor',
};

export const INTERVALOS: { rango: RangoCC; params: ParametroRef[] }[] = RANGOS_CC.map((rango) => ({
  rango,
  params: [
    {
      tipo: TIPO_ACEITE,
      label: 'Aceite de motor',
      intervaloKm: INTERVALO_ACEITE_DEFAULT_KM,
      descripcion: 'Cambio de aceite de motor (configurable por el mecánico según el tipo de aceite)',
    },
  ],
}));

export function rangoDeCC(cc: number): RangoCC {
  return RANGOS_CC.find((r) => cc >= r.ccMin && (r.ccMax === null || cc <= r.ccMax)) ?? RANGOS_CC[RANGOS_CC.length - 1];
}

export function parametrosDeCC(cc: number): ParametroRef[] {
  const rango = rangoDeCC(cc);
  return INTERVALOS.find((i) => i.rango === rango)?.params ?? [];
}

export function esTipoAceite(tipo: string | null | undefined): boolean {
  const norm = String(tipo ?? '').trim().toUpperCase().replace(/\s+/g, '_');
  return norm === 'CAMBIO_ACEITE' || norm === 'ACEITE' || norm === 'ACEITE_MOTOR' || norm === 'CAMBIO_DE_ACEITE';
}

/* Detecta si el texto de una orden o factura corresponde a un cambio de aceite de motor. */
export function tiposMantenimientoEnTexto(texto: string): string[] {
  const normalizado = texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (/\baceite\b/.test(normalizado)) {
    return [TIPO_ACEITE];
  }
  return [];
}

/* Extrae el nombre del aceite a partir de los nombres de ítems/repuestos de una orden. */
export function extraerNombreAceiteDeItems(nombres: string[]): string | undefined {
  for (const raw of nombres) {
    const limpio = raw.trim();
    if (!limpio) continue;
    const norm = limpio
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    if (/\baceite\b/.test(norm) && !/\bfiltro\b/.test(norm) && !/\bmano\s+de\s+obra\b/.test(norm)) {
      return limpio.slice(0, 150);
    }
  }
  return undefined;
}

export function etiquetaCC(cc: number): string {
  const r = rangoDeCC(cc);
  return `${cc} cc — ${r.label}`;
}

export interface EstadoCalculado {
  tipo: string;
  label: string;
  registrado: boolean;
  intervaloKm: number;
  kmActual: number;
  ultimoCambioKm: number | null;
  proximoCambioKm: number;
  kmDesdeUltimo: number;
  kmRestante: number;
  kmExcedido: number;
  porcentajeDesgaste: number;
  aceiteUtilizado?: string | null;
  fechaUltimoCambio?: string | null;
  observaciones?: string | null;
  estado: 'OK' | 'PROXIMO' | 'VENCIDO' | 'SIN_REGISTRO';
}

export interface RegistroAceiteLocal {
  kmServicio: number;
  intervaloKm?: number | null;
  aceiteUtilizado?: string | null;
  fecha?: string | null;
  observaciones?: string | null;
}

export function calcularEstadoAceite(
  kmActual: number,
  registro?: RegistroAceiteLocal | null,
  intervaloDefault = INTERVALO_ACEITE_DEFAULT_KM,
): EstadoCalculado {
  const km = Math.max(0, Math.round(Number(kmActual) || 0));
  const defInt = intervaloDefault > 0 ? Math.round(intervaloDefault) : INTERVALO_ACEITE_DEFAULT_KM;

  if (!registro || registro.kmServicio == null) {
    return {
      tipo: TIPO_ACEITE,
      label: 'Aceite de motor',
      registrado: false,
      intervaloKm: defInt,
      kmActual: km,
      ultimoCambioKm: null,
      proximoCambioKm: km + defInt,
      kmDesdeUltimo: 0,
      kmRestante: defInt,
      kmExcedido: 0,
      porcentajeDesgaste: 0,
      aceiteUtilizado: null,
      fechaUltimoCambio: null,
      observaciones: null,
      estado: 'SIN_REGISTRO',
    };
  }

  const intervalo =
    registro.intervaloKm && registro.intervaloKm > 0 ? Math.round(registro.intervaloKm) : defInt;
  const ultimoCambio = Math.max(0, Math.round(registro.kmServicio));
  const proximoCambio = ultimoCambio + intervalo;
  const kmDesdeUltimo = Math.max(0, km - ultimoCambio);
  const kmRestante = Math.max(0, proximoCambio - km);
  const kmExcedido = Math.max(0, km - proximoCambio);
  const porcentaje = Math.min(100, Math.round((kmDesdeUltimo / intervalo) * 100));

  const estado: EstadoCalculado['estado'] =
    km >= proximoCambio
      ? 'VENCIDO'
      : porcentaje >= 70 || kmRestante <= 500
        ? 'PROXIMO'
        : 'OK';

  return {
    tipo: TIPO_ACEITE,
    label: 'Aceite de motor',
    registrado: true,
    intervaloKm: intervalo,
    kmActual: km,
    ultimoCambioKm: ultimoCambio,
    proximoCambioKm: proximoCambio,
    kmDesdeUltimo,
    kmRestante,
    kmExcedido,
    porcentajeDesgaste: estado === 'VENCIDO' ? 100 : porcentaje,
    aceiteUtilizado: registro.aceiteUtilizado ?? null,
    fechaUltimoCambio: registro.fecha ?? null,
    observaciones: registro.observaciones ?? null,
    estado,
  };
}

/* Mantiene compatibilidad de firma devolviendo únicamente Aceite de motor. */
export function calcularEstadoLocal(
  _cc: number,
  kmActual: number,
  servicios: Record<string, number | RegistroAceiteLocal> = {},
): EstadoCalculado[] {
  const entry = servicios.CAMBIO_ACEITE ?? servicios.ACEITE;
  if (entry == null) {
    return [calcularEstadoAceite(kmActual, null)];
  }
  const reg: RegistroAceiteLocal =
    typeof entry === 'number' ? { kmServicio: entry } : entry;
  return [calcularEstadoAceite(kmActual, reg)];
}

export const ESTADO_COLOR: Record<
  EstadoCalculado['estado'],
  { label: string; color: string; bg: string; border: string }
> = {
  OK: { label: 'Al día', color: '#10B981', bg: 'rgba(16,185,129,0.10)', border: 'rgba(16,185,129,0.25)' },
  PROXIMO: { label: 'Próximo', color: '#F59E0B', bg: 'rgba(245,158,11,0.10)', border: 'rgba(245,158,11,0.28)' },
  VENCIDO: { label: 'Vencido', color: '#EF4444', bg: 'rgba(239,68,68,0.10)', border: 'rgba(239,68,68,0.28)' },
  SIN_REGISTRO: { label: 'Sin registro', color: '#64748B', bg: 'rgba(100,116,139,0.10)', border: 'rgba(100,116,139,0.25)' },
};
