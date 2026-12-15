/* ─────────────────────────────────────────────
   OpenMotors — Respaldo local de BarcodeDetector (ZXing WASM)
   Permite escanear códigos de barras en iPhone/iOS (Safari, Brave, Chrome WebKit)
   y navegadores sin BarcodeDetector nativo, sirviendo el .wasm desde el mismo
   servidor LAN sin depender de internet ni CDNs externos.
   ───────────────────────────────────────────── */

import { BarcodeDetector, prepareZXingModule } from 'barcode-detector/ponyfill';
import zxingWasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import type { BarcodeDetectorConstructor } from './barcodeScanner';

let initPromise: Promise<void> | null = null;

export async function loadLocalBarcodeDetector(): Promise<BarcodeDetectorConstructor> {
  if (!initPromise) {
    initPromise = prepareZXingModule({
      overrides: {
        locateFile: (path: string, prefix: string) =>
          path.endsWith('.wasm') ? zxingWasmUrl : prefix + path,
      },
      fireImmediately: true,
    })
      .then(() => undefined)
      .catch((error) => {
        initPromise = null;
        throw error;
      });
  }
  await initPromise;
  return BarcodeDetector as unknown as BarcodeDetectorConstructor;
}
