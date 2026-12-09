/* ─────────────────────────────────────────────
   OpenMotors — Utilidades puras de paginación
   ───────────────────────────────────────────── */

export interface PaginatedSlice<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  startIndex: number; // 1-based inclusive (0 cuando total === 0)
  endIndex: number;   // 1-based inclusive (0 cuando total === 0)
}

/** Calcula el total de páginas (mínimo 1). */
export function getTotalPages(total: number, pageSize: number): number {
  const safeSize = Math.max(1, Math.floor(pageSize) || 1);
  return Math.max(1, Math.ceil(Math.max(0, total) / safeSize));
}

/** Acota una página al rango válido [1, totalPages]. */
export function clampPage(page: number, total: number, pageSize: number): number {
  const totalPages = getTotalPages(total, pageSize);
  const p = Math.floor(page) || 1;
  return Math.min(Math.max(1, p), totalPages);
}

/** Devuelve la porción paginada y metadatos coherentes para un arreglo en memoria. */
export function paginateItems<T>(items: T[], page: number, pageSize: number): PaginatedSlice<T> {
  const safeSize = Math.max(1, Math.floor(pageSize) || 1);
  const total = items.length;
  const totalPages = getTotalPages(total, safeSize);
  const safePage = clampPage(page, total, safeSize);
  const offset = (safePage - 1) * safeSize;
  const slice = items.slice(offset, offset + safeSize);

  return {
    items: slice,
    page: safePage,
    pageSize: safeSize,
    total,
    totalPages,
    startIndex: total === 0 ? 0 : offset + 1,
    endIndex: total === 0 ? 0 : offset + slice.length,
  };
}

/** Genera la lista compacta de páginas visibles con elipsis ('…') cuando hay muchas páginas. */
export function getVisiblePages(currentPage: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);

  if (left > 2) pages.push('ellipsis');
  for (let p = left; p <= right; p += 1) pages.push(p);
  if (right < totalPages - 1) pages.push('ellipsis');
  pages.push(totalPages);
  return pages;
}
