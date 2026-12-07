// Design-Einstellungen des Superadmins: erlaubte Werte, Standardfarben und das CSS daraus.
// Wird auf dem Server (Layout, API) und im Browser (Live-Vorschau) verwendet.
import { z } from 'zod';

export type ThemeMode = 'light' | 'dark';

export const THEME_COLOR_KEYS = [
  'accent',
  'page',
  'sidebar',
  'surface',
  'surfaceSecondary',
  'heading',
  'text',
  'muted',
  'border',
  'placeholder',
  'headerBg',
  'headerTitle',
  'headerText',
  'footerBg',
  'footerText',
  'sidebarText',
  'sidebarActive',
] as const;
export type ThemeColorKey = (typeof THEME_COLOR_KEYS)[number];

export const THEME_COLOR_FIELDS: { key: ThemeColorKey; label: string; description: string }[] = [
  { key: 'accent', label: 'Akzentfarbe', description: 'Buttons, Links, aktive Einträge, Hauptlinie im Diagramm' },
  { key: 'page', label: 'Seitenhintergrund', description: 'Fläche hinter den Widgets' },
  { key: 'surface', label: 'Widget-Hintergrund', description: 'Widgets, Listen, Dialoge' },
  { key: 'surfaceSecondary', label: 'Ruhige Flächen', description: 'Tabellenköpfe und Nebenflächen' },
  { key: 'heading', label: 'Überschriften', description: 'Titel und hervorgehobener Text' },
  { key: 'text', label: 'Fließtext', description: 'Normaler Text' },
  { key: 'muted', label: 'Nebentext', description: 'Beschriftungen, Datum, Hinweise' },
  { key: 'border', label: 'Rahmenfarbe', description: 'Rahmen um Widgets und Listen' },
  { key: 'placeholder', label: 'Platzhaltertext', description: 'Grauer Hinweis in leeren Eingabefeldern' },
];

// Kopf- und Fußzeile folgen ohne eigene Farbe der hier genannten allgemeinen Farbe.
export const THEME_COLOR_FALLBACK: Partial<Record<ThemeColorKey, ThemeColorKey>> = {
  headerBg: 'page',
  headerTitle: 'heading',
  headerText: 'muted',
  footerBg: 'page',
  footerText: 'muted',
  sidebarText: 'text',
  sidebarActive: 'accent',
};

export const THEME_HEADER_FIELDS: { key: ThemeColorKey; label: string; description: string }[] = [
  { key: 'headerBg', label: 'Hintergrund', description: 'Fläche hinter Domain, Zeitraum und Vergleich' },
  { key: 'headerTitle', label: 'Titel', description: 'Domain des Projekts' },
  { key: 'headerText', label: 'Nebentext', description: 'Begrüßung, ID, „Betreut durch“, „Stand: gestern“' },
];

export const THEME_SIDEBAR_FIELDS: { key: ThemeColorKey; label: string; description: string }[] = [
  { key: 'sidebar', label: 'Hintergrund', description: 'Fläche der Navigation links' },
  { key: 'sidebarText', label: 'Text', description: 'Menüeinträge, Gruppentitel und Name' },
  { key: 'sidebarActive', label: 'Aktiver Eintrag', description: 'Hintergrund der geöffneten Seite, Schrift darauf weiß' },
];

export const THEME_FOOTER_FIELDS: { key: ThemeColorKey; label: string; description: string }[] = [
  { key: 'footerBg', label: 'Hintergrund', description: 'Fläche der Fußzeile unter jeder Seite' },
  { key: 'footerText', label: 'Text und Links', description: 'Copyright, Impressum, Datenschutz' },
];

