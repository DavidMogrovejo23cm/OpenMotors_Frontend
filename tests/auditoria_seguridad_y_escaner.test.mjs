import test from 'node:test';
import assert from 'node:assert/strict';

import { sanitizarCeldaExcel, sanitizarFilaObjeto, sanitizarMatrizAoa } from '../src/lib/excelSafe.ts';
import {
  limpiarCodigoEscaneado,
  startBarcodeScanner,
  validarFormatoCodigoBarras,
  verificarDigitoControlGS1,
} from '../src/lib/barcodeScanner.ts';
import { validarCedulaRuc, validarNombreYApellido } from '../src/lib/validaciones.ts';

const flush = () => new Promise(resolve => setImmediate(resolve));

test('sanitizarCeldaExcel neutraliza fórmulas peligrosas y conserva números intactos', () => {
  assert.equal(sanitizarCeldaExcel('=CMD|" /C calc"!A0'), '\'=CMD|" /C calc"!A0');
  assert.equal(sanitizarCeldaExcel('+SUM(A1:A2)'), '\'+SUM(A1:A2)');
  assert.equal(sanitizarCeldaExcel('-2+3'), '\'-2+3');
  assert.equal(sanitizarCeldaExcel('@HYPERLINK("http://x")'), '\'@HYPERLINK("http://x")');
  assert.equal(sanitizarCeldaExcel('   =1+1'), '\'   =1+1');
  assert.equal(sanitizarCeldaExcel('Cambio de aceite'), 'Cambio de aceite');
  assert.equal(sanitizarCeldaExcel(125.5), 125.5);
  assert.equal(sanitizarCeldaExcel(0), 0);

  const fila = sanitizarFilaObjeto({ Cliente: '=1+1', Total: 45.5 });
  assert.equal(fila.Cliente, '\'=1+1');
  assert.equal(fila.Total, 45.5);

  const aoa = sanitizarMatrizAoa([['+hack', 10], ['normal', -5]]);
  assert.deepEqual(aoa, [['\'+hack', 10], ['normal', -5]]);
});

test('validarFormatoCodigoBarras conserva ceros a la izquierda, Code 128 y verifica dígito GS1', () => {
  assert.equal(limpiarCodigoEscaneado('  0012345678905\r\n'), '0012345678905');

  const ean13Ok = validarFormatoCodigoBarras('0012345678905');
  assert.equal(ean13Ok.valido, true);
  assert.equal(ean13Ok.formato, 'EAN_13');
  assert.equal(ean13Ok.normalizado, '0012345678905');
  assert.equal(ean13Ok.advertencia, undefined);

  const ean13BadCheck = validarFormatoCodigoBarras('0012345678909');
  assert.equal(ean13BadCheck.valido, true);
  assert.equal(ean13BadCheck.formato, 'EAN_13');
  assert.ok(ean13BadCheck.advertencia);

  assert.equal(verificarDigitoControlGS1('96385074'), true); // EAN-8 válido
  assert.equal(verificarDigitoControlGS1('036000291452'), true); // UPC-A válido
  assert.equal(verificarDigitoControlGS1('REP-0007-A'), null); // Code 128 alfanumérico

  const code128 = validarFormatoCodigoBarras('REP-0007-A');
  assert.equal(code128.valido, true);
  assert.equal(code128.formato, 'ALFANUMERICO');
  assert.equal(code128.normalizado, 'REP-0007-A');

  assert.equal(validarFormatoCodigoBarras('  ').valido, false);
  assert.equal(validarFormatoCodigoBarras('AB').valido, false);
  assert.equal(validarFormatoCodigoBarras('123 456').valido, false);
});

test('startBarcodeScanner ignora cuadros con múltiples códigos simultáneos y continúa escaneando', async () => {
  let frames = 0;
  let multiples = 0;
  const queue = new Map();
  let next = 1;
  const video = { srcObject: null, readyState: 4, play: async () => {}, pause: () => {} };
  const stream = { getTracks: () => [{ stop: () => {} }] };
  class Detector {
    static async getSupportedFormats() { return ['ean_13', 'code_128']; }
    async detect() {
      frames += 1;
      if (frames === 1) return [{ rawValue: '0012345678905' }, { rawValue: 'REP-0007-A' }];
      return [{ rawValue: '0012345678905' }];
    }
  }
  const codes = [];
  const reader = startBarcodeScanner(video, code => codes.push(code), assert.fail, {
    secureContext: true,
    Detector,
    getUserMedia: async () => stream,
    schedule: cb => { const id = next++; queue.set(id, cb); return id; },
    cancel: id => queue.delete(id),
    onMultipleDetected: () => { multiples += 1; },
  });
  await reader.ready;
  await flush();
  assert.equal(multiples, 1);
  assert.deepEqual(codes, []);
  assert.equal(queue.size, 1);

  // Ejecutar siguiente cuadro con un solo código enfocado
  const [nextId, nextCb] = queue.entries().next().value;
  queue.delete(nextId);
  nextCb();
  await flush();
  assert.deepEqual(codes, ['0012345678905']);
});

test('nombres con apóstrofo/guion y pasaporte extranjero aceptados sin relajar cédula/RUC EC', () => {
  assert.equal(validarNombreYApellido("María O'Connor"), null);
  assert.equal(validarNombreYApellido('Jean-Luc Pérez'), null);
  assert.ok(validarNombreYApellido('Juan123 Pérez'));

  assert.equal(validarCedulaRuc('PA123456'), null);
  assert.equal(validarCedulaRuc('AB-9876543'), null);
  assert.equal(validarCedulaRuc('1710034065'), null);
  assert.ok(validarCedulaRuc('171234567a'));
  assert.ok(validarCedulaRuc('1712345678'));
});
