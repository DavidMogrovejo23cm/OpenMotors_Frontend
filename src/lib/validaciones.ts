/**
 * Validaciones y sanitizadores centralizados de Ecuador para usuarios,
 * autenticación, cuentas, vehículos, entregas, ventas y proveedores.
 * Reglas espejo del backend (app/core/validaciones_ec.py).
 */

export const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,30}$/;
export const EMAIL_REGEX = /^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,12}$/i;
export const PLACA_REGEX = /^[A-Z0-9-]{5,10}$/;

const NOMBRE_PERSONA_REGEX = /^[A-Za-zÁÉÍÓÚáéíóúÑñÜü]+(?:(?:['-][A-Za-zÁÉÍÓÚáéíóúÑñÜü]+)|\s+[A-Za-zÁÉÍÓÚáéíóúÑñÜü]+(?:['-][A-Za-zÁÉÍÓÚáéíóúÑñÜü]+)*)*$/;
const PASAPORTE_REGEX = /^[A-Z]{1,4}-?\d{4,12}[A-Z0-9-]{0,6}$/;
const CIUDAD_REGEX = /^[A-Za-zÁÉÍÓÚáéíóúÑñÜü]+(?:[\s.-]+[A-Za-zÁÉÍÓÚáéíóúÑñÜü]+)*\.?$/;
const COLOR_REGEX = /^[A-Za-zÁÉÍÓÚáéíóúÑñÜü]+(?:[\s/-]+[A-Za-zÁÉÍÓÚáéíóúÑñÜü]+)*$/;
const VIN_REGEX = /^[A-HJ-NPR-Z0-9]{8,17}$/;
const LOCAL_EMAIL_REGEX = /^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?$/;
const DOMAIN_LABEL_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD_REGEX = /^[a-z]{2,12}$/;
const CELULAR_EC_REGEX = /^(?:09\d{8}|\+?5939\d{8})$/;
const FIJO_EC_REGEX = /^(?:0[2-7]\d{7}|\+?593[2-7]\d{7})$/;

const TYPO_DOMINIOS: Record<string, string> = {
  'gamil.com': 'gmail.com',
  'gmial.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.cm': 'gmail.com',
  'gmail.om': 'gmail.com',
  'gmail.cmo': 'gmail.com',
  'hotmial.com': 'hotmail.com',
  'hotmal.com': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outloo.com': 'outlook.com',
  'outlook.con': 'outlook.com',
  'yaho.com': 'yahoo.com',
  'yahoo.con': 'yahoo.com',
};

/* ── Sanitizadores de entrada en tiempo real ── */

/** Conserva únicamente letras (incluye tildes y ñ) y espacios simples. */
export function filtrarSoloLetras(valor: string): string {
  return (valor ?? '').replace(/[^A-Za-zÁÉÍÓÚáéíóúÑñÜü\s]/g, '').replace(/\s{2,}/g, ' ');
}

/** Conserva el nombre escrito para que los errores se validen sin borrar caracteres. */
export function prepararNombrePersona(valor: string): string {
  return (valor ?? '').normalize('NFC');
}

/** Conserva letras y guiones del pasaporte; el validador comprueba el documento completo. */
export function prepararDocumentoIdentidad(valor: string): string {
  return (valor ?? '').toUpperCase();
}

/** Conserva únicamente dígitos numéricos hasta maxLen. */
export function filtrarSoloDigitos(valor: string, maxLen = 13): string {
  return (valor ?? '').replace(/\D/g, '').slice(0, maxLen);
}

/** Conserva formato de celular ecuatoriano (09XXXXXXXX o +5939XXXXXXXX). */
export function filtrarCelularEc(valor: string): string {
  const raw = (valor ?? '').replace(/[^\d+]/g, '');
  if (raw.startsWith('+')) {
    return `+${raw.slice(1).replace(/\+/g, '').slice(0, 12)}`;
  }
  return raw.replace(/\+/g, '').slice(0, 10);
}

