import { api, BASE_URL } from './api';
import type { RegistroDetalle, Producto } from '../types';
export interface Recepcion {
  id_recepcion: number; completa: boolean; faltantes: string[]; kilometraje: number; nivel_combustible: string;
  danos_previos?: string; observaciones?: string; firma_cliente?: string;
  foto_frente?: string; foto_posterior?: string; foto_lateral_izq?: string; foto_lateral_der?: string;
}
export interface ItemPresupuesto { id_item: number; descripcion: string; tipo_item: string; cantidad: number; precio_unitario: number; subtotal: number; estado_aprobacion: string; id_producto?: number }
export interface Presupuesto {
  id_presupuesto: number;
  numero_presupuesto: string;
  estado: string;
  subtotal_mano_obra?: number;
  subtotal_repuestos?: number;
  descuento?: number;
  costo_diagnostico?: number;
  total_presupuestado: number;
  total_aprobado: number;
  observaciones?: string;
  items: ItemPresupuesto[];
}
export interface Diagnostico { id_diagnostico: number; fecha: string; origen_diagnostico: string; observaciones_generales?: string; escaner_utilizado?: string; codigos_dtc?: string; descripcion_escaner?: string; fotos_problemas?: string[] | string; lista_fotos_problemas?: string[]; detalles?: { parte: string; estado: string; observacion?: string; foto_evidencia?: string }[] }
export interface Reserva { id_reserva: number; id_producto: number; cantidad: number; estado: string; producto_nombre?: string; nombre_producto?: string }
export interface RepuestoConsumido { id_producto: number; nombre: string; codigo_personal?: string | null; unidad_medida?: string; cantidad_consumida: number; pvp_unitario: number; subtotal_estimado: number; ultima_fecha?: string | null }
export interface TrabajoSolicitado { id_trabajo: number; id_registro: number; titulo: string; descripcion?: string | null; tipo: 'SOLICITADO' | 'ADICIONAL' | 'DIAGNOSTICO'; orden_lista: number; estado: 'PENDIENTE' | 'EN_PROCESO' | 'COMPLETADO' | 'CANCELADO'; es_adicional: boolean; horas_estimadas?: number | null; motivo_ajuste_estimacion?: string | null }
export interface OrdenMecanico { id_asignacion: number; id_registro: number; id_mecanico: number; nombre_mecanico?: string | null; rol_orden: 'PRINCIPAL' | 'APOYO'; activo: boolean; fecha_asignacion?: string | null }
export interface RecomendacionOrden { id_recomendacion: number; id_registro: number; id_vehiculo: number; id_mecanico?: number | null; nombre_mecanico?: string | null; prioridad: 'INFORMATIVA' | 'PREVENTIVA' | 'URGENTE'; descripcion: string; fecha?: string | null }
export interface EnlaceSeguimiento { id_enlace: number; token: string; url_publica: string; api_url: string; id_registro: number; fecha_creacion?: string | null; fecha_expiracion?: string | null; revocado: boolean; vigente: boolean }
export interface Bitacora { id_bitacora: number; fecha: string; descripcion_trabajo: string; horas_trabajadas: number; fotos_evidencia?: string; lista_fotos?: string[]; id_mecanico?: number | null; nombre_mecanico?: string | null }
export interface Dano { id_dano: number; id_producto?: number | null; descripcion: string; costo_estimado: number; estado: string; fotos_evidencia?: string }
export interface Control { id_control: number; paso_inspeccion: boolean; fecha: string; observaciones?: string; motivo_devolucion?: string }
export interface Flujo {
  cambio_aceite_solicitado?: boolean;
  cambio_aceite_registrado?: boolean;
  registro: RegistroDetalle & { flujo_integrado?: boolean };
  recepcion: Recepcion | null;
  diagnosticos: Diagnostico[];
  presupuestos: Presupuesto[];
  reservas: Reserva[];
  repuestos_consumidos?: RepuestoConsumido[];
  trabajos?: TrabajoSolicitado[];
  mecanicos?: OrdenMecanico[];
  recomendaciones?: RecomendacionOrden[];
  enlaces?: EnlaceSeguimiento[];
  bitacoras: Bitacora[];
  danos: Dano[];
  controles: Control[];
  entrega: { persona_recibe: string; fecha_entrega: string; firma_cliente_entrega?: string } | null;
}
export const tallerApi = {
  utilizarRepuesto: (id: number, data: { id_producto: number; cantidad: number; id_operacion: string }) => api.post(`/registros/${id}/repuestos/utilizar`, data),
  flujo: (id: number) => api.get<Flujo>(`/registros/${id}/flujo`),
  recepcion: (data: unknown) => api.post('/recepciones', data),
  actualizarRecepcion: (id: number, data: unknown) => api.put(`/recepciones/${id}`, data),
  diagnostico: (data: unknown) => api.post('/diagnosticos', data),
  presupuesto: (data: unknown) => api.post('/presupuestos', data),
  actualizarPresupuesto: (id: number, data: unknown) => api.put(`/presupuestos/${id}`, data),
  enviar: (id: number) => api.post(`/presupuestos/${id}/enviar`),
  decidir: (id: number, data: unknown) => api.post(`/presupuestos/${id}/decision`, data),
  asignar: (id: number, mecanico: number) => api.post(`/reservas/asignar-mecanico/${id}`, { id_mecanico: mecanico }),
  reservar: (id: number) => api.post(`/reservas/presupuesto/${id}`),
  reservarItem: (data: { id_registro: number; id_producto: number; cantidad: number; id_operacion?: string }) =>
    api.post('/reservas', data),
  reservasOrden: (idRegistro: number) => api.get<Reserva[]>(`/reservas/registro/${idRegistro}`),
  retirar: (id: number, idOperacion?: string) =>
    api.post(`/reservas/${id}/retirar`, undefined, {
      params: idOperacion ? { id_operacion: idOperacion } : undefined,
    }),
  liberar: (id: number, motivo?: string) => api.post(`/reservas/${id}/liberar`, { motivo: motivo || 'Liberación solicitada por ajuste' }),
  bitacora: (data: unknown) => api.post('/reparaciones/bitacora', data),
  editarBitacora: (idBitacora: number, data: unknown) => api.put(`/reparaciones/bitacora/${idBitacora}`, data),
  eliminarBitacora: (idBitacora: number) => api.delete(`/reparaciones/bitacora/${idBitacora}`),
  dano: (data: unknown) => api.post('/reparaciones/danos-adicionales', data),
  decidirDano: (id: number, aprobado: boolean, consumirRepuestos = true) =>
    api.post(`/reparaciones/danos-adicionales/${id}/decision`, {
      aprobado,
      consumir_repuestos: aprobado ? consumirRepuestos : false,
    }),
  calidad: (data: unknown) => api.post('/reparaciones/control-calidad', data),
  prepararCobro: (data: unknown) => api.post('/notas-venta/preparar', data),
  entregar: (data: unknown) => api.post('/entregas', data),
  // HU-15 / HU-17 Trabajos solicitados
  listarTrabajos: (idRegistro: number) => api.get<TrabajoSolicitado[]>(`/registros/${idRegistro}/trabajos`),
  crearTrabajo: (idRegistro: number, data: Record<string, unknown>) => api.post<TrabajoSolicitado>(`/registros/${idRegistro}/trabajos`, data),
  actualizarTrabajo: (idRegistro: number, idTrabajo: number, data: Record<string, unknown>) => api.put<TrabajoSolicitado>(`/registros/${idRegistro}/trabajos/${idTrabajo}`, data),
  eliminarTrabajo: (idRegistro: number, idTrabajo: number) => api.delete(`/registros/${idRegistro}/trabajos/${idTrabajo}`),
  // HU-16 Múltiples mecánicos
  listarMecanicos: (idRegistro: number) => api.get<OrdenMecanico[]>(`/registros/${idRegistro}/mecanicos`),
  asignarMecanicoAdicional: (idRegistro: number, idMecanico: number, rolOrden: 'PRINCIPAL' | 'APOYO' = 'APOYO') =>
    api.post<OrdenMecanico>(`/registros/${idRegistro}/mecanicos`, { id_mecanico: idMecanico, rol_orden: rolOrden }),
  retirarMecanico: (idRegistro: number, idMecanico: number) => api.delete(`/registros/${idRegistro}/mecanicos/${idMecanico}`),
  // HU-22 Recomendaciones técnicas
  listarRecomendaciones: (idRegistro: number) => api.get<RecomendacionOrden[]>(`/registros/${idRegistro}/recomendaciones`),
  crearRecomendacion: (idRegistro: number, data: { prioridad: 'INFORMATIVA' | 'PREVENTIVA' | 'URGENTE'; descripcion: string }) =>
    api.post<RecomendacionOrden>(`/registros/${idRegistro}/recomendaciones`, data),
  // HU-58 Enlaces privados de seguimiento
  crearEnlace: (idRegistro: number, horasVigencia = 72) =>
    api.post<EnlaceSeguimiento>(`/registros/${idRegistro}/enlaces`, { horas_vigencia: horasVigencia }),
  listarEnlaces: (idRegistro: number) => api.get<EnlaceSeguimiento[]>(`/registros/${idRegistro}/enlaces`),
  revocarEnlace: (idEnlace: number) => api.delete<EnlaceSeguimiento>(`/enlaces/${idEnlace}`),
};
export interface Herramienta {
  id_herramienta: number;
  codigo: string;
  nombre: string;
  categoria?: string;
  marca?: string;
  modelo?: string | null;
  numero_serie?: string;
  cantidad?: number;
  estado: string;
  ubicacion?: string;
  fecha_adquisicion?: string;
  observaciones?: string;
  ruta_imagen?: string | null;
}
export const herramientasApi = {
  list: () => api.get<Herramienta[]>('/herramientas'),
  create: (data: unknown) => api.post('/herramientas', data),
  update: (id: number, data: unknown) => api.put(`/herramientas/${id}`, data),
  upload: (file: File) => subirEvidencia(file, '/herramientas/upload', false),
};
export interface Movimiento {
  id_movimiento: number;
  id_producto: number;
  fecha: string;
  tipo_movimiento: string;
  producto_nombre: string;
  codigo_personal?: string;
  codigo_barras?: string;
  origen?: string;
  cantidad: number;
  stock_anterior: number;
  stock_nuevo: number;
  id_registro?: number;
  motivo?: string;
  nombre_usuario?: string;
  numero_factura_proveedor?: string | null;
  comprobante_url?: string | null;
  proveedor?: string | null;
  costo_unitario?: number | null;
}
export interface MovimientosPaginadoResp { items: Movimiento[]; total: number; offset: number; limit: number }
export interface EscaneoBusquedaResp {
  encontrado: boolean;
  desactivado?: boolean;
  codigo_generico_bloqueado?: boolean;
  codigo_escaneado?: string;
  mensaje?: string;
  resumen_existencias?: { en_bodega: number; apartado_ordenes: number; disponible: number };
  producto?: Producto;
}
export type KardexMovimientosParams = Record<string, string | number | boolean | undefined> & {
  solo_con_factura?: boolean;
};
export const kardexApi = {
  buscar: (codigo: string) => api.get<EscaneoBusquedaResp>(`/kardex/escanear/${encodeURIComponent(codigo)}`),
  mover: (entrada: boolean, data: unknown) => api.post(`/kardex/${entrada ? 'entrada' : 'salida'}`, data),
  ajuste: (data: { id_producto?: number; codigo_barras?: string; nuevo_stock?: number; cantidad_delta?: number; motivo: string; id_operacion?: string }) =>
    api.post('/kardex/ajuste', data),
  subirFacturaProveedor: (file: File) => subirEvidencia(file, '/kardex/subir-factura-proveedor', true),
  movimientos: (params?: KardexMovimientosParams) =>
    api.get<Movimiento[]>('/kardex/movimientos', { params: { limit: 200, ...params } }),
  movimientosPaginado: (params?: KardexMovimientosParams) =>
    api.get<MovimientosPaginadoResp>('/kardex/movimientos/paginado', { params }),
  exportarCsvUrl: (params?: KardexMovimientosParams) => {
    const qs = new URLSearchParams();
    Object.entries(params ?? {}).forEach(([k, v]) => { if (v !== undefined && v !== '') qs.set(k, String(v)); });
    return `${BASE_URL}/kardex/exportar${qs.toString() ? `?${qs.toString()}` : ''}`;
  },
};
export async function subirEvidencia(file: File, endpoint: string, allowPdf = false) {
  const isImage = file.type.startsWith('image/');
  const isPdf = allowPdf && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'));
  if (!isImage && !isPdf) throw new Error(allowPdf ? 'Selecciona una imagen o PDF' : 'Selecciona una imagen');
  if (file.size > 5 * 1024 * 1024) throw new Error('El archivo debe pesar máximo 5 MB');
  const data = new FormData(); data.append('archivo', file);
  const result = await api.post<{ url: string }>(endpoint, data, { headers: { 'Content-Type': 'multipart/form-data' } });
  if (!result.data.url) throw new Error('No se recibió el archivo guardado');
  return result.data.url;
}
