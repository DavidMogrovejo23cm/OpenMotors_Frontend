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
  calcularTotalPresupuestoBorrador,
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

test('filtrarRepuestosOrden sugiere 3 opciones iniciales, exige mínimo 3 caracteres y busca por código o nombre', () => {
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

  // Con 1 o 2 caracteres aún no filtra y devuelve las mismas sugerencias iniciales
  assert.deepEqual(
    filtrarRepuestosOrden(catalogo, 'b', { modo: 'agregar' }).map(p => p.id_producto),
    [4, 2, 1],
  );
  assert.deepEqual(
    filtrarRepuestosOrden(catalogo, 'bo', { modo: 'agregar' }).map(p => p.id_producto),
    [4, 2, 1],
  );
  assert.deepEqual(
    filtrarRepuestosOrden(catalogo, '  fi ', { modo: 'agregar' }).map(p => p.id_producto),
    [4, 2, 1],
  );

  // Con 3 o más caracteres sí filtra
  const porTresChars = filtrarRepuestosOrden(catalogo, 'bos', { modo: 'agregar' });
  assert.equal(porTresChars.length, 1);
  assert.equal(porTresChars[0].id_producto, 1);

  const porBarras = filtrarRepuestosOrden(catalogo, '786100000003', { modo: 'agregar' });
  assert.equal(porBarras.length, 1);
  assert.equal(porBarras[0].id_producto, 3);

  const porPersonal = filtrarRepuestosOrden(catalogo, 'ACE-5W30', { modo: 'agregar' });
  assert.equal(porPersonal.length, 1);
  assert.equal(porPersonal[0].id_producto, 2);

  const porNombre = filtrarRepuestosOrden(catalogo, 'bosch', { modo: 'agregar' });
  assert.equal(porNombre.length, 1);
  assert.equal(porNombre[0].id_producto, 1);

  const modalSrc = readFileSync(resolve(process.cwd(), 'src/components/taller/RepuestosOrdenModal.tsx'), 'utf8');
  assert.match(modalSrc, /<SearchMinHint\s+query=\{codigo\}/);
  assert.match(modalSrc, /hasMinSearch\(/);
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

test('construirResumenCierreOrden permite calidad/cobro/entrega cuando el último presupuesto fue RECHAZADO', () => {
  const flowRechazado = {
    registro: { id_registro: 25, estado: 1 },
    recepcion: { id_recepcion: 1, completa: true, faltantes: [], kilometraje: 32000, nivel_combustible: '1/2' },
    diagnosticos: [
      {
        id_diagnostico: 9,
        fecha: '2026-12-20T09:00:00',
        origen_diagnostico: 'CRITERIO_TECNICO',
        observaciones_generales: 'Fuga detectada en bomba',
        detalles: [],
      },
    ],
    presupuestos: [
      {
        id_presupuesto: 12,
        numero_presupuesto: 'PRE-0012',
        estado: 'RECHAZADO',
        total_presupuestado: 180,
        total_aprobado: 20,
        items: [
          { id_item: 1, descripcion: 'Cambio de bomba', tipo_item: 'MANO_OBRA', cantidad: 1, precio_unitario: 180, subtotal: 180, estado_aprobacion: 'RECHAZADO' },
        ],
      },
    ],
    reservas: [],
    repuestos_consumidos: [],
    trabajos: [],
    bitacoras: [],
    danos: [],
    recomendaciones: [],
    controles: [],
    entrega: null,
  };

  const resumen = construirResumenCierreOrden(flowRechazado);
  assert.equal(resumen.puedeGuardarCalidad, true);
  assert.deepEqual(resumen.bloqueosCalidad, []);

  const desglose = construirDesgloseCobroOrden(flowRechazado);
  assert.equal(desglose.totalCalculado, 20);
});

test('calcularTotalPresupuestoBorrador resta descuento sin sumar costo_diagnostico ni bajar de cero', () => {
  assert.equal(calcularTotalPresupuestoBorrador(150, 20), 130);
  assert.equal(calcularTotalPresupuestoBorrador(100, 150), 0);
  assert.equal(calcularTotalPresupuestoBorrador(99.99, 0.09), 99.9);
});

test('OrdenPage y Evidencia habilitan edición en escritorio, controlan firma pendiente, filtran selects y protegen cambio de tab', () => {
  const ordenSrc = readFileSync(resolve(process.cwd(), 'src/pages/taller/OrdenPage.tsx'), 'utf8');
  const evidenciaSrc = readFileSync(resolve(process.cwd(), 'src/components/taller/Evidencia.tsx'), 'utf8');

  // Botones Editar en tareas, avances y recepción no deben depender de mobile &&
  assert.doesNotMatch(ordenSrc, /mobile\s*&&\s*canWork[\s\S]{0,120}om-edit/);
  assert.doesNotMatch(ordenSrc, /mobile\s*&&\s*puedeEliminarAvance/);
  assert.doesNotMatch(ordenSrc, /mobile\s*&&\s*editReception/);
  assert.doesNotMatch(ordenSrc, /mobile\s*&&\s*reception\s*&&\s*r\.estado\s*===\s*0/);

  // Firma expone onPendingChange y OrdenPage bloquea Guardar recepción mientras firmaPendiente
  assert.match(evidenciaSrc, /onPendingChange\?:\s*\(pending:\s*boolean\)\s*=>\s*void/);
  assert.match(ordenSrc, /onPendingChange=\{setFirmaPendiente\}/);
  assert.match(ordenSrc, /disabled=\{busy\s*\|\|\s*firmaPendiente\}/);

  // Filtros de selects y preservación de opciones actuales/inactivas
  assert.match(ordenSrc, /name="producto"[\s\S]{0,200}productos[\s\S]{0,60}\.filter\(p\s*=>\s*p\.activo\s*!==\s*false\)/);
  assert.match(ordenSrc, /preserveCurrentMechanic/);
  assert.match(ordenSrc, /missingSelected/);

  // Protección ante cambio de tab con cambios no guardados
  assert.match(ordenSrc, /handleSelectTab/);
  assert.match(ordenSrc, /data-unsaved-guard/);
});

test('RecordsPage, DiagnosticoPage, AlertasPage y FacturaEditor cumplen filtros, búsquedas y paridad móvil', () => {
  const recordsSrc = readFileSync(resolve(process.cwd(), 'src/pages/records/RecordsPage.tsx'), 'utf8');
  const diagSrc = readFileSync(resolve(process.cwd(), 'src/pages/diagnostico/DiagnosticoPage.tsx'), 'utf8');
  const alertasSrc = readFileSync(resolve(process.cwd(), 'src/pages/alertas/AlertasPage.tsx'), 'utf8');
  const facturaSrc = readFileSync(resolve(process.cwd(), 'src/components/registros/FacturaEditor.tsx'), 'utf8');

  // RecordsPage: matchesSearch en plateMatches, setPage(1) en searchParams y Limpiar filtros, paridad móvil
  assert.match(recordsSrc, /plateMatches\s*=[\s\S]{0,160}matchesSearch\(plateQuery,\s*\[m\.placa\]\)/);
  assert.match(recordsSrc, /setEstadoFlt\(Number\(estParam\)\);\s*setPage\(1\);/);
  assert.match(recordsSrc, /setDateFlt\('todo'\);\s*setPage\(1\);[\s\S]*setDateFlt\('todo'\);\s*setPage\(1\);/);
  const mobileSection = recordsSrc.slice(
    recordsSrc.indexOf('Vista móvil en tarjetas'),
    recordsSrc.indexOf('Tabla (escritorio)'),
  );
  assert.match(mobileSection, /openHistory\(r\.nombre_cliente!\)/);
  assert.match(mobileSection, /!r\.flujo_integrado/);
  assert.match(mobileSection, /abrirFactura\(r,\s*false\)/);

  // DiagnosticoPage: matchesSearch en buscador de vehículos
  assert.match(diagSrc, /matchesSearch\(busqueda,\s*\[m\.placa,\s*m\.marca,\s*m\.modelo\]\)/);

  // AlertasPage: botón Limpiar filtros en estado vacío
  assert.match(alertasSrc, /search\.trim\(\)\s*!==\s*''\s*\|\|\s*filter\s*!==\s*'all'/);
  assert.match(alertasSrc, /Limpiar filtros/);

  // FacturaEditor: opción explícita cuando categoria === ''
  assert.match(facturaSrc, /i\.categoria\s*===\s*''\s*&&\s*<option value="">Sin categoría<\/option>/);
});

test('MetodologiaPage, IntervalosMantenimientoPage, EmailVerificationPage y App.tsx mantienen rutas, type=button y contraste', () => {
  const metSrc = readFileSync(resolve(process.cwd(), 'src/pages/metodologia/MetodologiaPage.tsx'), 'utf8');
  const intSrc = readFileSync(resolve(process.cwd(), 'src/pages/settings/IntervalosMantenimientoPage.tsx'), 'utf8');
  const emailSrc = readFileSync(resolve(process.cwd(), 'src/pages/auth/EmailVerificationPage.tsx'), 'utf8');
  const appSrc = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');

  // Todos los <button> en MetodologiaPage e IntervalosMantenimientoPage tienen type="button"
  for (const src of [metSrc, intSrc]) {
    const buttons = src.match(/<button\b[^>]*>/g) ?? [];
    assert.ok(buttons.length > 0);
    for (const btn of buttons) {
      assert.match(btn, /type="button"/);
    }
  }

  // Rutas registradas en App.tsx bajo RequireRole admin/mecanico
  assert.match(appSrc, /path="\/metodologia"\s+element=\{<MetodologiaPage\s*\/>\}/);
  assert.match(appSrc, /path="\/ajustes\/intervalos"\s+element=\{<IntervalosMantenimientoPage\s*\/>\}/);

  // Contraste en tema claro en IntervalosMantenimientoPage (sin text-white/20 o text-white/30 fijos)
  assert.doesNotMatch(intSrc, /text-white\/20|text-white\/30/);

  // EmailVerificationPage no re-exporta RegisterPage y ofrece pantalla informativa
  assert.doesNotMatch(emailSrc, /from '\.\/RegisterPage'/);
  assert.match(emailSrc, /to="\/login"/);
});

test('Correcciones de revisión independiente: printOrder seguro, Firma sin flush en unmount, validaciones km, teclado y recarga de intervalos', () => {
  const evidenciaSrc = readFileSync(resolve(process.cwd(), 'src/components/taller/Evidencia.tsx'), 'utf8');
  const ordenSrc = readFileSync(resolve(process.cwd(), 'src/pages/taller/OrdenPage.tsx'), 'utf8');
  const recordsSrc = readFileSync(resolve(process.cwd(), 'src/pages/records/RecordsPage.tsx'), 'utf8');
  const diagSrc = readFileSync(resolve(process.cwd(), 'src/pages/diagnostico/DiagnosticoPage.tsx'), 'utf8');
  const metSrc = readFileSync(resolve(process.cwd(), 'src/pages/metodologia/MetodologiaPage.tsx'), 'utf8');
  const intSrc = readFileSync(resolve(process.cwd(), 'src/pages/settings/IntervalosMantenimientoPage.tsx'), 'utf8');

  // 1. printOrder envuelto en try/catch/finally y verifica !w.closed antes de w.print()
  assert.match(recordsSrc, /const printOrder = async[\s\S]*?try\s*\{[\s\S]*?if\s*\(w\.closed\)\s*return;[\s\S]*?if\s*\(!w\.closed\)\s*w\.print\(\);[\s\S]*?finally\s*\{[\s\S]*?setPrintingId\(null\);/);

  // 2. Firma no flushea en unmount, protege onChange con mountedRef, sincroniza value -> '' y tiene key por orderId
  assert.doesNotMatch(evidenciaSrc, /blobToFlush|latestBlobRef/);
  assert.match(evidenciaSrc, /if\s*\(mountedRef\.current\)\s*\{\s*onChangeRef\.current\(url\);/);
  assert.match(evidenciaSrc, /else if\s*\(prev\s*&&\s*!value\)/);
  assert.match(ordenSrc, /key=\{`firma-rec-\$\{orderId\}-/);
  assert.match(ordenSrc, /key=\{`firma-entrega-\$\{orderId\}`\}/);

  // 3. DiagnosticoPage rechaza kmIngreso vacío
  assert.match(diagSrc, /kmIngreso\.trim\(\)\s*===\s*''\s*\|\|\s*!Number\.isInteger\(km\)\s*\|\|\s*km\s*<\s*0/);

  // 4. OrdenPage limpia trabajoFoto y danoFoto al descartar cambios saliendo de tab trabajo
  assert.match(ordenSrc, /if\s*\(tab\s*===\s*'trabajo'\)\s*\{[\s\S]*?setTrabajoFoto\(''\);[\s\S]*?setDanoFoto\(''\);/);

  // 5. RecordsPage: SearchDropdown operable con teclado y createOrder valida km entero >= 0
  assert.match(recordsSrc, /onMouseDown=\{\(e\)\s*=>\s*e\.preventDefault\(\)\}\s*onClick=\{\(\)\s*=>\s*\{\s*onSelect\(item\);/);
  assert.match(recordsSrc, /const kmNum = Number\(nKm\);\s*if\s*\(!Number\.isInteger\(kmNum\)\s*\|\|\s*kmNum\s*<\s*0\)/);

  // 6. MetodologiaPage alinea TIPOS_ORDEN con INTERVALOS/TIPO_ACEITE e IntervalosMantenimientoPage recarga si está vacío
  assert.match(metSrc, /TIPO_ACEITE/);
  assert.doesNotMatch(metSrc, /FILTRO_AIRE|LLANTA_TRASERA/);
  assert.match(intSrc, /parametros\.length\s*===\s*0\s*&&\s*!loading[\s\S]{0,100}fetchParametros\(\)/);
});
