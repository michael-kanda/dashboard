// Design-Vorlagen: feste und eigene Vorlagen, Abgleich mit dem aktuellen Design und die Auswahl für Kunden.
// Baut auf theme.ts auf (Farben, Schemas, CSS).
import { z } from 'zod';
import {
  DEFAULT_ACCENT_SOLID,
  DEFAULT_RADIUS,
  EMPTY_PROJECT_THEME,
  THEME_COLOR_KEYS,
  effectiveColor,
  isProjectThemeEmpty,
  mergeProjectTheme,
  plainName,
  readableSolid,
  themeSchema,
  type ColorSource,
  type ProjectTheme,
  type ThemeColorKey,
  type ThemeMode,
  type ThemeSettings,
} from './theme.ts';

// ── Vorlagen ────────────────────────────────────────────────────────────────
// Eine Vorlage setzt Farben, Rahmen, Schatten und Ecken. Schrift, Abstände, Logo und Name bleiben.
export interface ThemePreset {
  id: string;
  label: string;
  description: string;
  theme: Pick<ThemeSettings, 'light' | 'dark' | 'border' | 'shadow' | 'radius'>;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'standard',
    label: 'Standard',
    description: 'Hell und ruhig, blaue Akzente',
    theme: { light: {}, dark: {}, border: true, shadow: 'none', radius: DEFAULT_RADIUS },
  },
  {
    id: 'kanzlei-navy',
    label: 'Kanzlei Navy',
    description: 'Dunkelblaue Navigation, Kopf- und Fußzeile',
    theme: {
      light: {
        accent: '#1F4E8C', page: '#F6F7F9', surface: '#FFFFFF', surfaceSecondary: '#F4F6F9',
        heading: '#0F1E33', text: '#2E3A4B', muted: '#566275', border: '#E1E5EB',
        sidebar: '#0F2A4A', sidebarText: '#E8EEF6', sidebarActive: '#2D6CB5',
        headerBg: '#0F2A4A', headerTitle: '#FFFFFF', headerText: '#B8C7DA',
        footerBg: '#0F2A4A', footerText: '#B8C7DA',
      },
      dark: {
        accent: '#4D8FD6', page: '#0B1624', surface: '#12233A', surfaceSecondary: '#172B45',
        heading: '#F2F5F9', text: '#CFD8E3', muted: '#94A3B8', border: '#24384F',
        sidebar: '#0F2036', sidebarText: '#DCE6F2', sidebarActive: '#2D6CB5',
        headerBg: '#0F2036', headerTitle: '#FFFFFF', headerText: '#A9B8CC',
        footerBg: '#0F2036', footerText: '#A9B8CC',
      },
      border: true,
      shadow: 'sm',
      radius: 10,
    },
  },
  {
    id: 'warm',
    label: 'Warm',
    description: 'Cremetöne mit Terrakotta',
    theme: {
      light: {
        accent: '#A34A1F', page: '#FBF8F4', surface: '#FFFFFF', surfaceSecondary: '#FAF6F1',
        heading: '#2B2118', text: '#4A3F35', muted: '#6E6155', border: '#EADFD3',
        sidebar: '#F3ECE3', sidebarText: '#4A3F35',
      },
      dark: {
        accent: '#E0875A', page: '#1A1613', surface: '#241F1B', surfaceSecondary: '#2B2520',
        heading: '#F6EFE8', text: '#DDD2C6', muted: '#A89A8C', border: '#3A322B',
        sidebar: '#211C18', sidebarText: '#DDD2C6',
      },
      border: true,
      shadow: 'md',
      radius: 18,
    },
  },
  {
    id: 'natur',
    label: 'Natur',
    description: 'Gedecktes Grün, viel Weiß',
    theme: {
      light: {
        accent: '#2F6B4F', page: '#F7F9F7', surface: '#FFFFFF', surfaceSecondary: '#F6FAF7',
        heading: '#17261E', text: '#33443B', muted: '#5A6B62', border: '#DFE7E1',
        sidebar: '#EEF3EF',
      },
      dark: {
        accent: '#5FB088', page: '#121714', surface: '#1A221D', surfaceSecondary: '#202A24',
        heading: '#EEF4F0', text: '#CBD7D0', muted: '#93A59B', border: '#2C3A32',
        sidebar: '#161D19',
      },
      border: true,
      shadow: 'none',
      radius: 12,
    },
  },
  {
    id: 'hoher-kontrast',
    label: 'Hoher Kontrast',
    description: 'Maximale Lesbarkeit, deutliche Rahmen',
    theme: {
      light: {
        accent: '#0040A0', heading: '#000000', text: '#111111', muted: '#3A3A3C',
        border: '#8E8E93', placeholder: '#5A5A5E', surfaceSecondary: '#F2F2F7',
      },
      dark: {
        accent: '#5C9BFF', page: '#000000', surface: '#000000', surfaceSecondary: '#111111',
        heading: '#FFFFFF', text: '#F2F2F7', muted: '#C7C7CC', border: '#8E8E93',
        placeholder: '#AEAEB2', sidebar: '#0A0A0A',
      },
      border: true,
      shadow: 'none',
      radius: 8,
    },
  },
];

