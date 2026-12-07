import React, { createContext, useContext, useEffect, useLayoutEffect, useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { COLLECTIONS, db } from '../config/firebase';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'campus_theme_mode';

interface ThemeContextValue {
  themeMode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  systemTheme: ResolvedTheme;
  setThemeMode: (mode: ThemeMode, userUid?: string) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function normalizeThemeMode(raw?: string | null): ThemeMode {
  const val = (raw || '').trim().toLowerCase();
  if (val === 'dark' || val === 'light' || val === 'system') return val;
  return 'system';
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

function applyThemeToDom(resolved: ResolvedTheme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (resolved === 'dark') {
    root.classList.add('dark');
    root.setAttribute('data-theme', 'dark');
    root.style.colorScheme = 'dark';
  } else {
    root.classList.remove('dark');
    root.setAttribute('data-theme', 'light');
    root.style.colorScheme = 'light';
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeMode, setThemeModeState] = useState<ThemeMode>(() => {
    try {
      return normalizeThemeMode(localStorage.getItem(STORAGE_KEY));
    } catch {
      return 'system';
    }
  });
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(() => getSystemTheme());

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => setSystemTheme(mql.matches ? 'dark' : 'light');
    sync();
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', sync);
      return () => mql.removeEventListener('change', sync);
    }
    mql.addListener(sync);
    return () => mql.removeListener(sync);
  }, []);

  useEffect(() => {
    const onSync = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (detail === 'dark' || detail === 'light') {
        setThemeModeState(detail);
        try {
          localStorage.setItem(STORAGE_KEY, detail);
        } catch {}
      }
    };
    window.addEventListener('campus-theme-sync', onSync);
    return () => window.removeEventListener('campus-theme-sync', onSync);
  }, []);

  const resolvedTheme: ResolvedTheme = themeMode === 'system' ? systemTheme : themeMode;

  useLayoutEffect(() => {
    applyThemeToDom(resolvedTheme);
  }, [resolvedTheme]);

  const setThemeMode = (mode: ThemeMode, userUid?: string) => {
    const clean = normalizeThemeMode(mode);
    setThemeModeState(clean);
    try {
      localStorage.setItem(STORAGE_KEY, clean);
    } catch {
      // Ignore storage errors in restricted contexts
    }
    if (userUid) {
      updateDoc(doc(db, COLLECTIONS.USERS, userUid), {
        themePreference: clean,
        themeUpdatedAt: Date.now(),
      }).catch(() => {});
    }
  };

  return (
    <ThemeContext.Provider value={{ themeMode, resolvedTheme, systemTheme, setThemeMode }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
