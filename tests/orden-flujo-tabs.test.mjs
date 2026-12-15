import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { resolveNextOrderTab, sanitizeNumericInput, filtrarRepuestosOrden } from '../src/lib/ordenFormHelpers.ts';
import { construirPredictivoSimple, recalcularPredictivoConKm } from '../src/lib/predictivoSimple.ts';

test('resolveNextOrderTab avanza automáticamente Ingreso -> Trabajo -> Presupuesto -> Cierre al completar cada fase', () => {
  // Ingreso todavía incompleto (solo recepción, falta diagnóstico) no cambia de pestaña
  assert.equal(
    resolveNextOrderTab(
      'ingreso',
      { ingreso: false, trabajo: false, presupuesto: false, cierre: false },
      { ingreso: false, trabajo: false, presupuesto: false, cierre: false },
    ),
    null,
  );

  // Ingreso recién completado -> pasa automáticamente a Trabajo
  assert.equal(
    resolveNextOrderTab(
      'ingreso',
      { ingreso: false, trabajo: false, presupuesto: false, cierre: false },
      { ingreso: true, trabajo: false, presupuesto: false, cierre: false },
    ),
    'trabajo',
  );

  // Trabajo recién completado (primer avance) -> pasa automáticamente a Presupuesto
  assert.equal(
    resolveNextOrderTab(
      'trabajo',
      { ingreso: true, trabajo: false, presupuesto: false, cierre: false },
      { ingreso: true, trabajo: true, presupuesto: false, cierre: false },
    ),
    'presupuesto',
  );

  // Presupuesto recién aprobado (con Trabajo ya listo) -> pasa automáticamente a Cierre
  assert.equal(
    resolveNextOrderTab(
      'presupuesto',
      { ingreso: true, trabajo: true, presupuesto: false, cierre: false },
      { ingreso: true, trabajo: true, presupuesto: true, cierre: false },
    ),
    'cierre',
  );

  // Cierre es la última pestaña -> permanece en Cierre
  assert.equal(
    resolveNextOrderTab(
      'cierre',
      { ingreso: true, trabajo: true, presupuesto: true, cierre: false },
      { ingreso: true, trabajo: true, presupuesto: true, cierre: true },
    ),
    null,
  );
});

test('resolveNextOrderTab respeta el orden si Presupuesto se aprueba antes de Trabajo y no interrumpe fases ya completadas', () => {
  // Si se aprueba Presupuesto antes de registrar Trabajo -> pasa a Trabajo
  assert.equal(
    resolveNextOrderTab(
      'presupuesto',
      { ingreso: true, trabajo: false, presupuesto: false, cierre: false },
      { ingreso: true, trabajo: false, presupuesto: true, cierre: false },
    ),
    'trabajo',
  );

  // Luego, al completar Trabajo con Presupuesto ya aprobado -> salta directo a Cierre
  assert.equal(
    resolveNextOrderTab(
      'trabajo',
      { ingreso: true, trabajo: false, presupuesto: true, cierre: false },
      { ingreso: true, trabajo: true, presupuesto: true, cierre: false },
    ),
    'cierre',
  );

  // Agregar un segundo avance cuando Trabajo ya estaba completo -> no saca al usuario de Trabajo
  assert.equal(
    resolveNextOrderTab(
      'trabajo',
      { ingreso: true, trabajo: true, presupuesto: false, cierre: false },
      { ingreso: true, trabajo: true, presupuesto: false, cierre: false },
    ),
    null,
  );
});

test('ProfilesPage ya no muestra la pestaña/card Sin rol', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/pages/profiles/ProfilesPage.tsx'), 'utf8');
  assert.doesNotMatch(src, /SINROL/);
  assert.doesNotMatch(src, /label:\s*["']Sin rol["']/);
});

test('sanitizeNumericInput elimina ceros iniciales pegados y permite borrar o escribir decimales', () => {
  assert.equal(sanitizeNumericInput('0100', true), '100');
  assert.equal(sanitizeNumericInput('05', false), '5');
  assert.equal(sanitizeNumericInput('00', true), '0');
  assert.equal(sanitizeNumericInput('', true), '');
  assert.equal(sanitizeNumericInput('0.50', true), '0.50');
  assert.equal(sanitizeNumericInput('.75', true), '0.75');
  assert.equal(sanitizeNumericInput('012,50', true), '12.50');
});

test('recalcularPredictivoConKm actualiza desgaste y estado en vivo al cambiar kilometraje de ingreso', () => {
  const [base] = construirPredictivoSimple([
    {
      tipo: 'CAMBIO_ACEITE',
      registrado: true,
      intervaloKm: 5000,
      ultimoCambioKm: 50000,
      proximoCambioKm: 55000,
      kmRestante: 4000,
      kmExcedido: 0,
      porcentajeDesgaste: 20,
      estado: 'OK',
      aceiteUtilizado: 'Castrol 5W-30',
    },
  ]);

  const proximo = recalcularPredictivoConKm(base, 54600);
  assert.equal(proximo.estado, 'PROXIMO');
  assert.equal(proximo.kmRestante, 400);
  assert.equal(proximo.porcentaje, 92);

  const vencido = recalcularPredictivoConKm(base, 56200);
  assert.equal(vencido.estado, 'VENCIDO');
  assert.equal(vencido.kmExcedido, 1200);
  assert.equal(vencido.porcentaje, 100);
  assert.match(vencido.resumen, /Vencido por/);
});

test('filtrarRepuestosOrden sugiere 3 opciones iniciales y busca por código de barras, código personal o nombre', () => {
  const catalogo = [
    { id_producto: 1, nombre: 'Filtro de aceite Bosch', codigo_personal: 'FIL-01', codigo_barras: '786100000001', pvp: 12, stock: 8, stock_reservado: 0, activo: true },
    { id_producto: 2, nombre: 'Aceite 5W-30 Motul', codigo_personal: 'ACE-5W30', codigo_barras: '786100000002', pvp: 45, stock: 15, stock_reservado: 0, activo: true },
    { id_producto: 3, nombre: 'Pastillas de freno', codigo_personal: 'PAS-20', codigo_barras: '786100000003', pvp: 38, stock: 4, stock_reservado: 0, activo: true },
    { id_producto: 4, nombre: 'Bujía NGK Iridium', codigo_personal: 'BUJ-09', codigo_barras: '786100000004', pvp: 14, stock: 20, stock_reservado: 0, activo: true },
    { id_producto: 5, nombre: 'Inactivo', codigo_personal: 'INA-01', codigo_barras: '786100000005', pvp: 10, stock: 99, stock_reservado: 0, activo: false },
  ];

  const sugerencias = filtrarRepuestosOrden(catalogo, '', { modo: 'agregar' });
  assert.equal(sugerencias.length, 3);
  assert.deepEqual(sugerencias.map(p => p.id_producto), [4, 2, 1]);

  const porBarras = filtrarRepuestosOrden(catalogo, '786100000003', { modo: 'agregar' });
  assert.equal(porBarras.length, 1);
  assert.equal(porBarras[0].id_producto, 3);

  const porPersonal = filtrarRepuestosOrden(catalogo, 'ACE-5W30', { modo: 'agregar' });
  assert.equal(porPersonal.length, 1);
  assert.equal(porPersonal[0].id_producto, 2);

  const porNombre = filtrarRepuestosOrden(catalogo, 'bosch', { modo: 'agregar' });
  assert.equal(porNombre.length, 1);
  assert.equal(porNombre[0].id_producto, 1);
});
