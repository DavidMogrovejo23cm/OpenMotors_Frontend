import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, PointerEvent } from 'react';
import { Camera, ImagePlus, FileText, X, Trash2, Loader2 } from 'lucide-react';
import { subirEvidencia } from '../../lib/tallerApi';
import { useArchivoPrivadoUrl } from '../../hooks/useArchivoPrivadoUrl';
import { getErrorMsg } from '../../lib/utils';
import Button from '../ui/Button';

export function Foto({
  label,
  value,
  onChange,
  endpoint,
  disabled = false,
  allowPdf = false,
}: {
  label: string;
  value?: string;
  onChange: (value: string) => void;
  endpoint: string;
  disabled?: boolean;
  allowPdf?: boolean;
}) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { urlFirmada, urlDescarga, loading: signing } = useArchivoPrivadoUrl(value);
  const isPdf = Boolean(value && value.toLowerCase().split('?')[0].endsWith('.pdf'));

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      onChange(await subirEvidencia(file, endpoint, allowPdf));
    } catch (err) {
      setError(getErrorMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200/80 dark:border-white/10 p-3 space-y-2.5 bg-slate-50/60 dark:bg-white/[0.02]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">{label}</span>
        {value && !disabled && !busy && (
          <button
            type="button"
            onClick={() => { if (window.confirm('¿Quitar ' + label + '?')) onChange(''); }}
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
            aria-label={`Quitar ${label}`}
          >
            <Trash2 className="md:hidden" size={15} /><X className="hidden md:block" size={13} /> Quitar
          </button>
        )}
      </div>

      {value && (
        signing ? (
          <span className="block text-xs opacity-60">Cargando vista previa…</span>
        ) : isPdf ? (
          urlFirmada && (
            <div className="flex flex-wrap items-center gap-3 text-xs py-1">
              <a
                href={urlFirmada}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-gm-red underline font-semibold"
              >
                <FileText size={14} /> Ver PDF
              </a>
              <a href={urlDescarga} download className="underline opacity-75">
                Descargar
              </a>
            </div>
          )
        ) : (
          urlFirmada && (
            <a href={urlFirmada} target="_blank" rel="noreferrer" className="block">
              <img
                className="h-32 w-full sm:w-44 rounded-lg object-cover border border-slate-200 dark:border-white/10"
                src={urlFirmada}
                alt={label}
              />
            </a>
          )
        )
      )}

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={busy || disabled}
          onClick={() => cameraRef.current?.click()}
          className="flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold border border-gm-red/35 bg-gm-red/10 text-gm-red hover:bg-gm-red/20 active:scale-[0.98] transition-all disabled:opacity-50"
        >
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Camera size={15} />}
          <span>Cámara</span>
        </button>
        <button
          type="button"
          disabled={busy || disabled}
          onClick={() => galleryRef.current?.click()}
          className="flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold border border-slate-300 dark:border-white/15 bg-white dark:bg-white/[0.05] text-slate-700 dark:text-white/85 hover:bg-slate-100 dark:hover:bg-white/10 active:scale-[0.98] transition-all disabled:opacity-50"
        >
          <ImagePlus size={15} />
          <span>{allowPdf ? 'Galería / PDF' : 'Galería'}</span>
        </button>
      </div>

      {/* Input dedicado para abrir cámara directamente en móvil */}
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        disabled={busy || disabled}
        className="hidden"
        onChange={handleFile}
      />
      {/* Input dedicado para elegir desde galería o archivos */}
      <input
        ref={galleryRef}
        type="file"
        accept={allowPdf ? 'image/*,application/pdf' : 'image/*'}
        disabled={busy || disabled}
        className="hidden"
        onChange={handleFile}
      />

      {busy && (
        <span role="status" className="block text-xs opacity-70">
          Subiendo…
        </span>
      )}
      {error && (
        <span className="text-xs text-red-700 dark:text-red-400 block font-medium" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export function Firma({
  value,
  onChange,
  onPendingChange,
  disabled = false,
}: {
  value?: string;
  onChange: (value: string) => void;
  onPendingChange?: (pending: boolean) => void;
  disabled?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const signed = useRef(Boolean(value));
  const mountedRef = useRef(true);
  const prevValueRef = useRef(value);
  const uploadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onChangeRef = useRef(onChange);
  const onPendingChangeRef = useRef(onPendingChange);
  const [hasStrokes, setHasStrokes] = useState(Boolean(value));
  const [pendingDebounce, setPendingDebounce] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    onPendingChangeRef.current = onPendingChange;
  }, [onPendingChange]);

  useEffect(() => {
    const prev = prevValueRef.current;
    prevValueRef.current = value;
    if (value) {
      signed.current = true;
      setHasStrokes(true);
    } else if (prev && !value) {
      if (uploadTimer.current) {
        clearTimeout(uploadTimer.current);
        uploadTimer.current = null;
      }
      if (canvas.current) {
        canvas.current.getContext('2d')?.clearRect(0, 0, canvas.current.width, canvas.current.height);
      }
      signed.current = false;
      setHasStrokes(false);
      setPendingDebounce(false);
      setError('');
    }
  }, [value]);

  const isPending = pendingDebounce || busy;

  useEffect(() => {
    onPendingChangeRef.current?.(isPending);
  }, [isPending]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (uploadTimer.current) {
        clearTimeout(uploadTimer.current);
        uploadTimer.current = null;
      }
      onPendingChangeRef.current?.(false);
    };
  }, []);

  const cancelPendingUpload = () => {
    if (uploadTimer.current) {
      clearTimeout(uploadTimer.current);
      uploadTimer.current = null;
    }
  };

  const scheduleAutoUpload = () => {
    if (!signed.current || disabled || busy) return;
    cancelPendingUpload();
    setPendingDebounce(true);
    uploadTimer.current = setTimeout(() => {
      uploadTimer.current = null;
      void subirFirma();
    }, 600);
  };

  const point = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      ((e.clientX - r.left) * e.currentTarget.width) / r.width,
      ((e.clientY - r.top) * e.currentTarget.height) / r.height,
    ];
  };

  const subirFirma = async () => {
    cancelPendingUpload();
    if (!signed.current || !canvas.current) {
      setPendingDebounce(false);
      setError('Dibuja la firma primero');
      return;
    }
    setBusy(true);
    setPendingDebounce(false);
    setError('');
    try {
      const blob = await new Promise<Blob | null>(resolve =>
        canvas.current!.toBlob(resolve, 'image/png'),
      );
      if (!blob) throw new Error('No se pudo guardar la firma');
      const url = await subirEvidencia(
        new File([blob], 'firma.png', { type: 'image/png' }),
        '/recepciones/fotos?tipo=firma',
      );
      if (mountedRef.current) {
        onChangeRef.current(url);
      }
    } catch (err) {
      if (mountedRef.current) setError(getErrorMsg(err));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <p className="text-sm font-semibold">Firma del cliente</p>
      <div className="relative w-full max-w-[420px]">
        <canvas
          ref={canvas}
          width={420}
          height={150}
          aria-label="Firma con el dedo o ratón"
          className="border border-slate-300 dark:border-white/20 rounded-xl bg-white w-full h-[150px] sm:h-[140px] touch-none block"
          onPointerDown={e => {
            if (disabled || busy) return;
            cancelPendingUpload();
            drawing.current = true;
            setError('');
            e.currentTarget.setPointerCapture(e.pointerId);
            const ctx = canvas.current!.getContext('2d')!;
            ctx.beginPath();
            const [x, y] = point(e);
            ctx.moveTo(x, y);
          }}
          onPointerMove={e => {
            if (!drawing.current) return;
            const ctx = canvas.current!.getContext('2d')!;
            ctx.lineWidth = 2.2;
            ctx.lineCap = 'round';
            ctx.strokeStyle = '#111827';
            const [x, y] = point(e);
            ctx.lineTo(x, y);
            ctx.stroke();
            if (!signed.current) {
              signed.current = true;
            }
            setHasStrokes(true);
            setPendingDebounce(true);
          }}
          onPointerUp={() => {
            if (!drawing.current) return;
            drawing.current = false;
            scheduleAutoUpload();
          }}
          onPointerCancel={() => {
            if (!drawing.current) return;
            drawing.current = false;
            if (signed.current) {
              scheduleAutoUpload();
            } else {
              setPendingDebounce(false);
            }
          }}
        />
        {!hasStrokes && !value && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm font-medium text-slate-400 select-none"
          >
            Firma aquí con el dedo
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          disabled={busy || disabled}
          onClick={() => {
            cancelPendingUpload();
            setPendingDebounce(false);
            if (canvas.current) {
              canvas.current.getContext('2d')?.clearRect(0, 0, canvas.current.width, canvas.current.height);
            }
            signed.current = false;
            setHasStrokes(false);
            setError('');
            onChange('');
          }}
        >
          Limpiar
        </Button>
        <Button
          type="button"
          disabled={busy || disabled}
          loading={busy}
          onClick={() => {
            cancelPendingUpload();
            void subirFirma();
          }}
        >
          {error ? 'Reintentar firma' : value ? 'Confirmar firma' : 'Guardar firma'}
        </Button>
      </div>
      {busy && (
        <p role="status" className="text-xs font-semibold text-amber-700 dark:text-amber-300">
          Guardando firma…
        </p>
      )}
      {!busy && pendingDebounce && (
        <p role="status" className="text-xs font-semibold text-amber-700 dark:text-amber-300">
          Procesando firma… espera un momento antes de guardar.
        </p>
      )}
      {!busy && !pendingDebounce && value && (
        <p role="status" className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          Firma lista
        </p>
      )}
      {error && <p role="alert" className="text-xs font-medium text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}
