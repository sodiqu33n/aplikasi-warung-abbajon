import { createContext, useContext, useEffect, useState } from 'react';

const THEME_STORAGE_KEY = 'abbajon_theme_mode';
// Nilai valid: 'light' | 'dark' | 'system'

function readStoredTheme() {
  if (typeof window === 'undefined') return 'light';
  try {
    const val = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (val === 'dark' || val === 'light' || val === 'system') return val;
    return 'light';
  } catch {
    return 'light';
  }
}

function getSystemPrefersDark() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [themeMode, setThemeModeState] = useState(() => readStoredTheme());
  const [systemDark, setSystemDark] = useState(() => getSystemPrefersDark());

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (event) => setSystemDark(event.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemDark);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#2B160B' : '#9A3412');
    }
  }, [isDark]);

  const setThemeMode = (nextMode) => {
    const valid =
      nextMode === 'dark' || nextMode === 'system' ? nextMode : 'light';
    setThemeModeState(valid);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, valid);
    } catch {
      // Abaikan jika localStorage terbatas
    }
  };

  const toggleLightDark = () => {
    setThemeMode(isDark ? 'light' : 'dark');
  };

  return (
    <ThemeContext.Provider
      value={{
        themeMode,
        isDark,
        setThemeMode,
        toggleLightDark,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme harus digunakan di dalam ThemeProvider');
  }
  return ctx;
}