// ── Eigene Vorlagen ─────────────────────────────────────────────────────────
// Vom Superadmin gespeichert (app_settings, Schlüssel theme:presets); gleicher Umfang wie die festen.
export const CUSTOM_PRESET_MAX = 24;
export const CUSTOM_PRESET_NAME_MAX = 40;

export const presetThemeSchema = themeSchema.pick({ light: true, dark: true, border: true, shadow: true, radius: true });

export const customPresetSchema = z.object({
  id: z.string().regex(/^custom-[a-z0-9-]{1,40}$/),
  label: plainName(CUSTOM_PRESET_NAME_MAX),
  theme: presetThemeSchema,
});

export const customPresetListSchema = z
  .array(customPresetSchema)
  .max(CUSTOM_PRESET_MAX, `Höchstens ${CUSTOM_PRESET_MAX} eigene Vorlagen`)
  .refine((list) => new Set(list.map((preset) => preset.id)).size === list.length, 'Doppelte Vorlage');

export type CustomPreset = z.infer<typeof customPresetSchema>;

// Eigene Vorlage als Karte: Beschreibung kommt aus dem, was sie setzt.
export function customPresetToPreset(preset: CustomPreset): ThemePreset {
  return { id: preset.id, label: preset.label, description: 'Eigene Vorlage', theme: preset.theme };
}

// Aktuelles Design als Vorlage (nur Farben, Rahmen, Schatten, Ecken).
export function createCustomPreset(label: string, theme: ThemeSettings, id: string): CustomPreset {
  return customPresetSchema.parse({
    id,
    label,
    theme: { light: theme.light, dark: theme.dark, border: theme.border, shadow: theme.shadow, radius: theme.radius },
  });
}

// Übernimmt eine Vorlage; Schrift, Abstände, Logo und Name bleiben erhalten.
export function applyPreset(theme: ThemeSettings, preset: ThemePreset): ThemeSettings {
  return themeSchema.parse({ ...theme, ...preset.theme });
}

// Gleiche Darstellung: jede Farbe erscheint gleich, egal ob gesetzt oder geerbt und in welcher
// Reihenfolge die Schlüssel stehen (Postgres sortiert JSONB um).
function sameRendering(a: ColorSource, b: ColorSource): boolean {
  return (['light', 'dark'] as const).every((mode) =>
    THEME_COLOR_KEYS.every((key) => renderedColor(a, mode, key) === renderedColor(b, mode, key)),
  );
}

// Welche Vorlage dem Design gerade genau entspricht (für die Markierung in der Auswahl).
export function matchingPresetId(theme: ThemeSettings, presets: ThemePreset[] = THEME_PRESETS): string | null {
  return (
    presets.find(
      ({ theme: p }) => sameRendering(theme, p) && theme.border === p.border && theme.shadow === p.shadow && theme.radius === p.radius,
    )?.id ?? null
  );
}

// Farbe, wie sie tatsächlich erscheint: der aktive Sidebar-Eintrag nutzt ohne eigene Farbe die Buttonfarbe.
function renderedColor(theme: ColorSource, mode: ThemeMode, key: ThemeColorKey): string {
  if (key === 'sidebarActive' && !theme[mode].sidebarActive) {
    const accent = theme[mode].accent;
    return accent ? readableSolid(accent) : DEFAULT_ACCENT_SOLID[mode];
  }
  return effectiveColor(theme, mode, key);
}

