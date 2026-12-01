import { useEffect, useState } from 'react';
import { esRutaArchivoPrivado, obtenerUrlArchivoFirmado, resolverUrlArchivoPrivado } from '../lib/api';

/**
 * Resuelve cualquier URL de archivo privado mediante firma HMAC temporal (GET /api/archivos/firmar)
 * para uso seguro en <img>, <a> y descargas del navegador sin exponer el JWT de sesión en la URL.
 */
export function useArchivoPrivadoUrl(rawUrl?: string | null) {
  const directa = resolverUrlArchivoPrivado(rawUrl);
  const necesitaFirma = esRutaArchivoPrivado(rawUrl);
  const [urlFirmada, setUrlFirmada] = useState<string>(() => (necesitaFirma ? '' : directa));
  const [urlDescarga, setUrlDescarga] = useState<string>(() => (necesitaFirma ? '' : directa));
  const [loading, setLoading] = useState<boolean>(necesitaFirma);

  useEffect(() => {
    if (!rawUrl || !rawUrl.trim()) {
      setUrlFirmada('');
      setUrlDescarga('');
      setLoading(false);
      return;
    }
    if (!esRutaArchivoPrivado(rawUrl)) {
      const res = resolverUrlArchivoPrivado(rawUrl);
      setUrlFirmada(res);
      setUrlDescarga(res);
      setLoading(false);
      return;
    }
    let activo = true;
    setLoading(true);
    obtenerUrlArchivoFirmado(rawUrl)
      .then(({ url, urlDescarga: down }) => {
        if (!activo) return;
        setUrlFirmada(url);
        setUrlDescarga(down);
      })
      .catch(() => {
        if (!activo) return;
        setUrlFirmada('');
        setUrlDescarga('');
      })
      .finally(() => {
        if (activo) setLoading(false);
      });
    return () => {
      activo = false;
    };
  }, [rawUrl]);

  return { urlFirmada, urlDescarga, loading };
}
