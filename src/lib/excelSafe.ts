/**
 * Sanitización contra inyección de fórmulas en exportaciones Excel/CSV (Formula Injection).
 * Neutraliza textos que comienzan con =, +, -, @, tab o retorno de carro conservando números puros.
 */

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

export function sanitizarCeldaExcel<T>(valor: T): T | string {
  if (typeof valor !== 'string') return valor;
  if (!valor) return valor;
  const sinEspaciosIzq = valor.replace(/^ +/, '');
  if (FORMULA_PREFIX_RE.test(sinEspaciosIzq)) {
    return `'${valor}`;
  }
  return valor;
}

export function sanitizarFilaObjeto<T extends Record<string, unknown>>(fila: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fila)) {
    out[k] = sanitizarCeldaExcel(v);
  }
  return out;
}

export function sanitizarMatrizAoa(aoa: unknown[][]): unknown[][] {
  return aoa.map((fila) => fila.map((celda) => sanitizarCeldaExcel(celda)));
}
