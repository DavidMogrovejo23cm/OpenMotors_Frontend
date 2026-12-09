/**
 * Auditoría E2E integral en navegador real (Chromium via CDP).
 *
 * Totalmente aislada:
 *  - Base de datos SQLite temporal en /tmp (se elimina al terminar).
 *  - Backend FastAPI (uvicorn) sin credenciales SMTP/Brevo/SendGrid.
 *  - Frontend compilado con VITE_API_URL=/api servido junto a proxy HTTP
 *    que audita CADA respuesta /api/* para detectar 4xx/5xx inesperados.
 *
 * Verifica:
 *  1. Rutas públicas, redirecciones sin sesión, login inválido (401 controlado),
 *     recuperación real de contraseña, 404 (NotFoundPage) y seguimiento público + reload.
 *  2. Sesión ADMIN en escritorio (1280x900): todas las rutas, reloads, búsqueda,
 *     cambio de tema, 404 autenticado, cero pageErrors y cero 4xx/5xx inesperados.
 *  3. Sesión MECÁNICO en escritorio: rutas permitidas sin 403 de red en /clientes
 *     ni /inventario, guardas de rol/módulo y bloqueo de órdenes ajenas.
 *  4. Sesión CLIENTE en escritorio: /portal, /mi-carro, orden propia y bloqueo de taller.
 *  5. Vista MÓVIL (390x844) para ADMIN, CLIENTE y seguimiento público sin overflow horizontal.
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

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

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
  const pwCache = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (fs.existsSync(pwCache)) {
    for (const entry of fs.readdirSync(pwCache).sort().reverse()) {
      const headless = path.join(pwCache, entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
      if (fs.existsSync(headless)) return headless;
      const full = path.join(pwCache, entry, 'chrome-linux', 'chrome');
      if (fs.existsSync(full)) return full;
    }
  }
  throw new Error('No se encontró Chromium/Chrome. Define CHROME_BIN o instala chromium.');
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

async function waitForHttp(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      // esperar
    }
    await sleep(200);
  }
  throw new Error(`Timeout esperando ${url}`);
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

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 0;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
    this.networkFailures = [];
    this._reqUrls = new Map();
    this.localOrigin = null;
  }

  async connect(localOrigin = null) {
    this.localOrigin = localOrigin;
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
        const desc = msg.params?.exceptionDetails?.exception?.description
          || msg.params?.exceptionDetails?.text
          || 'Uncaught exception';
        this.pageErrors.push(desc);
      } else if (msg.method === 'Network.requestWillBeSent') {
        if (msg.params?.requestId && msg.params?.request?.url) {
          this._reqUrls.set(msg.params.requestId, msg.params.request.url);
        }
      } else if (msg.method === 'Log.entryAdded' && msg.params?.entry?.level === 'error') {
        const entry = msg.params.entry;
        const url = entry.url || '';
        const isExternalOffline =
          this.localOrigin &&
          url &&
          !url.startsWith(this.localOrigin) &&
          String(entry.text || '').includes('ERR_INTERNET_DISCONNECTED');
        if (!isExternalOffline) {
          this.consoleErrors.push(`${entry.text}${url ? ` [${url}]` : ''}`);
        }
      } else if (msg.method === 'Network.loadingFailed') {
        const url = this._reqUrls.get(msg.params?.requestId) || '';
        const errText = msg.params?.errorText || 'Network.loadingFailed';
        const isExternalOffline =
          this.localOrigin &&
          url &&
          !url.startsWith(this.localOrigin) &&
          errText === 'net::ERR_INTERNET_DISCONNECTED';
        if (errText !== 'net::ERR_ABORTED' && !msg.params?.canceled && !isExternalOffline) {
          this.networkFailures.push(`${errText} (${msg.params?.type || 'unknown'}) [${url}]`);
        }
      }
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Log.enable');
    await this.send('Network.enable');
    await this.setViewport(1280, 900, false);
  }

  async setViewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile,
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
    await this.waitFor(() => this.eval('document.readyState === "complete"'), 15000, `carga de ${url}`);
    await sleep(450);
  }

  async reload() {
    await this.send('Page.reload', { ignoreCache: true });
    await this.waitFor(() => this.eval('document.readyState === "complete"'), 15000, 'reload');
    await sleep(450);
  }

  async waitFor(fn, timeoutMs = 15000, label = 'condición') {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const val = await fn();
      if (val) return val;
      await sleep(120);
    }
    const body = await this.eval('document.body.innerText.slice(0, 600)').catch(() => '');
    const href = await this.eval('window.location.pathname').catch(() => '');
    throw new Error(`Timeout esperando ${label} (en ${href}). Texto visible:\n${body}`);
  }

  async waitForPath(expectedPath, timeoutMs = 12000) {
    return this.waitFor(
      () => this.eval(`window.location.pathname === ${JSON.stringify(expectedPath)}`),
      timeoutMs,
      `ruta ${expectedPath}`,
    );
  }

  async waitForSettled(timeoutMs = 12000) {
    await this.waitFor(
      () => this.eval(`(() => {
        const txt = (document.body.innerText || '').trim();
        return txt.length > 10 && !txt.includes('Cargando módulo…');
      })()`),
      timeoutMs,
      'renderizado estable',
    );
    await sleep(350);
  }

  async waitForText(substr, timeoutMs = 12000) {
    const escaped = JSON.stringify(substr);
    return this.waitFor(
      () => this.eval(`(document.body.innerText || '').includes(${escaped})`),
      timeoutMs,
      `texto "${substr}"`,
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
      const b = btns.find(x => !x.disabled && (x.innerText || '').includes(${JSON.stringify(text)}));
      if (!b) return false;
      b.click();
      return true;
    })()`);
    assert.equal(ok, true, `No se encontró botón habilitado con texto "${text}"`);
  }

  close() {
    try { this.ws?.close(); } catch { /* ignore */ }
  }
}

