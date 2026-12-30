/* ─────────────────────────────────────────────
   OpenMotors — Hook de notificaciones automáticas
   Genera alertas basadas en datos reales del sistema
   ───────────────────────────────────────────── */

import { useEffect, useState, useCallback, useRef } from 'react';
import { alertasApi, carrosApi, notificacionesApi, productosApi, registrosApi, type AlertaAceiteVehiculoAPI, type NotificacionClienteAPI } from '../lib/api';
import { herramientasApi, type Herramienta } from '../lib/tallerApi';
import { toIsoStr } from '../lib/utils';
import { buildDeliveryNotifications, buildStockNotifications } from '../lib/stockNotifications';
import { buildToolNotifications } from '../lib/herramientaNotifications';
import { useAuth } from '../contexts/AuthContext';
import { isNativeApp } from '../lib/platform';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { Carro, Producto, RegistroDetalle } from '../types';

function hashCode(str: string) {
  let hash = 0;
  for (let i = 0, len = str.length; i < len; i++) {
    const chr = str.charCodeAt(i);
    hash = (hash << 5) - hash + chr;
    hash |= 0;
  }
  return hash;
}

export type NotifPriority = 'high' | 'medium' | 'low';
export type NotifType     = 'oil_alert' | 'low_stock' | 'pending_order' | 'carro_ready' | 'damaged_tool' | 'info';

export interface Notification {
  id:       string;
  type:     NotifType;
  priority: NotifPriority;
  title:    string;
  message:  string;
  link?:    string;
  read:     boolean;
  createdAt:string;
}

const CURRENT_VER = '4';  // bump para nuevo formato de alertas de stock bajo mínimo / sin stock
const SYNC_EVENT = 'gm:notifications:sync';
const REFRESH_EVENT = 'gm:notifications:refresh';
const STOCK_TOAST_EVENT = 'gm:notifications:stock-alert';
const TOOL_TOAST_EVENT = 'gm:notifications:tool-alert';

function emitSync() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(SYNC_EVENT));
  }
}

/* Claves por usuario para que cada cuenta tenga sus propias notificaciones */
function keys(uid: number) {
  return {
    notifs:    `gm_notifs_${uid}`,
    dismissed: `gm_dismissed_${uid}`,
    ver:       `gm_notif_ver_${uid}`,
  };
}

function loadStored(uid: number): Notification[] {
  try {
    const k = keys(uid);
    if (localStorage.getItem(k.ver) !== CURRENT_VER) {
      localStorage.removeItem(k.notifs);
      localStorage.removeItem(k.dismissed);
      localStorage.setItem(k.ver, CURRENT_VER);
      return [];
    }
    return JSON.parse(localStorage.getItem(k.notifs) ?? '[]');
  } catch { return []; }
}

function loadDismissed(uid: number): Set<string> {
  try {
    const raw = localStorage.getItem(keys(uid).dismissed);
    return new Set(JSON.parse(raw ?? '[]'));
  } catch { return new Set(); }
}

function saveNotifs(uid: number, n: Notification[]) {
  const k = keys(uid);
  localStorage.setItem(k.notifs, JSON.stringify(n));
  localStorage.setItem(k.ver, CURRENT_VER);
}

function saveDismissed(uid: number, set: Set<string>) {
  localStorage.setItem(keys(uid).dismissed, JSON.stringify([...set]));
}

function genId(prefix: string, id: number | string) {
  return `${prefix}_${id}_${new Date().toISOString().slice(0, 10)}`;
}

