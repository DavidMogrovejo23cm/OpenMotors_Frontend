/**
 * Validaciones centralizadas para usuarios, autenticación, cuentas y vehículos.
 * Garantizan reglas coherentes con el backend y mensajes claros para el usuario.
 */

export const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,30}$/;
export const EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
export const PLACA_REGEX = /^[A-Z0-9-]{5,10}$/;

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
    .map((p) => p.replace(/[^a-z0-9]/g, ''))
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

export function validarNombreYApellido(valor: string): string | null {
  const limpio = (valor ?? '').trim();
  if (limpio.length < 3) return 'Ingresa tu nombre y apellido (mínimo 3 caracteres)';
  const partes = limpio.split(/\s+/).filter((p) => p.length >= 2);
  if (partes.length < 2) return 'Ingresa al menos un nombre y un apellido';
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

export function validarCorreo(valor: string): string | null {
  const limpio = (valor ?? '').trim().toLowerCase();
  if (!limpio) return 'El correo electrónico es obligatorio';
  if (!EMAIL_REGEX.test(limpio)) return 'Ingresa un correo electrónico válido (ej. nombre@correo.com)';
  return null;
}

export function validarCelular(valor: string, obligatorio = true): string | null {
  const limpio = (valor ?? '').trim();
  if (!limpio) return obligatorio ? 'El número celular es obligatorio' : null;
  const sinSep = limpio.replace(/[\s\-()]/g, '');
  const soloDigitos = limpio.replace(/\D/g, '');
  const esFormatoEc = /^(?:09\d{8}|\+?5939\d{8}|0[2-7]\d{7})$/.test(sinSep);
  if (!esFormatoEc) {
    return 'Ingresa un celular válido de Ecuador (ej. 0991234567 o +593991234567)';
  }
  if (new Set(soloDigitos.slice(-8)).size <= 1) {
    return 'El número celular no puede ser una secuencia repetida';
  }
  return null;
}

export function validarCedulaRuc(valor: string, obligatorio = true): string | null {
  const limpio = (valor ?? '').trim();
  if (!limpio) return obligatorio ? 'La cédula es obligatoria' : null;
  if (!/^\d+$/.test(limpio)) return 'La cédula/RUC debe contener únicamente dígitos numéricos';
  if (limpio.length !== 10 && limpio.length !== 13) {
    return 'La cédula debe tener 10 dígitos (o 13 dígitos si es RUC)';
  }
  if (new Set(limpio).size <= 1) return 'El número de cédula ingresado no es válido';
  const provincia = Number(limpio.slice(0, 2));
  if (!((provincia >= 1 && provincia <= 24) || provincia === 30)) {
    return 'Código de provincia inválido en la cédula (01-24 o 30)';
  }
  if (limpio.length === 10 && Number(limpio[2]) > 5) {
    return 'El tercer dígito de la cédula debe estar entre 0 y 5';
  }
  if (limpio.length === 13 && limpio.slice(10) === '000') {
    return 'Los últimos tres dígitos del RUC no pueden ser 000';
  }
  return null;
}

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
