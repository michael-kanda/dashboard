import { displacementPromptLines } from './genai-displacement.ts';
import type {
  GoogleGenAiBreakdownItem,
  GoogleGenAiPerformanceData,
  GoogleGenAiTrendPoint,
} from '../dashboard-shared';

// Reine Hilfsfunktionen für die GenAI-Daten der Search Console (ohne googleapis),
// damit sie sich ohne Netz testen lassen. Der Abruf selbst steht in gsc.ts.

/** Bei Änderungen an Form oder Berechnung der GenAI-Daten erhöhen. */
export const GOOGLE_GENAI_DATA_VERSION = 5;

/** `scope` der Search Analytics API: nur Leistung in AI Overviews und AI Mode. */
export const GOOGLE_GENAI_SCOPE = 'generativeAi';

/** Google liefert GenAI-Daten über die API erst ab diesem Tag (PT). */
export const GOOGLE_GENAI_DATA_START = '2026-05-18';

const DATA_START_LABEL = '18. Mai 2026';

export type GenAiDimension = 'date' | 'page' | 'country' | 'device';

export interface GenAiApiRow {
  keys?: string[] | null;
  clicks?: number | null;
  impressions?: number | null;
}

/**
 * Schneidet den Zeitraum auf den Datenbeginn zu. `null`, wenn der Zeitraum
 * vollständig davor liegt. Datumswerte im Format YYYY-MM-DD.
 */
export function clampGenAiDateRange(
  startDate: string,
  endDate: string,
): { startDate: string; endDate: string; clamped: boolean } | null {
  if (endDate < GOOGLE_GENAI_DATA_START) return null;
  if (startDate >= GOOGLE_GENAI_DATA_START) return { startDate, endDate, clamped: false };
  return { startDate: GOOGLE_GENAI_DATA_START, endDate, clamped: true };
}

/** True, wenn Google für den ganzen Zeitraum GenAI-Daten liefern kann. */
export function isGenAiRangeFullyCovered(startDate: string): boolean {
  return startDate >= GOOGLE_GENAI_DATA_START;
}

export function toGenAiBreakdown(rows: readonly GenAiApiRow[] | null | undefined): GoogleGenAiBreakdownItem[] {
  const aggregate = new Map<string, { impressions: number; clicks: number }>();
  for (const row of rows ?? []) {
    const key = row.keys?.[0] || '(unbekannt)';
    const entry = aggregate.get(key) ?? { impressions: 0, clicks: 0 };
    entry.impressions += row.impressions || 0;
    entry.clicks += row.clicks || 0;
    aggregate.set(key, entry);
  }
  return Array.from(aggregate.entries())
    .map(([key, value]) => ({ key, impressions: value.impressions, clicks: value.clicks }))
    .sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks);
}

export function emptyGoogleGenAiPerformance(
  status: GoogleGenAiPerformanceData['status'],
  message: string,
): GoogleGenAiPerformanceData {
  return {
    status,
    message,
    totalImpressions: 0,
    totalClicks: 0,
    ctr: 0,
    trend: [],
    topPages: [],
    countries: [],
    devices: [],
    source: 'gsc-api-scope',
    dataVersion: GOOGLE_GENAI_DATA_VERSION,
  };
}

export function genAiNoDataBeforeStart(): GoogleGenAiPerformanceData {
  return emptyGoogleGenAiPerformance(
    'unavailable',
    `Google liefert Zahlen zu KI-Antworten erst ab dem ${DATA_START_LABEL}. Wählen Sie einen späteren Zeitraum.`,
  );
}

