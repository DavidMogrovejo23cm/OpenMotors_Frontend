import { isSearchTooShort, MIN_SEARCH_CHARS } from '../../lib/search';

interface SearchMinHintProps {
  query: string;
  minChars?: number;
  className?: string;
}

/**
 * Aviso sutil bajo una barra de búsqueda cuando el texto ingresado tiene 1 o 2 caracteres.
 */
export default function SearchMinHint({
  query,
  minChars = MIN_SEARCH_CHARS,
  className = '',
}: SearchMinHintProps) {
  if (!isSearchTooShort(query, minChars)) return null;
  return (
    <p
      role="status"
      aria-live="polite"
      className={`text-[11px] font-medium text-amber-700 dark:text-amber-400 mt-1 ${className}`.trim()}
    >
      Escribe al menos {minChars} caracteres para buscar.
    </p>
  );
}
