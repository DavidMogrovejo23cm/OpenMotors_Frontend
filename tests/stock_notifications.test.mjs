import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStockNotifications } from '../src/lib/stockNotifications.ts';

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
