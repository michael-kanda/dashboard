// src/lib/google/gsc-prompt-queries.ts
// Fragen-Radar: lange, fragenartige Suchanfragen aus der Search Console (aus gsc.ts ausgelagert).
import { createAuth } from './client';
import { parseGscDate } from './dates';
import { google } from 'googleapis';
import { requestBudgetOptions } from '../sync/request-budget';
import type { PromptTrackingResult, PromptQueryData, PromptWordCountBucket, QuestionTypeDistribution } from '@/lib/dashboard-shared';
import { isBrandedQuery, hasGeoReference, detectQuestionType, type QuestionType } from '@/lib/prompt-tracking/query-classifier';

export const DEFAULT_PROMPT_TRACKING_MIN_WORDS = 6;

export function countWords(s: string): number {
  return s.trim().split(/\s+/).filter(Boolean).length;
}

export function buildWordCountDistribution(queries: PromptQueryData[]): PromptWordCountBucket[] {
  const ranges = [
    { range: '6–7',   minWords: 6, max: 7 },
    { range: '8–9',   minWords: 8, max: 9 },
    { range: '10–14', minWords: 10, max: 14 },
    { range: '15+',   minWords: 15, max: Infinity },
  ];
  return ranges.map(({ range, minWords, max }) => {
    const matching = queries.filter(q => q.wordCount >= minWords && q.wordCount <= max);
    return {
      range,
      minWords,
      count: matching.length,
      impressions: matching.reduce((sum, q) => sum + q.impressions, 0),
    };
  });
}

export function buildQuestionTypeDistribution(queries: PromptQueryData[]): QuestionTypeDistribution {
  const dist: QuestionTypeDistribution = {
    what: 0, how: 0, why: 0, who: 0, where: 0, when: 0,
    compare: 0, price: 0, recommendation: 0, other: 0,
  };
  for (const q of queries) dist[q.questionType]++;
  return dist;
}

export function dominantQuestionType(dist: QuestionTypeDistribution): QuestionType {
  let max: QuestionType = 'other';
  let maxCount = 0;
  for (const [k, c] of Object.entries(dist)) {
    if (c > maxCount) { max = k as QuestionType; maxCount = c; }
  }
  return max;
}