export function buildGoogleGenAiPerformance(input: {
  dateRows: readonly GenAiApiRow[] | null | undefined;
  pageRows: readonly GenAiApiRow[] | null | undefined;
  countryRows: readonly GenAiApiRow[] | null | undefined;
  deviceRows: readonly GenAiApiRow[] | null | undefined;
  /** Gesetzt, wenn der angefragte Zeitraum vor dem Datenbeginn lag und gekürzt wurde. */
  availableFrom?: string;
}): GoogleGenAiPerformanceData {
  const trend: GoogleGenAiTrendPoint[] = toGenAiBreakdown(input.dateRows)
    .map((item) => ({
      date: new Date(item.key).getTime(),
      impressions: item.impressions,
      clicks: item.clicks ?? 0,
    }))
    .filter((point) => Number.isFinite(point.date))
    .sort((a, b) => a.date - b.date);

  const totalImpressions = trend.reduce((sum, point) => sum + point.impressions, 0);
  const totalClicks = trend.reduce((sum, point) => sum + (point.clicks ?? 0), 0);

  if (totalImpressions <= 0) {
    return {
      ...emptyGoogleGenAiPerformance(
        'unavailable',
        'In diesem Zeitraum wurde Ihre Website in Googles KI-Antworten noch nicht gezeigt. Sobald Google eine Ihrer Seiten in AI Overviews oder im AI Mode nennt, erscheint sie hier.',
      ),
      ...(input.availableFrom ? { availableFrom: input.availableFrom } : {}),
    };
  }

  return {
    status: 'available',
    message: 'Offizielle Zahlen der Google Search Console zu AI Overviews und AI Mode.',
    totalImpressions,
    totalClicks,
    ctr: totalClicks / totalImpressions,
    trend,
    topPages: toGenAiBreakdown(input.pageRows),
    countries: toGenAiBreakdown(input.countryRows).slice(0, 10),
    devices: toGenAiBreakdown(input.deviceRows).slice(0, 10),
    source: 'gsc-api-scope',
    dataVersion: GOOGLE_GENAI_DATA_VERSION,
    ...(input.availableFrom ? { availableFrom: input.availableFrom } : {}),
  };
}

/** Nur echte Zahlen aus der Search Console, ohne Fehler- oder Leerzustand. */
export function hasGenAiFigures(genAi: GoogleGenAiPerformanceData | null | undefined): genAi is GoogleGenAiPerformanceData {
  return Boolean(genAi && genAi.status === 'available' && genAi.totalImpressions > 0);
}

/**
 * Kurzfassung der GenAI-Zahlen für KI-Prompts (DataMax-Chat, Monatsbericht).
 * `null`, wenn es nichts zu sagen gibt. Der Vergleich bezieht sich immer auf die Vorperiode.
 */
export function genAiPromptSummary(
  genAi: GoogleGenAiPerformanceData | null | undefined,
  options: { topPages?: number } = {},
): string | null {
  if (!hasGenAiFigures(genAi)) return null;
  const de = (value: number) => value.toLocaleString('de-DE');
  const change = (value?: number) =>
    typeof value === 'number' && Number.isFinite(value)
      ? ` (${value > 0 ? '+' : ''}${value.toFixed(1).replace('.', ',')} % zur Vorperiode)`
      : '';
  const lines = [
    `Einblendungen in AI Overviews und AI Mode: ${de(genAi.totalImpressions)}${change(genAi.impressionsChange)}`,
  ];
  if (typeof genAi.totalClicks === 'number') {
    const ctr = typeof genAi.ctr === 'number' ? `, Klickrate ${(genAi.ctr * 100).toFixed(1).replace('.', ',')} %` : '';
    lines.push(`Klicks aus diesen KI-Antworten: ${de(genAi.totalClicks)}${change(genAi.clicksChange)}${ctr}`);
  }
  const topCount = options.topPages ?? 5;
  if (topCount > 0 && genAi.topPages.length > 0) {
    const pages = genAi.topPages
      .slice(0, topCount)
      .map((page) => `${page.key} (${de(page.impressions)}${typeof page.clicks === 'number' ? `, ${de(page.clicks)} Klicks` : ''})`)
      .join('; ');
    lines.push(`Meistgenannte Seiten: ${pages}`);
  }
  const displacement = displacementPromptLines(genAi.displacement);
  if (displacement.length > 0) {
    lines.push(`KI-Verdrängungs-Check pro Seite (Hinweis, kein Beweis):\n- ${displacement.join('\n- ')}`);
  }
  if (genAi.availableFrom) {
    lines.push(`Hinweis: Google liefert diese Zahlen erst ab dem ${DATA_START_LABEL}, frühere Tage des Zeitraums fehlen.`);
  }
  lines.push('Quelle: Search Console. Keine Position und keine Suchbegriffe; Einblendung heißt nicht Besuch.');
  return lines.join('\n');
}