// Muss zu design-tokens.css passen; die Rahmenfarbe ist dort halbtransparent, hier der sichtbare Mischwert.
export const THEME_DEFAULT_COLORS: Record<ThemeMode, Record<ThemeColorKey, string>> = {
  light: {
    accent: '#0066CC',
    page: '#FFFFFF',
    sidebar: '#F5F5F7',
    surface: '#FFFFFF',
    surfaceSecondary: '#FAFAFC',
    heading: '#1D1D1F',
    text: '#3A3A3C',
    muted: '#636366',
    border: '#EBEBEB',
    placeholder: '#8E8E93',
    headerBg: '#FFFFFF',
    headerTitle: '#1D1D1F',
    headerText: '#636366',
    footerBg: '#FFFFFF',
    footerText: '#636366',
    sidebarText: '#3A3A3C',
    sidebarActive: '#0066CC',
  },
  dark: {
    accent: '#2997FF',
    page: '#161617',
    sidebar: '#1C1C1E',
    surface: '#1C1C1E',
    surfaceSecondary: '#232325',
    heading: '#F5F5F7',
    text: '#D1D1D6',
    muted: '#A1A1A6',
    border: '#333335',
    placeholder: '#7C7C80',
    headerBg: '#161617',
    headerTitle: '#F5F5F7',
    headerText: '#A1A1A6',
    footerBg: '#161617',
    footerText: '#A1A1A6',
    sidebarText: '#D1D1D6',
    sidebarActive: '#0A6FD6',
  },
};

// Gefüllte Buttons nutzen im Dunkelmodus standardmäßig ein dunkleres Blau als die Akzentfarbe.
const DEFAULT_ACCENT_SOLID: Record<ThemeMode, string> = { light: '#0066CC', dark: '#0A6FD6' };

export const SHADOW_LEVELS = ['none', 'sm', 'md', 'lg'] as const;
export type ShadowLevel = (typeof SHADOW_LEVELS)[number];

export const SHADOW_OPTIONS: { value: ShadowLevel; label: string }[] = [
  { value: 'none', label: 'Ohne' },
  { value: 'sm', label: 'Leicht' },
  { value: 'md', label: 'Mittel' },
  { value: 'lg', label: 'Stark' },
];

// Im Dunkelmodus braucht ein Schatten mehr Deckkraft, um überhaupt sichtbar zu sein.
const SHADOWS: Record<ThemeMode, Record<Exclude<ShadowLevel, 'none'>, string>> = {
  light: {
    sm: '0 1px 2px rgba(0, 0, 0, 0.05), 0 1px 3px rgba(0, 0, 0, 0.08)',
    md: '0 2px 4px rgba(0, 0, 0, 0.04), 0 6px 16px rgba(0, 0, 0, 0.08)',
    lg: '0 4px 8px rgba(0, 0, 0, 0.05), 0 16px 40px rgba(0, 0, 0, 0.14)',
  },
  dark: {
    sm: '0 1px 3px rgba(0, 0, 0, 0.40)',
    md: '0 6px 16px rgba(0, 0, 0, 0.45)',
    lg: '0 16px 40px rgba(0, 0, 0, 0.60)',
  },
};

export const FONT_WEIGHT_KEYS = ['normal', 'medium', 'semibold', 'bold'] as const;
export type FontWeightKey = (typeof FONT_WEIGHT_KEYS)[number];

// Standard je Stufe; Fließtext ist hell 450, dunkel 400 (design-tokens.css).
export const FONT_WEIGHT_FIELDS: { key: FontWeightKey; label: string; description: string; defaultLabel: string; options: number[] }[] = [
  { key: 'normal', label: 'Fließtext', description: 'Normaler Text in Widgets und Listen', defaultLabel: 'Standard (hell 450, dunkel 400)', options: [300, 400, 450, 500, 600] },
  { key: 'medium', label: 'Mittel', description: 'Navigation, Beschriftungen, Werte', defaultLabel: 'Standard (500)', options: [400, 500, 600] },
  { key: 'semibold', label: 'Halbfett', description: 'Überschriften, Buttons, Tabellenköpfe', defaultLabel: 'Standard (600)', options: [500, 600, 700, 800] },
  { key: 'bold', label: 'Fett', description: 'Seitentitel und große Kennzahlen', defaultLabel: 'Standard (700)', options: [600, 700, 800, 900] },
];

const ALLOWED_WEIGHTS = [300, 400, 450, 500, 600, 700, 800, 900] as const;

