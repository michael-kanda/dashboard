
import type { DailyDataPoint, DateRangeData } from './types';
import { createAuth } from './client';
import { parseGscDate } from './dates';
import { google, type searchconsole_v1 } from 'googleapis';
import { requestBudgetOptions } from '../sync/request-budget';
import type { GoogleGenAiPerformanceData, PromptTrackingResult, PromptQueryData } from '@/lib/dashboard-shared';
import {
  GOOGLE_GENAI_SCOPE,
  buildGoogleGenAiPerformance,
  clampGenAiDateRange,
  emptyGoogleGenAiPerformance,
  genAiNoDataBeforeStart,
  type GenAiApiRow,
  type GenAiDimension,
} from './gsc-genai';
import type { TopQueryData } from '@/types/dashboard';
import { logger } from '@/lib/logger';
import { errorFields, getErrorMessage } from '@/lib/errors';

// Verschoben nach gsc-landingpage-queries.ts; Re-Export, damit bestehende Importe weiter funktionieren
export type { LandingPageQueries } from './gsc-landingpage-queries';
export { getQueriesByLandingPageObject } from './gsc-landingpage-queries';

// Verschoben nach gsc-prompt-queries.ts; Re-Export, damit bestehende Importe weiter funktionieren
export { DEFAULT_PROMPT_TRACKING_MIN_WORDS, getPromptLikeQueries } from './gsc-prompt-queries';

export async function getSearchConsoleData(
  siteUrl: string,
  startDate: string,
  endDate: string
): Promise<{ clicks: DateRangeData; impressions: DateRangeData }> {
  const auth = createAuth();
  const searchconsole = google.searchconsole({ version: 'v1', auth, ...requestBudgetOptions() });

  try {
    const res = await searchconsole.searchanalytics.query({
      siteUrl,
      requestBody: {
        dataState: 'all', // frische Daten bis gestern, nicht nur finale
        startDate,
        endDate,
        dimensions: ['date'],
        rowLimit: 25000,
      },
    });

    const rows = res.data.rows || [];
    rows.sort((a, b) => (a.keys?.[0] || '').localeCompare(b.keys?.[0] || ''));

    const clicksDaily: DailyDataPoint[] = [];
    const impressionsDaily: DailyDataPoint[] = [];
    let totalClicks = 0;
    let totalImpressions = 0;

    for (const row of rows) {
      const dateStr = row.keys?.[0];
      if (!dateStr) continue;

      const dateTs = parseGscDate(dateStr);
      const c = row.clicks || 0;
      const i = row.impressions || 0;

      clicksDaily.push({ date: dateTs, value: c });
      impressionsDaily.push({ date: dateTs, value: i });

      totalClicks += c;
      totalImpressions += i;
    }

    return {
      clicks: { total: totalClicks, daily: clicksDaily },
      impressions: { total: totalImpressions, daily: impressionsDaily },
    };
  } catch (error) {
    console.error('GSC Error:', error);
    throw error;
  }
}

export { GOOGLE_GENAI_DATA_VERSION } from './gsc-genai';

// `scope` gibt es in der API seit 09.12.2026, in den googleapis-Typen (v161) noch nicht.
// Ohne das Feld liefert die API die Gesamtleistung, es muss also mitgeschickt werden.
type GenAiQueryRequest = searchconsole_v1.Schema$SearchAnalyticsQueryRequest & {
  scope?: 'overall' | 'generativeAi';
};

async function queryGenAiRows(
  searchconsole: searchconsole_v1.Searchconsole,
  siteUrl: string,
  startDate: string,
  endDate: string,
  dimension: GenAiDimension,
  rowLimit: number,
): Promise<GenAiApiRow[]> {
  const requestBody: GenAiQueryRequest = {
    dataState: 'all', // frische Daten bis gestern, nicht nur finale
    startDate,
    endDate,
    dimensions: [dimension],
    rowLimit,
    type: 'web',
    scope: GOOGLE_GENAI_SCOPE,
  };
  const res = await searchconsole.searchanalytics.query({ siteUrl, requestBody });
  return res.data.rows || [];
}

/**
 * Leistung in AI Overviews und AI Mode aus der Search Analytics API (`scope: generativeAi`).
 * Google liefert dafür Klicks, Impressionen und CTR, aber keine Position und keine Suchanfragen.
 */