// Vorlage als Projektfarben: ihre eigenen Farben und dazu jede Farbe, die das allgemeine Design ändert,
// damit das Projekt wirklich wie die Vorlage aussieht und nicht halb wie das allgemeine Design.
export function presetAsProjectTheme(preset: ThemePreset, base: ThemeSettings): ProjectTheme {
  const out: ProjectTheme = { light: {}, dark: {} };
  for (const mode of ['light', 'dark'] as const) {
    for (const key of THEME_COLOR_KEYS) {
      const own = preset.theme[mode][key];
      if (own) out[mode][key] = own;
      else if (base[mode][key]) out[mode][key] = renderedColor(preset.theme, mode, key);
    }
  }
  return out;
}

export function matchingProjectPresetId(
  base: ThemeSettings,
  project: ProjectTheme,
  presets: ThemePreset[] = THEME_PRESETS,
): string | null {
  const shown = mergeProjectTheme(base, project);
  return presets.find((preset) => sameRendering(mergeProjectTheme(base, presetAsProjectTheme(preset, base)), shown))?.id ?? null;
}

// Für die Projektliste in der Verwaltung: welches Design ein Projekt gerade zeigt.
export interface ProjectDesignInfo {
  label: string;
  /** true: eigene Farben für dieses Projekt; false: folgt dem Design für alle Projekte */
  own: boolean;
  /** true: der Kunde hat die Farben selbst gewählt */
  byCustomer: boolean;
}

export function describeProjectDesign(base: ThemeSettings, project: ProjectTheme, presets: ThemePreset[] = THEME_PRESETS): ProjectDesignInfo {
  if (isProjectThemeEmpty(project)) {
    const id = matchingPresetId(base, presets);
    return { label: presets.find((preset) => preset.id === id)?.label ?? 'Angepasst', own: false, byCustomer: false };
  }
  const id = matchingProjectPresetId(base, project, presets);
  return {
    label: presets.find((preset) => preset.id === id)?.label ?? 'Eigene Farben',
    own: true,
    byCustomer: project.chosenBy === 'customer',
  };
}

// ── Auswahl für Kunden ──────────────────────────────────────────────────────
// Der Superadmin gibt Vorlagen frei (app_settings, Schlüssel theme:customer). Kunden wählen davon eine
// unter Konto → Design; gespeichert wird sie wie Projektfarben. Gesperrte Projekte wählen nicht selbst.
const PROJECT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const customerDesignSchema = z.object({
  presetIds: z.array(z.string().regex(/^[a-z0-9-]{1,60}$/)).max(100).default([]),
  lockedProjects: z.array(z.string().regex(PROJECT_ID, 'Ungültige Projekt-ID')).max(10_000).default([]),
});
export type CustomerDesignSettings = z.infer<typeof customerDesignSchema>;

export const DEFAULT_CUSTOMER_DESIGN: CustomerDesignSettings = { presetIds: [], lockedProjects: [] };

// Freigegebene Vorlagen in der Reihenfolge der Vorlagenliste; gelöschte eigene Vorlagen fallen weg.
export function offeredPresets(settings: CustomerDesignSettings, presets: ThemePreset[]): ThemePreset[] {
  const ids = new Set(settings.presetIds);
  return presets.filter((preset) => ids.has(preset.id));
}

export function isProjectLocked(settings: CustomerDesignSettings, projectId: string): boolean {
  return settings.lockedProjects.includes(projectId.toLowerCase());
}

// Projektfarben für die Wahl des Kunden. Sieht die Vorlage schon aus wie das Design für alle Projekte,
// bleibt das Projekt ohne eigene Farben und folgt späteren Änderungen am allgemeinen Design.
export function customerChoiceTheme(preset: ThemePreset, base: ThemeSettings): ProjectTheme {
  if (matchingProjectPresetId(base, EMPTY_PROJECT_THEME, [preset]) === preset.id) return EMPTY_PROJECT_THEME;
  return { ...presetAsProjectTheme(preset, base), chosenBy: 'customer' };
}