// Schriftgröße in Prozent, getrennt für Fließtext (bis 17 px) und Überschriften (ab 18 px).
export const FONT_SIZE_KEYS = ['text', 'heading'] as const;
export type FontSizeKey = (typeof FONT_SIZE_KEYS)[number];

export const FONT_SIZE_FIELDS: { key: FontSizeKey; label: string; description: string }[] = [
  { key: 'text', label: 'Fließtext und Beschriftungen', description: 'Texte, Listen, Tabellen, Buttons und Eingabefelder' },
  { key: 'heading', label: 'Überschriften und Kennzahlen', description: 'Titel, Abschnittsüberschriften und große Zahlen' },
];

export const DEFAULT_FONT_SIZE = 100;
export const MIN_FONT_SIZE = 80;
export const MAX_FONT_SIZE = 130;
export const FONT_SIZE_STEP = 5;

export const DEFAULT_RADIUS = 14;
export const MAX_RADIUS = 24;

// Abstände: Faktor auf die Tailwind-Abstände im Inhaltsbereich (Sidebar bleibt gleich).
export const DENSITY_LEVELS = ['compact', 'normal', 'comfortable'] as const;
export type DensityLevel = (typeof DENSITY_LEVELS)[number];

export const DENSITY_OPTIONS: { value: DensityLevel; label: string }[] = [
  { value: 'compact', label: 'Kompakt' },
  { value: 'normal', label: 'Normal' },
  { value: 'comfortable', label: 'Luftig' },
];

const DENSITY_FACTOR: Record<DensityLevel, number> = { compact: 0.875, normal: 1, comfortable: 1.125 };

export const BRAND_NAME_MAX = 40;

export const HEX_COLOR = /^#[0-9A-F]{6}$/;

const hexColor = z.string().regex(HEX_COLOR, 'Farbe als #RRGGBB angeben');
const modeColors = z.partialRecord(z.enum(THEME_COLOR_KEYS), hexColor);
const fontWeight = z.number().int().refine((value) => (ALLOWED_WEIGHTS as readonly number[]).includes(value));
const fontSize = z.number().int().min(MIN_FONT_SIZE).max(MAX_FONT_SIZE).multipleOf(FONT_SIZE_STEP);

// Freitext, der nur im Markup landet (von React maskiert): ohne spitze Klammern und Steuerzeichen.
function plainName(max: number) {
  return z.string().trim().min(1, 'Bitte einen Namen eingeben').max(max, `Höchstens ${max} Zeichen`).regex(/^[^<>\u0000-\u001F]+$/, 'Ungültige Zeichen');
}

// Name und Logo landen nur im Markup (von React maskiert), nie im CSS.
const brandSchema = z.object({
  name: plainName(BRAND_NAME_MAX).optional(),
  logoUrl: z.string().trim().max(500, 'Adresse ist zu lang').url('Keine gültige Adresse').startsWith('https://', 'Logo-Adresse muss mit https:// beginnen').optional(),
});
export type ThemeBrand = z.infer<typeof brandSchema>;

// Kürzel im Quadrat ohne Logo: die ersten zwei Buchstaben des Namens, bei zwei Wörtern deren Anfänge.
export function brandInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[1][0] : name.trim().slice(0, 2);
  return letters.toUpperCase();
}

// Nur diese Werte kommen ins CSS; alles andere wird abgelehnt.
export const themeSchema = z.object({
  light: modeColors.default({}),
  dark: modeColors.default({}),
  density: z.enum(DENSITY_LEVELS).default('normal'),
  brand: brandSchema.default({}),
  border: z.boolean().default(true),
  shadow: z.enum(SHADOW_LEVELS).default('none'),
  radius: z.number().int().min(0).max(MAX_RADIUS).default(DEFAULT_RADIUS),
  weights: z.partialRecord(z.enum(FONT_WEIGHT_KEYS), fontWeight).default({}),
  sizes: z.partialRecord(z.enum(FONT_SIZE_KEYS), fontSize).default({}),
});

export type ThemeSettings = z.infer<typeof themeSchema>;

