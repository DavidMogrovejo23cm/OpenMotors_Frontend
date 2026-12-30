import test from 'node:test';
import assert from 'node:assert/strict';
import { buildToolNotifications } from '../src/lib/herramientaNotifications.ts';

test('buildToolNotifications alerta únicamente herramientas dañadas o fuera de servicio', () => {
  const herramientas = [
    {
      id_herramienta: 1,
      codigo: 'TOR-01',
      nombre: 'Torquímetro 1/2"',
      marca: 'Stanley',
      modelo: 'STMT73590',
      cantidad: 1,
      estado: 'DANADA',
      observaciones: 'No calibra el trinquete',
    },
    {
      id_herramienta: 2,
      codigo: 'GAT-02',
      nombre: 'Gata hidráulica 3T',
      marca: 'Truper',
      modelo: null,
      cantidad: 1,
      estado: 'FUERA_SERVICIO',
      observaciones: 'Fuga en sello',
    },
    {
      id_herramienta: 3,
      codigo: 'LLV-03',
      nombre: 'Juego de llaves mixtas',
      cantidad: 2,
      estado: 'OPERATIVA',
    },
    {
      id_herramienta: 4,
      codigo: 'COM-04',
      nombre: 'Compresor de aire',
      cantidad: 1,
      estado: 'EN_MANTENIMIENTO',
    },
    {
      id_herramienta: 5,
      codigo: 'TAL-05',
      nombre: 'Taladro viejo',
      cantidad: 1,
      estado: 'BAJA',
    },
  ];

  const alertas = buildToolNotifications(herramientas, '2026-12-23T08:50:00.000Z');
  assert.equal(alertas.length, 2);

  const danada = alertas.find((a) => a.toolId === 1);
  assert.ok(danada);
  assert.equal(danada.id, 'tool_damaged_1_2026-12-23');
  assert.equal(danada.type, 'damaged_tool');
  assert.equal(danada.priority, 'high');
  assert.equal(danada.link, '/herramientas');
  assert.equal(danada.title, 'Herramienta dañada: Torquímetro 1/2"');
  assert.match(danada.message, /Cód: TOR-01/);
  assert.match(danada.message, /Stanley STMT73590/);
  assert.match(danada.message, /No calibra el trinquete/);

  const fueraServicio = alertas.find((a) => a.toolId === 2);
  assert.ok(fueraServicio);
  assert.equal(fueraServicio.id, 'tool_damaged_2_2026-12-23');
});
