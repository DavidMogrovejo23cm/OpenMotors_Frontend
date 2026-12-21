import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { barcodeCameraError, startBarcodeScanner } from '../../lib/barcodeScanner';
import Button from '../ui/Button';

/** Se monta solo cuando el usuario pulsa Escanear; al cerrar se apaga la cámara. */
export default function BarcodeCamera({ onRead, onClose }: { onRead: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const callbacks = useRef({ onRead, onClose });
  const [error, setError] = useState('');
  const [avisoMultiple, setAvisoMultiple] = useState(false);
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => { callbacks.current = { onRead, onClose }; }, [onRead, onClose]);
  useEffect(() => {
    if (!video.current) return;
    let active = true;
    const scanner = startBarcodeScanner(
      video.current,
      code => {
        if (active) {
          setAvisoMultiple(false);
          callbacks.current.onRead(code);
        }
      },
      e => { if (active) setError(barcodeCameraError(e)); },
      {
        onMultipleDetected: () => {
          if (active) setAvisoMultiple(true);
        },
      },
    );
    scanner.ready.then(() => { if (active) setReady(true); }).catch(e => { if (active) setError(barcodeCameraError(e)); });
    const closeHidden = () => { if (document.hidden) { scanner.stop(); callbacks.current.onClose(); } };
    document.addEventListener('visibilitychange', closeHidden);
    return () => { active = false; document.removeEventListener('visibilitychange', closeHidden); scanner.stop(); };
  }, [attempt]);
  return <section className="rounded-xl border border-slate-200 dark:border-white/15 p-4 space-y-3" aria-label="Escáner de código de barras">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold flex items-center gap-2"><Camera size={18} /> Cámara del teléfono</h2><Button type="button" variant="secondary" onClick={onClose}>Cerrar cámara</Button></div>
    <div className="relative overflow-hidden rounded-lg bg-black">
      <video ref={video} muted playsInline autoPlay className="w-full max-h-[48dvh] sm:max-h-72 rounded-lg bg-black object-contain block" aria-label="Vista de la cámara para leer la etiqueta" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
        <div className="w-4/5 max-w-[260px] h-24 sm:h-28 rounded-xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
      </div>
    </div>
    {avisoMultiple && !error && <p role="status" className="text-xs font-semibold text-amber-700 dark:text-amber-400">Se detectaron varios códigos a la vez. Acerca la cámara a una sola etiqueta.</p>}
    {error ? <><p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{error}</p><Button type="button" variant="secondary" onClick={() => { setError(''); setAvisoMultiple(false); setReady(false); setAttempt(n => n + 1); }}>Reintentar cámara</Button></> : <p role="status" className="text-sm">{ready ? 'Apunta al código de barras de un solo producto. Mantén la etiqueta completa, enfocada y bien iluminada.' : 'Solicitando acceso a la cámara…'}</p>}
    <p className="text-xs opacity-70">EAN, UPC y Code 128/39, según el teléfono. La cámara se cierra al leer un código. Leer la etiqueta no cambia las existencias.</p>
  </section>;
}
