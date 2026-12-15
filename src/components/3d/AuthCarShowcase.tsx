import { useEffect, useState } from 'react';
import { Box, Wrench, ShieldCheck, Gauge } from 'lucide-react';

const DESKTOP_MEDIA_QUERY = '(min-width: 769px)';
const SKETCHFAB_EMBED_URL =
  'https://sketchfab.com/models/be09fdee3b7b4c598189ec00402c0b23/embed?ui_theme=dark&autostart=1&autospin=0.25&ui_controls=0&ui_infos=0&ui_stop=0&ui_inspector=0&ui_watermark=0&ui_ar=0&ui_help=0&ui_settings=0&ui_vr=0&ui_fullscreen=0&ui_annotations=0&transparent=1&camera=0&ui_hint=0&ui_general_controls=0';

/**
 * Muestra el panel visual en pantallas de escritorio (> 768px) y carga el visor 3D
 * externo únicamente bajo demanda para evitar bloqueos de red/WebGL en el inicio de sesión.
 */
export function AuthCarShowcase() {
  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
  });
  const [interactive3d, setInteractive3d] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mediaQuery = window.matchMedia(DESKTOP_MEDIA_QUERY);
    const handleChange = (event: MediaQueryListEvent) => {
      setIsDesktop(event.matches);
    };

    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  if (!isDesktop) {
    return null;
  }

  return (
    <div className="login-gallery" role="region" aria-label="Visor interactivo del auto en 3D">
      <div className="login-viewport">
        {interactive3d ? (
          <iframe
            title="Vehículo de carreras en 3D"
            src={SKETCHFAB_EMBED_URL}
            loading="lazy"
            allow="autoplay"
          />
        ) : (
          <div className="h-full w-full flex flex-col justify-between p-8 rounded-xl border border-white/10 bg-gradient-to-br from-[#1B2230] via-[#141820] to-[#0D1118] text-white">
            <div className="space-y-3">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-bold tracking-[0.2em] uppercase bg-[#C81E2B]/15 text-[#F87171] border border-[#C81E2B]/30">
                OPEN MOTORS · TALLER AUTOMOTRIZ
              </span>
              <h2 className="text-2xl font-black tracking-tight text-white">
                Gestión integral del taller en red local
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed max-w-md">
                Control de órdenes de trabajo, diagnóstico con evidencia, inventario Kardex y seguimiento de vehículos con carga rápida.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 my-4">
              <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3">
                <Wrench size={16} className="text-[#E02424] mb-1.5" />
                <p className="text-xs font-bold text-white">Órdenes</p>
                <p className="text-[11px] text-slate-400">Flujo completo</p>
              </div>
              <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3">
                <Gauge size={16} className="text-emerald-400 mb-1.5" />
                <p className="text-xs font-bold text-white">Diagnóstico</p>
                <p className="text-[11px] text-slate-400">Fotos y OCR</p>
              </div>
              <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3">
                <ShieldCheck size={16} className="text-sky-400 mb-1.5" />
                <p className="text-xs font-bold text-white">Auditoría</p>
                <p className="text-[11px] text-slate-400">Control seguro</p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/10">
              <span className="text-xs text-slate-400">
                El modelo 3D externo se carga solo si lo solicitas.
              </span>
              <button
                type="button"
                onClick={() => setInteractive3d(true)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white/10 hover:bg-white/15 text-white border border-white/15 transition-colors cursor-pointer"
              >
                <Box size={14} /> Activar vista 3D interactiva
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
