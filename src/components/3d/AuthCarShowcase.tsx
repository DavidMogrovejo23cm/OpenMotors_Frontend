import { useEffect, useState } from 'react';

const DESKTOP_MEDIA_QUERY = '(min-width: 769px)';
const SKETCHFAB_EMBED_URL =
  'https://sketchfab.com/models/be09fdee3b7b4c598189ec00402c0b23/embed?ui_theme=dark&autostart=1&autospin=0.25&ui_controls=0&ui_infos=0&ui_stop=0&ui_inspector=0&ui_watermark=0&ui_ar=0&ui_help=0&ui_settings=0&ui_vr=0&ui_fullscreen=0&ui_annotations=0&transparent=1&camera=0&ui_hint=0&ui_general_controls=0';

/**
 * Muestra el visor 3D únicamente en pantallas de escritorio (> 768px)
 * para evitar recortes visuales y consumo innecesario de red/GPU en celulares.
 */
export function AuthCarShowcase() {
  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
  });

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
        <iframe
          title="Vehículo de carreras en 3D"
          src={SKETCHFAB_EMBED_URL}
          loading="lazy"
          allow="autoplay"
        />
      </div>
    </div>
  );
}
