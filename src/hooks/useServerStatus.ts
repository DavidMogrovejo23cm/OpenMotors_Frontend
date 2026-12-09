/* ─────────────────────────────────────────────────────────────
   useServerStatus — Poll del backend hasta que despierte.
   Render free tier duerme tras 15 min. Este hook hace un ping
   cada 8 s hasta obtener respuesta HTTP (cualquier código = vivo).
   ───────────────────────────────────────────────────────────── */

import { useState, useEffect } from 'react';
import { BASE_URL } from '../lib/api';

export type ServerStatus = 'checking' | 'online' | 'starting';

export function useServerStatus(): ServerStatus {
  const [status, setStatus] = useState<ServerStatus>('checking');

  useEffect(() => {
    // Usamos /api/health (público, sin DB query) para despertar el servidor.
    // Reutilizamos BASE_URL de api.ts para respetar VITE_API_URL y el proxy /api en DEV.
    const apiBase = BASE_URL;

    let dead    = false;
    let retryId = 0 as unknown as ReturnType<typeof setTimeout>;

    const attempt = () => {
      if (dead) return;
      const ctrl = new AbortController();
      const tid  = setTimeout(() => ctrl.abort(), 12_000); // 12 s por intento

      fetch(`${apiBase}/health`, { signal: ctrl.signal })
        .then(r => {
          clearTimeout(tid);
          if (dead) return;
          // Cualquier respuesta HTTP (200, 401, 403…) = servidor despierto con CORS
          if (r.status > 0) setStatus('online');
          else { setStatus('starting'); retryId = setTimeout(attempt, 8_000); }
        })
        .catch(() => {
          clearTimeout(tid);
          if (dead) return;
          // CORS block, timeout o red caída → servidor dormido → reintentar
          setStatus('starting');
          retryId = setTimeout(attempt, 8_000);
        });
    };

    attempt();
    return () => { dead = true; clearTimeout(retryId); };
  }, []);

  return status;
}
