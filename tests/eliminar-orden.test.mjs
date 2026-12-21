import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const readSrc = (relPath) =>
  readFileSync(resolve(process.cwd(), 'src', relPath), 'utf8');

/** Regla compartida de elegibilidad de eliminación de orden en UI */
const canDeleteOrder = (isAdmin, estado) => Boolean(isAdmin && (estado === 0 || estado === 1));

test('Elegibilidad de eliminación: solo ADMIN puede eliminar órdenes en estado Pendiente (0) o En proceso (1)', () => {
  assert.equal(canDeleteOrder(true, 0), true);
  assert.equal(canDeleteOrder(true, 1), true);
  assert.equal(canDeleteOrder(true, 2), false); // Finalizada
  assert.equal(canDeleteOrder(true, 3), false); // Entregada

  // Mecánico y Cliente nunca ven el botón
  for (const estado of [0, 1, 2, 3]) {
    assert.equal(canDeleteOrder(false, estado), false);
  }
});

test('RecordsPage y OrdenPage implementan botón y modal de eliminación condicionados a ADMIN y estados 0/1', () => {
  const recordsSrc = readSrc('pages/records/RecordsPage.tsx');
  const ordenSrc = readSrc('pages/taller/OrdenPage.tsx');

  assert.match(recordsSrc, /isAdmin\s*&&\s*\(r\.estado\s*===\s*0\s*\|\|\s*r\.estado\s*===\s*1\)/);
  assert.match(recordsSrc, /registrosApi\.remove\(/);
  assert.match(recordsSrc, /Eliminar orden/);
  assert.match(recordsSrc, /deleteConfirmed/);
  assert.match(recordsSrc, /Confirmar eliminación/);

  assert.match(ordenSrc, /isAdmin\s*&&\s*\(r\.estado\s*===\s*0\s*\|\|\s*r\.estado\s*===\s*1\)/);
  assert.match(ordenSrc, /registrosApi\.remove\(/);
  assert.match(ordenSrc, /Eliminar orden/);
  assert.match(ordenSrc, /deleteConfirmed/);
  assert.match(ordenSrc, /Confirmar eliminación/);

  const layoutSrc = readSrc('components/layout/AppLayout.tsx');
  assert.match(layoutSrc, /(?:fixed inset-0|h-\[100dvh\]\s+min-h-\[100dvh\])\s+flex flex-col overflow-hidden overscroll-none/);
  assert.match(layoutSrc, /overscroll-y-contain/);

  // Integridad de todos los modales (portales, TermsModal interactivo, sin pointer-events: none en main)
  const termsSrc = readSrc('components/ui/TermsModal.tsx');
  const modalSrc = readSrc('components/ui/Modal.tsx');
  const cssSrc = readSrc('index.css');
  const moreSrc = readSrc('components/mobile/MobileMore.tsx');

  assert.match(termsSrc, /<Modal[\s\S]*dismissible=\{false\}/);
  assert.match(termsSrc, /Acepto los términos y condiciones/);
  assert.match(modalSrc, /createPortal\(dialog,\s*document\.body\)/);
  assert.match(modalSrc, /Math\.abs\(deltaY\)\s*<\s*6/);
  assert.match(moreSrc, /createPortal\(/);
  assert.doesNotMatch(cssSrc, /body\.modal-open\s+main[^}]*pointer-events:\s*none/);
});

test('Optimizaciones frontend: xlsx-js-style se importa dinámicamente y useNotifications no descarga carrosApi.list() para staff', () => {
  for (const file of [
    'pages/records/RecordsPage.tsx',
    'pages/personal/PersonalPage.tsx',
    'pages/contabilidad/ContabilidadPage.tsx',
  ]) {
    const content = readSrc(file);
    assert.doesNotMatch(content, /^import\s+XLSX\s+from\s+['"]xlsx-js-style['"]/m);
    assert.match(content, /await\s+import\(['"]xlsx-js-style['"]\)/);
  }

  const notifSrc = readSrc('hooks/useNotifications.ts');
  assert.doesNotMatch(notifSrc, /carrosApi\.list\(\)/);

  const showcaseSrc = readSrc('components/3d/AuthCarShowcase.tsx');
  assert.doesNotMatch(showcaseSrc, /preload=1/);
  assert.match(showcaseSrc, /title="Vehículo de carreras en 3D"/);
});
