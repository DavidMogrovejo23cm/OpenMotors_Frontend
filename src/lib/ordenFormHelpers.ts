/* ─────────────────────────────────────────────
   OpenMotors — Helpers puros de formularios de orden
   Centraliza validación de horas estimadas y construcción del payload
   de recepción para evitar reasignaciones involuntarias y silencios de error.
   ───────────────────────────────────────────── */

import type { Recepcion } from './tallerApi';
import type { Producto } from '../types';

function normalizeRepuestoText(val: unknown): string {
  return String(val ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesRepuestoQuery(query: string, fields: ReadonlyArray<unknown>): boolean {
  const q = normalizeRepuestoText(query);
  if (!q) return true;
  const tokens = q.split(' ').filter(Boolean);
  const haystack = fields.map(normalizeRepuestoText).filter(Boolean).join(' ');
  const haystackCompact = haystack.replace(/[-\s]/g, '');
  return tokens.every(tok => {
    const tokCompact = tok.replace(/[-\s]/g, '');
    return haystack.includes(tok) || (tokCompact.length > 0 && haystackCompact.includes(tokCompact));
  });
}

export interface HorasValidationResult {
  ok: boolean;
  value: number | null;
  error?: string;
}

/** Valida un campo opcional de horas estimadas sin convertir 0 ni negativos en null silenciosamente. */
export function parseHorasEstimadas(raw: string | undefined | null): HorasValidationResult {
  const texto = (raw ?? '').trim();
  if (texto === '') return { ok: true, value: null };
  const num = Number(texto);
  if (!Number.isFinite(num) || num <= 0) {
    return { ok: false, value: null, error: 'Las horas estimadas deben ser mayores a 0' };
  }
  return { ok: true, value: num };
}

export interface BuildRecepcionPayloadArgs {
  isUpdate: boolean;
  isAdmin: boolean;
  orderId: number;
  idVehiculo: number;
  ordenIdEncargado?: number | null;
  formValues: Record<string, string>;
  sinDanosPrevios: boolean;
  draft: Partial<Recepcion>;
}

/**
 * Construye el payload limpio para crear o actualizar una recepción.
 * - En actualización (PUT), nunca envía `id_encargado`, `id_vehiculo` ni `crear_orden_automatica`
 *   para impedir reasignaciones involuntarias del responsable original.
 * - En creación (POST), solo incluye `id_encargado` si el actor es ADMIN y la orden tiene encargado;
 *   para mecánicos, el servidor asigna automáticamente al actor autenticado.
 */
export function buildRecepcionPayload(args: BuildRecepcionPayloadArgs): Record<string, unknown> {
  const base: Record<string, unknown> = {
    kilometraje: Number(args.formValues.kilometraje),
    nivel_combustible: args.formValues.nivel_combustible || '1/2',
    danos_previos: args.formValues.danos_previos ?? '',
    sin_danos_previos: args.sinDanosPrevios,
    observaciones: args.formValues.observaciones ?? '',
    foto_frente: args.draft.foto_frente ?? undefined,
    foto_posterior: args.draft.foto_posterior ?? undefined,
    foto_lateral_izq: args.draft.foto_lateral_izq ?? undefined,
    foto_lateral_der: args.draft.foto_lateral_der ?? undefined,
    firma_cliente: args.draft.firma_cliente ?? undefined,
  };

  if (args.isUpdate) {
    return base;
  }

  return {
    ...base,
    id_registro: args.orderId,
    id_vehiculo: args.idVehiculo,
    crear_orden_automatica: false,
    ...(args.isAdmin && args.ordenIdEncargado ? { id_encargado: args.ordenIdEncargado } : {}),
  };
}

/**
 * Extrae URLs de evidencias/firmas sin corromper Data URLs (`data:image/...;base64,...`)
 * que contienen una coma interna entre la cabecera y el payload base64.
 */
export function parseEvidenciasList(data?: string | string[] | null): string[] {
  let list: string[] = [];
  if (Array.isArray(data)) {
    list = data.map(s => String(s).trim());
  } else if (typeof data === 'string' && data.trim()) {
    const trimmed = data.trim();
    if (trimmed.startsWith('data:image')) {
      list = [trimmed];
    } else {
      try {
        const parsed = JSON.parse(trimmed);
        list = Array.isArray(parsed) ? parsed.map(s => String(s).trim()) : [];
      } catch {
        list = trimmed.split(/,(?=\s*(?:https?:|\/static\/|\/api\/archivos\/|data:image))/).map(s => s.trim());
      }
    }
  }
  return list.filter(x => /^(https?:|\/static\/|\/api\/archivos\/|data:image\/[a-z0-9.+-]+;base64,.+)/i.test(x));
}

export type OrderTabKey = 'ingreso' | 'trabajo' | 'presupuesto' | 'cierre';

export interface OrderPhaseProgress {
  ingreso: boolean;
  trabajo: boolean;
  presupuesto: boolean;
  cierre: boolean;
}

/**
 * Determina si al completarse la fase actual de la orden debe avanzarse automáticamente
 * a la siguiente pestaña del flujo (Ingreso → Trabajo → Presupuesto → Cierre).
 * Solo avanza cuando la fase actual pasa de pendiente a completada para no interrumpir
 * ediciones o registros adicionales en fases ya concluidas.
 */
export function resolveNextOrderTab(
  currentTab: OrderTabKey,
  prev: OrderPhaseProgress | null,
  next: OrderPhaseProgress,
): OrderTabKey | null {
  if (!prev || prev[currentTab] || !next[currentTab]) {
    return null;
  }

  if (currentTab === 'ingreso') {
    if (!next.trabajo) return 'trabajo';
    if (!next.presupuesto) return 'presupuesto';
    return 'cierre';
  }
  if (currentTab === 'trabajo') {
    return !next.presupuesto ? 'presupuesto' : 'cierre';
  }
  if (currentTab === 'presupuesto') {
    return !next.trabajo ? 'trabajo' : 'cierre';
  }
  return null;
}

/**
 * Normaliza entradas numéricas de texto para evitar ceros sobrantes a la izquierda
 * (ej. "0100" -> "100", "05" -> "5") permitiendo borrar el campo a "" y escribir decimales ("0.50").
 */
export function sanitizeNumericInput(raw: string, allowDecimal = true): string {
  const cleaned = allowDecimal
    ? raw.replace(',', '.').replace(/[^0-9.]/g, '')
    : raw.replace(/[^0-9]/g, '');

  if (cleaned === '') return '';

  if (allowDecimal) {
    const firstDot = cleaned.indexOf('.');
    const normalized =
      firstDot === -1
        ? cleaned
        : `${cleaned.slice(0, firstDot)}.${cleaned.slice(firstDot + 1).replace(/\./g, '')}`;

    if (normalized.startsWith('.')) {
      return `0${normalized}`;
    }
    const [intPart, decPart] = normalized.split('.');
    const cleanInt = intPart.replace(/^0+(?=\d)/, '');
    return decPart !== undefined ? `${cleanInt || '0'}.${decPart}` : cleanInt;
  }

  return cleaned.replace(/^0+(?=\d)/, '');
}

export interface FiltrarRepuestosOptions {
  modo: 'agregar' | 'salida' | 'devolucion';
  consumidosIds?: ReadonlySet<number>;
  aprobadosPendientesIds?: ReadonlySet<number>;
  sugerenciasLimite?: number;
  resultadosLimite?: number;
}

/**
 * Obtiene sugerencias iniciales (3 por defecto) o coincidencias por código de barras,
 * código personal, código de distribuidor, marca o nombre del repuesto.
 */
export function filtrarRepuestosOrden(
  productos: readonly Producto[],
  query: string,
  options: FiltrarRepuestosOptions,
): Producto[] {
  const {
    modo,
    consumidosIds,
    aprobadosPendientesIds,
    sugerenciasLimite = 3,
    resultadosLimite = 8,
  } = options;

  const activos = productos.filter(p => p.activo !== false);
  const stockDisp = (p: Producto) =>
    p.stock_disponible ?? Math.max(0, Number(p.stock ?? 0) - Number(p.stock_reservado ?? 0));

  const q = query.trim();
  const base =
    modo === 'devolucion' && consumidosIds
      ? activos.filter(p => consumidosIds.has(p.id_producto))
      : modo === 'salida' && aprobadosPendientesIds && aprobadosPendientesIds.size > 0
        ? activos.filter(p => aprobadosPendientesIds.has(p.id_producto))
        : activos;

  if (!q) {
    return [...base]
      .sort((a, b) => {
        const aPend = aprobadosPendientesIds?.has(a.id_producto) ? 1 : 0;
        const bPend = aprobadosPendientesIds?.has(b.id_producto) ? 1 : 0;
        if (aPend !== bPend) return bPend - aPend;

        const aStock = stockDisp(a);
        const bStock = stockDisp(b);
        const aHas = aStock > 0 ? 1 : 0;
        const bHas = bStock > 0 ? 1 : 0;
        if (aHas !== bHas) return bHas - aHas;
        if (aStock !== bStock) return bStock - aStock;
        return a.nombre.localeCompare(b.nombre, 'es');
      })
      .slice(0, sugerenciasLimite);
  }

  const qLower = q.toLowerCase();
  const exactScore = (p: Producto) => {
    const cb = (p.codigo_barras ?? '').trim().toLowerCase();
    const cp = (p.codigo_personal ?? '').trim().toLowerCase();
    if (cb && cb === qLower) return 3;
    if (cp && cp === qLower) return 2;
    if ((cb && cb.startsWith(qLower)) || (cp && cp.startsWith(qLower))) return 1;
    return 0;
  };

  return base
    .filter(p =>
      matchesRepuestoQuery(q, [
        p.codigo_barras,
        p.codigo_personal,
        p.codigo_distribuidor,
        p.nombre,
        p.marca,
      ]),
    )
    .sort((a, b) => {
      const scoreDiff = exactScore(b) - exactScore(a);
      if (scoreDiff !== 0) return scoreDiff;
      const stockDiff = stockDisp(b) - stockDisp(a);
      if (stockDiff !== 0) return stockDiff;
      return a.nombre.localeCompare(b.nombre, 'es');
    })
    .slice(0, resultadosLimite);
}
