// Laden und Speichern der Design-Einstellungen (Tabelle app_settings, Migration 008).
import { sql } from '@vercel/postgres';
import { unstable_cache } from 'next/cache';
import {
  DEFAULT_THEME,
  EMPTY_PROJECT_THEME,
  isProjectThemeEmpty,
  projectThemeSchema,
  themeSchema,
  type ProjectTheme,
  type ThemeSettings,
} from './theme';
import {
  customerDesignSchema,
  customPresetListSchema,
  customPresetSchema,
  DEFAULT_CUSTOMER_DESIGN,
  type CustomerDesignSettings,
  type CustomPreset,
} from './theme-presets';

export const THEME_CACHE_TAG = 'app-theme';

export async function readTheme(): Promise<ThemeSettings> {
  try {
    const { rows } = await sql`SELECT value FROM app_settings WHERE key = 'theme'`;
    const parsed = themeSchema.safeParse(rows[0]?.value ?? {});
    return parsed.success ? parsed.data : DEFAULT_THEME;
  } catch (error) {
    // Tabelle fehlt (Migration 008 noch nicht gelaufen) oder Datenbank nicht erreichbar: Standarddesign.
    console.error('[Theme] Laden fehlgeschlagen:', error);
    return DEFAULT_THEME;
  }
}

async function readThemeOrThrow(): Promise<ThemeSettings> {
  const { rows } = await sql`SELECT value FROM app_settings WHERE key = 'theme'`;
  const parsed = themeSchema.safeParse(rows[0]?.value ?? {});
  return parsed.success ? parsed.data : DEFAULT_THEME;
}

// Ohne Zeitablauf: Das Layout läuft bei jedem Seitenaufruf, auch bei Monitoring-
// Pings. Ein Intervall würde die Datenbank regelmäßig wecken und den Neon-
// Ruhezustand verhindern. Geleert wird nur beim Speichern über das Tag.
const cachedTheme = unstable_cache(readThemeOrThrow, ['app-theme'], {
  tags: [THEME_CACHE_TAG],
  revalidate: false,
});

// Fehler werden nicht gecacht (unstable_cache speichert nur erfolgreiche Ergebnisse):
// Beim nächsten Aufruf wird erneut gelesen, bis dahin gilt das Standarddesign.
export async function getCachedTheme(): Promise<ThemeSettings> {
  try {
    return await cachedTheme();
  } catch (error) {
    console.error('[Theme] Laden fehlgeschlagen, Standarddesign aktiv:', error);
    return DEFAULT_THEME;
  }
}

export async function saveTheme(theme: ThemeSettings, updatedBy: string): Promise<void> {
  await sql`
    INSERT INTO app_settings (key, value, updated_by, updated_at)
    VALUES ('theme', ${JSON.stringify(theme)}::jsonb, ${updatedBy}, NOW())
    ON CONFLICT (key) DO UPDATE
      SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()
  `;
}

// ── Design einzelner Projekte (nur Farben), gleiche Tabelle, Schlüssel theme:project:<id> ──

const PROJECT_KEY_PREFIX = 'theme:project:';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isProjectId(value: string): boolean {
  return UUID_PATTERN.test(value);
}

// Für die Projektseite: Fehler oder fehlende Tabelle bedeuten einfach „keine eigenen Farben“.
export async function readProjectTheme(projectId: string): Promise<ProjectTheme> {
  if (!isProjectId(projectId)) return EMPTY_PROJECT_THEME;
  try {
    const key = `${PROJECT_KEY_PREFIX}${projectId.toLowerCase()}`;
    const { rows } = await sql`SELECT value FROM app_settings WHERE key = ${key}`;
    const parsed = projectThemeSchema.safeParse(rows[0]?.value ?? {});
    return parsed.success ? parsed.data : EMPTY_PROJECT_THEME;
  } catch (error) {
    console.error('[Theme] Projektdesign laden fehlgeschlagen:', error);
    return EMPTY_PROJECT_THEME;
  }
}

// Für Admin → Design: alle Projekte mit eigenen Farben.
export async function readAllProjectThemes(): Promise<Record<string, ProjectTheme>> {
  try {
    const pattern = `${PROJECT_KEY_PREFIX}%`;
    const { rows } = await sql`SELECT key, value FROM app_settings WHERE key LIKE ${pattern}`;
    const out: Record<string, ProjectTheme> = {};
    for (const row of rows) {
      const parsed = projectThemeSchema.safeParse(row.value ?? {});
      if (parsed.success) out[String(row.key).slice(PROJECT_KEY_PREFIX.length)] = parsed.data;
    }
    return out;
  } catch (error) {
    console.error('[Theme] Projektdesigns laden fehlgeschlagen:', error);
    return {};
  }
}

