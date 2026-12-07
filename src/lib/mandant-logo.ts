// Mandanten-Logo für Sidebar und Berichte, mit Darstellung im Dunkelmodus (Migration 025).

export const LOGO_DARK_MODES = ['original', 'white', 'plate'] as const;
export type LogoDarkMode = (typeof LOGO_DARK_MODES)[number];

export const LOGO_DARK_MODE_OPTIONS: { value: LogoDarkMode; label: string; description: string }[] = [
  { value: 'original', label: 'Unverändert', description: 'Für helle oder farbige Logos, die auf Dunkel gut aussehen' },
  { value: 'white', label: 'Weiß einfärben', description: 'Für einfarbige, dunkle Logos; Farbakzente werden weiß' },
  { value: 'plate', label: 'Auf heller Fläche', description: 'Original auf weißem Feld, für mehrfarbige Logos' },
];

export interface MandantLogo {
  url: string;
  /** Eigene Datei für den Dunkelmodus; hat Vorrang vor darkMode */
  darkUrl: string | null;
  darkMode: LogoDarkMode;
}

export function isLogoDarkMode(value: unknown): value is LogoDarkMode {
  return typeof value === 'string' && (LOGO_DARK_MODES as readonly string[]).includes(value);
}

export function isHttpUrl(value: unknown): value is string {
  return typeof value === 'string' && /^https?:\/\/\S+$/.test(value) && value.length <= 2000;
}

// Zeile aus mandanten_logos; vor Migration 025 fehlen die neuen Spalten, dann gilt „unverändert“.
export function parseLogoRow(row: Record<string, unknown> | null | undefined): MandantLogo | null {
  if (!row || !isHttpUrl(row.logo_url)) return null;
  return {
    url: row.logo_url,
    darkUrl: isHttpUrl(row.logo_url_dark) ? row.logo_url_dark : null,
    darkMode: isLogoDarkMode(row.dark_mode) ? row.dark_mode : 'original',
  };
}

// Klassen für das normale Logo im Dunkelmodus (Tailwind-Variante dark: über html.dark).
export function logoDarkClasses(logo: Pick<MandantLogo, 'darkUrl' | 'darkMode'>): { image: string; frame: string } {
  if (logo.darkUrl) return { image: 'dark:hidden', frame: '' };
  if (logo.darkMode === 'white') return { image: 'dark:brightness-0 dark:invert', frame: '' };
  if (logo.darkMode === 'plate') return { image: '', frame: 'dark:rounded-md dark:bg-white dark:px-1.5 dark:py-1' };
  return { image: '', frame: '' };
}
