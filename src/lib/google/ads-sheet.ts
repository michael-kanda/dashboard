// src/lib/google/ads-sheet.ts
// Google Ads aus einer freigegebenen Google-Tabelle (aus ads.ts ausgelagert).
import { createAuth } from './client';
import { google } from 'googleapis';
import { requestBudgetOptions } from '../sync/request-budget';
import { GOOGLE_ADS_SHEET_DATA_VERSION, googleAdsDailyConversions, sumGoogleAdsConversionValue, parseGoogleAdsSheetNumber, readGoogleAdsConversions, reconcileGoogleAdsCampaignConversions, type GoogleAdsSheetRawRow } from '@/lib/google-ads-sheet';
import { logger } from '@/lib/logger';
import { dailyActivityStart } from '@/lib/daily-activity';
import type { GoogleAdsRow, GoogleAdsData } from './ads';

export type SheetRowRaw = GoogleAdsSheetRawRow;

export function parseSheetDate(val: string | undefined): Date | null {
  if (!val) return null;
  // Handles YYYY-MM-DD (from Ads Script)
  const d = new Date(val);
  return isNaN(d.getTime()) ? null : d;
}

export function isInDateRange(dateStr: string | undefined, startDate: string, endDate: string): boolean {
  const d = parseSheetDate(dateStr);
  if (!d) return false;
  const start = new Date(startDate);
  const end = new Date(endDate);
  end.setHours(23, 59, 59, 999); // inclusive
  return d >= start && d <= end;
}

export async function readSheetTab(
  sheets: ReturnType<typeof google.sheets>,
  sheetId: string,
  tabName: string
): Promise<SheetRowRaw[]> {
  try {
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId,
      // Ganze Spalten lesen: Bei Tagesdaten über 24 Monate haben Anzeigen und
      // Suchanfragen leicht mehr als 50.000 Zeilen.
      range: `'${tabName}'!A:Z`,
    });

    const rows = response.data.values;
    if (!rows || rows.length < 2) return [];

    const headers = rows[0];
    return rows.slice(1).map((row) => {
      const obj: SheetRowRaw = {};
      headers.forEach((header, index) => {
        const key = header?.trim();
        if (key) obj[key] = row[index]?.toString().trim() || '';
      });
      return obj;
    });
  } catch (e) {
    console.warn(`[Google Ads Sheet] Tab "${tabName}" nicht lesbar:`, e);
    throw e;
  }
}

export function sheetRowToAdsRow(
  raw: SheetRowRaw,
  mapping: {
    campaign?: string;
    adGroup?: string;
    adName?: string;
    searchQuery?: string;
  }
): GoogleAdsRow {
  const impressions = parseGoogleAdsSheetNumber(raw['Impressionen']);
  const clicks = parseGoogleAdsSheetNumber(raw['Klicks']);
  const cost = parseGoogleAdsSheetNumber(raw['Kosten']);
  return {
    campaign: raw[mapping.campaign || 'Kampagne'] || '(not set)',
    adGroup: raw[mapping.adGroup || 'Anzeigengruppe'] || '–',
    adName: raw[mapping.adName || 'AnzeigenName'] || '–',
    keyword: '–',
    searchQuery: raw[mapping.searchQuery || 'Suchanfrage'] || '–',
    landingPage: '–',
    cost,
    clicks,
    impressions,
    cpc: clicks > 0 ? cost / clicks : 0,
    roas: 0,
    conversions: readGoogleAdsConversions(raw),
    sessions: 0,
    engagedSessions: 0,
  };
}

