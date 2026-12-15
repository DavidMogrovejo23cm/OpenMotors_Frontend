/** Lector local de códigos: identifica una etiqueta, nunca registra movimientos. */
export const INVENTORY_BARCODE_FORMATS = [
  'ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'code_93', 'itf', 'codabar',
] as const;

type Barcode = { rawValue: string };
export interface BarcodeDetectorConstructor {
  new (options: { formats: string[] }): { detect(source: HTMLVideoElement): Promise<Barcode[]> };
  getSupportedFormats(): Promise<readonly string[]>;
}
interface ScannerEnvironment {
  secureContext: boolean;
  Detector?: BarcodeDetectorConstructor;
  loadFallbackDetector?: () => Promise<BarcodeDetectorConstructor | undefined>;
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  schedule: (callback: () => void, delay: number) => ReturnType<typeof setTimeout>;
  cancel: (id: ReturnType<typeof setTimeout>) => void;
  onMultipleDetected?: (codes: string[]) => void;
}

export interface ResultadoValidacionCodigo {
  valido: boolean;
  normalizado: string;
  formato: 'EAN_13' | 'EAN_8' | 'UPC_A' | 'ALFANUMERICO' | 'INVALIDO';
  advertencia?: string;
  error?: string;
}

/** Limpia espacios de borde y saltos de línea del pegado o lector USB sin alterar ceros a la izquierda ni Code 128. */
export function limpiarCodigoEscaneado(raw: string): string {
  return (raw ?? '').trim();
}

/** Verifica dígito de control GS1 (Módulo 10) para EAN-8, UPC-A (12) y EAN-13. */
export function verificarDigitoControlGS1(codigo: string): boolean | null {
  const limpio = limpiarCodigoEscaneado(codigo);
  if (!/^\d+$/.test(limpio) || ![8, 12, 13].includes(limpio.length)) return null;
  const digitos = limpio.split('').map(Number);
  const verificador = digitos[digitos.length - 1];
  let suma = 0;
  for (let idx = 0; idx < digitos.length - 1; idx += 1) {
    const posDesdeDerecha = digitos.length - 2 - idx;
    suma += digitos[idx] * (posDesdeDerecha % 2 === 0 ? 3 : 1);
  }
  const esperado = (10 - (suma % 10)) % 10;
  return esperado === verificador;
}

function tieneCaracterControl(texto: string): boolean {
  for (let i = 0; i < texto.length; i += 1) {
    const code = texto.charCodeAt(i);
    if (code <= 31 || code === 127) return true;
  }
  return false;
}

/** Valida formato del código de barras conservando ceros a la izquierda y códigos alfanuméricos Code 128/39. */
export function validarFormatoCodigoBarras(raw: string): ResultadoValidacionCodigo {
  const normalizado = limpiarCodigoEscaneado(raw);
  if (!normalizado) {
    return { valido: false, normalizado: '', formato: 'INVALIDO', error: 'Ingresa o escanea un código de barras.' };
  }
  if (tieneCaracterControl(normalizado) || /\s/.test(normalizado)) {
    return { valido: false, normalizado, formato: 'INVALIDO', error: 'El código de barras no debe contener espacios ni caracteres de control.' };
  }
  if (normalizado.length < 3 || normalizado.length > 100) {
    return { valido: false, normalizado, formato: 'INVALIDO', error: 'El código de barras debe tener entre 3 y 100 caracteres.' };
  }
  if (/^\d+$/.test(normalizado)) {
    const check = verificarDigitoControlGS1(normalizado);
    if (normalizado.length === 13) {
      return check
        ? { valido: true, normalizado, formato: 'EAN_13' }
        : { valido: true, normalizado, formato: 'EAN_13', advertencia: 'El dígito de control EAN-13 no coincide; verifica la etiqueta.' };
    }
    if (normalizado.length === 12) {
      return check
        ? { valido: true, normalizado, formato: 'UPC_A' }
        : { valido: true, normalizado, formato: 'UPC_A', advertencia: 'El dígito de control UPC-A no coincide; verifica la etiqueta.' };
    }
    if (normalizado.length === 8) {
      return check
        ? { valido: true, normalizado, formato: 'EAN_8' }
        : { valido: true, normalizado, formato: 'EAN_8', advertencia: 'El dígito de control EAN-8 no coincide; verifica la etiqueta.' };
    }
  }
  return { valido: true, normalizado, formato: 'ALFANUMERICO' };
}

