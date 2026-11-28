// src/lib/google-data-helpers.ts
// Hilfsfunktionen des Google-Datenladers: Kennzahlen, leere Google-Ads-Daten, Landingpage-Conversions, lokale Sichtbarkeit, Brand-Keywords (aus google-data-loader.ts ausgelagert).
import { sql } from '@vercel/postgres';
import { type User } from '@/lib/schemas';
import { type GoogleAdsData } from '@/lib/google-api';
import { detectBrandKeywords } from '@/lib/prompt-tracking/brand-detector';
import { ChartEntry, ConvertingPageData, LocalSeoData, LocalSeoLocationConfig } from '@/lib/dashboard-shared';
import type { TopQueryData } from '@/types/dashboard';
import { GOOGLE_ADS_SHEET_DATA_VERSION } from '@/lib/google-ads-sheet';
import { logger } from '@/lib/logger';

export const toPercent = (rate: number) => parseFloat((rate * 100).toFixed(2));

export function calculateChange(current: number, previous: number): number {
  if (!previous || previous === 0) return current > 0 ? 100 : 0;
  return ((current - previous) / previous) * 100;
}

export function createEmptyGoogleAdsSheetData(
  sheetId: string,
  startDate?: string,
  endDate?: string,
): GoogleAdsData {
  return {
    rows: [],
    landingPageRows: [],
    totals: {
      cost: 0,
      clicks: 0,
      avgCpc: 0,
      roas: 0,
      conversions: 0,
      sessions: 0,
      engagedSessions: 0,
      impressions: 0,
      interactionRate: 0,
    },
    campaignRows: [],
    adGroupRows: [],
    adRows: [],
    searchQueryRows: [],
    source: 'sheet',
    configuredSheetId: sheetId,
    sheetDataVersion: GOOGLE_ADS_SHEET_DATA_VERSION,
    reportStartDate: startDate,
    reportEndDate: endDate,
  };
}

export function normalizeForMatch(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss');
}

export function normalizePath(value: string) {
  if (!value) return '';
  try {
    const parsed = value.startsWith('http') ? new URL(value).pathname : value;
    return parsed.endsWith('/') && parsed.length > 1 ? parsed.slice(0, -1) : parsed;
  } catch {
    return value.endsWith('/') && value.length > 1 ? value.slice(0, -1) : value;
  }
}

