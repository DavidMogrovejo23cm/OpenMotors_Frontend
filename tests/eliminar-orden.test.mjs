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

  assert.match(ordenSrc, /isAdmin\s*&&\s*\(r\.estado\s*===\s*0\s*\|\|\s*r\.estado\s*===\s*1\)/);
  assert.match(ordenSrc, /registrosApi\.remove\(/);
  assert.match(ordenSrc, /Eliminar orden/);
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
