/* ─────────────────────────────────────────────
   OpenMotors — Helpers puros de formularios de orden
   Centraliza validación de horas estimadas y construcción del payload
   de recepción para evitar reasignaciones involuntarias y silencios de error.
   ───────────────────────────────────────────── */

import type { Flujo, Recepcion } from './tallerApi';
import type { Producto } from '../types';
import { hasMinSearch } from './search.ts';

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

/**
 * Calcula el total de un presupuesto en borrador alineado con el backend:
 * max(0, subtotalItems - descuento). El costo de diagnóstico no se suma al
 * presupuesto aprobado (solo aplica si el cliente rechaza con cobro de diagnóstico).
 */
export function calcularTotalPresupuestoBorrador(subtotalItems: number, descuento: number): number {
  const sub = Number.isFinite(subtotalItems) ? subtotalItems : 0;
  const desc = Number.isFinite(descuento) ? Math.max(0, descuento) : 0;
  return Math.max(0, Math.round((sub - desc) * 100) / 100);
}

/** Valida un campo opcional de horas estimadas sin convertir 0 ni negativos en null silenciosamente. */
export function parseHorasEstimadas(raw: string | undefined | null): HorasValidationResult {
  const texto = (raw ?? '').trim().replace(',', '.');
  if (texto === '') return { ok: true, value: null };
  const num = Number(texto);
  if (!Number.isFinite(num) || num <= 0) {
    return { ok: false, value: null, error: 'Ingresa un tiempo válido mayor a 0 (ej. 0.30, 0.5, 1, 2)' };
  }
  return { ok: true, value: Math.round(num * 100) / 100 };
}

