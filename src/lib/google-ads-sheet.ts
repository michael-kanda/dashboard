import type { GoogleAdsRow } from '@/lib/dashboard-shared';

// 3: Conversions pro Tag für den Kalender „Wann kommen Ihre Besucher?“
// 4: Conversion-Wert (Umsatz laut Google Ads), falls das Sheet die Spalte hat
// 5: Tageswerte auch für einen Zeitraum länger als 26 Wochen (Verlauf)
// 6: Tageswerte am Tag der Anfrage (Spalte „Conversions (nach Conv.-Zeit)“), falls das Sheet sie hat
export const GOOGLE_ADS_SHEET_DATA_VERSION = 6;

/** Conversions aus Google Ads pro Tag, für den Kalender. */
export interface GoogleAdsDailyConversions {
  /** Fenster des Kalenders, YYYY-MM-DD */
  startDate: string;
  endDate: string;
  /** Frühester Tag im Kampagnen-Blatt; davor hat das Sheet keine Daten */
  firstDataDate?: string;
  /** Nur Tage mit Conversions */
  byDate: Record<string, number>;
  /** true: am Tag der Anfrage (Conversion-Zeit); sonst am Tag des Anzeigen-Klicks */
  byConversionDate?: boolean;
}

export type GoogleAdsSheetRawRow = Record<string, string>;

const CONVERSION_HEADERS = [
  'Conversions',
  'Conversionen',
  'Konversionen',
  'Conv.',
  'Alle Conversions',
  'All conversions',
];

/**
 * Conversions am Tag der Conversion statt am Tag des Klicks (Google Ads: „Conversions (nach Conv.-Zeit)“,
 * API metrics.conversions_by_conversion_date). Nur für Tageswerte; die Summen bleiben bei „Conversions“
 * wie in der Google-Ads-Oberfläche.
 */
const CONVERSION_DATE_HEADERS = [
  'Conversions (nach Conv.-Zeit)',
  'Conversions (by conv. time)',
  'Conv. (by conv. time)',
];

/** Spalte mit dem Conversion-Wert (Umsatz laut Google Ads), so wie das Ads-Script sie benennt. */
const CONVERSION_VALUE_HEADERS = [
  'Conv. value',
  'Conversion value',
  'Conversions value',
  'Conv.-Wert',
  'Conversion-Wert',
  'Conversionwert',
  'Konv.-Wert',
  'Wert der Conversions',
  'Conversion-Wert (nach Conv.-Zeit)',
  'All conv. value',
  'Alle Conv.-Werte',
  'Umsatz',
];

function normalizeHeader(value: string) {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]/g, '');
}

