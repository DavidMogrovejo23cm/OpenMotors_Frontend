/* ─────────────────────────────────────────────
   OpenMotors — Fotos de carros (100% nube)
   La foto se guarda en la BD (columna ruta_imagen_vehiculo, TEXT)
   vía carrosApi.update. Aquí solo se comprime y se decide qué mostrar.
   No se usa almacenamiento local (la app será un APK).
   ───────────────────────────────────────────── */

/** Imagen a mostrar para un carro (la de la BD). */
export function imagenCarro(carro: { ruta_imagen_vehiculo?: string | null }): string | null {
  const r = carro.ruta_imagen_vehiculo;
  if (r && r !== 'Desconocido' && r.trim() !== '') return r;
  return null;
}

const EXT_IMAGEN_REGEX = /\.(jpe?g|png|webp|gif)$/i;

/**
 * Valida que el archivo sea una imagen soportada y no exceda el tamaño máximo.
 * Devuelve un mensaje claro en español si es inválido, o null si es válido.
 */
export function validarArchivoImagen(file: File, maxMb = 10): string | null {
  if (!file) return 'Selecciona un archivo de imagen válido.';
  const esTipoImagen = (file.type ?? '').toLowerCase().startsWith('image/');
  const esExtImagen = EXT_IMAGEN_REGEX.test(file.name ?? '');
  if (!esTipoImagen && !esExtImagen) {
    return 'El archivo seleccionado no es una imagen válida (usa JPG, PNG, WEBP o GIF).';
  }
  if (file.size <= 0) {
    return 'El archivo de imagen está vacío o dañado.';
  }
  const maxBytes = maxMb * 1024 * 1024;
  if (file.size > maxBytes) {
    return `La imagen no debe superar los ${maxMb} MB.`;
  }
  return null;
}

/** Comprime un File a un JPEG base64 pequeño (máx ~720px, calidad 0.7). */
export function comprimirImagen(file: File, maxLado = 720, calidad = 0.7): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      if (typeof dataUrl !== 'string' || !dataUrl) {
        reject(new Error('No se pudo leer el contenido de la imagen seleccionada.'));
        return;
      }
      const img = new Image();
      img.onload = () => {
        if (!img.width || !img.height) {
          reject(new Error('La imagen seleccionada está dañada o no tiene dimensiones válidas.'));
          return;
        }
        const escala = Math.min(1, maxLado / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * escala));
        const h = Math.max(1, Math.round(img.height * escala));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo inicializar el procesador de imagen en este navegador.'));
          return;
        }
        try {
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', calidad));
        } catch (e) {
          reject(
            e instanceof Error
              ? e
              : new Error('No se pudo comprimir la imagen seleccionada.'),
          );
        }
      };
      img.onerror = () =>
        reject(
          new Error(
            'No se pudo decodificar la imagen. Verifica que sea un archivo JPG, PNG, WEBP o GIF válido.',
          ),
        );
      img.src = dataUrl;
    };
    reader.onerror = () =>
      reject(new Error('No se pudo leer el archivo de imagen seleccionado.'));
    reader.readAsDataURL(file);
  });
}