export function useNotifications() {
  const { user, isAdmin, isMecanico } = useAuth();
  const canManage = isAdmin || isMecanico;
  const uid = user?.id_usuario ?? 0;

  const [notifications, setNotifications] = useState<Notification[]>(() =>
    uid > 0 ? loadStored(uid) : []
  );
  const [loading, setLoading] = useState(false);
  const refreshingRef = useRef(false);

  const refresh = useCallback(async (opts?: { notifyNewStock?: boolean }) => {
    if (!user || !localStorage.getItem('gm_token') || refreshingRef.current) return;
    refreshingRef.current = true;
    setLoading(true);
    try {
      /* Solo clientes necesitan listar sus propios vehículos; admin/mecánico usa alertasAceite del servidor */
      const carrosReq = !canManage
        ? carrosApi.byUser(user.id_usuario)
        : Promise.resolve({ data: [] as Carro[] });
      const registrosReq = isAdmin
        ? registrosApi.summary()
        : isMecanico
          ? registrosApi.byMechanic(user.id_usuario)
          : registrosApi.byClient(user.id_usuario);
      const [mr, pr, rr, nr, ar, hr] = await Promise.allSettled([
        carrosReq,
        canManage ? productosApi.list() : Promise.reject(),
        registrosReq,
        notificacionesApi.list(),
        canManage ? alertasApi.aceite() : Promise.resolve({ data: [] as AlertaAceiteVehiculoAPI[] }),
        canManage ? herramientasApi.list() : Promise.reject(),
      ]);
      const carros:    Carro[]            = mr.status === 'fulfilled' ? mr.value.data : [];
      const productos:Producto[]        = pr.status === 'fulfilled' ? pr.value.data : [];
      const registros:RegistroDetalle[] = rr.status === 'fulfilled' ? rr.value.data : [];
      const persistentes: NotificacionClienteAPI[] = nr.status === 'fulfilled' ? nr.value.data : [];
      const alertasAceite: AlertaAceiteVehiculoAPI[] = ar.status === 'fulfilled' && Array.isArray(ar.value.data) ? ar.value.data : [];
      const herramientas: Herramienta[] = hr.status === 'fulfilled' && Array.isArray(hr.value.data) ? hr.value.data : [];

      const today      = new Date().toISOString();
      const stored     = loadStored(uid);
      const dismissed  = loadDismissed(uid);           // IDs aceptadas/descartadas para siempre

      /* Estado de "leído" previo, por id, para preservarlo al reconstruir */
      const prevRead = new Map(stored.map(n => [n.id, n.read]));

      /* Reconstrucción TOTAL: cada refresh genera el conjunto COMPLETO de alertas
         válidas según los datos actuales. Si un dato se borra (producto eliminado,
         stock repuesto, orden cerrada), su notificación desaparece sola.
         Nunca se acumula basura en localStorage. */
      const live: Notification[] = [];
      const add = (n: Notification) => {
        if (dismissed.has(n.id)) return;               // descartada para siempre
        live.push({ ...n, read: prevRead.get(n.id) ?? false });
      };

      /* ── 1. Alertas de aceite (fuente real del servidor con intervalo del mecánico) ── */
      alertasAceite.forEach(a => {
        if (!a.registrado) return;
        if (!canManage && a.id_usuario !== uid) return;
        const aceiteTxt = a.aceiteUtilizado ? ` · ${a.aceiteUtilizado}` : '';
        if (a.estado === 'VENCIDO') {
          add({
            id: genId('oil', a.id_vehiculo),
            type: 'oil_alert',
            priority: 'high',
            read: false,
            createdAt: today,
            title: `Cambio de aceite vencido — ${a.placa}`,
            message: `${a.marca} ${a.modelo}: ${a.kmExcedido > 0 ? `excedido por ${a.kmExcedido.toLocaleString('es-EC')} km` : `toca a los ${a.proximoCambioKm.toLocaleString('es-EC')} km`}${aceiteTxt}`,
            link: canManage ? `/carros/${a.id_vehiculo}` : '/mi-carro',
          });
        } else if (a.estado === 'PROXIMO') {
          add({
            id: genId('oil_soon', a.id_vehiculo),
            type: 'oil_alert',
            priority: 'medium',
            read: false,
            createdAt: today,
            title: `Cambio de aceite próximo — ${a.placa}`,
            message: `${a.marca} ${a.modelo}: faltan ${a.kmRestante.toLocaleString('es-EC')} km (toca a los ${a.proximoCambioKm.toLocaleString('es-EC')} km)${aceiteTxt}`,
            link: canManage ? `/carros/${a.id_vehiculo}` : '/mi-carro',
          });
        }
      });
      void carros;

      /* ── 2. Stock bajo mínimo o sin stock (físico y disponible) ── */
      if (canManage) {
        const stockAlerts = buildStockNotifications(productos, today);
        stockAlerts.forEach(item => {
          add({
            id: item.id,
            type: 'low_stock',
            priority: 'high',
            read: false,
            createdAt: item.createdAt,
            title: item.title,
            message: item.message,
            link: item.link,
          });
        });
      }

      /* ── 2b. Herramientas dañadas ── */
      if (canManage) {
        buildToolNotifications(herramientas, today).forEach(item => {
          add({
            id: item.id,
            type: 'damaged_tool',
            priority: 'high',
            read: false,
            createdAt: item.createdAt,
            title: item.title,
            message: item.message,
            link: item.link,
          });
        });
      }

      /* ── 3. Órdenes pendientes > 24h (admin/mecánico) ── */
      if (canManage) {
        const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
        registros
          .filter(r => r.estado === 0 && new Date(toIsoStr(r.fecha) + 'T00:00:00') < cutoff)
          .slice(0, 5)
          .forEach(r => {
            add({
              id: genId('pending', r.id_registro), type: 'pending_order', priority: 'low', read: false, createdAt: today,
              title: 'Orden pendiente sin atender',
              message: `${r.placa} — ${r.nombre_cliente} desde ${toIsoStr(r.fecha)}`,
              link: `/ordenes/${r.id_registro}`,
            });
          });

        buildDeliveryNotifications(registros).forEach((item) => {
          add({
            id: item.id,
            type: item.type,
            priority: item.priority,
            read: false,
            createdAt: item.createdAt,
            title: item.title,
            message: item.message,
            link: item.link,
          });
        });
      }

      /* ── 4. Carro listo para retirar (cliente: sus órdenes completadas/entregadas) ── */
      if (!canManage) {
        registros
          .filter(r => {
            const esMiCarro = carros.some(m => m.placa === r.placa);
            return esMiCarro && (r.estado === 2);
          })
          .slice(0, 3)
          .forEach(r => {
            add({
              id: genId('ready', r.id_registro), type: 'carro_ready', priority: 'high', read: false, createdAt: today,
              title: `Tu carro está listo para retirar`,
              message: `${r.placa} — ${r.tipo_servicio ?? 'Servicio'}. Pasa por el taller.`,
              link: '/mi-carro',
            });
          });
      }

      /* ── 5. Notificaciones persistentes del servidor (HU-63) ── */
      persistentes.forEach((pn) => {
        const sid = `srv_${pn.id_notificacion}`;
        if (dismissed.has(sid)) return;
        live.push({
          id: sid,
          type: pn.estado_nuevo === 2 ? 'carro_ready' : 'info',
          priority: pn.estado_nuevo === 2 ? 'high' : 'medium',
          title: pn.titulo,
          message: pn.mensaje,
          link: pn.id_registro ? `/ordenes/${pn.id_registro}` : '/portal',
          read: pn.leida || (prevRead.get(sid) ?? false),
          createdAt: pn.fecha || today,
        });
      });

      /* Ordenar por prioridad (high → low) y limitar; SIEMPRE reemplaza el set
         guardado (aunque sea vacío) para que las alertas obsoletas desaparezcan. */
      const rank: Record<NotifPriority, number> = { high: 0, medium: 1, low: 2 };
      const finalNotifs = live
        .sort((a, b) => rank[a.priority] - rank[b.priority])
        .slice(0, 60);

      // Capacitor: Notificaciones Locales
      if (isNativeApp) {
        const storedIds = new Set(stored.map(n => n.id));
        const newNotifs = finalNotifs.filter(n => !storedIds.has(n.id) && !n.read);
        if (newNotifs.length > 0) {
          LocalNotifications.checkPermissions().then(status => {
            const sendLocal = () => {
              const toSchedule = newNotifs.map((n, idx) => ({
                title: n.title,
                body: n.message,
                id: Math.abs(hashCode(n.id)) + idx,
                schedule: { at: new Date(Date.now() + 100 * idx) },
              }));
              LocalNotifications.schedule({ notifications: toSchedule }).catch(() => {});
            };
            if (status.display === 'granted') {
              sendLocal();
            } else if (status.display === 'prompt') {
              LocalNotifications.requestPermissions().then(res => {
                if (res.display === 'granted') sendLocal();
              });
            }
          }).catch(() => {});
        }
      }

      if (opts?.notifyNewStock && typeof window !== 'undefined') {
        const storedIds = new Set(stored.map(n => n.id));
        const newStockAlerts = finalNotifs.filter(
          n => n.type === 'low_stock' && !n.read && !storedIds.has(n.id),
        );
        if (newStockAlerts.length > 0) {
          window.dispatchEvent(
            new CustomEvent(STOCK_TOAST_EVENT, { detail: { alerts: newStockAlerts } }),
          );
        }
        const newToolAlerts = finalNotifs.filter(
          n => n.type === 'damaged_tool' && !n.read && !storedIds.has(n.id),
        );
        if (newToolAlerts.length > 0) {
          window.dispatchEvent(
            new CustomEvent(TOOL_TOAST_EVENT, { detail: { alerts: newToolAlerts } }),
          );
        }
      }

      saveNotifs(uid, finalNotifs);
      setNotifications(finalNotifs);
      emitSync();
    } catch { /* silent */ }
    finally {
      refreshingRef.current = false;
      setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id_usuario, canManage, isAdmin, isMecanico]);

  useEffect(() => {
    if (uid > 0) setNotifications(loadStored(uid));
    else setNotifications([]);
  }, [uid]);

  useEffect(() => {
    refresh();
    let lastRefresh = Date.now();
    const tick = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastRefresh < 60_000) return;
      lastRefresh = Date.now();
      refresh();
    };
    const onRefresh = (e: Event) => {
      const detail = (e as CustomEvent<{ notifyNewStock?: boolean }>).detail;
      lastRefresh = Date.now();
      void refresh({ notifyNewStock: Boolean(detail?.notifyNewStock) });
    };
    const onSync = () => {
      if (uid > 0) setNotifications(loadStored(uid));
    };
    const id = setInterval(tick, 120_000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener(REFRESH_EVENT, onRefresh);
    window.addEventListener(SYNC_EVENT, onSync);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener(REFRESH_EVENT, onRefresh);
      window.removeEventListener(SYNC_EVENT, onSync);
    };
  }, [refresh, uid]);

  const markRead = (id: string) => {
    if (uid <= 0) return;
    if (id.startsWith('srv_')) {
      const nid = Number(id.slice(4));
      if (Number.isFinite(nid) && nid > 0) notificacionesApi.marcarLeida(nid).catch(() => {});
    }
    setNotifications(prev => {
      const updated = prev.map(n => n.id === id ? { ...n, read: true } : n);
      saveNotifs(uid, updated);
      emitSync();
      return updated;
    });
  };

  const markAllRead = () => setNotifications(prev => {
    if (uid <= 0) return [];
    const updated = prev.map(n => ({ ...n, read: true }));
    saveNotifs(uid, updated);
    emitSync();
    return updated;
  });

  /* dismiss = acepta/descarta para siempre: nunca vuelve a aparecer */
  const dismiss = (id: string) => setNotifications(prev => {
    if (uid <= 0) return [];
    const updated = prev.filter(n => n.id !== id);
    const dis = loadDismissed(uid);
    dis.add(id);
    saveDismissed(uid, dis);
    saveNotifs(uid, updated);
    emitSync();
    return updated;
  });

  const unread = notifications.filter(n => !n.read).length;

  return { notifications, unread, loading, markRead, markAllRead, dismiss, refresh };
}
