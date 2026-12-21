import { Download, ExternalLink, FileText, Loader2, AlertTriangle } from 'lucide-react';
import { useArchivoPrivadoUrl } from '../../hooks/useArchivoPrivadoUrl';
import Modal from '../ui/Modal';
import Button from '../ui/Button';

export interface FacturaComprobanteModalProps {
  open: boolean;
  onClose: () => void;
  comprobanteUrl?: string | null;
  numeroFactura?: string | null;
  proveedor?: string | null;
  productoNombre?: string | null;
}

export default function FacturaComprobanteModal({
  open,
  onClose,
  comprobanteUrl,
  numeroFactura,
  proveedor,
  productoNombre,
}: FacturaComprobanteModalProps) {
  const { urlFirmada, urlDescarga, loading } = useArchivoPrivadoUrl(open ? comprobanteUrl : null);
  const isPdf = Boolean(comprobanteUrl && comprobanteUrl.toLowerCase().split('?')[0].endsWith('.pdf'));

  const subtitleParts = [
    proveedor ? `Proveedor: ${proveedor}` : null,
    productoNombre ? `Producto: ${productoNombre}` : null,
  ].filter(Boolean);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={numeroFactura ? `Factura N.º ${numeroFactura}` : 'Comprobante de factura'}
      description={subtitleParts.length > 0 ? subtitleParts.join(' · ') : undefined}
      size="2xl"
      footer={
        <>
          {urlDescarga && (
            <a
              href={urlDescarga}
              download
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold border border-slate-300 dark:border-white/15 bg-white dark:bg-white/[0.05] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
            >
              <Download size={16} />
              <span>Descargar</span>
            </a>
          )}
          {urlFirmada && (
            <a
              href={urlFirmada}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold bg-[#C81E2B] !text-white hover:bg-[#A61722] transition-colors"
            >
              <ExternalLink size={16} />
              <span>{isPdf ? 'Abrir PDF' : 'Abrir en nueva pestaña'}</span>
            </a>
          )}
          <Button variant="secondary" className="min-h-[44px]" onClick={onClose}>
            Cerrar
          </Button>
        </>
      }
    >
      {loading ? (
        <div role="status" className="py-12 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
          <Loader2 size={28} className="animate-spin text-[#C81E2B]" />
          <p className="text-sm font-medium">Cargando comprobante...</p>
        </div>
      ) : !comprobanteUrl || !urlFirmada ? (
        <div role="alert" className="py-10 flex flex-col items-center justify-center gap-2 text-center text-slate-600 dark:text-slate-300">
          <AlertTriangle size={26} className="text-amber-500" />
          <p className="text-sm font-semibold">No se pudo cargar el archivo de la factura.</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Verifica que el comprobante exista o intenta abrirlo nuevamente.
          </p>
        </div>
      ) : isPdf ? (
        <div className="space-y-3">
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] p-3">
            <div className="w-10 h-10 rounded-lg bg-red-50 dark:bg-red-500/15 text-[#C81E2B] dark:text-red-300 flex items-center justify-center shrink-0">
              <FileText size={20} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-slate-900 dark:text-white">Documento PDF de factura</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Si tu navegador móvil no muestra la vista previa integrada, usa los botones “Abrir PDF” o “Descargar”.
              </p>
            </div>
          </div>
          <iframe
            src={urlFirmada}
            title={numeroFactura ? `Factura PDF ${numeroFactura}` : 'Factura PDF'}
            className="w-full h-[55vh] rounded-xl border border-slate-200 dark:border-white/10 bg-white"
          />
        </div>
      ) : (
        <div className="flex items-center justify-center rounded-xl bg-slate-100/70 dark:bg-black/30 border border-slate-200 dark:border-white/10 p-2">
          <img
            src={urlFirmada}
            alt={numeroFactura ? `Comprobante factura ${numeroFactura}` : 'Comprobante de factura'}
            className="max-h-[68vh] w-auto max-w-full rounded-lg object-contain"
          />
        </div>
      )}
    </Modal>
  );
}
