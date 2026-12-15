/**
 * Prueba E2E reproducible en navegador real (Chromium via CDP).
 *
 * Totalmente autocontenida dentro del repositorio (sin rutas absolutas de usuario
 * ni dependencias de carpetas externas de auditoría).
 *
 * Cubre de extremo a extremo (especialmente Punto 5 y Punto 7):
 *  - Escenario 1: Corte de respuesta DESPUÉS del commit del backend en Entrada + Gasto
 *    (POST /api/kardex/entrada) y reintento desde la UI con la MISMA id_operacion.
 *    Verifica: exactamente 1 movimiento de entrada y 1 gasto en Finanzas.
 *  - Escenario 2: Corte de respuesta DESPUÉS del commit del backend en Venta Directa
 *    con forma de pago TRANSFERENCIA y reintento desde la UI con la MISMA id_operacion.
 *    Verifica: exactamente 1 factura, 1 salida y conciliación en /api/finanzas/resumen-periodo.
 *  - Escenario 3: Cambio deliberado de cantidad con el botón "+" rota id_operacion
 *    y permite registrar una nueva entrada sin conflicto 409.
 *  - Escenario 4: Orden integrada aprobada — cortes post-commit + reintento desde la UI en:
 *      (a) Apartar / Reservar (POST /api/reservas)
 *      (b) Retirar reserva (POST /api/reservas/{id}/retirar)
 *      (c) Devolver a bodega (POST /api/kardex/entrada DEVOLUCION_TALLER)
 *    Verifica: 1 reserva, 1 retiro, 1 devolución y existencias/disponibilidad exactas.
 *
 * Uso:
 *   npm run build && npm run test:e2e
 *   (opcional: CHROME_BIN=/ruta/chromium OPENMOTORS_E2E_OUT=/ruta/evidencias)
 */

import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FE_DIR = path.resolve(__dirname, '..');
const BE_DIR = path.resolve(process.env.OPENMOTORS_BACKEND_DIR || path.resolve(FE_DIR, '..', 'OpenMotors_Backend'));
const OUT_DIR = process.env.OPENMOTORS_E2E_OUT ? path.resolve(process.env.OPENMOTORS_E2E_OUT) : null;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};

function findChromeBinary() {
  if (process.env.CHROME_BIN && fs.existsSync(process.env.CHROME_BIN)) {
    return process.env.CHROME_BIN;
  }
  const candidates = [
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  // Buscar en caché estándar de Playwright del usuario actual
  const pwCache = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (fs.existsSync(pwCache)) {
    for (const entry of fs.readdirSync(pwCache).sort().reverse()) {
      const headless = path.join(pwCache, entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
      if (fs.existsSync(headless)) return headless;
      const full = path.join(pwCache, entry, 'chrome-linux', 'chrome');
      if (fs.existsSync(full)) return full;
    }
  }
  throw new Error(
    'No se encontró un binario de Chromium/Chrome. Define CHROME_BIN o instala chromium/playwright.',
  );
}

function findPythonBinary() {
  const venvPy = path.join(BE_DIR, '.venv', 'bin', 'python');
  if (fs.existsSync(venvPy)) return venvPy;
  return process.env.PYTHON_BIN || 'python3';
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const s = http.createServer();
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      s.close(() => resolve(port));
    });
    s.on('error', reject);
  });
}