async function main() {
  assert.ok(fs.existsSync(path.join(BE_DIR, 'app', 'main.py')), `No se encontró backend en ${BE_DIR}`);
  const chromeBin = findChromeBinary();
  const pythonBin = findPythonBinary();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openmotors-audit-e2e-'));
  const DIST_DIR = path.join(tmpDir, 'dist-audit');
  const viteBin = path.join(FE_DIR, 'node_modules', '.bin', 'vite');

  execFileSync(viteBin, ['build', '--outDir', DIST_DIR, '--emptyOutDir'], {
    cwd: FE_DIR,
    env: { ...process.env, VITE_API_URL: '/api' },
    stdio: 'pipe',
  });

  const dbFile = path.join(tmpDir, 'audit_e2e.sqlite');
  const bePort = await getFreePort();
  const fePort = await getFreePort();
  const cdpPort = await getFreePort();
  const beBase = `http://127.0.0.1:${bePort}`;
  const feBase = `http://127.0.0.1:${fePort}`;

  const apiLog = [];
  const server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath.startsWith('/api')) {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const rawBody = Buffer.concat(chunks);
        const proxyReq = http.request(
          {
            hostname: '127.0.0.1',
            port: bePort,
            path: req.url,
            method: req.method,
            headers: { ...req.headers, host: `127.0.0.1:${bePort}` },
          },
          (proxyRes) => {
            const respChunks = [];
            proxyRes.on('data', (d) => respChunks.push(d));
            proxyRes.on('end', () => {
              const respBuf = Buffer.concat(respChunks);
              apiLog.push({
                method: req.method,
                url: req.url,
                status: proxyRes.statusCode || 500,
                bodyPreview: (proxyRes.statusCode || 500) >= 400 ? respBuf.toString('utf8').slice(0, 200) : '',
              });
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

    let filePath = path.join(DIST_DIR, urlPath === '/' ? 'index.html' : urlPath);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(DIST_DIR, 'index.html');
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise((resolve) => server.listen(fePort, '127.0.0.1', resolve));

  const beProc = spawn(
    pythonBin,
    ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', String(bePort)],
    {
      cwd: BE_DIR,
      env: {
        ...process.env,
        DB_URL: `sqlite:///${dbFile}`,
        DATABASE_URL: '',
        JWT_SECRET: 'audit-e2e-reproducible-secret-key-min-32-chars',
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
  const summary = [];

  const mark = (name, extra = {}) => {
    summary.push({ name, ok: true, ...extra });
  };

  try {
    await waitForHttp(`${beBase}/api/health`, 25000);

    // ─── Semilla reproducible sobre BD SQLite temporal ───
    const adminLogin = await apiJson(beBase, '/api/usuarios/login', {
      method: 'POST',
      body: { nombre_usuario: 'admin', contrasena: '123456' },
    });
    assert.equal(adminLogin.status, 200, `Admin login falló: ${JSON.stringify(adminLogin.data)}`);
    const adminToken = adminLogin.data.token;

    const cliRes = await apiJson(beBase, '/api/usuarios', {
      method: 'POST',
      token: adminToken,
      body: {
        nombre_completo: 'Cliente Auditoria',
        nombre_usuario: 'cli_audit',
        correo: 'cli_audit@test.local',
        contrasena: 'Password123!',
        telefono: '0991112233',
        cedula: '1710034065',
      },
    });
    assert.equal(cliRes.status, 201);

    const mec1Res = await apiJson(beBase, '/api/usuarios', {
      method: 'POST',
      token: adminToken,
      body: {
        nombre_completo: 'Mecanico Uno',
        nombre_usuario: 'mec_audit1',
        correo: 'mec_audit1@test.local',
        contrasena: 'Password123!',
        telefono: '0991112244',
        cedula: '1712345675',
      },
    });
    assert.equal(mec1Res.status, 201);

    const mec2Res = await apiJson(beBase, '/api/usuarios', {
      method: 'POST',
      token: adminToken,
      body: {
        nombre_completo: 'Mecanico Dos',
        nombre_usuario: 'mec_audit2',
        correo: 'mec_audit2@test.local',
        contrasena: 'Password123!',
        telefono: '0991112255',
        cedula: '0102030400',
      },
    });
    assert.equal(mec2Res.status, 201, `mec2Res falló: ${JSON.stringify(mec2Res.data)}`);

    const roles = (await apiJson(beBase, '/api/rol', { token: adminToken })).data;
    const rolMec = roles.find((r) => r.nombre === 'MECANICO');
    await apiJson(beBase, '/api/usuario_rol/asignar', {
      method: 'POST',
      token: adminToken,
      body: { id_usuario: mec1Res.data.id_usuario, id_rol: rolMec.id_rol },
    });
    await apiJson(beBase, '/api/usuario_rol/asignar', {
      method: 'POST',
      token: adminToken,
      body: { id_usuario: mec2Res.data.id_usuario, id_rol: rolMec.id_rol },
    });

    const cat = await apiJson(beBase, '/api/categorias', {
      method: 'POST',
      token: adminToken,
      body: { nombre: 'Filtros Auditoria' },
    });
    assert.equal(cat.status, 201);

    const prod = await apiJson(beBase, '/api/productos', {
      method: 'POST',
      token: adminToken,
      body: {
        nombre: 'Filtro Aceite Auditoria',
        codigo_personal: 'AUD-FILT-01',
        codigo_barras: '789000999888',
        id_categoria: cat.data.id_categoria,
        costo: 5.0,
        pvp: 12.0,
        stock: 8,
        stock_minimo: 3,
      },
    });
    assert.equal(prod.status, 201);

    const veh = await apiJson(beBase, '/api/vehiculos', {
      method: 'POST',
      token: adminToken,
      body: {
        marca: 'Toyota',
        modelo: 'Corolla',
        anio: 2021,
        placa: 'AUD-1234',
        kilometraje: 35000,
        id_usuario: cliRes.data.id_usuario,
      },
    });
    assert.equal(veh.status, 201);

    const rec1 = await apiJson(beBase, '/api/recepciones', {
      method: 'POST',
      token: adminToken,
      body: {
        id_vehiculo: veh.data.id_vehiculo,
        id_encargado: mec1Res.data.id_usuario,
        kilometraje: 35000,
        nivel_combustible: '3/4',
        sin_danos_previos: true,
        foto_frente: 'https://img.test/f1.jpg',
        foto_posterior: 'https://img.test/p1.jpg',
        foto_lateral_izq: 'https://img.test/li1.jpg',
        foto_lateral_der: 'https://img.test/ld1.jpg',
        firma_cliente: 'data:image/png;base64,iVBORw0KGgo=',
        crear_orden_automatica: true,
      },
    });
    assert.equal(rec1.status, 201);
    const ordenMec1Id = rec1.data.id_registro;

    const rec2 = await apiJson(beBase, '/api/recepciones', {
      method: 'POST',
      token: adminToken,
      body: {
        id_vehiculo: veh.data.id_vehiculo,
        id_encargado: mec2Res.data.id_usuario,
        kilometraje: 35100,
        nivel_combustible: '1/2',
        sin_danos_previos: true,
        foto_frente: 'https://img.test/f2.jpg',
        foto_posterior: 'https://img.test/p2.jpg',
        foto_lateral_izq: 'https://img.test/li2.jpg',
        foto_lateral_der: 'https://img.test/ld2.jpg',
        firma_cliente: 'data:image/png;base64,iVBORw0KGgo=',
        crear_orden_automatica: true,
      },
    });
    assert.equal(rec2.status, 201);
    const ordenMec2Id = rec2.data.id_registro;

    const enlace = await apiJson(beBase, `/api/registros/${ordenMec1Id}/enlaces`, {
      method: 'POST',
      token: adminToken,
      body: { horas_vigencia: 48 },
    });
    assert.equal(enlace.status, 201);
    const publicToken = enlace.data.token;

    // ─── Arrancar Chromium Headless ───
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
    await cdp.connect(feBase);

    const clearSession = async () => {
      await cdp.eval('localStorage.clear(); sessionStorage.clear();');
    };

    const loginViaUi = async (identificador, password) => {
      await cdp.goto(`${feBase}/login`);
      await cdp.waitForSettled();
      await cdp.setInputValue('input[autocomplete="username"], input[name="correo"], input[type="text"]', identificador);
      await cdp.setInputValue('input[type="password"]', password);
      await cdp.clickButtonByText('Ingresar');
    };

    // =========================================================================
    // BLOQUE 1: Rutas públicas, redirección sin sesión, 404 y recuperación real
    // =========================================================================
    await cdp.goto(`${feBase}/dashboard`);
    await cdp.waitForPath('/login');
    mark('public_redirect_unauthenticated');

    // Login inválido controlado (401 esperado)
    const beforeInvalidLogin = apiLog.length;
    await loginViaUi('admin', 'ClaveIncorrecta99');
    await cdp.waitFor(
      () => cdp.eval(`(() => {
        const t = document.body.innerText;
        return t.includes('incorrect') || t.includes('inválid') || t.includes('error') || t.includes('Error') || t.includes('Credenciales');
      })()`),
      10000,
      'mensaje de error por login inválido',
    );
    const loginErrCalls = apiLog.slice(beforeInvalidLogin).filter((x) => x.url.includes('/usuarios/login'));
    assert.ok(loginErrCalls.some((x) => x.status === 401), 'Login inválido debe recibir 401');
    mark('login_invalid_controlled_401');

    // Ruta 404 sin sesión
    await cdp.goto(`${feBase}/esta-ruta-no-existe`);
    await cdp.waitForText('Página no encontrada');
    await cdp.waitForText('404');
    mark('not_found_unauthenticated');

    // Recuperación real conectada al backend + restablecimiento completo + persistencia de nueva clave
    const beforeRecover = apiLog.length;
    await cdp.goto(`${feBase}/recuperar`);
    await cdp.waitForText('Recuperar contraseña');
    await cdp.setInputValue('input[type="email"]', 'cli_audit@test.local');
    await cdp.clickButtonByText('Enviar instrucciones de recuperación');
    await cdp.waitForText('Establecer nueva contraseña');
    const recoverCalls = apiLog.slice(beforeRecover).filter((x) => x.url.includes('/recuperacion/solicitar'));
    assert.ok(recoverCalls.some((x) => x.status === 200), 'RecuperarPage debe invocar /usuarios/recuperacion/solicitar');

    // Enviar token inválido primero: debe mostrar error controlado sin cambiar la clave
    await cdp.setInputValue('input[name="token"]', 'TOKEN-INVALIDO-AUDITORIA');
    await cdp.setInputValue('input[name="nueva_contrasena"]', 'ClaveAuditoria2026!');
    await cdp.setInputValue('input[name="confirmar"]', 'ClaveAuditoria2026!');
    await cdp.clickButtonByText('Guardar nueva contraseña');
    await cdp.waitFor(() => cdp.eval('Boolean(document.querySelector(\'[role="alert"]\'))'), 10000, 'alerta error token inválido');

    // Leer el token real emitido en la BD SQLite aislada y completar el restablecimiento en UI
    const realRecoveryToken = execFileSync(
      pythonBin,
      ['-c', 'import sqlite3, sys; c = sqlite3.connect(sys.argv[1]); r = c.execute("SELECT token FROM recuperacion_contrasena ORDER BY id DESC LIMIT 1").fetchone(); print(r[0] if r else "")', dbFile],
      { encoding: 'utf8' },
    ).trim();
    assert.ok(realRecoveryToken.length > 10, 'Debe existir un token de recuperación persistido en BD');

    await cdp.setInputValue('input[name="token"]', realRecoveryToken);
    await cdp.setInputValue('input[name="nueva_contrasena"]', 'ClaveAuditoria2026!');
    await cdp.setInputValue('input[name="confirmar"]', 'ClaveAuditoria2026!');
    await cdp.clickButtonByText('Guardar nueva contraseña');
    await cdp.waitForText('Contraseña actualizada');

    // Comprobar persistencia real: clave vieja falla (401) y clave nueva inicia sesión
    const oldLoginCheck = await apiJson(beBase, '/api/usuarios/login', {
      method: 'POST',
      body: { nombre_usuario: 'cli_audit', contrasena: 'Password123!' },
    });
    assert.equal(oldLoginCheck.status, 401, 'La clave anterior del cliente debe ser rechazada tras el restablecimiento');
    const newLoginCheck = await apiJson(beBase, '/api/usuarios/login', {
      method: 'POST',
      body: { nombre_usuario: 'cli_audit', contrasena: 'ClaveAuditoria2026!' },
    });
    assert.equal(newLoginCheck.status, 200, 'La nueva clave del cliente debe iniciar sesión correctamente');
    mark('recover_password_full_ui_and_persistence');

    // Otras rutas públicas + seguimiento público con reload
    for (const [pubRoute, marker] of [
      ['/registro', 'Crear cuenta'],
      ['/privacidad', 'Privacidad'],
      ['/terminos', 'Términos'],
    ]) {
      await cdp.goto(`${feBase}${pubRoute}`);
      await cdp.waitForSettled();
      const body = await cdp.eval('document.body.innerText');
      assert.ok(body.length > 50, `Ruta pública ${pubRoute} vacía (esperado ${marker})`);
    }
    const beforeTrack = apiLog.length;
    await cdp.goto(`${feBase}/seguimiento/${publicToken}`);
    await cdp.waitForText('AUD-1234');
    await cdp.reload();
    await cdp.waitForText('AUD-1234');
    const trackErrors = apiLog.slice(beforeTrack).filter((x) => x.status >= 400);
    assert.equal(trackErrors.length, 0, `Errores en seguimiento público: ${JSON.stringify(trackErrors)}`);
    mark('public_tracking_and_reload');

    // =========================================================================
    // BLOQUE 2: Sesión ADMIN (1280x900) — todas las rutas, reloads y 0 errores
    // =========================================================================
    await clearSession();
    const adminApiStart = apiLog.length;
    const adminPageErrStart = cdp.pageErrors.length;
    const adminConsoleErrStart = cdp.consoleErrors.length;
    const adminNetFailStart = cdp.networkFailures.length;
    await loginViaUi('admin', '123456');
    await cdp.waitForPath('/dashboard');
    await cdp.waitForSettled();

    const adminRoutes = [
      '/dashboard',
      '/registros',
      `/ordenes/${ordenMec1Id}`,
      '/carros',
      `/carros/${veh.data.id_vehiculo}`,
      '/clientes',
      '/inventario',
      '/inventario/escaneo',
      '/proveedores',
      '/herramientas',
      '/personal',
      '/alertas',
      '/diagnostico',
      '/pagos',
      '/contabilidad',
      '/usuarios',
      '/ajustes',
    ];

    for (const route of adminRoutes) {
      await cdp.goto(`${feBase}${route}`);
      await cdp.waitForPath(route);
      await cdp.waitForSettled();
    }

    // Probar reload en rutas internas clave
    for (const reloadRoute of ['/registros', `/ordenes/${ordenMec1Id}`, '/inventario']) {
      await cdp.goto(`${feBase}${reloadRoute}`);
      await cdp.waitForSettled();
      await cdp.reload();
      await cdp.waitForPath(reloadRoute);
      await cdp.waitForSettled();
    }

    // Alias /perfiles -> /usuarios
    await cdp.goto(`${feBase}/perfiles`);
    await cdp.waitForPath('/usuarios');

    // 404 autenticado -> ofrece volver al inicio
    await cdp.goto(`${feBase}/ruta-inexistente-admin`);
    await cdp.waitForText('Página no encontrada');
    await cdp.waitForText('Volver al inicio');

    // Persistencia real desde UI: crear proveedor en /proveedores, recargar y validar en DOM y API
    await cdp.goto(`${feBase}/proveedores`);
    await cdp.waitForSettled();
    await cdp.clickButtonByText('Nuevo proveedor');
    await cdp.waitForText('RUC / código proveedor');
    await cdp.setInputValue('input[placeholder*="MOTUL"]', 'PROV-E2E');
    await cdp.setInputValue('input[placeholder*="Distribuidora"]', 'Distribuidora E2E Real');
    await cdp.clickButtonByText('Guardar');
    await cdp.waitForText('Distribuidora E2E Real');
    await cdp.reload();
    await cdp.waitForText('Distribuidora E2E Real');
    const provsApi = await apiJson(beBase, '/api/proveedores-contactos', { token: adminToken });
    assert.ok(
      Array.isArray(provsApi.data) && provsApi.data.some((p) => p.codigo === 'PROV-E2E' && p.nombre === 'Distribuidora E2E Real'),
      'El proveedor creado desde la UI debe persistir en el backend tras recargar',
    );

    // Cambio de tema en /ajustes
    await cdp.goto(`${feBase}/ajustes`);
    await cdp.waitForSettled();
    const darkBefore = await cdp.eval('document.documentElement.classList.contains("dark")');
    const toggled = await cdp.eval(`(() => {
      const btn = document.querySelector('button[aria-label="Alternar tema oscuro"]');
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    assert.equal(toggled, true, 'Debe existir el control de tema en /ajustes');
    await sleep(250);
    const darkAfter = await cdp.eval('document.documentElement.classList.contains("dark")');
    assert.notEqual(darkBefore, darkAfter, 'El selector de tema en /ajustes debe alternar la clase dark');

    const adminBadApi = apiLog.slice(adminApiStart).filter((x) => x.status >= 400);
    assert.equal(adminBadApi.length, 0, `ADMIN tuvo respuestas HTTP >= 400: ${JSON.stringify(adminBadApi)}`);
    assert.equal(cdp.pageErrors.length, adminPageErrStart, `ADMIN tuvo pageErrors: ${JSON.stringify(cdp.pageErrors.slice(adminPageErrStart))}`);
    assert.equal(cdp.consoleErrors.length, adminConsoleErrStart, `ADMIN tuvo consoleErrors: ${JSON.stringify(cdp.consoleErrors.slice(adminConsoleErrStart))}`);
    assert.equal(cdp.networkFailures.length, adminNetFailStart, `ADMIN tuvo networkFailures: ${JSON.stringify(cdp.networkFailures.slice(adminNetFailStart))}`);
    mark('admin_all_routes_reloads_theme_provider_persistence', { routesChecked: adminRoutes.length });

    // =========================================================================
    // BLOQUE 3: Sesión MECÁNICO (1280x900) — sin 403 en /clientes e /inventario
    // =========================================================================
    await clearSession();
    const mecApiStart = apiLog.length;
    const mecPageErrStart = cdp.pageErrors.length;
    const mecConsoleErrStart = cdp.consoleErrors.length;
    const mecNetFailStart = cdp.networkFailures.length;
    await loginViaUi('mec_audit1', 'Password123!');
    await cdp.waitForPath('/dashboard');
    await cdp.waitForSettled();

    const mecAllowed = [
      '/dashboard',
      '/registros',
      `/ordenes/${ordenMec1Id}`,
      '/carros',
      '/clientes',
      '/inventario',
      '/herramientas',
      '/personal',
      '/alertas',
      '/diagnostico',
      '/ajustes',
    ];
    for (const route of mecAllowed) {
      await cdp.goto(`${feBase}${route}`);
      await cdp.waitForPath(route);
      await cdp.waitForSettled();
    }

    // Verificar guardas: rutas restringidas redirigen a /dashboard sin llamadas 403
    for (const blocked of ['/usuarios', '/pagos', '/inventario/escaneo', '/contabilidad', '/proveedores']) {
      await cdp.goto(`${feBase}${blocked}`);
      await cdp.waitForPath('/dashboard');
    }

    const mecBadApi = apiLog.slice(mecApiStart).filter((x) => x.status >= 400);
    assert.equal(mecBadApi.length, 0, `MECÁNICO tuvo respuestas HTTP >= 400 inesperadas: ${JSON.stringify(mecBadApi)}`);
    assert.equal(cdp.pageErrors.length, mecPageErrStart, `MECÁNICO tuvo pageErrors: ${JSON.stringify(cdp.pageErrors.slice(mecPageErrStart))}`);
    assert.equal(cdp.consoleErrors.length, mecConsoleErrStart, `MECÁNICO tuvo consoleErrors: ${JSON.stringify(cdp.consoleErrors.slice(mecConsoleErrStart))}`);
    assert.equal(cdp.networkFailures.length, mecNetFailStart, `MECÁNICO tuvo networkFailures: ${JSON.stringify(cdp.networkFailures.slice(mecNetFailStart))}`);

    // Interacción real en /ordenes/:id: guardar horas_estimadas=3.5, verificar persistencia tras reload,
    // y confirmar que intentar enviar 0 NO borra el valor persistido
    await cdp.goto(`${feBase}/ordenes/${ordenMec1Id}`);
    await cdp.waitForSettled();
    await cdp.eval(`(() => {
      const det = document.querySelector('details');
      if (det) det.open = true;
    })()`);
    await cdp.setInputValue('input[name="horas_estimadas"]', '3.5');
    await cdp.eval(`(() => {
      const inp = document.querySelector('input[name="horas_estimadas"]');
      const form = inp?.closest('form');
      form?.querySelector('button[type="submit"]')?.click();
    })()`);
    await cdp.waitForText('Estimación guardada');
    await cdp.reload();
    await cdp.waitForSettled();
    const ordenTrasEstimacion = await apiJson(beBase, `/api/registros/${ordenMec1Id}`, { token: adminToken });
    assert.equal(ordenTrasEstimacion.data.horas_estimadas, 3.5, 'horas_estimadas=3.5 debe persistir en backend tras reload');

    // Intentar enviar 0 (desactivando validación HTML5 para probar la lógica JS) -> no debe borrar 3.5
    await cdp.eval(`(() => {
      const det = document.querySelector('details');
      if (det) det.open = true;
      const inp = document.querySelector('input[name="horas_estimadas"]');
      const form = inp?.closest('form');
      if (form) form.noValidate = true;
    })()`);
    await cdp.setInputValue('input[name="horas_estimadas"]', '0');
    await cdp.eval(`(() => {
      const inp = document.querySelector('input[name="horas_estimadas"]');
      const form = inp?.closest('form');
      form?.querySelector('button[type="submit"]')?.click();
    })()`);
    await cdp.waitForText('mayores a 0');
    const ordenTrasCero = await apiJson(beBase, `/api/registros/${ordenMec1Id}`, { token: adminToken });
    assert.equal(ordenTrasCero.data.horas_estimadas, 3.5, 'Enviar 0 en horas_estimadas NO debe borrar ni sobreescribir el valor persistido');

    // Verificar aislamiento: intentar abrir orden de mec2 debe devolver 403/404 controlado en pantalla
    const beforeForeignOrder = apiLog.length;
    await cdp.goto(`${feBase}/ordenes/${ordenMec2Id}`);
    await cdp.waitForSettled();
    const foreignCalls = apiLog.slice(beforeForeignOrder).filter((x) => x.url.includes(`/registros/${ordenMec2Id}/flujo`));
    assert.ok(
      foreignCalls.some((x) => x.status === 403 || x.status === 404),
      `Orden ajena debe devolver 403 o 404 del servidor. Recibido: ${JSON.stringify(foreignCalls)}`,
    );
    await cdp.waitForText('No pudimos cargar esta orden');

    // Recepción sin reasignación involuntaria en UI: asignar mec2 como APOYO con permiso recepcion,
    // editar observaciones de la recepción de mec1 desde /ordenes/:id y verificar que rec.id_encargado sigue siendo mec1
    await apiJson(beBase, `/api/usuarios/${mec2Res.data.id_usuario}/permisos`, {
      method: 'PUT',
      token: adminToken,
      body: { permisos: ['recepcion'] },
    });
    await apiJson(beBase, `/api/registros/${ordenMec1Id}/mecanicos`, {
      method: 'POST',
      token: adminToken,
      body: { id_mecanico: mec2Res.data.id_usuario, rol_orden: 'APOYO' },
    });
    await clearSession();
    const apoyoApiStart = apiLog.length;
    const apoyoConsoleStart = cdp.consoleErrors.length;
    await loginViaUi('mec_audit2', 'Password123!');
    await cdp.waitForPath('/dashboard');
    await cdp.goto(`${feBase}/ordenes/${ordenMec1Id}`);
    await cdp.waitForSettled();
    await cdp.setInputValue('input[name="observaciones"]', 'Revisado por mecánico apoyo E2E');
    await cdp.clickButtonByText('Guardar recepción');
    await cdp.waitForText('Recepción guardada');
    await cdp.reload();
    await cdp.waitForSettled();
    const recActualizada = await apiJson(beBase, `/api/recepciones/registro/${ordenMec1Id}`, { token: adminToken });
    assert.equal(recActualizada.status, 200);
    assert.equal(recActualizada.data.observaciones, 'Revisado por mecánico apoyo E2E', 'La edición de recepción desde UI debe persistir tras reload');
    assert.equal(
      recActualizada.data.id_encargado,
      mec1Res.data.id_usuario,
      'Editar una recepción desde UI como mecánico apoyo NO debe reasignar id_encargado',
    );
    const apoyoBadApi = apiLog.slice(apoyoApiStart).filter((x) => x.status >= 400);
    assert.equal(apoyoBadApi.length, 0, `Edición de recepción por apoyo tuvo HTTP >= 400: ${JSON.stringify(apoyoBadApi)}`);
    assert.equal(cdp.consoleErrors.length, apoyoConsoleStart, `Edición de recepción tuvo consoleErrors: ${JSON.stringify(cdp.consoleErrors.slice(apoyoConsoleStart))}`);
    mark('mecanico_routes_guards_isolation_and_recepcion_no_reassignment', {
      routesChecked: mecAllowed.length,
      foreignStatus: foreignCalls[0]?.status,
    });

    // =========================================================================
    // BLOQUE 4: Sesión CLIENTE (1280x900) — portal, mi-carro, orden propia y guardas
    // =========================================================================
    await clearSession();
    const cliApiStart = apiLog.length;
    const cliPageErrStart = cdp.pageErrors.length;
    const cliConsoleErrStart = cdp.consoleErrors.length;
    const cliNetFailStart = cdp.networkFailures.length;
    await loginViaUi('cli_audit', 'ClaveAuditoria2026!');
    await cdp.waitFor(() => cdp.eval('["/dashboard","/portal"].includes(window.location.pathname)'), 12000, 'inicio cliente');
    await cdp.waitForSettled();

    for (const route of ['/portal', '/mi-carro', `/ordenes/${ordenMec1Id}`, '/ajustes']) {
      await cdp.goto(`${feBase}${route}`);
      await cdp.waitForPath(route);
      await cdp.waitForSettled();
    }

    // Bloqueo de rutas del taller para cliente
    for (const blocked of ['/registros', '/inventario', '/carros', '/clientes', '/usuarios', '/alertas']) {
      await cdp.goto(`${feBase}${blocked}`);
      await cdp.waitForPath('/dashboard');
    }

    const cliBadApi = apiLog.slice(cliApiStart).filter((x) => x.status >= 400);
    assert.equal(cliBadApi.length, 0, `CLIENTE tuvo respuestas HTTP >= 400: ${JSON.stringify(cliBadApi)}`);
    assert.equal(cdp.pageErrors.length, cliPageErrStart, `CLIENTE tuvo pageErrors: ${JSON.stringify(cdp.pageErrors.slice(cliPageErrStart))}`);
    assert.equal(cdp.consoleErrors.length, cliConsoleErrStart, `CLIENTE tuvo consoleErrors: ${JSON.stringify(cdp.consoleErrors.slice(cliConsoleErrStart))}`);
    assert.equal(cdp.networkFailures.length, cliNetFailStart, `CLIENTE tuvo networkFailures: ${JSON.stringify(cdp.networkFailures.slice(cliNetFailStart))}`);
    mark('cliente_portal_routes_and_guards');

    // =========================================================================
    // BLOQUE 5: Vista MÓVIL (390x844) — ADMIN, CLIENTE y seguimiento público
    // =========================================================================
    await cdp.setViewport(390, 844, true);
    const mobileApiStart = apiLog.length;
    const mobilePageErrStart = cdp.pageErrors.length;
    const mobileConsoleErrStart = cdp.consoleErrors.length;
    const mobileNetFailStart = cdp.networkFailures.length;

    const checkNoOverflow = async (label) => {
      const metrics = await cdp.eval('({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })');
      assert.ok(
        metrics.sw <= metrics.iw + 12,
        `Desbordamiento horizontal en móvil (${label}): scrollWidth=${metrics.sw} > innerWidth=${metrics.iw}`,
      );
    };

    // Cliente en móvil
    for (const r of ['/portal', '/mi-carro']) {
      await cdp.goto(`${feBase}${r}`);
      await cdp.waitForSettled();
      await checkNoOverflow(`cliente ${r}`);
    }

    // Seguimiento público en móvil
    await cdp.goto(`${feBase}/seguimiento/${publicToken}`);
    await cdp.waitForText('AUD-1234');
    await checkNoOverflow('seguimiento público');

    // Admin en móvil
    await clearSession();
    await loginViaUi('admin', '123456');
    await cdp.waitForPath('/dashboard');
    await cdp.waitForSettled();
    for (const r of ['/dashboard', '/registros', `/ordenes/${ordenMec1Id}`, '/inventario', '/ajustes']) {
      await cdp.goto(`${feBase}${r}`);
      await cdp.waitForSettled();
      await checkNoOverflow(`admin ${r}`);
    }

    const mobileBadApi = apiLog.slice(mobileApiStart).filter((x) => x.status >= 400);
    assert.equal(mobileBadApi.length, 0, `MÓVIL tuvo respuestas HTTP >= 400: ${JSON.stringify(mobileBadApi)}`);
    assert.equal(cdp.pageErrors.length, mobilePageErrStart, `MÓVIL tuvo pageErrors: ${JSON.stringify(cdp.pageErrors.slice(mobilePageErrStart))}`);
    assert.equal(cdp.consoleErrors.length, mobileConsoleErrStart, `MÓVIL tuvo consoleErrors: ${JSON.stringify(cdp.consoleErrors.slice(mobileConsoleErrStart))}`);
    assert.equal(cdp.networkFailures.length, mobileNetFailStart, `MÓVIL tuvo networkFailures: ${JSON.stringify(cdp.networkFailures.slice(mobileNetFailStart))}`);
    mark('mobile_viewport_390x844_verified');

    console.log(JSON.stringify({ ok: true, totalApiCalls: apiLog.length, checks: summary }, null, 2));
  } finally {
    if (cdp) cdp.close();
    if (chromeProc && !chromeProc.killed) chromeProc.kill('SIGTERM');
    if (beProc && !beProc.killed) beProc.kill('SIGTERM');
    server.close();
    await sleep(500);
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 });
    } catch {
      /* limpieza best-effort si Chrome tarda en liberar el caché */
    }
  }
}

main().catch((err) => {
  console.error('FALLO AUDITORÍA E2E:', err);
  process.exit(1);
});
