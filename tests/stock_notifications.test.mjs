import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildDeliveryNotifications, buildStockNotifications } from '../src/lib/stockNotifications.ts';

test('buildStockNotifications alerta productos sin stock y bajo mínimo incluyendo reservas', () => {
  const productos = [
    {
      id_producto: 1,
      codigo_personal: 'FIL-01',
      nombre: 'Filtro de aceite',
      stock: 0,
      stock_minimo: 2,
      stock_reservado: 0,
      stock_disponible: 0,
      activo: true,
    },
    {
      id_producto: 2,
      codigo_personal: 'PAS-02',
      nombre: 'Pastillas de freno',
      stock: 2,
      stock_minimo: 2,
      stock_reservado: 0,
      stock_disponible: 2,
      activo: true,
    },
    {
      id_producto: 3,
      codigo_personal: 'BUJ-03',
      nombre: 'Bujía iridium',
      stock: 3,
      stock_minimo: 1,
      stock_reservado: 3,
      stock_disponible: 0,
      activo: true,
    },
    {
      id_producto: 4,
      codigo_personal: 'ACE-04',
      nombre: 'Aceite 10W40',
      stock: 10,
      stock_minimo: 2,
      stock_reservado: 1,
      stock_disponible: 9,
      activo: true,
    },
    {
      id_producto: 5,
      codigo_personal: 'INAC-05',
      nombre: 'Producto inactivo',
      stock: 0,
      stock_minimo: 2,
      activo: false,
    },
  ];

  const alertas = buildStockNotifications(productos, '2026-12-01T16:00:00.000Z');
  assert.equal(alertas.length, 3);

  const sinStockFisico = alertas.find((a) => a.productId === 1);
  assert.ok(sinStockFisico);
  assert.equal(sinStockFisico.id, 'stock_out_1_2026-12-01');
  assert.equal(sinStockFisico.priority, 'high');
  assert.match(sinStockFisico.title, /Sin stock: Filtro de aceite/);

  const bajoMinimo = alertas.find((a) => a.productId === 2);
  assert.ok(bajoMinimo);
  assert.equal(bajoMinimo.id, 'stock_low_2_2026-12-01');
  assert.equal(bajoMinimo.priority, 'high');
  assert.match(bajoMinimo.title, /Stock bajo mínimo: Pastillas de freno/);

  const sinDisponiblePorReserva = alertas.find((a) => a.productId === 3);
  assert.ok(sinDisponiblePorReserva);
  assert.equal(sinDisponiblePorReserva.id, 'stock_out_3_2026-12-01');
  assert.match(sinDisponiblePorReserva.message, /0 disponibles/);
});

test('useNotifications evita consultar alertasApi.aceite para clientes y limpia memoria con uid === 0', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/hooks/useNotifications.ts'), 'utf8');
  assert.match(src, /canManage\s*\?\s*alertasApi\.aceite\(\)\s*:/);
  assert.match(src, /if\s*\(uid\s*>\s*0\)\s*setNotifications\(loadStored\(uid\)\);\s*else\s*setNotifications\(\[\]\)/);
});

test('NotificationCenter ignora clics en el botón campana y usa ref compartido para evitar doble disparo', () => {
  const ncSrc = readFileSync(resolve(process.cwd(), 'src/components/ui/NotificationCenter.tsx'), 'utf8');
  const layoutSrc = readFileSync(resolve(process.cwd(), 'src/components/layout/AppLayout.tsx'), 'utf8');
  assert.match(ncSrc, /data-notif-bell/);
  assert.match(ncSrc, /containerRef\?\.current\?\.contains/);
  assert.match(layoutSrc, /containerRef=\{notifRef\}/);
});

test('buildDeliveryNotifications normaliza ISO DateTime y dispara alerta para entregas de hoy y vencidas', () => {
  const now = new Date('2026-12-29T18:30:00');
  const registros = [
    {
      id_registro: 101,
      placa: 'ABC-1234',
      nombre_cliente: 'Ana Gómez',
      tipo_servicio: 'Frenos',
      estado: 1,
      fecha_entrega_estimada: '2026-12-29T00:00:00',
    },
    {
      id_registro: 102,
      placa: 'XYZ-9876',
      nombre_cliente: 'Luis Pérez',
      tipo_servicio: 'Afinamiento',
      estado: 1,
      fecha_entrega_estimada: '2026-12-28T00:00:00',
    },
    {
      id_registro: 103,
      placa: 'ENT-0001',
      nombre_cliente: 'Ya Entregado',
      estado: 3,
      fecha_entrega_estimada: '2026-12-29T00:00:00',
    },
    {
      id_registro: 104,
      placa: 'FUT-0002',
      nombre_cliente: 'Futuro',
      estado: 1,
      fecha_entrega_estimada: '2026-12-30T00:00:00',
    },
  ];

  const alertas = buildDeliveryNotifications(registros, now);
  assert.equal(alertas.length, 2);

  const hoy = alertas.find((a) => a.id === 'delivery_101_2026-12-29');
  assert.ok(hoy);
  assert.equal(hoy.title, 'Entrega programada para hoy');
  assert.equal(hoy.priority, 'medium');

  const vencida = alertas.find((a) => a.id === 'delivery_102_2026-12-29');
  assert.ok(vencida);
  assert.equal(vencida.title, 'Entrega estimada vencida');
  assert.equal(vencida.priority, 'high');
});