export const DEFAULT_THEME: ThemeSettings = themeSchema.parse({});

// Design eines einzelnen Projekts: nur Farben, alles andere gilt für alle Projekte.
// chosenBy: 'customer', wenn der Kunde die Farben selbst unter Konto → Aussehen gewählt hat.
export const projectThemeSchema = z.object({
  light: modeColors.default({}),
  dark: modeColors.default({}),
  chosenBy: z.literal('customer').optional(),
});
export type ProjectTheme = z.infer<typeof projectThemeSchema>;

export const EMPTY_PROJECT_THEME: ProjectTheme = { light: {}, dark: {} };

export function isProjectThemeEmpty(project: ProjectTheme): boolean {
  return Object.keys(project.light).length === 0 && Object.keys(project.dark).length === 0;
}

// Allgemeines Design mit den Projektfarben darüber.
export function mergeProjectTheme(base: ThemeSettings, project: ProjectTheme): ThemeSettings {
  return {
    ...base,
    light: { ...base.light, ...project.light },
    dark: { ...base.dark, ...project.dark },
  };
}

// CSS des allgemeinen Designs samt Projektfarben. Wird nach dem allgemeinen Design eingebunden und
// gewinnt bei gleichen Selektoren; leer, wenn das Projekt keine eigenen Farben hat.
export function projectThemeToCss(base: ThemeSettings, project: ProjectTheme): string {
  const parsed = projectThemeSchema.safeParse(project);
  if (!parsed.success || isProjectThemeEmpty(parsed.data)) return '';
  return themeToCss(mergeProjectTheme(base, parsed.data));
}