export async function getGoogleGenAiPerformanceData(
  siteUrl: string,
  startDate: string,
  endDate: string
): Promise<GoogleGenAiPerformanceData> {
  const range = clampGenAiDateRange(startDate, endDate);
  if (!range) return genAiNoDataBeforeStart();

  const auth = createAuth();
  const searchconsole = google.searchconsole({ version: 'v1', auth, ...requestBudgetOptions() });

  try {
    const query = (dimension: GenAiDimension, rowLimit: number) =>
      queryGenAiRows(searchconsole, siteUrl, range.startDate, range.endDate, dimension, rowLimit);

    const [dateRows, pageRows, countryRows, deviceRows] = await Promise.all([
      query('date', 25000),
      query('page', 100),
      query('country', 100),
      query('device', 10),
    ]);

    return buildGoogleGenAiPerformance({
      dateRows,
      pageRows,
      countryRows,
      deviceRows,
      availableFrom: range.clamped ? range.startDate : undefined,
    });
  } catch (error: unknown) {
    logger.warn('[Google GenAI] Abfrage mit scope=generativeAi fehlgeschlagen:', errorFields(error).message || error);
    return emptyGoogleGenAiPerformance(
      'api_unsupported',
      'Google hat die Zahlen zu KI-Antworten für diese Website gerade nicht geliefert. Beim nächsten Abgleich versuchen wir es erneut.',
    );
  }
}

export async function getTopQueries(
  siteUrl: string,
  startDate: string,
  endDate: string
): Promise<TopQueryData[]> {
  const auth = createAuth();
  const searchconsole = google.searchconsole({ version: 'v1', auth, ...requestBudgetOptions() });

  try {
    const res = await searchconsole.searchanalytics.query({
      siteUrl,
      requestBody: {
        dataState: 'all', // frische Daten bis gestern, nicht nur finale
        startDate,
        endDate,
        dimensions: ['query', 'page'],
        rowLimit: 1000,
      },
    });

    const rows = res.data.rows || [];

    const queryMap = new Map<
      string,
      {
        clicks: number;
        impressions: number;
        positionSum: number;
        count: number;
        topUrl: string;
        maxClicksForUrl: number;
      }
    >();

    for (const row of rows) {
      const query = row.keys?.[0] || '(not set)';
      const url = row.keys?.[1] || '';
      const clicks = row.clicks || 0;
      const impressions = row.impressions || 0;
      const position = row.position || 0;

      if (!queryMap.has(query)) {
        queryMap.set(query, {
          clicks: 0,
          impressions: 0,
          positionSum: 0,
          count: 0,
          topUrl: url,
          maxClicksForUrl: clicks,
        });
      }

      const entry = queryMap.get(query)!;
      entry.clicks += clicks;
      entry.impressions += impressions;
      entry.positionSum += position * impressions;

      if (clicks > entry.maxClicksForUrl) {
        entry.maxClicksForUrl = clicks;
        entry.topUrl = url;
      }
    }

    const results: TopQueryData[] = [];
    for (const [query, data] of queryMap.entries()) {
      const avgPosition = data.impressions > 0 ? data.positionSum / data.impressions : 0;
      const ctr = data.impressions > 0 ? data.clicks / data.impressions : 0;

      results.push({
        query,
        clicks: data.clicks,
        impressions: data.impressions,
        ctr,
        position: avgPosition,
        url: data.topUrl,
      });
    }

    return results.sort((a, b) => b.clicks - a.clicks).slice(0, 100);
  } catch (error) {
    console.error('Error in getTopQueries:', error);
    return [];
  }
}

export interface GscPageData {
  clicks: number;
  clicks_change: number;
  impressions: number;
  impressions_change: number;
  position: number;
  position_change: number;
}

const GSC_BATCH_SIZE = 20;