export async function getPromptLikeQueries(
  siteUrl: string,
  startDate: string,
  endDate: string,
  domain?: string,
  brandKeywords?: string[] | null,
  totalImpressionsAll: number = 0,
  minWords: number = DEFAULT_PROMPT_TRACKING_MIN_WORDS
): Promise<PromptTrackingResult> {
  const auth = createAuth();
  const searchconsole = google.searchconsole({ version: 'v1', auth, ...requestBudgetOptions() });

  const regex = `^(?:\\S+\\s+){${minWords - 1},}\\S+$`;

  try {
    // 1. Hauptabfrage
    const res = await searchconsole.searchanalytics.query({
      siteUrl,
      requestBody: {
        dataState: 'all', // frische Daten bis gestern, nicht nur finale
        startDate,
        endDate,
        dimensions: ['query', 'page'],
        rowLimit: 5000,
        dimensionFilterGroups: [{
          filters: [{
            dimension: 'query',
            operator: 'includingRegex',
            expression: regex,
          }],
        }],
      },
    });

    const rows = res.data.rows || [];

    // 2. Aggregation pro Query
    const queryMap = new Map<string, {
      clicks: number; impressions: number; positionSum: number;
      topUrl: string; maxClicksForUrl: number;
    }>();

    for (const row of rows) {
      const query = row.keys?.[0] || '(not set)';
      const url = row.keys?.[1] || '';
      const clicks = row.clicks || 0;
      const impressions = row.impressions || 0;
      const position = row.position || 0;

      if (!queryMap.has(query)) {
        queryMap.set(query, {
          clicks: 0, impressions: 0, positionSum: 0,
          topUrl: url, maxClicksForUrl: clicks,
        });
      }
      const e = queryMap.get(query)!;
      e.clicks += clicks;
      e.impressions += impressions;
      e.positionSum += position * impressions;
      if (clicks > e.maxClicksForUrl) {
        e.maxClicksForUrl = clicks;
        e.topUrl = url;
      }
    }

    // 3. In Output-Format + Klassifikation
    const keywordsForBrand = brandKeywords && brandKeywords.length > 0 ? brandKeywords : undefined;

    const queries: PromptQueryData[] = [];
    let brandedCount = 0;
    let geoCount = 0;
    let brandedImpressions = 0;
    let geoImpressions = 0;

    for (const [query, data] of queryMap.entries()) {
      const ctr = data.impressions > 0 ? data.clicks / data.impressions : 0;
      const position = data.impressions > 0 ? data.positionSum / data.impressions : 0;
      const branded = isBrandedQuery(query, domain, keywordsForBrand);
      const hasGeo = hasGeoReference(query);
      const qType = detectQuestionType(query);

      if (branded) brandedCount++;
      if (hasGeo) geoCount++;
      if (branded) brandedImpressions += data.impressions;
      if (hasGeo) geoImpressions += data.impressions;

      queries.push({
        query,
        clicks: data.clicks,
        impressions: data.impressions,
        ctr,
        position,
        url: data.topUrl,
        wordCount: countWords(query),
        isBranded: branded,
        hasGeoReference: hasGeo,
        questionType: qType,
      });
    }

    queries.sort((a, b) => b.impressions - a.impressions);

    // 4. Totals
    const totalClicks = queries.reduce((s, q) => s + q.clicks, 0);
    const totalImpressions = queries.reduce((s, q) => s + q.impressions, 0);
    const avgCtr = totalImpressions > 0 ? totalClicks / totalImpressions : 0;
    const positionSum = queries.reduce((s, q) => s + q.position * q.impressions, 0);
    const avgPosition = totalImpressions > 0 ? positionSum / totalImpressions : 0;
    const totalQueries = queries.length;
    const brandedShare = totalQueries > 0 ? (brandedCount / totalQueries) * 100 : 0;
    const geoShare = totalQueries > 0 ? (geoCount / totalQueries) * 100 : 0;
    const brandedImpressionShare = totalImpressions > 0 ? (brandedImpressions / totalImpressions) * 100 : 0;
    const geoImpressionShare = totalImpressions > 0 ? (geoImpressions / totalImpressions) * 100 : 0;
    const sharePercent = totalImpressionsAll > 0
      ? (totalImpressions / totalImpressionsAll) * 100 : 0;

    const wordCountDistribution = buildWordCountDistribution(queries);
    const questionTypeDistribution = buildQuestionTypeDistribution(queries);
    const domQType = dominantQuestionType(questionTypeDistribution);

    let brandKeywordsSource: 'configured' | 'auto-detected' | 'domain-heuristic' | 'none' = 'none';
    if (keywordsForBrand && keywordsForBrand.length > 0) brandKeywordsSource = 'configured';
    else if (domain) brandKeywordsSource = 'domain-heuristic';

    // 5. Tagestrend (best effort)
    let trend: { date: number; clicks: number; impressions: number }[] = [];
    try {
      const trendRes = await searchconsole.searchanalytics.query({
        siteUrl,
        requestBody: {
          dataState: 'all', // frische Daten bis gestern, nicht nur finale
          startDate, endDate,
          dimensions: ['date'],
          rowLimit: 25000,
          dimensionFilterGroups: [{
            filters: [{ dimension: 'query', operator: 'includingRegex', expression: regex }],
          }],
        },
      });
      const trendRows = trendRes.data.rows || [];
      trendRows.sort((a, b) => (a.keys?.[0] || '').localeCompare(b.keys?.[0] || ''));
      trend = trendRows.map(row => ({
        date: parseGscDate(row.keys?.[0] || ''),
        clicks: row.clicks || 0,
        impressions: row.impressions || 0,
      }));
    } catch (e) {
      console.warn('[Prompt Tracking] Trend-Abfrage fehlgeschlagen (ignoriert):', e);
    }

    return {
      queries: queries.slice(0, 500),
      totals: {
        totalQueries,
        totalClicks,
        totalImpressions,
        avgCtr,
        avgPosition,
        brandedShare,
        nonBrandedShare: 100 - brandedShare,
        brandedImpressionShare,
        nonBrandedImpressionShare: 100 - brandedImpressionShare,
        sharePercent,
        totalImpressionsAll,
        geoShare,
        geoImpressionShare,
        questionTypeDistribution,
        dominantQuestionType: domQType,
      },
      trend,
      shareTrend: [],   // wird im Loader befüllt
      wordCountDistribution,
      minWords,
      brandKeywordsUsed: keywordsForBrand,
      brandKeywordsSource,
    };
  } catch (error) {
    console.error('[Prompt Tracking] Error:', error);
    throw error;
  }
}