/** Valida un campo obligatorio de horas trabajadas: exige un número positivo mayor a 0 (ej. 0.30, 1, 2). */
export function parseHorasRequeridas(raw: string | undefined | null): HorasValidationResult {
  const texto = (raw ?? '').trim().replace(',', '.');
  if (texto === '') {
    return { ok: false, value: null, error: 'Ingresa las horas trabajadas (mayor a 0, ej. 0.30, 1, 2)' };
  }
  const num = Number(texto);
  if (!Number.isFinite(num) || num <= 0) {
    return { ok: false, value: null, error: 'Las horas trabajadas deben ser mayores a 0 (ej. 0.30, 0.5, 1, 2)' };
  }
  return { ok: true, value: Math.round(num * 100) / 100 };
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

  if (!hasMinSearch(q)) {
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

export interface BloqueoCalidadOrden {
  codigo: 'PRESUPUESTO' | 'BITACORA' | 'TAREAS_ABIERTAS' | 'DANOS_PENDIENTES';
  mensaje: string;
  targetTab: OrderTabKey;
  actionLabel: string;
}

export interface ResumenCierreOrden {
  diagnostico: {
    registrado: boolean;
    origen: string;
    observaciones: string;
    escaner: string;
    codigosDtc: string;
    detalles: { parte: string; estado: string; observacion?: string }[];
  };
  avances: {
    total: number;
    horasTotales: number;
    items: { id: number; fecha: string; descripcion: string; horas: number; mecanico?: string | null }[];
  };
  repuestos: {
    seUtilizaron: boolean;
    totalUnidades: number;
    items: {
      key: string;
      nombre: string;
      cantidad: number;
      unidad: string;
      origen: 'BODEGA' | 'EXTERNO';
      subtotal: number;
    }[];
  };
  tareas: {
    total: number;
    pendientes: number;
    enProceso: number;
    abiertas: number;
    completadas: number;
    canceladas: number;
    avisoTipo: 'SIN_TAREAS' | 'BLOQUEO_ABIERTAS' | 'COMPLETADAS' | 'CON_CANCELADAS';
    avisoTexto: string;
    items: {
      id: number;
      titulo: string;
      estado: 'PENDIENTE' | 'EN_PROCESO' | 'COMPLETADO' | 'CANCELADO';
      tipo: string;
    }[];
  };
  danos: {
    total: number;
    pendientes: number;
    aprobados: number;
    rechazados: number;
    items: { id: number; descripcion: string; estado: string; costo: number }[];
  };
  recomendaciones: {
    total: number;
    urgentes: number;
    preventivas: number;
    informativas: number;
    items: { id: number; prioridad: 'URGENTE' | 'PREVENTIVA' | 'INFORMATIVA'; descripcion: string }[];
  };
  bloqueosCalidad: BloqueoCalidadOrden[];
  puedeGuardarCalidad: boolean;
}

const ORIGEN_DIAG_LABELS: Record<string, string> = {
  CRITERIO_TECNICO: 'Criterio técnico',
  ESCANER: 'Escáner OBD2',
  AMBOS: 'Criterio técnico y escáner',
};

/**
 * Construye el resumen estructurado de cierre de la orden y determina
 * los bloqueos activos antes de permitir guardar el control de calidad.
 */
export function construirResumenCierreOrden(flow: Flujo): ResumenCierreOrden {
  const diag = flow.diagnosticos?.[0] ?? null;
  const diagnostico = {
    registrado: Boolean(diag),
    origen: diag ? (ORIGEN_DIAG_LABELS[diag.origen_diagnostico] ?? diag.origen_diagnostico ?? 'Registrado') : '',
    observaciones: diag?.observaciones_generales?.trim() || '',
    escaner: diag?.escaner_utilizado?.trim() || '',
    codigosDtc: diag?.codigos_dtc?.trim() || '',
    detalles: Array.isArray(diag?.detalles) ? diag.detalles : [],
  };

  const bitacoras = flow.bitacoras ?? [];
  const horasTotales = Math.round(bitacoras.reduce((s, b) => s + Number(b.horas_trabajadas || 0), 0) * 100) / 100;
  const avances = {
    total: bitacoras.length,
    horasTotales,
    items: bitacoras.map(b => ({
      id: b.id_bitacora,
      fecha: b.fecha,
      descripcion: b.descripcion_trabajo,
      horas: Number(b.horas_trabajadas || 0),
      mecanico: b.nombre_mecanico ?? null,
    })),
  };

  const activeBudget = flow.presupuestos?.[0] ?? null;
  const approvedBudget = Boolean(
    activeBudget && ['APROBADO_TOTAL', 'APROBADO_PARCIAL'].includes(activeBudget.estado),
  );
  const rejectedBudget = activeBudget?.estado === 'RECHAZADO';

  const repuestosItems: ResumenCierreOrden['repuestos']['items'] = [];
  const consumidosPorProd = new Map<number, number>();
  for (const rc of flow.repuestos_consumidos ?? []) {
    const cant = Number(rc.cantidad_consumida || 0);
    if (cant <= 0) continue;
    consumidosPorProd.set(rc.id_producto, cant);
    repuestosItems.push({
      key: `bodega-${rc.id_producto}`,
      nombre: rc.nombre,
      cantidad: cant,
      unidad: rc.unidad_medida || 'u.',
      origen: 'BODEGA',
      subtotal: Number(rc.subtotal_estimado || 0),
    });
  }

  if (approvedBudget && activeBudget) {
    for (const it of activeBudget.items ?? []) {
      const esRepuesto = String(it.tipo_item || '').toUpperCase() !== 'MANO_OBRA';
      if (!esRepuesto || it.estado_aprobacion !== 'APROBADO') continue;
      const cant = Number(it.cantidad || 0);
      if (cant <= 0) continue;
      if (!it.id_producto) {
        repuestosItems.push({
          key: `externo-${it.id_item}`,
          nombre: it.descripcion,
          cantidad: cant,
          unidad: 'u.',
          origen: 'EXTERNO',
          subtotal: Number(it.subtotal || 0),
        });
      } else if (!consumidosPorProd.has(it.id_producto)) {
        // Repuesto aprobado de bodega aún pendiente de consumo (ej. orden antigua antes del consumo automático)
        repuestosItems.push({
          key: `bodega-pend-${it.id_item}`,
          nombre: it.descripcion,
          cantidad: cant,
          unidad: 'u.',
          origen: 'BODEGA',
          subtotal: Number(it.subtotal || 0),
        });
      }
    }
  }

  const totalUnidades = Math.round(repuestosItems.reduce((s, r) => s + r.cantidad, 0) * 100) / 100;
  const repuestos = {
    seUtilizaron: repuestosItems.length > 0,
    totalUnidades,
    items: repuestosItems,
  };

  const trabajos = flow.trabajos ?? [];
  const pendientesList = trabajos.filter(t => t.estado === 'PENDIENTE');
  const enProcesoList = trabajos.filter(t => t.estado === 'EN_PROCESO');
  const completadasList = trabajos.filter(t => t.estado === 'COMPLETADO');
  const canceladasList = trabajos.filter(t => t.estado === 'CANCELADO');
  const abiertasList = [...pendientesList, ...enProcesoList];

  let avisoTipo: ResumenCierreOrden['tareas']['avisoTipo'] = 'SIN_TAREAS';
  let avisoTexto = 'No se registraron tareas en la lista de esta orden.';
  if (abiertasList.length > 0) {
    avisoTipo = 'BLOQUEO_ABIERTAS';
    const partes: string[] = [];
    if (pendientesList.length > 0) {
      partes.push(`${pendientesList.length} pendiente${pendientesList.length === 1 ? '' : 's'}`);
    }
    if (enProcesoList.length > 0) {
      partes.push(`${enProcesoList.length} en proceso`);
    }
    avisoTexto = `Atención: hay ${partes.join(' y ')}. Complétalas o cancélalas antes de guardar el control de calidad.`;
  } else if (trabajos.length > 0 && canceladasList.length > 0) {
    avisoTipo = 'CON_CANCELADAS';
    avisoTexto =
      completadasList.length > 0
        ? `Lista cerrada: ${completadasList.length} completada${completadasList.length === 1 ? '' : 's'} y ${canceladasList.length} cancelada${canceladasList.length === 1 ? '' : 's'}.`
        : `Aviso: ${canceladasList.length} tarea${canceladasList.length === 1 ? '' : 's'} fue${canceladasList.length === 1 ? '' : 'ron'} cancelada${canceladasList.length === 1 ? '' : 's'}.`;
  } else if (trabajos.length > 0) {
    avisoTipo = 'COMPLETADAS';
    avisoTexto = `Todas las tareas están completadas (${completadasList.length}/${trabajos.length}).`;
  }

  const tareas = {
    total: trabajos.length,
    pendientes: pendientesList.length,
    enProceso: enProcesoList.length,
    abiertas: abiertasList.length,
    completadas: completadasList.length,
    canceladas: canceladasList.length,
    avisoTipo,
    avisoTexto,
    items: trabajos.map(t => ({
      id: t.id_trabajo,
      titulo: t.titulo,
      estado: t.estado,
      tipo: t.tipo,
    })),
  };

  const danosRaw = flow.danos ?? [];
  const danosPendientes = danosRaw.filter(d => d.estado === 'PENDIENTE');
  const danosAprobados = danosRaw.filter(d => d.estado === 'APROBADO');
  const danosRechazados = danosRaw.filter(d => d.estado === 'RECHAZADO');
  const danos = {
    total: danosRaw.length,
    pendientes: danosPendientes.length,
    aprobados: danosAprobados.length,
    rechazados: danosRechazados.length,
    items: danosRaw.map(d => ({
      id: d.id_dano,
      descripcion: d.descripcion,
      estado: d.estado,
      costo: Number(d.costo_estimado || 0),
    })),
  };

  const recsRaw = flow.recomendaciones ?? [];
  const recomendaciones = {
    total: recsRaw.length,
    urgentes: recsRaw.filter(r => r.prioridad === 'URGENTE').length,
    preventivas: recsRaw.filter(r => r.prioridad === 'PREVENTIVA').length,
    informativas: recsRaw.filter(r => r.prioridad === 'INFORMATIVA').length,
    items: recsRaw.map(r => ({
      id: r.id_recomendacion,
      prioridad: r.prioridad,
      descripcion: r.descripcion,
    })),
  };

  const bloqueosCalidad: BloqueoCalidadOrden[] = [];
  if (!approvedBudget && !rejectedBudget) {
    bloqueosCalidad.push({
      codigo: 'PRESUPUESTO',
      mensaje: 'Falta aprobar el presupuesto en la pestaña Presupuesto.',
      targetTab: 'presupuesto',
      actionLabel: 'Ir a Presupuesto',
    });
  }
  if (!rejectedBudget && avances.total === 0) {
    bloqueosCalidad.push({
      codigo: 'BITACORA',
      mensaje: 'Falta registrar al menos un avance del trabajo en la pestaña Trabajo.',
      targetTab: 'trabajo',
      actionLabel: 'Ir a Trabajo',
    });
  }
  if (abiertasList.length > 0) {
    const titulos = abiertasList
      .slice(0, 3)
      .map(t => `"${t.titulo}"`)
      .join(', ');
    const extra = abiertasList.length > 3 ? ` y ${abiertasList.length - 3} más` : '';
    bloqueosCalidad.push({
      codigo: 'TAREAS_ABIERTAS',
      mensaje: `Hay ${abiertasList.length} tarea${abiertasList.length === 1 ? '' : 's'} pendiente${abiertasList.length === 1 ? '' : 's'} o en proceso (${titulos}${extra}). Complétala${abiertasList.length === 1 ? '' : 's'} o cancélala${abiertasList.length === 1 ? '' : 's'} antes de guardar calidad.`,
      targetTab: 'trabajo',
      actionLabel: 'Revisar tareas en Trabajo',
    });
  }
  if (danosPendientes.length > 0) {
    bloqueosCalidad.push({
      codigo: 'DANOS_PENDIENTES',
      mensaje: `Hay ${danosPendientes.length} daño${danosPendientes.length === 1 ? '' : 's'} adicional${danosPendientes.length === 1 ? '' : 'es'} pendiente${danosPendientes.length === 1 ? '' : 's'} de respuesta del cliente.`,
      targetTab: 'trabajo',
      actionLabel: 'Revisar daños en Trabajo',
    });
  }

  return {
    diagnostico,
    avances,
    repuestos,
    tareas,
    danos,
    recomendaciones,
    bloqueosCalidad,
    puedeGuardarCalidad: bloqueosCalidad.length === 0,
  };
}

export interface LineaDesgloseCobro {
  key: string;
  categoria: 'MANO_OBRA' | 'REPUESTO' | 'DANO' | 'OTRO';
  descripcion: string;
  cantidad?: number;
  precioUnitario?: number;
  subtotal: number;
}

export interface DesgloseCobroOrden {
  lineas: LineaDesgloseCobro[];
  subtotalManoObra: number;
  subtotalRepuestos: number;
  subtotalDanos: number;
  descuento: number;
  totalCalculado: number;
}

/**
 * Construye un desglose compacto de los conceptos que conforman el total a cobrar
 * (mano de obra aprobada, repuestos aprobados, daños adicionales aprobados y descuentos).
 */
export function construirDesgloseCobroOrden(flow: Flujo): DesgloseCobroOrden {
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const lineas: LineaDesgloseCobro[] = [];
  let subtotalManoObra = 0;
  let subtotalRepuestos = 0;
  let subtotalDanos = 0;
  let descuento = 0;

  const budget = flow.presupuestos?.[0] ?? null;
  const approvedBudget = Boolean(
    budget && ['APROBADO_TOTAL', 'APROBADO_PARCIAL'].includes(budget.estado),
  );

  if (approvedBudget && budget) {
    for (const it of budget.items ?? []) {
      if (it.estado_aprobacion !== 'APROBADO') continue;
      const subt = round2(Number(it.subtotal ?? Number(it.cantidad || 0) * Number(it.precio_unitario || 0)));
      const esManoObra = String(it.tipo_item || '').toUpperCase() === 'MANO_OBRA';
      if (esManoObra) {
        subtotalManoObra = round2(subtotalManoObra + subt);
      } else {
        subtotalRepuestos = round2(subtotalRepuestos + subt);
      }
      lineas.push({
        key: `item-${it.id_item}`,
        categoria: esManoObra ? 'MANO_OBRA' : 'REPUESTO',
        descripcion: it.descripcion,
        cantidad: Number(it.cantidad || 0),
        precioUnitario: Number(it.precio_unitario || 0),
        subtotal: subt,
      });
    }
    descuento = round2(Math.max(0, Number(budget.descuento || 0)));
  } else if (budget?.estado === 'RECHAZADO' && Number(budget.total_aprobado || 0) > 0) {
    const diagFee = round2(Number(budget.total_aprobado || 0));
    subtotalManoObra = diagFee;
    lineas.push({
      key: `diag-${budget.id_presupuesto}`,
      categoria: 'OTRO',
      descripcion: 'Diagnóstico técnico',
      cantidad: 1,
      precioUnitario: diagFee,
      subtotal: diagFee,
    });
  } else if (Array.isArray(flow.registro?.detalles) && flow.registro.detalles.length > 0) {
    for (const det of flow.registro.detalles) {
      const subt = round2(Number(det.subtotal ?? 0));
      const esRep = Boolean(det.id_producto || det.idProducto);
      if (esRep) {
        subtotalRepuestos = round2(subtotalRepuestos + subt);
      } else {
        subtotalManoObra = round2(subtotalManoObra + subt);
      }
      lineas.push({
        key: `det-${det.idDetalleFactura ?? det.descripcion}-${lineas.length}`,
        categoria: esRep ? 'REPUESTO' : 'MANO_OBRA',
        descripcion: det.descripcion,
        cantidad: Number(det.cantidad || 1),
        precioUnitario: Number(det.precioUnitario ?? subt),
        subtotal: subt,
      });
    }
  }

  for (const d of flow.danos ?? []) {
    if (d.estado !== 'APROBADO') continue;
    const costo = round2(Number(d.costo_estimado || 0));
    if (costo <= 0) continue;
    subtotalDanos = round2(subtotalDanos + costo);
    lineas.push({
      key: `dano-${d.id_dano}`,
      categoria: 'DANO',
      descripcion: `Daño adicional: ${d.descripcion}`,
      subtotal: costo,
    });
  }

  const totalCalculado = round2(Math.max(0, subtotalManoObra + subtotalRepuestos + subtotalDanos - descuento));

  return {
    lineas,
    subtotalManoObra,
    subtotalRepuestos,
    subtotalDanos,
    descuento,
    totalCalculado,
  };
}