async function waitForHttp(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      // esperar
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timeout esperando ${url}`);
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 0;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(msg.params?.exceptionDetails?.text || 'Uncaught exception');
      } else if (msg.method === 'Log.entryAdded' && msg.params?.entry?.level === 'error') {
        this.consoleErrors.push(msg.params.entry.text);
      }
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Log.enable');
    await this.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval error: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
    }
    return res.result?.value;
  }

  async goto(url) {
    await this.send('Page.navigate', { url });
    await this.waitFor(() => this.eval('document.readyState === "complete"'), 15000);
    await sleep(300);
  }

  async waitFor(fn, timeoutMs = 12000, label = 'condición') {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const val = await fn();
      if (val) return val;
      await sleep(120);
    }
    const body = await this.eval('document.body.innerText.slice(0, 600)').catch(() => '');
    throw new Error(`Timeout esperando ${label}. Texto visible:\n${body}`);
  }

  async waitForText(substr, timeoutMs = 12000) {
    const escaped = JSON.stringify(substr);
    return this.waitFor(
      () => this.eval(`document.body.innerText.includes(${escaped})`),
      timeoutMs,
      `texto "${substr}"`,
    );
  }

  async waitForSelector(selector, timeoutMs = 12000) {
    const escaped = JSON.stringify(selector);
    return this.waitFor(
      () => this.eval(`Boolean(document.querySelector(${escaped}))`),
      timeoutMs,
      `selector "${selector}"`,
    );
  }

  async setInputValue(selector, value) {
    const ok = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      const proto = el.tagName === 'SELECT'
        ? HTMLSelectElement.prototype
        : el.tagName === 'TEXTAREA'
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      setter.call(el, ${JSON.stringify(String(value))});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    assert.equal(ok, true, `No se encontró el campo ${selector}`);
  }

  async clickButtonByText(text) {
    const ok = await this.eval(`(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const b = btns.find(x => !x.disabled && x.innerText.includes(${JSON.stringify(text)}));
      if (!b) return false;
      b.click();
      return true;
    })()`);
    assert.equal(ok, true, `No se encontró botón habilitado con texto "${text}"`);
  }

  async clickSelector(selector) {
    const ok = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el || el.disabled) return false;
      el.click();
      return true;
    })()`);
    assert.equal(ok, true, `No se pudo pulsar ${selector}`);
  }

  async screenshot(filePath) {
    if (!filePath) return;
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(filePath, Buffer.from(data, 'base64'));
  }

  close() {
    try { this.ws?.close(); } catch { /* ignore */ }
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function apiJson(base, p, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${base}${p}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const txt = await res.text();
  let data = null;
  try { data = txt ? JSON.parse(txt) : null; } catch { data = txt; }
  return { status: res.status, data };
}

async function main() {
  assert.ok(fs.existsSync(path.join(BE_DIR, 'app', 'main.py')), `No se encontró OpenMotors_Backend en ${BE_DIR}`);

  const chromeBin = findChromeBinary();
  const pythonBin = findPythonBinary();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openmotors-e2e-'));
  const DIST_DIR = path.join(tmpDir, 'dist-e2e');
  const viteBin = path.join(FE_DIR, 'node_modules', '.bin', 'vite');
  execFileSync(viteBin, ['build', '--outDir', DIST_DIR, '--emptyOutDir'], {
    cwd: FE_DIR,
    env: { ...process.env, VITE_API_URL: '/api' },
    stdio: 'pipe',
  });
  const dbFile = path.join(tmpDir, 'e2e.sqlite');
  const bePort = await getFreePort();
  const fePort = await getFreePort();
  const cdpPort = await getFreePort();
  const beBase = `http://127.0.0.1:${bePort}`;
  const feBase = `http://127.0.0.1:${fePort}`;

  if (OUT_DIR) fs.mkdirSync(OUT_DIR, { recursive: true });

  // Estado del proxy interceptor para cortes reales POST-COMMIT del backend
  const proxyLog = [];
  let cutNextRule = null; // { method, pathContains, remaining }

  const server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath.startsWith('/api')) {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const rawBody = Buffer.concat(chunks);
        let parsedBody = null;
        try { parsedBody = rawBody.length ? JSON.parse(rawBody.toString('utf-8')) : null; } catch { /* ignore */ }
        const urlObj = new URL(req.url, feBase);
        const opKey = parsedBody?.id_operacion || parsedBody?.idOperacion || urlObj.searchParams.get('id_operacion') || null;

        const proxyReq = http.request(
          {
            hostname: '127.0.0.1',
            port: bePort,
            path: req.url,
            method: req.method,
            headers: {
              ...req.headers,
              host: `127.0.0.1:${bePort}`,
            },
          },
          (proxyRes) => {
            const respChunks = [];
            proxyRes.on('data', (d) => respChunks.push(d));
            proxyRes.on('end', () => {
              const respBuf = Buffer.concat(respChunks);
              const shouldCut =
                cutNextRule &&
                cutNextRule.remaining > 0 &&
                req.method === cutNextRule.method &&
                urlPath.includes(cutNextRule.pathContains) &&
                proxyRes.statusCode >= 200 &&
                proxyRes.statusCode < 300;

              proxyLog.push({
                method: req.method,
                url: req.url,
                statusBackend: proxyRes.statusCode,
                idOperacion: opKey,
                cortadoPostCommit: Boolean(shouldCut),
              });

              if (shouldCut) {
                cutNextRule.remaining -= 1;
                // EL BACKEND YA HIZO COMMIT (2xx): cortamos la respuesta hacia el navegador con 504 Gateway Timeout + Connection: close
                // (o destrucción del socket si se solicita) para que el navegador reciba fallo real tras el commit.
                res.writeHead(504, { 'Content-Type': 'application/json', Connection: 'close' });
                res.end(JSON.stringify({ detail: 'Gateway Timeout tras guardar en servidor (corte simulado post-commit)' }));
                return;
              }
              res.writeHead(proxyRes.statusCode || 500, proxyRes.headers);
              res.end(respBuf);
            });
          },
        );
        proxyReq.on('error', (err) => {
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: String(err) }));
        });
        if (rawBody.length) proxyReq.write(rawBody);
        proxyReq.end();
      });
      return;
    }

    // Servir SPA estático desde dist/
    let filePath = path.join(DIST_DIR, urlPath === '/' ? 'index.html' : urlPath);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(DIST_DIR, 'index.html');
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise((resolve) => server.listen(fePort, '127.0.0.1', resolve));

  // Arrancar backend FastAPI aislado
  const beProc = spawn(
    pythonBin,
    ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', String(bePort)],
    {
      cwd: BE_DIR,
      env: {
        ...process.env,
        DB_URL: `sqlite:///${dbFile}`,
        DATABASE_URL: '',
        JWT_SECRET: 'e2e-reproducible-secret-key-min-32-chars',
        SEED_DEMO_DATA: 'true',
        KEEPALIVE_ENABLED: 'false',
        BREVO_API_KEY: '',
        SENDGRID_API_KEY: '',
        RESEND_API_KEY: '',
        MAIL_USERNAME: '',
        MAIL_PASSWORD: '',
      },
      stdio: 'pipe',
    },
  );

  let chromeProc = null;
  let cdp = null;
  const results = [];

  try {
    await waitForHttp(`${beBase}/api/health`, 25000);

    // 1. Sembrar datos mínimos vía API sobre el backend aislado
    const login = await apiJson(beBase, '/api/usuarios/login', {
      method: 'POST',
      body: { nombre_usuario: 'admin', contrasena: '123456' },
    });
    assert.equal(login.status, 200, 'Login admin falló');
    const token = login.data.token;

    // Abrir caja para validar coherencia con ventas
    await apiJson(beBase, '/api/caja/apertura', {
      method: 'POST',
      token,
      body: { monto_inicial: 50.0, observaciones: 'Caja E2E' },
    });

    const cat = await apiJson(beBase, '/api/categorias', {
      method: 'POST',
      token,
      body: { nombre: 'Cat E2E' },
    });
    const prod = await apiJson(beBase, '/api/productos', {
      method: 'POST',
      token,
      body: {
        codigo_personal: 'E2E-001',
        codigo_barras: '789000111222',
        nombre: 'Bujía Iridium E2E',
        id_categoria: cat.data.id_categoria,
        costo: 8.0,
        pvp: 15.0,
        stock: 10,
        stock_minimo: 2,
      },
    });
    assert.equal(prod.status, 201);
    const prodId = prod.data.id_producto;

    // Crear cliente, mecánico, vehículo y orden integrada APROBADA para Escenario 4
    const cli = await apiJson(beBase, '/api/usuarios', {
      method: 'POST',
      token,
      body: {
        nombre_completo: 'Cliente Prueba',
        nombre_usuario: 'cli_e2e',
        correo: 'cli_e2e@test.local',
        contrasena: 'Password123!',
        telefono: '0991112233',
        cedula: '1710034065',
      },
    });
    assert.equal(cli.status, 201, `Fallo creando cliente E2E: ${JSON.stringify(cli.data)}`);
    const mec = await apiJson(beBase, '/api/usuarios', {
      method: 'POST',
      token,
      body: {
        nombre_completo: 'Mecánico Prueba',
        nombre_usuario: 'mec_e2e',
        correo: 'mec_e2e@test.local',
        contrasena: 'Password123!',
        telefono: '0991112244',
        cedula: '1712345675',
      },
    });
    assert.equal(mec.status, 201, `Fallo creando mecánico E2E: ${JSON.stringify(mec.data)}`);
    const roles = (await apiJson(beBase, '/api/rol', { token })).data;
    const rolMec = roles.find((r) => r.nombre === 'MECANICO');
    await apiJson(beBase, '/api/usuario_rol/asignar', {
      method: 'POST',
      token,
      body: { id_usuario: mec.data.id_usuario, id_rol: rolMec.id_rol },
    });
    const cliTok = (await apiJson(beBase, '/api/usuarios/login', {
      method: 'POST',
      body: { nombre_usuario: 'cli_e2e', contrasena: 'Password123!' },
    })).data.token;

    const veh = await apiJson(beBase, '/api/vehiculos', {
      method: 'POST',
      token,
      body: { marca: 'Chevrolet', modelo: 'Spark', anio: 2020, placa: 'E2E-123', id_usuario: cli.data.id_usuario },
    });
    const rec = await apiJson(beBase, '/api/recepciones', {
      method: 'POST',
      token,
      body: {
        id_vehiculo: veh.data.id_vehiculo,
        id_encargado: mec.data.id_usuario,
        kilometraje: 42000,
        nivel_combustible: '1/2',
        sin_danos_previos: true,
        foto_frente: 'https://img.test/f.jpg',
        foto_posterior: 'https://img.test/p.jpg',
        foto_lateral_izq: 'https://img.test/li.jpg',
        foto_lateral_der: 'https://img.test/ld.jpg',
        firma_cliente: 'data:image/png;base64,iVBORw0KGgo=',
        crear_orden_automatica: true,
      },
    });
    const idOrden = rec.data.id_registro;
    await apiJson(beBase, '/api/diagnosticos', {
      method: 'POST',
      token,
      body: {
        id_vehiculo: veh.data.id_vehiculo,
        id_mecanico: mec.data.id_usuario,
        id_registro: idOrden,
        id_recepcion: rec.data.id_recepcion,
        kilometraje_ingreso: 42000,
        origen_diagnostico: 'CRITERIO_TECNICO',
        observaciones_generales: 'Cambio bujías',
        detalles: [],
      },
    });
    const pres = await apiJson(beBase, '/api/presupuestos', {
      method: 'POST',
      token,
      body: {
        id_registro: idOrden,
        id_vehiculo: veh.data.id_vehiculo,
        items: [
          { tipo_item: 'REPUESTO', id_producto: prodId, descripcion: 'Bujía Iridium E2E', cantidad: 4, precio_unitario: 15.0 },
        ],
      },
    });
    await apiJson(beBase, `/api/presupuestos/${pres.data.id_presupuesto}/enviar`, { method: 'POST', token });
    await apiJson(beBase, `/api/presupuestos/${pres.data.id_presupuesto}/decision`, {
      method: 'POST',
      token: cliTok,
      body: { decision: 'APROBADO_TOTAL' },
    });

    // 2. Arrancar Chromium Headless con CDP
    const chromeUserDir = path.join(tmpDir, 'chrome-profile');
    chromeProc = spawn(
      chromeBin,
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--disable-dev-shm-usage',
        `--remote-debugging-port=${cdpPort}`,
        `--user-data-dir=${chromeUserDir}`,
        'about:blank',
      ],
      { stdio: 'pipe' },
    );
    await waitForHttp(`http://127.0.0.1:${cdpPort}/json/list`, 15000);
    const targets = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    cdp = new CDPClient(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();

    // Iniciar sesión inyectando el token JWT real en localStorage y abrir /escaneo
    await cdp.goto(`${feBase}/login`);
    await cdp.eval(`(() => {
      localStorage.setItem('gm_token', ${JSON.stringify(token)});
      localStorage.setItem('gm_user', ${JSON.stringify(JSON.stringify(login.data))});
    })()`);
    await cdp.goto(`${feBase}/inventario/escaneo`);
    await cdp.waitForText('Movimientos y ventas por código');

    // ────────────────────────────────────────────────────────────────────────
    // ESCENARIO 1: Entrada + Gasto con corte REAL POST-COMMIT y reintento UI
    // ────────────────────────────────────────────────────────────────────────
    await cdp.setInputValue('#input-codigo-barras', '789000111222');
    await cdp.clickButtonByText('Buscar producto');
    await cdp.waitForSelector('#input-cantidad-mov');

    await cdp.setInputValue('#input-cantidad-mov', '5');
    await cdp.setInputValue('#input-motivo-mov', 'Compra post-commit E2E');
    // Abrir detalles y marcar registrar gasto en Finanzas
    await cdp.eval(`(() => {
      const det = document.querySelector('details');
      if (det) det.open = true;
      const chk = det?.querySelector('input[type="checkbox"]');
      if (chk && !chk.checked) chk.click();
    })()`);
    await sleep(150);

    // Activar corte POST-COMMIT en el primer POST /api/kardex/entrada
    cutNextRule = { method: 'POST', pathContains: '/api/kardex/entrada', remaining: 1 };
    await cdp.clickButtonByText('Confirmar entrada de 5 unidades');
    // Debe mostrarse error de red en la alerta y conservar el formulario
    await cdp.waitFor(() => cdp.eval('Boolean(document.querySelector(\'[role="alert"]\'))'), 10000, 'alerta de error tras corte');

    // Confirmar que el backend YA guardó (stock 10 -> 15) aunque el navegador recibió error
    const afterCutProd = (await apiJson(beBase, `/api/productos/${prodId}`, { token })).data;
    assert.equal(afterCutProd.stock, 15, 'El backend debió haber guardado antes del corte');

    // Usuario reintenta pulsando el mismo botón Confirmar (MISMA id_operacion)
    await cdp.clickButtonByText('Confirmar entrada de 5 unidades');
    await cdp.waitForText('Entrada guardada correctamente');

    const postRetryEntradaProd = (await apiJson(beBase, `/api/productos/${prodId}`, { token })).data;
    const gastos = (await apiJson(beBase, '/api/pagos-empleado', { token })).data;
    const gastosCompra = gastos.filter((g) => (g.notas || '').includes('Compra post-commit E2E'));
    const entradaCalls = proxyLog.filter((l) => l.method === 'POST' && l.url.includes('/api/kardex/entrada'));
    assert.equal(entradaCalls.length, 2, 'Debieron registrarse 2 intentos HTTP');
    assert.equal(entradaCalls[0].cortadoPostCommit, true);
    assert.equal(entradaCalls[0].statusBackend, 201);
    assert.equal(entradaCalls[0].idOperacion, entradaCalls[1].idOperacion, 'El reintento debe usar exactamente la misma id_operacion');
    assert.equal(postRetryEntradaProd.stock, 15, 'NO debe duplicar existencias al reintentar tras corte post-commit');
    assert.equal(gastosCompra.length, 1, 'NO debe duplicar el gasto en Finanzas al reintentar');
    if (OUT_DIR) await cdp.screenshot(path.join(OUT_DIR, '01_entrada_reintento_post_commit.png'));
    results.push({ escenario: '1_entrada_gasto_post_commit_retry', ok: true, idOperacion: entradaCalls[0].idOperacion, stockFinal: postRetryEntradaProd.stock, gastos: gastosCompra.length });

    // ────────────────────────────────────────────────────────────────────────
    // ESCENARIO 3: Botón "+" de cantidad rota id_operacion coherentemente
    // ────────────────────────────────────────────────────────────────────────
    await cdp.setInputValue('#input-codigo-barras', '789000111222');
    await cdp.clickButtonByText('Buscar producto');
    await cdp.waitForSelector('#input-cantidad-mov');
    await cdp.setInputValue('#input-motivo-mov', 'Prueba boton mas');
    // Pulsar "+" una vez -> cantidad pasa de 1 a 2 y rota opKey
    await cdp.clickSelector('button[aria-label="Sumar una unidad"]');
    await cdp.clickButtonByText('Confirmar entrada de 2 unidades');
    await cdp.waitForText('Prueba boton mas');

    const entradaCalls2 = proxyLog.filter((l) => l.method === 'POST' && l.url.includes('/api/kardex/entrada'));
    assert.equal(entradaCalls2.length, 3);
    assert.notEqual(entradaCalls2[2].idOperacion, entradaCalls2[1].idOperacion, 'El cambio con botón + debe generar nueva id_operacion');
    const prodAfterPlus = (await apiJson(beBase, `/api/productos/${prodId}`, { token })).data;
    assert.equal(prodAfterPlus.stock, 17);
    results.push({ escenario: '3_boton_mas_rota_opkey', ok: true, stockFinal: prodAfterPlus.stock });

    // ────────────────────────────────────────────────────────────────────────
    // ESCENARIO 2: Venta Directa (Transferencia) con corte POST-COMMIT + reintento
    // ────────────────────────────────────────────────────────────────────────
    await cdp.clickButtonByText('Vender productos');
    await cdp.waitForText('Vender productos por código de barras');
    await cdp.setInputValue('#input-codigo-barras', '789000111222');
    await cdp.clickButtonByText('Buscar y agregar');
    await cdp.waitForText('Productos en esta venta (1)');
    // Aumentar cantidad a 2 en el carrito
    await cdp.clickSelector('button[aria-label="Sumar Bujía Iridium E2E"]');
    // Seleccionar Transferencia y referencia
    await cdp.clickButtonByText('Transferencia');
    await cdp.setInputValue('#input-ref-pago-venta', 'TRF-E2E-777');

    cutNextRule = { method: 'POST', pathContains: '/api/productos/venta-directa', remaining: 1 };
    await cdp.clickButtonByText('Confirmar venta');
    await cdp.waitFor(() => cdp.eval('Boolean(document.querySelector(\'[role="alert"]\'))'), 10000, 'alerta error venta');

    // Reintentar con misma clave
    await cdp.clickButtonByText('Confirmar venta');
    await cdp.waitForText('Venta guardada');

    const ventaCalls = proxyLog.filter((l) => l.method === 'POST' && l.url.includes('/api/productos/venta-directa'));
    assert.equal(ventaCalls.length, 2);
    assert.equal(ventaCalls[0].cortadoPostCommit, true);
    assert.equal(ventaCalls[0].idOperacion, ventaCalls[1].idOperacion);
    const prodAfterVenta = (await apiJson(beBase, `/api/productos/${prodId}`, { token })).data;
    assert.equal(prodAfterVenta.stock, 15, 'Solo debe descontar 2 u. (17 -> 15), sin duplicar');
    const facturas = (await apiJson(beBase, '/api/facturas', { token })).data;
    assert.equal(facturas.length, 1, 'Debe existir exactamente 1 factura');
    assert.equal(facturas[0].metodo_pago, 'TRANSFERENCIA');
    const resumenFin = (await apiJson(beBase, '/api/finanzas/resumen-periodo', { token })).data;
    assert.equal(resumenFin.desglose_metodos.TRANSFERENCIA, 30.0);
    assert.equal(resumenFin.total_ingresos, 30.0);
    if (OUT_DIR) await cdp.screenshot(path.join(OUT_DIR, '02_venta_transferencia_reintento.png'));
    results.push({ escenario: '2_venta_transferencia_post_commit_retry', ok: true, facturas: facturas.length, stockFinal: prodAfterVenta.stock });

    // ────────────────────────────────────────────────────────────────────────
    // ESCENARIO 4: Orden aprobada -> Reservar, Retirar y Devolver con corte POST-COMMIT
    // ────────────────────────────────────────────────────────────────────────
    await cdp.clickButtonByText('Usar en una orden');
    await cdp.waitForText('Orden de trabajo destino');
    await cdp.setInputValue('#select-orden-escaneo', String(idOrden));
    await cdp.setInputValue('#input-codigo-barras', '789000111222');
    await cdp.clickButtonByText('Buscar producto');
    await cdp.waitForSelector('#input-cantidad-mov');

    // 4a) Apartar (Reservar) 2 u. con corte post-commit
    await cdp.clickButtonByText('Apartar (reservar) para la orden');
    await cdp.setInputValue('#input-cantidad-mov', '2');
    cutNextRule = { method: 'POST', pathContains: '/api/reservas', remaining: 1 };
    await cdp.clickButtonByText(`Apartar 2 unidades para orden #${idOrden}`);
    await cdp.waitFor(() => cdp.eval('Boolean(document.querySelector(\'[role="alert"]\'))'), 10000, 'alerta error reserva');
    await cdp.clickButtonByText(`Apartar 2 unidades para orden #${idOrden}`);
    await cdp.waitForText('Repuesto apartado para la orden');

    const reservasOrden = (await apiJson(beBase, `/api/reservas/registro/${idOrden}`, { token })).data;
    assert.equal(reservasOrden.length, 1, 'Debe existir exactamente 1 reserva');
    let prodEst = (await apiJson(beBase, `/api/productos/${prodId}`, { token })).data;
    assert.equal(prodEst.stock, 15);
    assert.equal(prodEst.stock_reservado, 2);

    // 4b) Retirar la reserva con corte post-commit
    await cdp.setInputValue('#input-codigo-barras', '789000111222');
    await cdp.clickButtonByText('Buscar producto');
    await cdp.waitForText('Retirar reserva (2 u.) para instalar');
    cutNextRule = { method: 'POST', pathContains: '/retirar', remaining: 1 };
    await cdp.clickButtonByText('Retirar reserva (2 u.) para instalar');
    await cdp.waitFor(() => cdp.eval('Boolean(document.querySelector(\'[role="alert"]\'))'), 10000, 'alerta error retirar');
    await cdp.clickButtonByText('Retirar reserva (2 u.) para instalar');
    await cdp.waitForText('Reserva retirada para instalación');

    prodEst = (await apiJson(beBase, `/api/productos/${prodId}`, { token })).data;
    assert.equal(prodEst.stock, 13, 'Retiro debe descontar exactamente 2 u. (15 -> 13)');
    assert.equal(prodEst.stock_reservado, 0);

    // 4c) Devolver 1 u. a bodega con corte post-commit
    await cdp.clickButtonByText('Devolver productos');
    await cdp.setInputValue('#select-orden-escaneo', String(idOrden));
    await cdp.setInputValue('#input-codigo-barras', '789000111222');
    await cdp.clickButtonByText('Buscar producto');
    await cdp.waitForSelector('#input-motivo-mov');
    await cdp.setInputValue('#input-motivo-mov', 'Sobrante 1 unidad E2E');
    cutNextRule = { method: 'POST', pathContains: '/api/kardex/entrada', remaining: 1 };
    await cdp.clickButtonByText('Confirmar devolución de 1 unidad');
    await cdp.waitFor(() => cdp.eval('Boolean(document.querySelector(\'[role="alert"]\'))'), 10000, 'alerta error devolución');
    await cdp.clickButtonByText('Confirmar devolución de 1 unidad');
    await cdp.waitForText('Devolución guardada correctamente');

    prodEst = (await apiJson(beBase, `/api/productos/${prodId}`, { token })).data;
    assert.equal(prodEst.stock, 14, 'Devolución debe sumar exactamente 1 u. (13 -> 14), sin duplicar');
    assert.equal(prodEst.stock_reservado, 0);
    if (OUT_DIR) await cdp.screenshot(path.join(OUT_DIR, '03_devolucion_post_commit_retry.png'));
    results.push({ escenario: '4_reserva_retiro_devolucion_post_commit_retry', ok: true, stockFinal: prodEst.stock, reservado: prodEst.stock_reservado });

    // Abono del 50%, respuesta perdida tras commit y liquidación posterior.
    const ordenPago = await apiJson(beBase, '/api/registros', {
      method: 'POST', token,
      body: { id_vehiculo: veh.data.id_vehiculo, costo_total: 110, descripcion: 'Servicio pagos E2E', flujo_integrado: false },
    });
    assert.equal(ordenPago.status, 201, JSON.stringify(ordenPago.data));
    const pagoId = ordenPago.data.id_registro;
    const liquidacion = await apiJson(beBase, '/api/notas-venta/preparar', {
      method: 'POST', token, body: { id_registro: pagoId, descuento: 10 },
    });
    assert.equal(liquidacion.data.total, 100);
    await cdp.goto(`${feBase}/pagos`);
    await cdp.waitForText('Pagos y cuentas por cobrar');
    const abrirPago = async () => {
      await cdp.waitFor(() => cdp.eval(`(() => {
        const row = [...document.querySelectorAll('tr')].find(r => r.querySelector('a[href="/ordenes/${pagoId}"]'));
        const button = row?.querySelector('button');
        if (!button) return false;
        button.click(); return true;
      })()`));
      await cdp.waitForSelector('[role="dialog"] input[type="number"]');
    };
    await abrirPago();
    await cdp.setInputValue('[role="dialog"] input[type="number"]', '50');
    cutNextRule = { method: 'POST', pathContains: `/api/registros/${pagoId}/pagos`, remaining: 1 };
    await cdp.clickButtonByText('Confirmar pago');
    await cdp.waitFor(() => proxyLog.some(l => l.url === `/api/registros/${pagoId}/pagos` && l.cortadoPostCommit), 10000, 'corte después de guardar el abono');
    await cdp.waitFor(() => cdp.eval(`[...document.querySelectorAll('button')].some(b => b.textContent.includes('Confirmar pago') && !b.disabled)`));
    const mitad = (await apiJson(beBase, `/api/registros/${pagoId}`, { token })).data;
    assert.equal(mitad.monto_pagado, 50);
    assert.equal(mitad.saldo_pendiente, 50);
    await cdp.clickButtonByText('Confirmar pago');
    await cdp.waitFor(() => cdp.eval('!document.querySelector(\'[role="dialog"]\')'));
    const intentos = proxyLog.filter(l => l.method === 'POST' && l.url === `/api/registros/${pagoId}/pagos`);
    assert.equal(intentos.length, 2);
    assert.equal(intentos[0].idOperacion, intentos[1].idOperacion);
    if (OUT_DIR) await cdp.screenshot(path.join(OUT_DIR, '04_abono_mitad.png'));
    await abrirPago();
    await cdp.clickButtonByText('Confirmar pago');
    await cdp.waitFor(() => cdp.eval('!document.querySelector(\'[role="dialog"]\')'));
    const pagada = (await apiJson(beBase, `/api/registros/${pagoId}`, { token })).data;
    assert.equal(pagada.estado_pago, 'PAGADO');
    assert.equal(pagada.monto_pagado, 100);
    assert.equal(pagada.saldo_pendiente, 0);
    assert.equal(pagada.pagos.length, 2);
    results.push({ escenario: '5_dos_mitades_reintento_post_commit', ok: true, cobrado: 100, saldo: 0, pagos: 2 });

    // Un solo regreso visible, sin superposición, en ambos temas y tamaños.
    await cdp.goto(`${feBase}/invoice/${pagoId}`);
    await cdp.waitForSelector('.invoice-print');
    const resumenPago = await cdp.eval(`[...document.querySelectorAll('dl[aria-label="Resumen de pago"] dd')].map(d => d.textContent)`);
    assert.match(resumenPago[0], /100[,.]00/);
    assert.match(resumenPago[1], /100[,.]00/);
    assert.match(resumenPago[2], /0[,.]00/);
    for (const width of [1280, 390]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 640 });
      for (const theme of ['light', 'dark']) {
        await cdp.eval(`(() => {
          localStorage.setItem('openmotors_theme', '${theme}');
          document.documentElement.dataset.theme = '${theme}';
          document.documentElement.classList.toggle('dark', '${theme}' === 'dark');
          window.dispatchEvent(new CustomEvent('openmotors:theme-change', { detail: '${theme}' }));
        })()`);
        const visibleBacks = await cdp.eval(`([...document.querySelectorAll('button')].filter(b => b.textContent.trim() === 'Volver' && b.getBoundingClientRect().width > 0)).length`);
        assert.equal(visibleBacks, 1, `Debe existir solo un Volver en ${width}/${theme}`);
        const print = await cdp.eval(`(() => {
          const b = [...document.querySelectorAll('button')].find(b => b.textContent.includes('Imprimir / PDF'));
          const r = b.getBoundingClientRect();
          const s = getComputedStyle(b);
          return { color: s.color, height: r.height, right: r.right, width: innerWidth };
        })()`);
        assert.equal(print.color, 'rgb(255, 255, 255)');
        assert.ok(print.height >= 40 && print.right <= print.width);
        assert.equal(await cdp.eval('document.documentElement.scrollWidth <= innerWidth'), true);
        if (OUT_DIR) await cdp.screenshot(path.join(OUT_DIR, `05_comprobante_${width}_${theme}.png`));
      }
    }
    results.push({ escenario: '6_comprobante_un_regreso_movil_temas', ok: true });

    assert.equal(cdp.pageErrors.length, 0, `Errores JS no controlados: ${cdp.pageErrors.join('; ')}`);

    const summary = {
      ok: true,
      navegador: path.basename(chromeBin),
      escenarios: results,
      cortesPostCommitEjecutados: proxyLog.filter((l) => l.cortadoPostCommit).length,
      pageErrors: cdp.pageErrors,
    };
    if (OUT_DIR) {
      fs.writeFileSync(path.join(OUT_DIR, 'e2e_reproducible_resumen.json'), JSON.stringify(summary, null, 2));
    }
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    cdp?.close();
    chromeProc?.kill('SIGTERM');
    beProc.kill('SIGTERM');
    server.close();
    await sleep(300);
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // ignorar lock tardío de caché temporal de Chromium al salir
    }
  }
}

main().catch((err) => {
  console.error('FALLO E2E:', err);
  process.exit(1);
});