export async function getGoogleAdsFromSheet(
  sheetId: string,
  startDate: string,
  endDate: string
): Promise<GoogleAdsData> {
  const auth = createAuth();
  const sheets = google.sheets({ version: 'v4', auth, ...requestBudgetOptions() });

  logger.debug(`[Google Ads Sheet] Lese Sheet ${sheetId} für ${startDate} – ${endDate}`);

  // ── Alle Tabs parallel lesen ──
  const [rawCampaigns, rawAdGroups, rawAds, rawQueries] = await Promise.all([
    readSheetTab(sheets, sheetId, 'Kampagnen'),
    readSheetTab(sheets, sheetId, 'Anzeigengruppen'),
    readSheetTab(sheets, sheetId, 'Anzeigen'),
    readSheetTab(sheets, sheetId, 'Suchanfragen'),
  ]);

  // ── Nach Datum filtern ──
  const filteredCampaigns = rawCampaigns.filter((r) => isInDateRange(r['Datum'], startDate, endDate));
  const filteredAdGroups = rawAdGroups.filter((r) => isInDateRange(r['Datum'], startDate, endDate));
  const filteredAds = rawAds.filter((r) => isInDateRange(r['Datum'], startDate, endDate));
  const filteredQueries = rawQueries.filter((r) => isInDateRange(r['Datum'], startDate, endDate));

  logger.debug(`[Google Ads Sheet] Gefiltert → Kampagnen: ${filteredCampaigns.length} | AG: ${filteredAdGroups.length} | Anzeigen: ${filteredAds.length} | SQ: ${filteredQueries.length}`);

  // ── In GoogleAdsRow[] konvertieren ──
  const parsedCampaignRows: GoogleAdsRow[] = filteredCampaigns.map((r) =>
    sheetRowToAdsRow(r, { campaign: 'Kampagne' })
  );

  const adGroupRows: GoogleAdsRow[] = filteredAdGroups.map((r) =>
    sheetRowToAdsRow(r, { campaign: 'Kampagne', adGroup: 'Anzeigengruppe' })
  );

  const adRows: GoogleAdsRow[] = filteredAds.map((r) =>
    sheetRowToAdsRow(r, { campaign: 'Kampagne', adGroup: 'Anzeigengruppe', adName: 'AnzeigenName' })
  );

  const searchQueryRows: GoogleAdsRow[] = filteredQueries.map((r) =>
    sheetRowToAdsRow(r, { campaign: 'Kampagne', adGroup: 'Anzeigengruppe', searchQuery: 'Suchanfrage' })
  );

  // Einige Ads-Script-/Kontokonstellationen liefern Conversions auf der
  // Kampagnenebene leer, obwohl sie auf der Anzeigengruppen- oder Anzeigenebene
  // vorhanden sind. In diesem Fall genau eine vollständige Detailebene nutzen.
  const conversionResult = reconcileGoogleAdsCampaignConversions(
    parsedCampaignRows,
    [adGroupRows, adRows, searchQueryRows],
  );
  const campaignRows = conversionResult.rows;

  // ── Totals aus Kampagnen-Tab berechnen (höchste Ebene = kein Doppelzählen) ──
  let totalCost = 0;
  let totalClicks = 0;
  let totalImpressions = 0;
  let totalConversions = 0;

  for (const row of campaignRows) {
    totalCost += row.cost;
    totalClicks += row.clicks;
    totalImpressions += row.impressions;
    totalConversions += row.conversions;
  }

  // Umsatz laut Google Ads; nur, wenn das Sheet die Spalte hat
  const conversionValue = sumGoogleAdsConversionValue([filteredCampaigns, filteredAdGroups, filteredAds]);
  const totals = {
    ...(conversionValue !== undefined ? { conversionValue } : {}),
    cost: totalCost,
    clicks: totalClicks,
    avgCpc: totalClicks > 0 ? totalCost / totalClicks : 0,
    roas: 0,
    conversions: totalConversions,
    sessions: 0,
    engagedSessions: 0,
    impressions: totalImpressions,
    interactionRate: totalImpressions > 0 ? (totalClicks / totalImpressions) * 100 : 0,
  };

  logger.debug(
    `[Google Ads Sheet] Totals → Spend: €${totalCost.toFixed(2)} | Klicks: ${totalClicks} | Conv.: ${totalConversions}` +
    `${conversionResult.fallbackUsed ? ' (aus Detailebene rekonstruiert)' : ''}`
  );

  const campaignDates = filteredCampaigns
    .map((row) => parseSheetDate(row['Datum'])?.toISOString().slice(0, 10))
    .filter(Boolean)
    .sort();
  const latestDataDate = campaignDates[campaignDates.length - 1];

  // rows = adGroupRows als Fallback für Legacy-Kompatibilität (aggregateBy funktioniert damit)
  return {
    rows: adGroupRows,
    landingPageRows: [],
    totals,
    campaignRows,
    adGroupRows,
    adRows,
    searchQueryRows,
    source: 'sheet',
    configuredSheetId: sheetId,
    sheetDataVersion: GOOGLE_ADS_SHEET_DATA_VERSION,
    reportStartDate: startDate,
    fetchedAt: new Date().toISOString(),
    reportEndDate: endDate,
    latestDataDate,
    conversionFallbackUsed: conversionResult.fallbackUsed,
    // Für Kalender und Verlauf: 26 Wochen bis zum Berichtsende, bei längerem Zeitraum ab dessen Beginn.
    dailyConversions: googleAdsDailyConversions(
      [rawCampaigns, rawAdGroups, rawAds, rawQueries],
      [startDate.slice(0, 10), dailyActivityStart(endDate.slice(0, 10))].sort()[0],
      endDate.slice(0, 10),
    ),
  };
}
