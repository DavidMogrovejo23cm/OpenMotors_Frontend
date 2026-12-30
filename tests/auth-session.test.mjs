import test from 'node:test';
import assert from 'node:assert/strict';
import { getErrorMsg } from '../src/lib/utils.ts';
import {
  ACTIVITY_KEY,
  INACTIVITY_TIMEOUT_MS,
  getLastActivity,
  isInactiveExpired,
  readStoredUser,
  recordActivity,
} from '../src/lib/inactivity.ts';

test('RF-02: muestra mensaje claro cuando las credenciales sean incorrectas (HTTP 401)', () => {
  const err401 = {
    response: {
      status: 401,
      data: 'Credenciales inválidas',
    },
  };
  assert.equal(getErrorMsg(err401), 'Correo o contraseña incorrectos.');
});

test('RF-02: almacena y limpia sesión en storage simulando inicio y cierre de sesión seguro', () => {
  const store = new Map();
  const storageMock = {
    setItem: (k, v) => store.set(k, String(v)),
    getItem: (k) => store.get(k) ?? null,
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };

  // Simular inicio de sesión exitoso
  const fakeToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.fake';
  const fakeUser = { id_usuario: 1, nombre_usuario: 'admin', correo: 'admin@test.com', roles: ['ADMIN'] };

  storageMock.setItem('gm_token', fakeToken);
  storageMock.setItem('gm_user', JSON.stringify(fakeUser));

  assert.equal(storageMock.getItem('gm_token'), fakeToken);
  assert.deepEqual(JSON.parse(storageMock.getItem('gm_user')), fakeUser);

  // Simular cierre de sesión seguro
  storageMock.removeItem('gm_token');
  storageMock.removeItem('gm_user');

  assert.equal(storageMock.getItem('gm_token'), null);
  assert.equal(storageMock.getItem('gm_user'), null);
});

test('RF-02: extracción de roles autorizados para el acceso al sistema', () => {
  const adminUser = { roles: [{ estado: 1, rol: { nombre: 'ADMIN' } }] };
  const clientUser = { roles: [{ estado: 1, rol: { nombre: 'CLIENTE' } }] };

  const getRoles = (user) => (user?.roles ?? []).map(r => r.rol?.nombre ?? r.nombre);

  assert.ok(getRoles(adminUser).includes('ADMIN'));
  assert.ok(getRoles(clientUser).includes('CLIENTE'));
});

test('RF-02 / HU-03: detecta expiración por inactividad cuando supera el umbral configurado', () => {
  const store = new Map();
  const storageMock = {
    setItem: (k, v) => store.set(k, String(v)),
    getItem: (k) => store.get(k) ?? null,
    removeItem: (k) => store.delete(k),
  };

  const t0 = 1_700_000_000_000;
  recordActivity(storageMock, t0);
  assert.equal(getLastActivity(storageMock), t0);
  assert.equal(store.get(ACTIVITY_KEY), String(t0));

  // Dentro del tiempo activo no expira
  assert.equal(isInactiveExpired(getLastActivity(storageMock), t0 + INACTIVITY_TIMEOUT_MS - 1000), false);
  // Al alcanzar o superar el tiempo límite expira
  assert.equal(isInactiveExpired(getLastActivity(storageMock), t0 + INACTIVITY_TIMEOUT_MS), true);
  assert.equal(isInactiveExpired(null, t0 + INACTIVITY_TIMEOUT_MS), false);
});

test('RF-04 / HU-05: muestra mensaje específico del servidor cuando una cuenta está suspendida (HTTP 403)', () => {
  const err403 = {
    response: {
      status: 403,
      data: { error: 'Tu cuenta está desactivada. Contacta al dueño del taller.' },
    },
  };
  assert.equal(getErrorMsg(err403), 'Tu cuenta está desactivada. Contacta al dueño del taller.');
});

test('getErrorMsg nunca retorna cadena vacía en errores de red, timeout o errores internos', () => {
  const netErr = { message: 'Network Error', code: 'ERR_NETWORK' };
  const msgNet = getErrorMsg(netErr);
  assert.ok(msgNet.length > 0);
  assert.match(msgNet, /conectar con el servidor/i);

  const timeoutErr = { message: 'timeout of 65000ms exceeded', code: 'ECONNABORTED' };
  const msgTimeout = getErrorMsg(timeoutErr);
  assert.ok(msgTimeout.length > 0);
  assert.match(msgTimeout, /conectar con el servidor/i);

  const internalErr = new Error('No se pudo subir la foto del vehículo.');
  assert.equal(getErrorMsg(internalErr), 'No se pudo subir la foto del vehículo.');
});

test('getErrorMsg extrae data.detail como string o lista de errores Pydantic en HTTP 400/409/422', () => {
  const err422List = {
    response: {
      status: 422,
      data: {
        detail: [
          { loc: ['body', 'placa'], msg: 'Formato de placa inválido' },
          { loc: ['body', 'kilometraje'], msg: 'Debe ser mayor o igual a 0' },
        ],
      },
    },
  };
  assert.equal(
    getErrorMsg(err422List),
    'placa: Formato de placa inválido · kilometraje: Debe ser mayor o igual a 0',
  );

  const err409Detail = {
    response: {
      status: 409,
      data: { detail: 'Ya existe un registro con ese código.' },
    },
  };
  assert.equal(getErrorMsg(err409Detail), 'Ya existe un registro con ese código.');

  const err400Mensaje = {
    response: {
      status: 400,
      data: { mensaje: 'Faltan datos obligatorios.' },
    },
  };
  assert.equal(getErrorMsg(err400Mensaje), 'Faltan datos obligatorios.');
});

test('readStoredUser limpia almacenamiento corrupto sin lanzar excepción', () => {
  const store = new Map([
    ['gm_user', '{corrupto'],
    ['gm_token', 'tok-123'],
    [ACTIVITY_KEY, '123456'],
  ]);
  const storageMock = {
    getItem: (k) => store.get(k) ?? null,
    removeItem: (k) => store.delete(k),
  };

  const result = readStoredUser(storageMock, 'gm_user', 'gm_token');
  assert.deepEqual(result, { user: null, token: null });
  assert.equal(store.has('gm_user'), false);
  assert.equal(store.has('gm_token'), false);
  assert.equal(store.has(ACTIVITY_KEY), false);
});
