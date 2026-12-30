import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { Camera, CheckCircle2, FileText, ImagePlus, Loader2, X, Trash2 } from 'lucide-react';
import { kardexApi } from '../../lib/tallerApi';
import { isNativeApp } from '../../lib/platform';
import { comprimirImagen } from '../../lib/fotos';
import { useArchivoPrivadoUrl } from '../../hooks/useArchivoPrivadoUrl';
import { getErrorMsg } from '../../lib/utils';

export interface FacturaProveedorInputProps {
  numeroFactura: string;
  onNumeroFacturaChange: (value: string) => void;
  comprobanteUrl: string;
  onComprobanteUrlChange: (url: string) => void;
  requerido?: boolean;
  disabled?: boolean;
  onUploadingChange?: (uploading: boolean) => void;
  error?: string | null;
}

const MAX_BYTES = 5 * 1024 * 1024;

export default function FacturaProveedorInput({
  numeroFactura,
  onNumeroFacturaChange,
  comprobanteUrl,
  onComprobanteUrlChange,
  requerido = true,
  disabled = false,
  onUploadingChange,
  error,
}: FacturaProveedorInputProps) {
  const inputId = useId();
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const uploadTokenRef = useRef(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      uploadTokenRef.current += 1;
    };
  }, []);

  const { urlFirmada, urlDescarga, loading: signing } = useArchivoPrivadoUrl(comprobanteUrl);
  const isPdf = Boolean(comprobanteUrl && comprobanteUrl.toLowerCase().split('?')[0].endsWith('.pdf'));

  const setBusy = (next: boolean) => {
    setUploading(next);
    onUploadingChange?.(next);
  };

  const procesarYSubirArchivo = async (rawFile: File) => {
    setUploadError(null);
    const esImagen = rawFile.type.startsWith('image/');
    const esPdf =
      rawFile.type === 'application/pdf' || rawFile.name.toLowerCase().endsWith('.pdf');

    if (!esImagen && !esPdf) {
      setUploadError('Selecciona una imagen o un archivo PDF.');
      return;
    }

    if (esPdf && rawFile.size > MAX_BYTES) {
      setUploadError('El archivo PDF debe pesar máximo 5 MB.');
      return;
    }

    const token = ++uploadTokenRef.current;
    setBusy(true);
    try {
      let archivoFinal = rawFile;
      if (esImagen) {
        const base64 = await comprimirImagen(rawFile, 1280, 0.78);
        if (!mountedRef.current || token !== uploadTokenRef.current) return;
        const blob = await fetch(base64).then((r) => r.blob());
        if (!mountedRef.current || token !== uploadTokenRef.current) return;
        const baseName = rawFile.name.replace(/\.[^.]+$/, '') || 'factura';
        archivoFinal = new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
        if (archivoFinal.size > MAX_BYTES) {
          throw new Error('La imagen supera el límite de 5 MB incluso comprimida.');
        }
      }
      const url = await kardexApi.subirFacturaProveedor(archivoFinal);
      if (!mountedRef.current || token !== uploadTokenRef.current) return;
      onComprobanteUrlChange(url);
    } catch (err) {
      if (!mountedRef.current || token !== uploadTokenRef.current) return;
      setUploadError(getErrorMsg(err));
    } finally {
      if (mountedRef.current && token === uploadTokenRef.current) {
        setBusy(false);
      }
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await procesarYSubirArchivo(file);
  };

  const handleTomarFoto = async () => {
    if (disabled || uploading) return;
    setUploadError(null);
    if (isNativeApp) {
      try {
        const { Camera: CapCamera, CameraResultType, CameraSource } = await import('@capacitor/camera');
        try {
          const photo = await CapCamera.getPhoto({
            quality: 78,
            width: 1280,
            resultType: CameraResultType.DataUrl,
            source: CameraSource.Camera,
          });
          if (photo.dataUrl) {
            const blob = await fetch(photo.dataUrl).then((r) => r.blob());
            const file = new File([blob], 'factura_camera.jpg', { type: blob.type || 'image/jpeg' });
            await procesarYSubirArchivo(file);
          }
          return;
        } catch (camErr) {
          const msg = getErrorMsg(camErr).toLowerCase();
          if (msg.includes('cancel') || msg.includes('user cancelled')) {
            return;
          }
          if (msg.includes('not implemented') || msg.includes('unavailable')) {
            cameraInputRef.current?.click();
            return;
          }
          setUploadError(
            getErrorMsg(camErr) || 'No se pudo abrir la cámara. Intenta desde Galería / PDF.',
          );
          return;
        }
      } catch {
        // Fallback al selector nativo del navegador si el plugin no está disponible
      }
    }
    cameraInputRef.current?.click();
  };

  const mensajeError = uploadError || error || null;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] p-3.5 space-y-3">
      <div>
        <label
          htmlFor={inputId}
          className="block text-sm font-semibold text-slate-800 dark:text-slate-100 mb-1.5"
        >
          {requerido ? 'N.º de factura del proveedor *' : 'N.º de factura del proveedor (opcional)'}
        </label>
        <input
          id={inputId}
          type="text"
          disabled={disabled}
          aria-required={requerido}
          placeholder="Ej. 001-002-000012345"
          className="gm-input-d w-full min-h-[44px]"
          value={numeroFactura}
          onChange={(e) => {
            setUploadError(null);
            onNumeroFacturaChange(e.target.value);
          }}
        />
      </div>

      <div className="space-y-2">
        <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
          {requerido ? 'Foto o PDF de la factura *' : 'Foto o PDF de la factura (opcional)'}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            disabled={disabled || uploading}
            onClick={() => void handleTomarFoto()}
            className="flex items-center justify-center gap-2 min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold border border-[#C81E2B]/35 bg-[#C81E2B]/10 text-[#C81E2B] dark:text-red-400 hover:bg-[#C81E2B]/20 active:scale-[0.99] transition-all disabled:opacity-50"
          >
            {uploading ? <Loader2 size={15} className="animate-spin" /> : <Camera size={15} />}
            <span>Tomar foto</span>
          </button>
          <button
            type="button"
            disabled={disabled || uploading}
            onClick={() => {
              setUploadError(null);
              galleryInputRef.current?.click();
            }}
            className="flex items-center justify-center gap-2 min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold border border-slate-300 dark:border-white/15 bg-white dark:bg-white/[0.05] text-slate-700 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10 active:scale-[0.99] transition-all disabled:opacity-50"
          >
            <ImagePlus size={15} />
            <span>Galería / PDF</span>
          </button>
        </div>
      </div>

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        disabled={disabled || uploading}
        className="hidden"
        onChange={handleFileChange}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*,application/pdf"
        disabled={disabled || uploading}
        className="hidden"
        onChange={handleFileChange}
      />

      {uploading && (
        <div
          role="status"
          className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-300"
        >
          <Loader2 size={14} className="animate-spin shrink-0" />
          <span>Subiendo factura...</span>
        </div>
      )}

      {!uploading && comprobanteUrl && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 p-2.5"
        >
          <div className="flex items-center gap-3 min-w-0">
            {signing ? (
              <div className="w-12 h-12 rounded-lg bg-slate-200/70 dark:bg-white/10 flex items-center justify-center shrink-0">
                <Loader2 size={16} className="animate-spin text-slate-500" />
              </div>
            ) : isPdf ? (
              <div className="w-12 h-12 rounded-lg bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/25 flex items-center justify-center shrink-0 text-[#C81E2B] dark:text-red-300">
                <FileText size={20} />
              </div>
            ) : urlFirmada ? (
              <a
                href={urlFirmada}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 block"
                title="Abrir imagen de factura"
              >
                <img
                  src={urlFirmada}
                  alt="Factura adjunta"
                  className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-white/15"
                />
              </a>
            ) : (
              <div className="w-12 h-12 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 flex items-center justify-center shrink-0 text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 size={18} />
              </div>
            )}

            <div className="min-w-0">
              <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 size={13} className="shrink-0" />
                <span>Factura adjunta</span>
              </p>
              {isPdf && urlFirmada && (
                <div className="flex items-center gap-2 mt-0.5 text-[11px]">
                  <a
                    href={urlFirmada}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-[#C81E2B] dark:text-red-400 underline"
                  >
                    Ver PDF
                  </a>
                  {urlDescarga && (
                    <a href={urlDescarga} download className="text-slate-600 dark:text-slate-300 underline">
                      Descargar
                    </a>
                  )}
                </div>
              )}
              {!isPdf && urlFirmada && (
                <a
                  href={urlFirmada}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] text-slate-600 dark:text-slate-300 underline"
                >
                  Ver imagen completa
                </a>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              if (!window.confirm('¿Quitar la factura adjunta?')) return;
              uploadTokenRef.current += 1;
              setBusy(false);
              setUploadError(null);
              onComprobanteUrlChange('');
            }}
            className="inline-flex items-center justify-center gap-1 min-h-[44px] px-3 rounded-lg text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-100/70 dark:hover:bg-red-500/15 transition-colors shrink-0 disabled:opacity-50"
            aria-label="Quitar factura adjunta"
          >
            <Trash2 className="md:hidden" size={15} /><X className="hidden md:block" size={14} />
            <span>Quitar</span>
          </button>
        </div>
      )}

      {mensajeError && (
        <p role="alert" className="text-xs font-medium text-red-700 dark:text-red-400">
          {mensajeError}
        </p>
      )}
    </div>
  );
}