export function barcodeCameraError(error: unknown): string {
  const name = (error as { name?: string })?.name;
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') return 'Permite el acceso a la cámara en los ajustes del navegador y vuelve a intentar.';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'No se encontró una cámara en este dispositivo.';
  if (name === 'NotReadableError' || name === 'TrackStartError') return 'La cámara está ocupada. Cierra otras aplicaciones que la estén usando e inténtalo otra vez.';
  return error instanceof Error ? error.message : 'No se pudo iniciar la cámara. Puedes escribir el código manualmente.';
}

export function startBarcodeScanner(
  video: HTMLVideoElement,
  onRead: (code: string) => void,
  onError: (error: unknown) => void,
  overrides: Partial<ScannerEnvironment> = {},
) {
  const hasDetectorOverride = Object.prototype.hasOwnProperty.call(overrides, 'Detector');
  const env: ScannerEnvironment = {
    secureContext: globalThis.isSecureContext === true,
    Detector: (globalThis as typeof globalThis & { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector,
    loadFallbackDetector: () => import('./barcodeFallback').then(mod => mod.loadLocalBarcodeDetector()),
    getUserMedia: globalThis.navigator?.mediaDevices?.getUserMedia?.bind(globalThis.navigator.mediaDevices),
    schedule: (fn, delay) => setTimeout(fn, delay), cancel: id => clearTimeout(id), ...overrides,
  };
  let stopped = false;
  let stream: MediaStream | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    stopped = true;
    if (timer !== undefined) env.cancel(timer);
    stream?.getTracks().forEach(track => track.stop());
    if (stream && video.srcObject === stream) { video.pause(); video.srcObject = null; }
    stream = undefined;
  };
  const ready = (async () => {
    try {
      if (!env.secureContext) throw new Error('Abre la aplicación mediante HTTPS para usar la cámara del teléfono.');
      if (!env.getUserMedia) {
        throw new Error('Este navegador no admite el acceso a la cámara aquí. En iPhone verifica que el certificado HTTPS sea confiable o escribe el código manualmente.');
      }
      let Detector = env.Detector;
      if (!Detector && !hasDetectorOverride && env.loadFallbackDetector) {
        try {
          Detector = await env.loadFallbackDetector();
        } catch {
          Detector = undefined;
        }
        if (stopped) return;
      }
      if (!Detector) throw new Error('Este navegador no admite el lector de cámara. Puedes escribir el código manualmente.');
      const supported = await Detector.getSupportedFormats();
      if (stopped) return;
      const formats = INVENTORY_BARCODE_FORMATS.filter(format => supported.includes(format));
      if (!formats.length) throw new Error('Este dispositivo no admite los formatos de código de barras del inventario. Puedes escribir el código manualmente.');
      const detector = new Detector({ formats });
      const acquired = await env.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      if (stopped) { acquired.getTracks().forEach(track => track.stop()); return; }
      stream = acquired;
      video.srcObject = stream;
      await video.play();
      if (stopped) return;
      const scan = async () => {
        if (stopped) return;
        try {
          const hasFrameDimensions = (video.videoWidth ?? 1) > 0 && (video.videoHeight ?? 1) > 0;
          if (video.readyState >= 2 && hasFrameDimensions) {
            const results = await detector.detect(video);
            if (stopped) return;
            const unicos = Array.from(
              new Set(results.map(result => limpiarCodigoEscaneado(result.rawValue ?? '')).filter(Boolean)),
            );
            if (unicos.length > 1) {
              env.onMultipleDetected?.(unicos);
              timer = env.schedule(() => { void scan(); }, 250);
              return;
            }
            const code = unicos[0];
            if (code) { stop(); onRead(code); return; }
          }
          timer = env.schedule(() => { void scan(); }, 180);
        } catch (error) {
          if (!stopped) { stop(); onError(error); }
        }
      };
      void scan();
    } catch (error) {
      if (!stopped) { stop(); throw error; }
    }
  })();
  return { stop, ready };
}
