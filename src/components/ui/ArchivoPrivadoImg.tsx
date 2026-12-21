import { useState, type ImgHTMLAttributes, type ReactNode } from 'react';
import { useArchivoPrivadoUrl } from '../../hooks/useArchivoPrivadoUrl';

export interface ArchivoPrivadoImgProps
  extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt'> {
  src?: string | null;
  alt: string;
  className?: string;
  fallback?: ReactNode;
}

export function ArchivoPrivadoImg({
  src,
  alt,
  className,
  fallback = null,
  onError,
  ...imgProps
}: ArchivoPrivadoImgProps) {
  const { urlFirmada, loading } = useArchivoPrivadoUrl(src);
  const [erroredUrl, setErroredUrl] = useState<string | null>(null);

  const hasError = Boolean(urlFirmada && erroredUrl === urlFirmada);

  if (!src || !src.trim() || loading || !urlFirmada || hasError) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={urlFirmada}
      alt={alt}
      className={className}
      onError={(e) => {
        setErroredUrl(urlFirmada);
        onError?.(e);
      }}
      {...imgProps}
    />
  );
}

export default ArchivoPrivadoImg;
