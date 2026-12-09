/* ─────────────────────────────────────────────
   OpenMotors — Helpers puros de formularios de orden
   Centraliza validación de horas estimadas y construcción del payload
   de recepción para evitar reasignaciones involuntarias y silencios de error.
   ───────────────────────────────────────────── */

import type { Recepcion } from './tallerApi';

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