/** Conserva formato de placa vehicular en mayúsculas (letras, números y guion). */
export function filtrarPlaca(valor: string): string {
  return (valor ?? '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 10);
}

/**
 * Genera una propuesta de nombre de usuario limpio a partir de nombre y apellido.
 * Ej: "Juan Carlos Pérez Gómez" -> "juan.perez"
 *     "María José León" -> "maria.leon"
 */
export function generarUsuarioDesdeNombre(nombreCompleto: string): string {
  const limpio = (nombreCompleto ?? '').trim();
  if (!limpio) return '';
  const sinTildes = limpio
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const palabras = sinTildes
    .split(/\s+/)
    .map((p) => p.replace(/[^a-z]/g, ''))
    .filter(Boolean);
  if (palabras.length === 0) return '';
  let base: string;
  if (palabras.length === 1) {
    base = palabras[0].slice(0, 24);
  } else if (palabras.length === 2) {
    base = `${palabras[0]}.${palabras[1]}`.slice(0, 24);
  } else {
    const apellido = palabras.length >= 4 ? palabras[2] : palabras[palabras.length - 1];
    base = `${palabras[0]}.${apellido}`.slice(0, 24);
  }
  base = base.replace(/^\.+|\.+$/g, '');
  if (base.length < 3) base = `${base}usr`.slice(0, 3);
  return base;
}

/* ── Validadores de persona y contacto ── */

export function validarNombreYApellido(valor: string): string | null {
  const limpio = (valor ?? '').trim().replace(/\s+/g, ' ');
  if (limpio.length < 3) return 'Ingresa nombre y apellido (mínimo 3 caracteres)';
  if (!NOMBRE_PERSONA_REGEX.test(limpio)) {
    return 'El nombre solo debe contener letras y espacios (sin números ni símbolos)';
  }
  const partes = limpio.split(' ').filter((p) => p.length >= 2);
  if (partes.length < 2) return 'Ingresa al menos un nombre y un apellido';
  return null;
}

export function validarSoloLetras(valor: string, campo: string, obligatorio = false): string | null {
  const limpio = (valor ?? '').trim().replace(/\s+/g, ' ');
  if (!limpio) return obligatorio ? `El campo ${campo} es obligatorio` : null;
  if (limpio.length < 2) return `El campo ${campo} debe tener al menos 2 letras`;
  if (!NOMBRE_PERSONA_REGEX.test(limpio)) {
    return `El campo ${campo} solo debe contener letras y espacios`;
  }
  return null;
}

export function validarCiudad(valor: string, obligatorio = false): string | null {
  const limpio = (valor ?? '').trim().replace(/\s+/g, ' ');
  if (!limpio) return obligatorio ? 'La ciudad es obligatoria' : null;
  if (limpio.length < 2 || !CIUDAD_REGEX.test(limpio)) {
    return 'La ciudad solo debe contener letras y espacios';
  }
  return null;
}

export function validarUsuario(valor: string): string | null {
  const limpio = (valor ?? '').trim();
  if (!limpio) return 'El nombre de usuario es obligatorio';
  if (!USERNAME_REGEX.test(limpio)) {
    return 'Debe tener entre 3 y 30 caracteres (solo letras, números, punto o guiones)';
  }
  return null;
}

export function validarCorreo(valor: string, obligatorio = true): string | null {
  const limpio = (valor ?? '').trim().toLowerCase();
  if (!limpio) return obligatorio ? 'El correo electrónico es obligatorio' : null;
  if (/\s/.test(limpio) || limpio.split('@').length !== 2) {
    return 'Ingresa un correo electrónico válido (ej. nombre@gmail.com)';
  }
  const [local, dominio] = limpio.split('@');
  if (local.includes('..') || !LOCAL_EMAIL_REGEX.test(local)) {
    return 'La parte inicial del correo electrónico no es válida';
  }
  if (TYPO_DOMINIOS[dominio]) {
    return `El dominio @${dominio} parece mal escrito; verifica si es @${TYPO_DOMINIOS[dominio]}`;
  }
  const etiquetas = dominio.split('.');
  if (etiquetas.length < 2 || etiquetas.some((et) => !DOMAIN_LABEL_REGEX.test(et))) {
    return 'El dominio del correo electrónico no es válido (ej. @gmail.com)';
  }
  if (!TLD_REGEX.test(etiquetas[etiquetas.length - 1])) {
    return 'La extensión del dominio del correo no es válida (ej. .com, .ec)';
  }
  return null;
}

export function validarCelular(valor: string, obligatorio = true, permitirFijo = false): string | null {
  const limpio = (valor ?? '').trim();
  if (!limpio) return obligatorio ? 'El número celular es obligatorio' : null;
  const sinSep = limpio.replace(/[\s\-()]/g, '');
  const esCelular = CELULAR_EC_REGEX.test(sinSep);
  const esFijo = permitirFijo && FIJO_EC_REGEX.test(sinSep);
  if (!esCelular && !esFijo) {
    return 'Ingresa un celular válido de Ecuador de 10 dígitos que empiece con 09 (o +5939...)';
  }
  const soloDigitos = sinSep.replace(/\D/g, '');
  const ultimos = esCelular ? soloDigitos.slice(-8) : soloDigitos.slice(-7);
  if (new Set(ultimos).size <= 1) {
    return 'El número celular no puede tener dígitos repetidos inválidos';
  }
  return null;
}

function modulo10Cedula(diezDigitos: string): boolean {
  const coef = [2, 1, 2, 1, 2, 1, 2, 1, 2];
  let suma = 0;
  for (let i = 0; i < 9; i += 1) {
    let prod = Number(diezDigitos[i]) * coef[i];
    if (prod >= 10) prod -= 9;
    suma += prod;
  }
  const esperado = (10 - (suma % 10)) % 10;
  return esperado === Number(diezDigitos[9]);
}

function modulo11Ruc(digitos: string, coef: number[], posVerificador: number): boolean {
  let suma = 0;
  for (let i = 0; i < coef.length; i += 1) {
    suma += Number(digitos[i]) * coef[i];
  }
  const residuo = suma % 11;
  const esperado = residuo === 0 ? 0 : 11 - residuo;
  if (esperado === 10) return false;
  return esperado === Number(digitos[posVerificador]);
}

export function validarCedulaRuc(
  valor: string,
  obligatorio = true,
  permitirConsumidorFinal = false,
): string | null {
  const limpio = (valor ?? '').trim();
  if (!limpio) return obligatorio ? 'La cédula es obligatoria' : null;
  if (permitirConsumidorFinal && (limpio === '9999999999' || limpio === '9999999999999')) {
    return null;
  }
  if (!/^\d+$/.test(limpio)) {
    const pas = limpio.toUpperCase();
    if (PASAPORTE_REGEX.test(pas) && pas.length >= 6 && pas.length <= 20) {
      return null;
    }
    return 'Ingresa una cédula ecuatoriana (10 dígitos), RUC (13 dígitos) o pasaporte válido (ej. PA123456)';
  }
  if (limpio.length !== 10 && limpio.length !== 13) {
    return 'La cédula ecuatoriana debe tener 10 dígitos (o 13 si es RUC)';
  }
  if (new Set(limpio).size <= 1) return 'El número de cédula/RUC ingresado no es válido';

  const provincia = Number(limpio.slice(0, 2));
  if (!((provincia >= 1 && provincia <= 24) || provincia === 30)) {
    return 'La cédula debe empezar con un código de provincia válido de Ecuador (01–24 o 30)';
  }

  const tercer = Number(limpio[2]);
  if (limpio.length === 10) {
    if (tercer > 5) {
      return 'El tercer dígito de la cédula ecuatoriana debe estar entre 0 y 5';
    }
    if (!modulo10Cedula(limpio)) {
      return 'El dígito verificador de la cédula ecuatoriana no es válido';
    }
    return null;
  }

  // RUC de 13 dígitos
  if (tercer <= 5) {
    if (limpio.slice(10) === '000') {
      return 'El establecimiento del RUC no puede terminar en 000';
    }
    if (!modulo10Cedula(limpio.slice(0, 10))) {
      return 'El RUC de persona natural no tiene un dígito verificador válido';
    }
    return null;
  }
  if (tercer === 9) {
    if (limpio.slice(10) === '000') {
      return 'El establecimiento del RUC no puede terminar en 000';
    }
    if (!modulo11Ruc(limpio, [4, 3, 2, 7, 6, 5, 4, 3, 2], 9)) {
      return 'El RUC de sociedad privada no tiene un dígito verificador válido';
    }
    return null;
  }
  if (tercer === 6) {
    if (limpio.slice(9) === '0000') {
      return 'El establecimiento del RUC público no puede terminar en 0000';
    }
    if (!modulo11Ruc(limpio, [3, 2, 7, 6, 5, 4, 3, 2], 8)) {
      return 'El RUC de entidad pública no tiene un dígito verificador válido';
    }
    return null;
  }

  return 'El tercer dígito del RUC ecuatoriano no es válido (debe ser 0–5, 6 o 9)';
}

/* ── Contraseña fuerte ── */

export interface FortalezaContrasena {
  valida: boolean;
  nivel: 'vacia' | 'debil' | 'media' | 'fuerte';
  puntaje: number; // 0..4
  etiqueta: string;
  requisitos: {
    longitud: boolean;
    mayuscula: boolean;
    minuscula: boolean;
    numero: boolean;
    sinEspacios: boolean;
    simbolo: boolean;
  };
  mensajeError: string | null;
}

export function evaluarContrasenaFuerte(pwd: string): FortalezaContrasena {
  const v = pwd ?? '';
  const requisitos = {
    longitud: v.length >= 8,
    mayuscula: /[A-Z]/.test(v),
    minuscula: /[a-z]/.test(v),
    numero: /\d/.test(v),
    sinEspacios: !/\s/.test(v),
    simbolo: /[^A-Za-z0-9\s]/.test(v),
  };

  let mensajeError: string | null = null;
  if (!v) mensajeError = 'Ingresa una contraseña';
  else if (new TextEncoder().encode(v).length > 72) mensajeError = 'La contraseña no puede superar 72 bytes UTF-8';
  else if (!requisitos.sinEspacios) mensajeError = 'La contraseña no debe contener espacios';
  else if (!requisitos.longitud) mensajeError = 'Mínimo 8 caracteres';
  else if (!requisitos.mayuscula) mensajeError = 'Incluye al menos una letra mayúscula';
  else if (!requisitos.minuscula) mensajeError = 'Incluye al menos una letra minúscula';
  else if (!requisitos.numero) mensajeError = 'Incluye al menos un número';

  const valida = mensajeError === null;
  if (!v) {
    return { valida: false, nivel: 'vacia', puntaje: 0, etiqueta: '', requisitos, mensajeError };
  }

  let puntaje = 0;
  if (requisitos.longitud) puntaje += 1;
  if (requisitos.mayuscula && requisitos.minuscula) puntaje += 1;
  if (requisitos.numero) puntaje += 1;
  if (requisitos.simbolo || v.length >= 12) puntaje += 1;

  const nivel = !valida ? 'debil' : puntaje >= 4 ? 'fuerte' : 'media';
  const etiqueta = nivel === 'fuerte' ? 'Fuerte' : nivel === 'media' ? 'Aceptable' : 'Débil';

  return { valida, nivel, puntaje, etiqueta, requisitos, mensajeError };
}

/* ── Vehículos ── */

export function validarPlacaVehiculo(valor: string): string | null {
  const limpio = (valor ?? '').trim().toUpperCase();
  if (!limpio) return 'La placa es obligatoria';
  if (!PLACA_REGEX.test(limpio)) {
    return 'La placa debe tener entre 5 y 10 caracteres alfanuméricos (ej. ABC-1234)';
  }
  const letras = (limpio.match(/[A-Z]/g) ?? []).length;
  const digitos = (limpio.match(/\d/g) ?? []).length;
  if (letras < 2 || digitos < 2) {
    return 'La placa debe incluir letras y números válidos (ej. ABC-1234)';
  }
  return null;
}

export function validarColorVehiculo(valor: string): string | null {
  const limpio = (valor ?? '').trim().replace(/\s+/g, ' ');
  if (!limpio) return null;
  if (limpio.length < 2 || !COLOR_REGEX.test(limpio)) {
    return 'El color solo debe contener letras';
  }
  return null;
}

export function validarVinVehiculo(valor: string): string | null {
  const limpio = (valor ?? '').trim().toUpperCase();
  if (!limpio) return null;
  if (!VIN_REGEX.test(limpio)) {
    return 'El VIN/chasis debe tener entre 8 y 17 caracteres alfanuméricos (sin I, O ni Q)';
  }
  return null;
}