async function fetchGscBatch(
  searchconsole: searchconsole_v1.Searchconsole,
  siteUrl: string,
  pageUrls: string[],
  startDate: string,
  endDate: string
): Promise<Map<string, { clicks: number; impressions: number; position: number }>> {
  const dataMap = new Map<string, { clicks: number; impressions: number; position: number }>();

  if (pageUrls.length === 0) return dataMap;

  try {
    const response = await searchconsole.searchanalytics.query({
      siteUrl,
      requestBody: {
        dataState: 'all', // frische Daten bis gestern, nicht nur finale
        startDate,
        endDate,
        dimensions: ['page'],
        dimensionFilterGroups: [
          {
            filters: [
              {
                dimension: 'page',
                operator: 'including_regex',
                expression: pageUrls
                  .map((url) => url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
                  .join('|'),
              },
            ],
          },
        ],
        rowLimit: 25000,
      },
    });

    for (const row of response.data.rows || []) {
      const page = row.keys?.[0];
      if (page) {
        dataMap.set(page, {
          clicks: row.clicks || 0,
          impressions: row.impressions || 0,
          position: row.position || 0,
        });
      }
    }
  } catch (error: unknown) {
    console.error(`[GSC Batch] Fehler für ${pageUrls.length} URLs:`, getErrorMessage(error));
  }

  return dataMap;
}

/**
 * Gesamtzahlen (scope overall, also inklusive KI-Antworten) für genau diese Seiten.
 * Seiten ohne Daten fehlen in der Map.
 */
export async function getGscPageTotals(
  siteUrl: string,
  pageUrls: string[],
  startDate: string,
  endDate: string,
): Promise<Map<string, { clicks: number; impressions: number; position: number }>> {
  const result = new Map<string, { clicks: number; impressions: number; position: number }>();
  if (pageUrls.length === 0) return result;
  const auth = createAuth();
  const searchconsole = google.searchconsole({ version: 'v1', auth, ...requestBudgetOptions() });
  const batches: string[][] = [];
  for (let i = 0; i < pageUrls.length; i += GSC_BATCH_SIZE) {
    batches.push(pageUrls.slice(i, i + GSC_BATCH_SIZE));
  }
  const maps = await Promise.all(
    batches.map((batch) => fetchGscBatch(searchconsole, siteUrl, batch, startDate, endDate)),
  );
  const wanted = new Set(pageUrls);
  for (const map of maps) {
    for (const [page, value] of map.entries()) {
      // Der Regex-Filter trifft auch Unterseiten; nur die angefragten URLs behalten.
      if (wanted.has(page)) result.set(page, value);
    }
  }
  return result;
}

export async function getGscDataForPagesWithComparison(
  siteUrl: string,
  pageUrls: string[],
  currentRange: { startDate: string; endDate: string },
  previousRange: { startDate: string; endDate: string }
): Promise<Map<string, GscPageData>> {
  const auth = createAuth();
  const searchconsole = google.searchconsole({ version: 'v1', auth, ...requestBudgetOptions() });
  const resultMap = new Map<string, GscPageData>();

  const batches: string[][] = [];
  for (let i = 0; i < pageUrls.length; i += GSC_BATCH_SIZE) {
    batches.push(pageUrls.slice(i, i + GSC_BATCH_SIZE));
  }

  logger.debug(`[GSC] Verarbeite ${pageUrls.length} URLs in ${batches.length} Batches...`);

  try {
    const currentDataMaps = await Promise.all(
      batches.map((batch) =>
        fetchGscBatch(searchconsole, siteUrl, batch, currentRange.startDate, currentRange.endDate)
      )
    );

    const previousDataMaps = await Promise.all(
      batches.map((batch) =>
        fetchGscBatch(
          searchconsole,
          siteUrl,
          batch,
          previousRange.startDate,
          previousRange.endDate
        )
      )
    );

    const currentData = new Map<
      string,
      { clicks: number; impressions: number; position: number }
    >();
    const previousData = new Map<
      string,
      { clicks: number; impressions: number; position: number }
    >();

    for (const map of currentDataMaps) {
      for (const [key, value] of map.entries()) {
        currentData.set(key, value);
      }
    }

    for (const map of previousDataMaps) {
      for (const [key, value] of map.entries()) {
        previousData.set(key, value);
      }
    }

    for (const url of pageUrls) {
      const current = currentData.get(url);
      const previous = previousData.get(url);

      if (current) {
        const clicksChange = previous
          ? previous.clicks > 0
            ? ((current.clicks - previous.clicks) / previous.clicks) * 100
            : 100
          : current.clicks > 0
          ? 100
          : 0;

        const impressionsChange = previous
          ? previous.impressions > 0
            ? ((current.impressions - previous.impressions) / previous.impressions) * 100
            : 100
          : current.impressions > 0
          ? 100
          : 0;

        const positionChange = previous ? current.position - previous.position : 0;

        resultMap.set(url, {
          clicks: current.clicks,
          clicks_change: clicksChange,
          impressions: current.impressions,
          impressions_change: impressionsChange,
          position: current.position,
          position_change: positionChange,
        });
      }
    }

    logger.debug(`[GSC] ✅ ${resultMap.size} von ${pageUrls.length} URLs erfolgreich abgerufen.`);
    return resultMap;
  } catch (error) {
    console.error('Error in getGscDataForPagesWithComparison:', error);
    throw error;
  }
}

export async function getGscPageCtr(
  siteUrl: string,
  startDate: string,
  endDate: string
): Promise<Map<string, number>> {
  const result = new Map<string, number>();

  try {
    const auth = createAuth();
    const searchconsole = google.searchconsole({ version: 'v1', auth, ...requestBudgetOptions() });

    const response = await searchconsole.searchanalytics.query({
      siteUrl,
      requestBody: {
        dataState: 'all', // frische Daten bis gestern, nicht nur finale
        startDate,
        endDate,
        dimensions: ['page'],
        rowLimit: 500,
      },
    });

    response.data.rows?.forEach((row) => {
      const pageUrl = row.keys?.[0];
      const ctr = row.ctr;

      if (pageUrl && ctr !== undefined && ctr !== null) {
        try {
          const url = new URL(pageUrl);
          result.set(url.pathname, ctr * 100);
        } catch {
          const path = pageUrl.replace(/^https?:\/\/[^\/]+/, '') || '/';
          result.set(path, ctr * 100);
        }
      }
    });

    logger.debug(`[GSC] ${result.size} Seiten mit CTR-Daten geladen`);
  } catch (err) {
    console.warn('[GSC] CTR-Daten konnten nicht geladen werden:', err);
  }

  return result;
}

export type { PromptTrackingResult, PromptQueryData };
