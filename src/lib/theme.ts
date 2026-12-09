import { useEffect, useState } from 'react';

export type Theme = 'dark' | 'light';

const THEME_STORAGE_KEY = 'openmotors_theme';
const THEME_EVENT = 'openmotors:theme-change';

function isValidTheme(value: string | null): value is Theme {
  return value === 'light' || value === 'dark';
}

export function getTheme(): Theme {
  if (typeof window === 'undefined') return 'light';
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (isValidTheme(stored)) return stored;
  const attr = document.documentElement.getAttribute('data-theme');
  if (isValidTheme(attr)) return attr;
  return 'light';
}

export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  root.classList.toggle('dark', theme === 'dark');
  root.style.colorScheme = theme;
}

export function setTheme(theme: Theme): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  }
  applyTheme(theme);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<Theme>(THEME_EVENT, { detail: theme }));
  }
}

export function toggleTheme(): Theme {
  const next: Theme = getTheme() === 'dark' ? 'light' : 'dark';
  setTheme(next);
  return next;
}

/** Inicializa el tema antes de montar React para evitar destellos visuales */
export function initTheme(): Theme {
  const initial = getTheme();
  applyTheme(initial);
  return initial;
}

export function useTheme(): [Theme, (next: Theme) => void, () => void] {
  const [theme, setLocalTheme] = useState<Theme>(() => getTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    const onThemeChange = (e: Event) => {
      const next = (e as CustomEvent<Theme>).detail;
      if (next === 'light' || next === 'dark') {
        setLocalTheme(next);
      } else {
        setLocalTheme(getTheme());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY && isValidTheme(e.newValue)) {
        applyTheme(e.newValue);
        setLocalTheme(e.newValue);
      }
    };
    window.addEventListener(THEME_EVENT, onThemeChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(THEME_EVENT, onThemeChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const updateTheme = (next: Theme) => setTheme(next);
  const handleToggle = () => { toggleTheme(); };

  return [theme, updateTheme, handleToggle];
}