export function parseGoogleAdsSheetNumber(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  const cleaned = String(value).trim().replace(/[^\d,.\-]/g, '');
  if (!cleaned || cleaned === '-') return 0;

  const comma = cleaned.lastIndexOf(',');
  const dot = cleaned.lastIndexOf('.');
  let normalized = cleaned;

  if (comma >= 0 && dot >= 0) {
    normalized = comma > dot
      ? cleaned.replace(/\./g, '').replace(',', '.')
      : cleaned.replace(/,/g, '');
  } else if (comma >= 0) {
    const thousandsOnly = /^-?\d{1,3}(,\d{3})+$/.test(cleaned);
    normalized = thousandsOnly ? cleaned.replace(/,/g, '') : cleaned.replace(',', '.');
  } else if (dot >= 0 && (cleaned.match(/\./g)?.length ?? 0) > 1) {
    normalized = cleaned.replace(/\./g, '');
  }

  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function readGoogleAdsSheetNumber(
  row: GoogleAdsSheetRawRow,
  headers: string[],
): number {
  // Reihenfolge der Liste entscheidet, nicht die der Spalten im Sheet
  const entries = Object.entries(row).map(([header, value]) => [normalizeHeader(header), value] as const);
  for (const header of headers.map(normalizeHeader)) {
    const match = entries.find(([key]) => key === header);
    if (match) return parseGoogleAdsSheetNumber(match[1]);
  }
  return 0;
}

export function readGoogleAdsConversions(row: GoogleAdsSheetRawRow): number {
  return readGoogleAdsSheetNumber(row, CONVERSION_HEADERS);
}

/**
 * Summe des Conversion-Werts über die Zeilen. undefined, wenn keine Zeile die Spalte hat: Dann liefert
 * das Ads-Script keinen Wert, und 0 wäre falsch. Die erste Ebene mit der Spalte zählt, nie mehrere.
 */
export function sumGoogleAdsConversionValue(levels: GoogleAdsSheetRawRow[][]): number | undefined {
  const headers = new Set(CONVERSION_VALUE_HEADERS.map(normalizeHeader));
  for (const rows of levels) {
    const header = rows.flatMap((row) => Object.keys(row)).find((key) => headers.has(normalizeHeader(key)));
    if (header === undefined) continue;
    return Math.round(rows.reduce((sum, row) => sum + parseGoogleAdsSheetNumber(row[header]), 0) * 100) / 100;
  }
  return undefined;
}

/** YYYY-MM-DD aus der Spalte „Datum“; das Ads-Script schreibt YYYY-MM-DD. */
export function sheetIsoDate(value: string | undefined): string | null {
  if (!value) return null;
  const match = /^\d{4}-\d{2}-\d{2}/.exec(value.trim());
  if (match) return match[0];
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

function hasColumn(rows: GoogleAdsSheetRawRow[], headers: string[]): boolean {
  const wanted = new Set(headers.map(normalizeHeader));
  return rows.some((row) => Object.keys(row).some((key) => wanted.has(normalizeHeader(key))));
}

/**
 * Conversions pro Tag im Fenster des Kalenders. Hat das Kampagnen-Blatt die Spalte „Conversions (nach
 * Conv.-Zeit)“, zählt sie: Dann steht jede Conversion am Tag der Anfrage. Sonst wie bei den Summen
 * „Conversions“ (Tag des Klicks); liefert die Kampagnenebene im Fenster keine Conversions, die erste
 * Detailebene mit Conversions (Anzeigengruppen, Anzeigen, Suchanfragen).
 */
export function googleAdsDailyConversions(
  levels: GoogleAdsSheetRawRow[][],
  startDate: string,
  endDate: string,
): GoogleAdsDailyConversions {
  const campaigns = levels[0] ?? [];
  const firstDataDate = campaigns
    .map((row) => sheetIsoDate(row['Datum']))
    .filter((date): date is string => Boolean(date))
    .sort()[0];
  const byConversionDate = hasColumn(campaigns, CONVERSION_DATE_HEADERS);
  const inWindow = (rows: GoogleAdsSheetRawRow[], headers = CONVERSION_HEADERS) => rows
    .map((row) => ({ date: sheetIsoDate(row['Datum']), value: readGoogleAdsSheetNumber(row, headers) }))
    .filter((row): row is { date: string; value: number } => Boolean(row.date) && row.date! >= startDate && row.date! <= endDate);
  let chosen = byConversionDate ? inWindow(campaigns, CONVERSION_DATE_HEADERS) : inWindow(campaigns);
  if (!byConversionDate && !chosen.some((row) => row.value > 0)) {
    for (const rows of levels.slice(1)) {
      const candidate = inWindow(rows);
      if (candidate.some((row) => row.value > 0)) {
        chosen = candidate;
        break;
      }
    }
  }
  const byDate: Record<string, number> = {};
  for (const row of chosen) {
    if (row.value > 0) byDate[row.date] = (byDate[row.date] ?? 0) + row.value;
  }
  return {
    startDate,
    endDate,
    ...(firstDataDate ? { firstDataDate } : {}),
    byDate,
    ...(byConversionDate ? { byConversionDate: true } : {}),
  };
}

function sumConversions(rows: GoogleAdsRow[]) {
  return rows.reduce((sum, row) => sum + (Number.isFinite(row.conversions) ? row.conversions : 0), 0);
}

function conversionsByCampaign(rows: GoogleAdsRow[]) {
  const totals = new Map<string, number>();
  for (const row of rows) {
    totals.set(row.campaign, (totals.get(row.campaign) ?? 0) + row.conversions);
  }
  return totals;
}

export function reconcileGoogleAdsCampaignConversions(
  campaignRows: GoogleAdsRow[],
  detailLevels: GoogleAdsRow[][],
): { rows: GoogleAdsRow[]; conversions: number; fallbackUsed: boolean } {
  const campaignTotal = sumConversions(campaignRows);
  if (campaignTotal > 0 || campaignRows.length === 0) {
    return { rows: campaignRows, conversions: campaignTotal, fallbackUsed: false };
  }

  const fallbackRows = detailLevels.find((rows) => sumConversions(rows) > 0);
  if (!fallbackRows) {
    return { rows: campaignRows, conversions: 0, fallbackUsed: false };
  }

  const fallbackByCampaign = conversionsByCampaign(fallbackRows);
  const assignedCampaigns = new Set<string>();
  const reconciled = campaignRows.map((row) => {
    const conversionTotal = fallbackByCampaign.get(row.campaign) ?? 0;
    if (conversionTotal <= 0 || assignedCampaigns.has(row.campaign)) return row;
    assignedCampaigns.add(row.campaign);
    return { ...row, conversions: conversionTotal };
  });

  return {
    rows: reconciled,
    conversions: sumConversions(reconciled),
    fallbackUsed: true,
  };
}
