/* ─────────────────────────────────────────────
   OpenMotors — Utilidad centralizada de búsqueda
   Insensible a mayúsculas, tildes/acentos, espacios extra y guiones
   en placas/códigos; soporta búsqueda multipalabra y valores nulos.
   ───────────────────────────────────────────── */

export type SearchField = string | number | null | undefined;

/** Cantidad mínima de caracteres para activar la búsqueda en todo el sistema. */
export const MIN_SEARCH_CHARS = 3;

/** Normaliza texto para comparación: minúsculas, sin tildes y con espacios colapsados. */
export function normalizeSearchText(value: SearchField): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Indica si el usuario escribió texto pero aún no alcanza el mínimo requerido. */
export function isSearchTooShort(query: string, minChars = MIN_SEARCH_CHARS): boolean {
  const len = normalizeSearchText(query).length;
  return len > 0 && len < minChars;
}

/** Indica si la consulta alcanza el mínimo de caracteres para ejecutar la búsqueda. */
export function hasMinSearch(query: string, minChars = MIN_SEARCH_CHARS): boolean {
  return normalizeSearchText(query).length >= minChars;
}

/** Versión compacta sin separadores (guiones, espacios, puntos, barras) para placas y códigos. */
function compactCode(normalized: string): string {
  return normalized.replace(/[-_./#\s]+/g, '');
}

/**
 * Comprueba si todos los términos de `query` coinciden con alguno de los `fields`.
 * Mientras la consulta tenga menos de `minChars` (3 por defecto), no filtra resultados.
 * Ejemplos:
 *  - "bujia" coincide con "Bujía Iridium"
 *  - "PBA123" coincide con "PBA-123"
 *  - "toyota 2021" coincide con ["Toyota", "Corolla", 2021]
 */
export function matchesSearch(
  query: string,
  fields: SearchField[],
  minChars = MIN_SEARCH_CHARS,
): boolean {
  const normQuery = normalizeSearchText(query);
  if (!normQuery || normQuery.length < minChars) return true;

  const normFields = fields.map(normalizeSearchText).filter(Boolean);
  if (normFields.length === 0) return false;

  const haystack = normFields.join(' ');
  const compactHaystack = normFields.map(compactCode).join(' ');
  const tokens = normQuery.split(' ').filter(Boolean);

  return tokens.every((tok) => {
    if (haystack.includes(tok)) return true;
    const compactTok = compactCode(tok);
    return compactTok.length >= 2 && compactHaystack.includes(compactTok);
  });
}
