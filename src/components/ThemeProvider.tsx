// src/components/ThemeProvider.tsx
'use client';

import React, { createContext, useCallback, useContext, useEffect, useSyncExternalStore } from 'react';

// theme: was gerade zu sehen ist. preference: was der Nutzer gewählt hat;
// „system“ folgt der Einstellung des Geräts und wechselt mit ihr.
export type Theme = 'light' | 'dark';
export type ThemePreference = Theme | 'system';

export const THEME_STORAGE_KEY = 'datapeak-theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';
const CYCLE: ThemePreference[] = ['light', 'dark', 'system'];

interface ThemeContextType {
  theme: Theme;
  preference: ThemePreference;
  // Erst nach dem Lesen aus localStorage true; vorher kennt der Server die Wahl nicht.
  mounted: boolean;
  setPreference: (preference: ThemePreference) => void;
  setTheme: (theme: Theme) => void;
  // Hell → Dunkel → Gerät, für Stellen mit nur einem Knopf
  cyclePreference: () => void;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: 'light',
  preference: 'system',
  mounted: false,
  setPreference: () => {},
  setTheme: () => {},
  cyclePreference: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}

// Gewählte Darstellung und Geräteeinstellung als externe Zustände (useSyncExternalStore):
// Der Server und das erste Rendern kennen sie nicht ('system' bzw. hell), danach gelten die
// Werte aus localStorage und matchMedia. Andere Tabs melden Änderungen über das storage-Event.
const PREFERENCE_EVENT = 'datapeak-theme-change';
// Falls localStorage gesperrt ist, gilt die Wahl bis zum Neuladen aus diesem Speicher.
let memoryPreference: ThemePreference | null = null;

function readPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    return memoryPreference ?? 'system';
  }
}

function storePreference(next: ThemePreference) {
  memoryPreference = next;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Ohne localStorage gilt die Wahl nur bis zum Neuladen.
  }
  window.dispatchEvent(new Event(PREFERENCE_EVENT));
}

function subscribePreference(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(PREFERENCE_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(PREFERENCE_EVENT, onChange);
  };
}

function systemTheme(): Theme {
  return window.matchMedia?.(DARK_QUERY).matches ? 'dark' : 'light';
}

function subscribeSystemTheme(onChange: () => void) {
  if (!window.matchMedia) return () => {};
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

const subscribeNothing = () => () => {};

function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark');
}

export default function ThemeProvider({ children }: { children: React.ReactNode }) {
  const mounted = useSyncExternalStore(subscribeNothing, () => true, () => false);
  const preference = useSyncExternalStore(subscribePreference, readPreference, () => 'system' as ThemePreference);
  const deviceTheme = useSyncExternalStore(subscribeSystemTheme, systemTheme, () => 'light' as Theme);
  const theme: Theme = mounted ? (preference === 'system' ? deviceTheme : preference) : 'light';

  // ── Darstellung auf die Seite anwenden (auch bei Wechsel der Geräteeinstellung) ──
  useEffect(() => {
    if (mounted) applyTheme(theme);
  }, [theme, mounted]);

  // ── Drucken immer im hellen Modus, danach zurück ──
  useEffect(() => {
    const onBeforePrint = () => document.documentElement.classList.remove('dark');
    const onAfterPrint = () => applyTheme(theme);
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, [theme]);

  const setPreference = useCallback((next: ThemePreference) => storePreference(next), []);
  const setTheme = useCallback((next: Theme) => storePreference(next), []);
  const cyclePreference = useCallback(() => {
    const current = readPreference();
    storePreference(CYCLE[(CYCLE.indexOf(current) + 1) % CYCLE.length]);
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, preference, mounted, setPreference, setTheme, cyclePreference }}>
      {children}
    </ThemeContext.Provider>
  );
}