// „#abc“, „abc“, „#aabbcc“ → „#AABBCC“; ungültig → null.
export function normalizeHex(input: string): string | null {
  const value = input.trim().replace(/^#/, '').toUpperCase();
  if (/^[0-9A-F]{3}$/.test(value)) return `#${value.split('').map((c) => c + c).join('')}`;
  if (/^[0-9A-F]{6}$/.test(value)) return `#${value}`;
  return null;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Mischt a mit b (share = Anteil von a), z. B. für gedämpften Text auf einer Fläche.
export function mixHex(a: string, b: string, share: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const mix = (x: number, y: number) => Math.round(x * share + y * (1 - share)).toString(16).padStart(2, '0');
  return `#${mix(ar, br)}${mix(ag, bg)}${mix(ab, bb)}`.toUpperCase();
}

// Gruppentitel und Rollen in der Sidebar: Sidebar-Text zu 78 % auf dem Sidebar-Hintergrund.
const SIDEBAR_MUTED_SHARE = 0.78;

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// Buttonfarbe zur Akzentfarbe: so weit abgedunkelt, dass weiße Schrift 4,5:1 erreicht.
// Links behalten die (im Dunkelmodus meist hellere) Akzentfarbe selbst.
export function readableSolid(accent: string): string {
  for (let share = 1; share > 0; share -= 0.05) {
    const candidate = mixHex(accent, '#000000', share);
    if (contrastRatio('#FFFFFF', candidate) >= 4.5) return candidate;
  }
  return '#000000';
}

type ColorSource = Pick<ThemeSettings, 'light' | 'dark'>;

function isOverridden(theme: ColorSource, mode: ThemeMode, key: ThemeColorKey): boolean {
  if (theme[mode][key]) return true;
  const follows = THEME_COLOR_FALLBACK[key];
  return follows ? isOverridden(theme, mode, follows) : false;
}

// Eigene Farbe; sonst die geänderte Farbe, der der Bereich folgt (z. B. Kopfzeile → Seitenhintergrund);
// sonst der eigene Standard.
export function effectiveColor(theme: ColorSource, mode: ThemeMode, key: ThemeColorKey): string {
  const own = theme[mode][key];
  if (own) return own;
  const follows = THEME_COLOR_FALLBACK[key];
  if (follows && isOverridden(theme, mode, follows)) return effectiveColor(theme, mode, follows);
  return THEME_DEFAULT_COLORS[mode][key];
}

export interface ContrastIssue {
  mode: ThemeMode;
  label: string;
  ratio: number;
}

// Paare, die im Alltag lesbar sein müssen (WCAG AA, 4,5:1 für normalen Text).
export function findContrastIssues(theme: ThemeSettings): ContrastIssue[] {
  const issues: ContrastIssue[] = [];
  for (const mode of ['light', 'dark'] as const) {
    const c = (key: ThemeColorKey) => effectiveColor(theme, mode, key);
    const accentSolid = theme[mode].accent ? readableSolid(theme[mode].accent) : DEFAULT_ACCENT_SOLID[mode];
    const pairs: [string, string, string][] = [
      ['Überschriften auf Widget-Hintergrund', c('heading'), c('surface')],
      ['Fließtext auf Widget-Hintergrund', c('text'), c('surface')],
      ['Nebentext auf Widget-Hintergrund', c('muted'), c('surface')],
      ['Fließtext auf Seitenhintergrund', c('text'), c('page')],
      ['Nebentext in der Sidebar', theme[mode].sidebarText ? mixHex(c('sidebarText'), c('sidebar'), SIDEBAR_MUTED_SHARE) : c('muted'), c('sidebar')],
      ['Akzentfarbe (Links) auf Widget-Hintergrund', c('accent'), c('surface')],
      ['Weiße Schrift auf Akzent-Buttons', '#FFFFFF', accentSolid],
      ['Titel in der Kopfzeile', c('headerTitle'), c('headerBg')],
      ['Nebentext in der Kopfzeile', c('headerText'), c('headerBg')],
      ['Text in der Fußzeile', c('footerText'), c('footerBg')],
      ['Text in der Sidebar', c('sidebarText'), c('sidebar')],
      ['Weiße Schrift auf aktivem Sidebar-Eintrag', '#FFFFFF', theme[mode].sidebarActive ?? accentSolid],
    ];
    for (const [label, fg, bg] of pairs) {
      const ratio = contrastRatio(fg, bg);
      if (ratio < 4.5) issues.push({ mode, label, ratio });
    }
  }
  return issues;
}

function modeDeclarations(theme: ThemeSettings, mode: ThemeMode): string[] {
  const colors = theme[mode];
  const out: string[] = [];
  const set = (name: string, value: string) => out.push(`${name}:${value}`);

  if (colors.accent) {
    const [r, g, b] = hexToRgb(colors.accent);
    set('--dp-accent', colors.accent);
    set('--dp-accent-solid', readableSolid(colors.accent));
    set('--dp-accent-tint', `rgba(${r}, ${g}, ${b}, ${mode === 'dark' ? 0.12 : 0.1})`);
    set('--dp-brand-hover', colors.accent);
    set('--dp-chart-1', colors.accent);
  }
  if (colors.page) set('--dp-page', colors.page);
  if (colors.sidebar) set('--dp-sidebar', colors.sidebar);
  if (colors.surface) set('--dp-bg-primary', colors.surface);
  if (colors.surfaceSecondary) set('--dp-bg-secondary', colors.surfaceSecondary);
  if (colors.heading) {
    set('--dp-text-heading', colors.heading);
    set('--dp-text-strong', colors.heading);
  }
  if (colors.text) {
    set('--dp-text-body', colors.text);
    set('--dp-text-secondary', colors.text);
  }
  if (colors.muted) set('--dp-text-muted', colors.muted);
  if (colors.placeholder) set('--dp-field-placeholder', colors.placeholder);
  // Ohne eigenen Wert greifen in Header und Footer die allgemeinen Farben (var-Fallback im Markup).
  if (colors.headerBg) set('--dp-header-bg', colors.headerBg);
  if (colors.headerTitle) set('--dp-header-title', colors.headerTitle);
  if (colors.headerText) set('--dp-header-text', colors.headerText);
  if (colors.footerBg) set('--dp-footer-bg', colors.footerBg);
  if (colors.footerText) set('--dp-footer-text', colors.footerText);

  if (!theme.border) set('--dp-card-border', 'transparent');
  else if (colors.border) set('--dp-card-border', colors.border);

  if (theme.shadow !== 'none') set('--dp-card-shadow', SHADOWS[mode][theme.shadow]);
  return out;
}

// Gilt nur im Bereich der Sidebar (data-sidebar-theme): dort werden die Textfarben und der
// aktive Eintrag umgefärbt, ohne den Rest der Seite zu berühren.
function sidebarDeclarations(theme: ThemeSettings, mode: ThemeMode): string[] {
  const colors = theme[mode];
  const out: string[] = [];
  if (colors.sidebarText) {
    const muted = mixHex(colors.sidebarText, effectiveColor(theme, mode, 'sidebar'), SIDEBAR_MUTED_SHARE);
    for (const name of ['--dp-text-heading', '--dp-text-strong', '--dp-text-body', '--dp-text-secondary']) {
      out.push(`${name}:${colors.sidebarText}`);
    }
    out.push(`--dp-text-muted:${muted}`, `--dp-text-faint:${muted}`);
  }
  if (colors.sidebarActive) out.push(`--dp-accent-solid:${colors.sidebarActive}`);
  // Symbole und der aktive Abschnitt nutzen die Akzentfarbe. Ist sie auf der Sidebar schlecht lesbar
  // (z. B. Dunkelblau auf dunkler Sidebar), nehmen sie dort die Textfarbe der Sidebar.
  if (contrastRatio(effectiveColor(theme, mode, 'accent'), effectiveColor(theme, mode, 'sidebar')) < 4.5) {
    const fg = effectiveColor(theme, mode, 'sidebarText');
    const [r, g, b] = hexToRgb(fg);
    out.push(`--dp-accent:${fg}`, `--dp-accent-tint:rgba(${r}, ${g}, ${b}, 0.14)`);
  }
  return out;
}

// Erzeugt nur Überschreibungen der Standardwerte. Die Selektoren sind spezifischer als :root und .dark
// in design-tokens.css; :not(.dark) hält die hellen Werte aus dem Dunkelmodus heraus.
export function themeToCss(input: ThemeSettings): string {
  const parsed = themeSchema.safeParse(input);
  if (!parsed.success) return '';
  const theme = parsed.data;

  const light = modeDeclarations(theme, 'light');
  const dark = modeDeclarations(theme, 'dark');

  // Radius, Schriftstärken und Schriftgrößen gelten in beiden Modi; html:root schlägt auch .dark.
  const global: string[] = [];
  if (theme.radius !== DEFAULT_RADIUS) global.push(`--dp-radius-container:${theme.radius}px`);
  for (const key of FONT_WEIGHT_KEYS) {
    const weight = theme.weights[key];
    if (weight !== undefined) global.push(`--dp-weight-${key}:${weight}`);
  }
  for (const key of FONT_SIZE_KEYS) {
    const size = theme.sizes[key];
    if (size !== undefined && size !== DEFAULT_FONT_SIZE) global.push(`--dp-fs-${key}:${size / 100}`);
  }

  const blocks: string[] = [];
  if (global.length) blocks.push(`html:root{${global.join(';')}}`);
  if (theme.density !== 'normal') blocks.push(`html:root .app-content{--spacing:${0.25 * DENSITY_FACTOR[theme.density]}rem}`);
  if (light.length) blocks.push(`html:root:not(.dark){${light.join(';')}}`);
  if (dark.length) blocks.push(`html.dark{${dark.join(';')}}`);
  const sidebarLight = sidebarDeclarations(theme, 'light');
  const sidebarDark = sidebarDeclarations(theme, 'dark');
  if (sidebarLight.length) blocks.push(`html:root:not(.dark) [data-sidebar-theme]{${sidebarLight.join(';')}}`);
  if (sidebarDark.length) blocks.push(`html.dark [data-sidebar-theme]{${sidebarDark.join(';')}}`);
  return blocks.join('\n');
}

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
// unter Konto → Aussehen; gespeichert wird sie wie Projektfarben. Gesperrte Projekte wählen nicht selbst.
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
