import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  resolveNextOrderTab,
  sanitizeNumericInput,
  filtrarRepuestosOrden,
  construirResumenCierreOrden,
  construirDesgloseCobroOrden,
  parseHorasEstimadas,
  parseHorasRequeridas,
} from '../src/lib/ordenFormHelpers.ts';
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

test('construirResumenCierreOrden consolida diagnóstico, avances, repuestos, tareas, daños y recomendaciones y bloquea calidad con tareas pendientes', () => {
  const baseFlow = {
    registro: { id_registro: 10, estado: 1 },
    recepcion: { id_recepcion: 1, completa: true, faltantes: [], kilometraje: 42000, nivel_combustible: '1/2' },
    diagnosticos: [
      {
        id_diagnostico: 1,
        fecha: '2026-12-15T10:00:00',
        origen_diagnostico: 'AMBOS',
        observaciones_generales: 'Desgaste en pastillas delanteras y purga de frenos',
        escaner_utilizado: 'Launch X431',
        codigos_dtc: 'C0035',
        detalles: [{ parte: 'Pastillas', estado: 'MALO', observacion: '2 mm' }],
      },
    ],
    presupuestos: [
      {
        id_presupuesto: 2,
        numero_presupuesto: 'PRE-0002',
        estado: 'APROBADO_TOTAL',
        total_presupuestado: 135,
        total_aprobado: 135,
        items: [
          { id_item: 1, descripcion: 'Purgar frenos', tipo_item: 'MANO_OBRA', cantidad: 1, precio_unitario: 100, subtotal: 100, estado_aprobacion: 'APROBADO' },
          { id_item: 2, descripcion: 'Líquido de frenos', tipo_item: 'REPUESTO', cantidad: 1, precio_unitario: 15, subtotal: 15, estado_aprobacion: 'APROBADO', id_producto: 3 },
          { id_item: 3, descripcion: 'Tornillo purga externo', tipo_item: 'REPUESTO', cantidad: 2, precio_unitario: 10, subtotal: 20, estado_aprobacion: 'APROBADO' },
        ],
      },
    ],
    reservas: [],
    repuestos_consumidos: [
      { id_producto: 3, nombre: 'Líquido de frenos', cantidad_consumida: 1, unidad_medida: 'u.', pvp_unitario: 15, subtotal_estimado: 15 },
    ],
    trabajos: [
      { id_trabajo: 1, id_registro: 10, titulo: 'Purgar línea delantera', tipo: 'SOLICITADO', orden_lista: 1, estado: 'COMPLETADO', es_adicional: false },
      { id_trabajo: 2, id_registro: 10, titulo: 'Revisar freno de mano', tipo: 'ADICIONAL', orden_lista: 2, estado: 'PENDIENTE', es_adicional: true },
    ],
    bitacoras: [
      { id_bitacora: 1, fecha: '2026-12-15T11:30:00', descripcion_trabajo: 'Purga completa', horas_trabajadas: 1.5, nombre_mecanico: 'Carlos' },
    ],
    danos: [
      { id_dano: 1, descripcion: 'Manguera fisurada', costo_estimado: 25, estado: 'PENDIENTE' },
    ],
    recomendaciones: [
      { id_recomendacion: 1, id_registro: 10, id_vehiculo: 1, prioridad: 'URGENTE', descripcion: 'Cambiar discos en 5000 km' },
    ],
    controles: [],
    entrega: null,
  };

  // Con tarea PENDIENTE y daño PENDIENTE -> bloquea control de calidad
  const bloqueado = construirResumenCierreOrden(baseFlow);
  assert.equal(bloqueado.diagnostico.registrado, true);
  assert.equal(bloqueado.diagnostico.origen, 'Criterio técnico y escáner');
  assert.equal(bloqueado.avances.total, 1);
  assert.equal(bloqueado.avances.horasTotales, 1.5);
  assert.equal(bloqueado.repuestos.seUtilizaron, true);
  assert.equal(bloqueado.repuestos.items.length, 2);
  assert.equal(bloqueado.tareas.avisoTipo, 'BLOQUEO_ABIERTAS');
  assert.equal(bloqueado.tareas.pendientes, 1);
  assert.equal(bloqueado.danos.pendientes, 1);
  assert.equal(bloqueado.recomendaciones.urgentes, 1);
  assert.equal(bloqueado.puedeGuardarCalidad, false);
  assert.deepEqual(bloqueado.bloqueosCalidad.map(b => b.codigo), ['TAREAS_ABIERTAS', 'DANOS_PENDIENTES']);

  // Cuando la tarea se cancela y el daño se aprueba -> avisa cancelación y habilita control de calidad
  const listoConCancelada = construirResumenCierreOrden({
    ...baseFlow,
    trabajos: [
      { ...baseFlow.trabajos[0], estado: 'COMPLETADO' },
      { ...baseFlow.trabajos[1], estado: 'CANCELADO' },
    ],
    danos: [{ ...baseFlow.danos[0], estado: 'APROBADO' }],
  });
  assert.equal(listoConCancelada.tareas.avisoTipo, 'CON_CANCELADAS');
  assert.match(listoConCancelada.tareas.avisoTexto, /1 completada y 1 cancelada/);
  assert.equal(listoConCancelada.puedeGuardarCalidad, true);

  // Cuando todas están completadas -> aviso COMPLETADAS
  const todasCompletadas = construirResumenCierreOrden({
    ...baseFlow,
    trabajos: [
      { ...baseFlow.trabajos[0], estado: 'COMPLETADO' },
      { ...baseFlow.trabajos[1], estado: 'COMPLETADO' },
    ],
    danos: [],
  });
  assert.equal(todasCompletadas.tareas.avisoTipo, 'COMPLETADAS');
  assert.equal(todasCompletadas.puedeGuardarCalidad, true);

  // Desglose de costos para 2. Cobro incluye mano de obra, repuestos y daños adicionales aprobados
  const desglose = construirDesgloseCobroOrden({
    ...baseFlow,
    danos: [{ ...baseFlow.danos[0], estado: 'APROBADO', costo_estimado: 16 }],
  });
  assert.equal(desglose.subtotalManoObra, 100);
  assert.equal(desglose.subtotalRepuestos, 35);
  assert.equal(desglose.subtotalDanos, 16);
  assert.equal(desglose.totalCalculado, 151);
  assert.equal(desglose.lineas.length, 4);
});

test('parseHorasRequeridas y parseHorasEstimadas rechazan 0 y negativos pero aceptan decimales como 0.30, 1 y 2', () => {
  assert.equal(parseHorasRequeridas('').ok, false);
  assert.equal(parseHorasRequeridas('0').ok, false);
  assert.equal(parseHorasRequeridas('0.00').ok, false);
  assert.equal(parseHorasRequeridas('-1').ok, false);
  assert.equal(parseHorasRequeridas('-0.30').ok, false);

  assert.deepEqual(parseHorasRequeridas('0.30'), { ok: true, value: 0.3 });
  assert.deepEqual(parseHorasRequeridas('0,30'), { ok: true, value: 0.3 });
  assert.deepEqual(parseHorasRequeridas('1'), { ok: true, value: 1 });
  assert.deepEqual(parseHorasRequeridas('2.5'), { ok: true, value: 2.5 });

  assert.deepEqual(parseHorasEstimadas(''), { ok: true, value: null });
  assert.equal(parseHorasEstimadas('0').ok, false);
  assert.equal(parseHorasEstimadas('-0.5').ok, false);
  assert.deepEqual(parseHorasEstimadas('0.30'), { ok: true, value: 0.3 });
});
