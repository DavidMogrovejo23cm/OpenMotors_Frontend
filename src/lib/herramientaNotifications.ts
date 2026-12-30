import type { Herramienta } from './tallerApi';

export interface ToolNotificationItem {
  id: string;
  type: 'damaged_tool';
  priority: 'high';
  title: string;
  message: string;
  link: string;
  read: boolean;
  createdAt: string;
  toolId: number;
}

const ESTADOS_DANADOS = new Set(['DANADA', 'FUERA_SERVICIO']);

/**
 * Construye alertas de notificación para herramientas cuyo estado indique daño.
 * Se limpia automáticamente cuando la herramienta cambia a operativa o de baja.
 */
export function buildToolNotifications(
  herramientas: Herramienta[],
  nowIso: string = new Date().toISOString(),
): ToolNotificationItem[] {
  const dateKey = nowIso.slice(0, 10);
  const items: ToolNotificationItem[] = [];

  for (const h of herramientas) {
    const estado = String(h.estado ?? '').trim().toUpperCase();
    if (!ESTADOS_DANADOS.has(estado)) continue;

    const detalleModelo = [h.marca?.trim(), h.modelo?.trim()].filter(Boolean).join(' ');
    const partes = [
      h.codigo ? `Cód: ${h.codigo}` : '',
      detalleModelo,
      h.cantidad != null ? `${h.cantidad} u.` : '',
      h.observaciones?.trim() ?? '',
    ].filter(Boolean);

    items.push({
      id: `tool_damaged_${h.id_herramienta}_${dateKey}`,
      type: 'damaged_tool',
      priority: 'high',
      title: `Herramienta dañada: ${h.nombre}`,
      message: partes.join(' · ') || 'Requiere revisión o reemplazo en el taller.',
      link: '/herramientas',
      read: false,
      createdAt: nowIso,
      toolId: h.id_herramienta,
    });
  }

  return items;
}