export function normalizeLandingPageKey(value: string) {
  if (!value) return '';
  try {
    const path = value.startsWith('http')
      ? new URL(value).pathname
      : value.split(/[?#]/, 1)[0];
    const withSlash = path.startsWith('/') ? path : `/${path}`;
    return withSlash.endsWith('/') && withSlash.length > 1
      ? withSlash.slice(0, -1)
      : withSlash;
  } catch {
    return '';
  }
}

export function addLandingPageConversions(
  queries: TopQueryData[],
  pages: ConvertingPageData[]
): TopQueryData[] {
  const conversionsByPath = new Map<string, number>();

  for (const page of pages) {
    const path = normalizeLandingPageKey(page.path);
    if (!path) continue;
    conversionsByPath.set(
      path,
      (conversionsByPath.get(path) ?? 0) + Number(page.conversions || 0)
    );
  }

  return queries.map((query) => {
    const path = normalizeLandingPageKey(query.url || '');
    if (!path || !conversionsByPath.has(path)) return query;
    return {
      ...query,
      landingPageConversions: conversionsByPath.get(path),
    };
  });
}

export function getCityNeedles(value: string) {
  const normalized = normalizeForMatch(value || '');
  const aliases = new Set([normalized]);
  if (normalized === 'wien') aliases.add('vienna');
  if (normalized === 'vienna') aliases.add('wien');
  return aliases;
}

export function buildLocalSeoData(
  locations: LocalSeoLocationConfig[] | null | undefined,
  topQueries: TopQueryData[],
  topConvertingPages: ConvertingPageData[],
  cityData: ChartEntry[]
): LocalSeoData | undefined {
  const activeLocations = Array.isArray(locations)
    ? locations.filter((location) => location?.name?.trim())
    : [];
  if (activeLocations.length === 0) return undefined;

  const dataLocations = activeLocations.map((location, index) => {
    const terms = [
      location.name,
      location.postalCode,
      location.city,
      ...(location.keywords || []),
    ]
      .map((term) => normalizeForMatch(String(term || '').trim()))
      .filter(Boolean);
    const landingPaths = (location.landingPages || []).map(normalizePath).filter(Boolean);

    const matchedQueries = topQueries.filter((query) => {
      const queryText = normalizeForMatch(query.query || '');
      const queryPath = normalizePath(query.url || '');
      return terms.some((term) => queryText.includes(term)) ||
        landingPaths.some((path) => queryPath === path || queryPath.includes(path));
    });

    const matchedPages = topConvertingPages.filter((page) => {
      const pagePath = normalizePath(page.path || '');
      return landingPaths.some((path) => pagePath === path || pagePath.includes(path));
    });

    const cityNeedles = getCityNeedles(location.city || location.name || '');
    const cityEntry = cityData.find((entry) => cityNeedles.has(normalizeForMatch(entry.name || '')));

    const clicks = matchedQueries.reduce((sum, query) => sum + (query.clicks || 0), 0);
    const impressions = matchedQueries.reduce((sum, query) => sum + (query.impressions || 0), 0);
    const weightedPositionSum = matchedQueries.reduce(
      (sum, query) => sum + ((query.position || 0) * (query.impressions || 0)),
      0
    );
    const ctr = impressions > 0 ? (clicks / impressions) * 100 : 0;
    const position = impressions > 0 ? weightedPositionSum / impressions : null;
    const hasLandingPageConfig = landingPaths.length > 0;
    const pageSessions = matchedPages.reduce((sum, page) => sum + (page.sessions || 0), 0);
    const pageNewUsers = matchedPages.reduce((sum, page) => sum + (page.newUsers || 0), 0);
    const pageConversions = matchedPages.reduce((sum, page) => sum + (page.conversions || 0), 0);
    const sessions = hasLandingPageConfig ? pageSessions : (cityEntry?.value || 0);
    const newUsers = hasLandingPageConfig ? pageNewUsers : (cityEntry?.newUsers || 0);
    const conversions = hasLandingPageConfig ? pageConversions : (cityEntry?.subValue2 || 0);
    const score = Math.max(0, Math.min(100, Math.round(
      (ctr * 8) +
      (position ? Math.max(0, 35 - position * 2) : 0) +
      Math.min(25, impressions / 120) +
      Math.min(20, conversions * 3)
    )));

    return {
      ...location,
      id: location.id || `location-${index + 1}`,
      score,
      clicks,
      impressions,
      ctr,
      position,
      sessions,
      newUsers,
      conversions,
      topQueries: matchedQueries
        .sort((a, b) => b.impressions - a.impressions)
        .slice(0, 5),
      topLandingPages: matchedPages
        .sort((a, b) => (b.conversions || 0) - (a.conversions || 0))
        .slice(0, 5),
    };
  });

  return {
    calculationVersion: 2,
    locations: dataLocations,
    totals: {
      clicks: dataLocations.reduce((sum, location) => sum + location.clicks, 0),
      impressions: dataLocations.reduce((sum, location) => sum + location.impressions, 0),
      sessions: dataLocations.reduce((sum, location) => sum + location.sessions, 0),
      newUsers: dataLocations.reduce((sum, location) => sum + location.newUsers, 0),
      conversions: dataLocations.reduce((sum, location) => sum + location.conversions, 0),
    },
  };
}

// ════════════════════════════════════════════════════════════════════
// Brand-Keywords ermitteln (mit Auto-Detection wenn nötig)
// ════════════════════════════════════════════════════════════════════
export async function getBrandKeywordsForUser(
  user: User,
  _startDate: string,
  _endDate: string
): Promise<{ keywords: string[] | null; autoDetected: boolean }> {
  const existing = user.brand_keywords;
  if (existing && Array.isArray(existing) && existing.length > 0) {
    return { keywords: existing, autoDetected: false };
  }

  logger.debug(`[Brand Auto-Detect] Starte für ${user.id}...`);
  try {
    const result = await detectBrandKeywords({ domain: user.domain });

    logger.debug(
      `[Brand Auto-Detect] ✅ ${result.keywords.length} Keywords erkannt für ${user.email}: ` +
      `[${result.keywords.slice(0, 5).join(', ')}${result.keywords.length > 5 ? ', ...' : ''}]`
    );

    if (result.keywords.length > 0 && user.id) {
      try {
        await sql`
          UPDATE users
          SET brand_keywords = ${result.keywords as any}
          WHERE id = ${user.id}::uuid
        `;
      } catch (dbErr) {
        console.warn('[Brand Auto-Detect] Speichern fehlgeschlagen (ignoriert):', dbErr);
      }
    }

    return { keywords: result.keywords.length > 0 ? result.keywords : null, autoDetected: true };
  } catch (e) {
    console.warn('[Brand Auto-Detect] Fehler (Fallback auf Heuristik):', e);
    return { keywords: null, autoDetected: false };
  }
}