// Ohne eigene Farben wird der Eintrag gelöscht, damit das Projekt wieder dem allgemeinen Design folgt.
export async function saveProjectTheme(projectId: string, theme: ProjectTheme, updatedBy: string): Promise<void> {
  const key = `${PROJECT_KEY_PREFIX}${projectId.toLowerCase()}`;
  if (isProjectThemeEmpty(theme)) {
    await sql`DELETE FROM app_settings WHERE key = ${key}`;
    return;
  }
  await sql`
    INSERT INTO app_settings (key, value, updated_by, updated_at)
    VALUES (${key}, ${JSON.stringify(theme)}::jsonb, ${updatedBy}, NOW())
    ON CONFLICT (key) DO UPDATE
      SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()
  `;
}

// ── Eigene Vorlagen, Schlüssel theme:presets ──

const PRESETS_KEY = 'theme:presets';

// Ungültige Einträge werden übersprungen statt die ganze Liste zu verwerfen.
export async function readCustomPresets(): Promise<CustomPreset[]> {
  try {
    const { rows } = await sql`SELECT value FROM app_settings WHERE key = ${PRESETS_KEY}`;
    const value: unknown = rows[0]?.value;
    if (!Array.isArray(value)) return [];
    return value.flatMap((entry) => {
      const parsed = customPresetSchema.safeParse(entry);
      return parsed.success ? [parsed.data] : [];
    });
  } catch (error) {
    console.error('[Theme] Eigene Vorlagen laden fehlgeschlagen:', error);
    return [];
  }
}

export async function saveCustomPresets(presets: CustomPreset[], updatedBy: string): Promise<CustomPreset[]> {
  const list = customPresetListSchema.parse(presets);
  if (list.length === 0) {
    await sql`DELETE FROM app_settings WHERE key = ${PRESETS_KEY}`;
    return list;
  }
  await sql`
    INSERT INTO app_settings (key, value, updated_by, updated_at)
    VALUES (${PRESETS_KEY}, ${JSON.stringify(list)}::jsonb, ${updatedBy}, NOW())
    ON CONFLICT (key) DO UPDATE
      SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()
  `;
  return list;
}

// ── Auswahl für Kunden, Schlüssel theme:customer ──

const CUSTOMER_KEY = 'theme:customer';

async function readCustomerDesignOrThrow(): Promise<CustomerDesignSettings> {
  const { rows } = await sql`SELECT value FROM app_settings WHERE key = ${CUSTOMER_KEY}`;
  const parsed = customerDesignSchema.safeParse(rows[0]?.value ?? {});
  return parsed.success ? parsed.data : DEFAULT_CUSTOMER_DESIGN;
}

// Gecacht wie das Design: Die Sidebar fragt bei Kunden auf jeder Seite, ob es die Auswahl gibt.
const cachedCustomerDesign = unstable_cache(readCustomerDesignOrThrow, ['app-theme-customer'], {
  tags: [THEME_CACHE_TAG],
  revalidate: false,
});

// Ohne Tabelle oder bei Fehlern: keine Auswahl für Kunden.
export async function readCustomerDesign(): Promise<CustomerDesignSettings> {
  try {
    return await cachedCustomerDesign();
  } catch (error) {
    console.error('[Theme] Auswahl für Kunden laden fehlgeschlagen:', error);
    return DEFAULT_CUSTOMER_DESIGN;
  }
}

export async function saveCustomerDesign(settings: CustomerDesignSettings, updatedBy: string): Promise<CustomerDesignSettings> {
  const value = customerDesignSchema.parse({
    presetIds: [...new Set(settings.presetIds)],
    lockedProjects: [...new Set(settings.lockedProjects.map((id) => id.toLowerCase()))],
  });
  await sql`
    INSERT INTO app_settings (key, value, updated_by, updated_at)
    VALUES (${CUSTOMER_KEY}, ${JSON.stringify(value)}::jsonb, ${updatedBy}, NOW())
    ON CONFLICT (key) DO UPDATE
      SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()
  `;
  return value;
}
