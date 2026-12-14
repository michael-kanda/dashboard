
import { withGa4ResultCache, ga4RunReport } from './ga4-runtime';
import { createAuth } from './client';
import { google } from 'googleapis';
import { requestBudgetOptions } from '../sync/request-budget';
import { GA4_KEY_EVENTS_METRIC } from '@/lib/ga4-metrics';
import type { GoogleAdsGa4Supplement, GoogleAdsMetricLookup } from '@/lib/dashboard-shared';
import { logger } from '@/lib/logger';
import type { GoogleAdsDailyConversions } from '@/lib/google-ads-sheet';

// Verschoben nach ads-sheet.ts; Re-Export, damit bestehende Importe weiter funktionieren
export { getGoogleAdsFromSheet } from './ads-sheet';

export interface GoogleAdsRow {
  campaign: string;
  adGroup: string;
  adName: string;
  keyword: string;
  searchQuery: string;
  landingPage: string;
  cost: number;
  clicks: number;
  impressions: number;
  cpc: number;
  roas: number;
  conversions: number;
  sessions: number;
  engagedSessions: number;
}

export interface GoogleAdsData {
  rows: GoogleAdsRow[];
  landingPageRows: GoogleAdsRow[];
  totals: {
    cost: number;
    clicks: number;
    avgCpc: number;
    roas: number;
    conversions: number;
    /** Umsatz laut Google Ads (Conversion-Wert); nur, wenn das Sheet die Spalte hat */
    conversionValue?: number;
    sessions: number;
    engagedSessions: number;
    impressions?: number;
    interactionRate?: number;
  };
  /** Echte Conversions pro Kampagne (1-Dimension-Call, kein Thresholding) */
  conversionsByCampaign?: Record<string, number>;
  /** Echte Conversions pro Anzeigengruppe (1-Dimension-Call, kein Thresholding) */
  conversionsByAdGroup?: Record<string, number>;
  /** Echte Conversions pro Suchanfrage (1-Dimension-Call, kein Thresholding) */
  conversionsByQuery?: Record<string, number>;
  /** Alle Metriken pro Kampagne (1-Dimension-Call, kein Thresholding) */
  metricsByCampaign?: Record<string, { cost: number; clicks: number; sessions: number; engagedSessions: number }>;
  /** Alle Metriken pro Anzeigengruppe (1-Dimension-Call, kein Thresholding) */
  metricsByAdGroup?: Record<string, { cost: number; clicks: number; sessions: number; engagedSessions: number }>;
  /** Sheet-basierte Daten (pro Ebene separat, keine Thresholding-Probleme) */
  campaignRows?: GoogleAdsRow[];
  adGroupRows?: GoogleAdsRow[];
  adRows?: GoogleAdsRow[];
  searchQueryRows?: GoogleAdsRow[];
  /** Datenquelle: 'ga4' (Standard, via GA4 Data API) oder 'sheet' (via Google Ads Script Export) */
  source?: 'ga4' | 'sheet';
  /** Konfigurierte Sheet-ID, damit Dashboard-Caches bei ID-Wechsel sauber invalidieren. */
  configuredSheetId?: string;
  /** Parser-Version, damit alte Sheet-Snapshots einmalig erneuert werden können. */
  sheetDataVersion?: number;
  reportStartDate?: string;
  reportEndDate?: string;
  latestDataDate?: string;
  fetchedAt?: string;
  conversionFallbackUsed?: boolean;
  /** Nur aus dem Sheet: Conversions pro Tag für den Kalender */
  dailyConversions?: GoogleAdsDailyConversions;
  /** GA4-Ergänzung bei Sheet-Quelle: Sitzungen pro Kampagne/Anzeigengruppe und Abgleich. */
  ga4Supplement?: GoogleAdsGa4Supplement;
}

export interface GoogleAdsReportOptions {
  /**
   * Abschluss-Ereignisse aus „Abschlüsse & Anfragen“. Sind welche angegeben, zählen als
   * Conversions nur diese Ereignisse, sonst alle Schlüsselereignisse in GA4.
   */
  goalEvents?: string[];
}

export async function getGoogleAdsReport(
  propertyId: string,
  startDate: string,
  endDate: string,
  options: GoogleAdsReportOptions = {},
): Promise<GoogleAdsData> {
  const goalEvents = [...new Set(options.goalEvents ?? [])].filter(Boolean).sort();
  const goalKey = goalEvents.length > 0 ? `:goals=${goalEvents.join(',')}` : '';
  return withGa4ResultCache(
    `adsv2:${propertyId}:${startDate}:${endDate}${goalKey}`,
    () => getGoogleAdsReportUncached(propertyId, startDate, endDate, goalEvents)
  );
}

async function getGoogleAdsReportUncached(
  propertyId: string,
  startDate: string,
  endDate: string,
  goalEvents: string[],
): Promise<GoogleAdsData> {
  const formattedPropertyId = propertyId.startsWith('properties/')
    ? propertyId
    : `properties/${propertyId}`;

  const auth = createAuth();
  const analytics = google.analyticsdata({ version: 'v1beta', auth, ...requestBudgetOptions() });

  // Gemeinsamer Filter: nur Google Ads Traffic
  const adsFilter = {
    notExpression: {
      filter: {
        fieldName: 'sessionGoogleAdsCampaignName',
        stringFilter: { matchType: 'EXACT' as const, value: '(not set)' },
      },
    },
  };

  // Conversions: mit festgelegten Abschlüssen nur diese Ereignisse (wie in „Abschlüsse & Anfragen“),
  // sonst alle Schlüsselereignisse. Kosten, Klicks und Sitzungen bleiben ungefiltert.
  const goalFilter = goalEvents.length > 0
    ? { filter: { fieldName: 'eventName', inListFilter: { values: goalEvents } } }
    : null;
  const conversionMetric = goalFilter ? 'eventCount' : GA4_KEY_EVENTS_METRIC;
  const withGoals = (base: object) => (goalFilter ? { andGroup: { expressions: [base, goalFilter] } } : base);
  const conversionFilter = withGoals(adsFilter);
  const paidSearchFilter = {
    filter: {
      fieldName: 'sessionDefaultChannelGroup',
      stringFilter: { matchType: 'EXACT' as const, value: 'Paid Search' },
    },
  };

  // ═════════════════════════════════════════
  // CALL 0: Totals OHNE Dimensionen
  //
  // GA4 unterdrückt Conversions bei Multi-Dimension-Queries
  // (Data Thresholding). Ohne Dimensionen liefert die API
  // die echten, ungekürzten Totals.
  // ═════════════════════════════════════════
  const totalsResponse = await ga4RunReport(analytics, {
    property: formattedPropertyId,
    requestBody: {
      dateRanges: [{ startDate, endDate }],
      dimensions: [],
      metrics: [
        { name: 'advertiserAdCost' },
        { name: 'advertiserAdClicks' },
        { name: 'advertiserAdCostPerClick' },
        { name: 'returnOnAdSpend' },
        { name: GA4_KEY_EVENTS_METRIC },
        { name: 'sessions' },
        { name: 'engagedSessions' },
      ],
      dimensionFilter: adsFilter,
    },
  });

  const totalsRow = totalsResponse.data.rows?.[0]?.metricValues || [];
  const totalCost = parseFloat(totalsRow[0]?.value || '0');
  const totalClicks = parseInt(totalsRow[1]?.value || '0', 10);
  const totalAvgCpc = parseFloat(totalsRow[2]?.value || '0');
  const totalRoas = parseFloat(totalsRow[3]?.value || '0');
  let totalConversions = parseFloat(totalsRow[4]?.value || '0');
  if (goalFilter) {
    const goalTotals = await ga4RunReport(analytics, {
      property: formattedPropertyId,
      requestBody: {
        dateRanges: [{ startDate, endDate }],
        dimensions: [],
        metrics: [{ name: conversionMetric }],
        dimensionFilter: conversionFilter,
      },
    });
    totalConversions = parseFloat(goalTotals.data.rows?.[0]?.metricValues?.[0]?.value || '0');
  }
  const totalSessions = parseInt(totalsRow[5]?.value || '0', 10);
  const totalEngagedSessions = parseInt(totalsRow[6]?.value || '0', 10);

  logger.debug(
    `[Google Ads] Call 0 Totals → Spend: €${totalCost.toFixed(2)} | Klicks: ${totalClicks} | Conv.: ${totalConversions} | Sessions: ${totalSessions} | Engaged: ${totalEngagedSessions}`
  );

  // ═════════════════════════════════════════
  // CALL 1: Ads-Performance nach Kampagne / AdGroup / Query
  // ═════════════════════════════════════════
  const adsResponse = await ga4RunReport(analytics, {
    property: formattedPropertyId,
    requestBody: {
      dateRanges: [{ startDate, endDate }],
      dimensions: [
        { name: 'sessionGoogleAdsCampaignName' },
        { name: 'sessionGoogleAdsAdGroupName' },
        { name: 'sessionGoogleAdsQuery' },
      ],
      metrics: [
        { name: 'advertiserAdCost' },
        { name: 'advertiserAdClicks' },
        { name: 'advertiserAdCostPerClick' },
        { name: 'returnOnAdSpend' },
        { name: GA4_KEY_EVENTS_METRIC },
        { name: 'sessions' },
        { name: 'engagedSessions' },
      ],
      orderBys: [{ metric: { metricName: 'advertiserAdCost' }, desc: true }],
      limit: '500',
      dimensionFilter: adsFilter,
    },
  });

  const rows: GoogleAdsRow[] = (adsResponse.data.rows || []).map((row) => {
    const dims = row.dimensionValues || [];
    const mets = row.metricValues || [];
    return {
      campaign: dims[0]?.value || '(not set)',
      adGroup: dims[1]?.value || '(not set)',
      adName: '–',
      keyword: '–',
      searchQuery: dims[2]?.value || '(not set)',
      landingPage: '–',
      cost: parseFloat(mets[0]?.value || '0'),
      clicks: parseInt(mets[1]?.value || '0', 10),
      impressions: 0,
      cpc: parseFloat(mets[2]?.value || '0'),
      roas: parseFloat(mets[3]?.value || '0'),
      conversions: parseFloat(mets[4]?.value || '0'),
      sessions: parseInt(mets[5]?.value || '0', 10),
      engagedSessions: parseInt(mets[6]?.value || '0', 10),
    };
  });

  // ═════════════════════════════════════════
  // CALL 1b/1c/1d: Echte Conversions pro Dimension (je 1 Dimension)
  //
  // Call 1 (3 Dimensionen) liefert wegen GA4 Thresholding 0 Conversions.
  // Separate 1-Dimension-Calls liefern die echten, unverfälschten Werte.
  // ═════════════════════════════════════════
  // CALL 1e/1f: Alle Metriken pro Kampagne / Anzeigengruppe (je 1 Dimension)
  //
  // Call 1 (3 Dimensionen) verliert durch Thresholding auch Zeilen
  // bei Kosten, Klicks, Sessions etc. 1-Dimension-Calls liefern
  // die echten Werte für die Hauptzeilen der Tabelle.
  // ═════════════════════════════════════════
  const conversionsByCampaign: Record<string, number> = {};
  const conversionsByAdGroup: Record<string, number> = {};
  const conversionsByQuery: Record<string, number> = {};
  const metricsByCampaign: Record<string, { cost: number; clicks: number; sessions: number; engagedSessions: number }> = {};
  const metricsByAdGroup: Record<string, { cost: number; clicks: number; sessions: number; engagedSessions: number }> = {};

  try {
    const [convByCamp, convByAg, convByQuery, metsByCamp, metsByAg] = await Promise.all([
      ga4RunReport(analytics, {
        property: formattedPropertyId,
        requestBody: {
          dateRanges: [{ startDate, endDate }],
          dimensions: [{ name: 'sessionGoogleAdsCampaignName' }],
          metrics: [{ name: conversionMetric }],
          dimensionFilter: conversionFilter,
        },
      }),
      ga4RunReport(analytics, {
        property: formattedPropertyId,
        requestBody: {
          dateRanges: [{ startDate, endDate }],
          dimensions: [{ name: 'sessionGoogleAdsAdGroupName' }],
          metrics: [{ name: conversionMetric }],
          dimensionFilter: conversionFilter,
        },
      }),
      ga4RunReport(analytics, {
        property: formattedPropertyId,
        requestBody: {
          dateRanges: [{ startDate, endDate }],
          dimensions: [{ name: 'sessionGoogleAdsQuery' }],
          metrics: [{ name: conversionMetric }],
          dimensionFilter: conversionFilter,
        },
      }),
      // CALL 1e: Alle Metriken pro Kampagne (1 Dimension)
      ga4RunReport(analytics, {
        property: formattedPropertyId,
        requestBody: {
          dateRanges: [{ startDate, endDate }],
          dimensions: [{ name: 'sessionGoogleAdsCampaignName' }],
          metrics: [
            { name: 'advertiserAdCost' },
            { name: 'advertiserAdClicks' },
            { name: 'sessions' },
            { name: 'engagedSessions' },
          ],
          dimensionFilter: adsFilter,
        },
      }),
      // CALL 1f: Alle Metriken pro Anzeigengruppe (1 Dimension)
      ga4RunReport(analytics, {
        property: formattedPropertyId,
        requestBody: {
          dateRanges: [{ startDate, endDate }],
          dimensions: [{ name: 'sessionGoogleAdsAdGroupName' }],
          metrics: [
            { name: 'advertiserAdCost' },
            { name: 'advertiserAdClicks' },
            { name: 'sessions' },
            { name: 'engagedSessions' },
          ],
          dimensionFilter: adsFilter,
        },
      }),
    ]);

    for (const row of convByCamp.data.rows || []) {
      const name = row.dimensionValues?.[0]?.value || '(not set)';
      conversionsByCampaign[name] = parseFloat(row.metricValues?.[0]?.value || '0');
    }
    for (const row of convByAg.data.rows || []) {
      const name = row.dimensionValues?.[0]?.value || '(not set)';
      conversionsByAdGroup[name] = parseFloat(row.metricValues?.[0]?.value || '0');
    }
    for (const row of convByQuery.data.rows || []) {
      const name = row.dimensionValues?.[0]?.value || '(not set)';
      conversionsByQuery[name] = parseFloat(row.metricValues?.[0]?.value || '0');
    }

    // Metriken-Lookups für Kampagnen
    for (const row of metsByCamp.data.rows || []) {
      const name = row.dimensionValues?.[0]?.value || '(not set)';
      const mets = row.metricValues || [];
      metricsByCampaign[name] = {
        cost: parseFloat(mets[0]?.value || '0'),
        clicks: parseInt(mets[1]?.value || '0', 10),
        sessions: parseInt(mets[2]?.value || '0', 10),
        engagedSessions: parseInt(mets[3]?.value || '0', 10),
      };
    }

    // Metriken-Lookups für Anzeigengruppen
    for (const row of metsByAg.data.rows || []) {
      const name = row.dimensionValues?.[0]?.value || '(not set)';
      const mets = row.metricValues || [];
      metricsByAdGroup[name] = {
        cost: parseFloat(mets[0]?.value || '0'),
        clicks: parseInt(mets[1]?.value || '0', 10),
        sessions: parseInt(mets[2]?.value || '0', 10),
        engagedSessions: parseInt(mets[3]?.value || '0', 10),
      };
    }

    logger.debug(`[Google Ads] Conv-Lookups → Campaigns: ${Object.keys(conversionsByCampaign).length} | AdGroups: ${Object.keys(conversionsByAdGroup).length} | Queries: ${Object.keys(conversionsByQuery).length}`);
    logger.debug(`[Google Ads] Metrics-Lookups → Campaigns: ${Object.keys(metricsByCampaign).length} | AdGroups: ${Object.keys(metricsByAdGroup).length}`);
  } catch (e) {
    console.warn('[Google Ads] Conv/Metrics-Lookup fehlgeschlagen (ignoriert):', e);
  }

  // Mit festgelegten Abschlüssen: Die Zeilen aus Call 1 enthalten alle Schlüsselereignisse.
  // Pro Suchbegriff gilt stattdessen der gefilterte Wert, einmal an der Zeile mit den höchsten Kosten.
  if (goalFilter) {
    const assigned = new Set<string>();
    for (const row of rows) {
      const goals = conversionsByQuery[row.searchQuery];
      if (goals !== undefined && !assigned.has(row.searchQuery)) {
        row.conversions = goals;
        assigned.add(row.searchQuery);
      } else {
        row.conversions = 0;
      }
    }
  }

  // ═════════════════════════════════════════
  // CALL 2: Landingpages
  //
  // Versuch A: Mit Ad-Metriken (Kosten/Klicks) — benötigt Google-Ads-Dimension.
  //            Kann wegen Thresholding bei wenig Daten 0 Rows liefern.
  // Versuch B: Fallback ohne Ad-Metriken — nur Sessions/Conv./EngagedSessions.
  //            Funktioniert immer, aber ohne Kosten/Klicks.
  // ═════════════════════════════════════════
  let landingPageRows: GoogleAdsRow[] = [];
  let landingPageFilter: object = adsFilter;

  // Versuch A: Mit Kosten (2 Dimensionen + Ad-Metriken)
  try {
    const lpFullResponse = await ga4RunReport(analytics, {
      property: formattedPropertyId,
      requestBody: {
        dateRanges: [{ startDate, endDate }],
        dimensions: [
          { name: 'landingPagePlusQueryString' },
          { name: 'sessionGoogleAdsCampaignName' },
        ],
        metrics: [
          { name: 'advertiserAdCost' },
          { name: 'advertiserAdClicks' },
          { name: 'advertiserAdCostPerClick' },
          { name: GA4_KEY_EVENTS_METRIC },
          { name: 'sessions' },
          { name: 'engagedSessions' },
        ],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
        limit: '200',
        dimensionFilter: adsFilter,
      },
    });

    const fullRows = lpFullResponse.data.rows || [];
    if (fullRows.length > 0) {
      landingPageRows = fullRows.map((row) => {
        const dims = row.dimensionValues || [];
        const mets = row.metricValues || [];
        return {
          campaign: dims[1]?.value || '(not set)',
          adGroup: '–',
          adName: '–',
          keyword: '–',
          searchQuery: '–',
          landingPage: dims[0]?.value || '(not set)',
          cost: parseFloat(mets[0]?.value || '0'),
          clicks: parseInt(mets[1]?.value || '0', 10),
          impressions: 0,
          cpc: parseFloat(mets[2]?.value || '0'),
          roas: 0,
          conversions: parseFloat(mets[3]?.value || '0'),
          sessions: parseInt(mets[4]?.value || '0', 10),
          engagedSessions: parseInt(mets[5]?.value || '0', 10),
        };
      });
      logger.debug(`[Google Ads] LP-Call A (mit Kosten): ${landingPageRows.length} Landingpages ✅`);
    } else {
      logger.debug('[Google Ads] LP-Call A: 0 Rows (Thresholding) → Fallback B');
    }
  } catch {
    logger.debug('[Google Ads] LP-Call A fehlgeschlagen → Fallback B');
  }

  // Versuch B: Fallback ohne Ad-Metriken (falls A leer)
  if (landingPageRows.length === 0) {
    try {
      const lpResponse = await ga4RunReport(analytics, {
        property: formattedPropertyId,
        requestBody: {
          dateRanges: [{ startDate, endDate }],
          dimensions: [
            { name: 'landingPagePlusQueryString' },
          ],
          metrics: [
            { name: 'sessions' },
            { name: GA4_KEY_EVENTS_METRIC },
            { name: 'engagedSessions' },
          ],
          orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
          limit: '200',
          dimensionFilter: paidSearchFilter,
        },
      });
      landingPageFilter = paidSearchFilter;

      landingPageRows = (lpResponse.data.rows || []).map((row) => {
        const dims = row.dimensionValues || [];
        const mets = row.metricValues || [];
        return {
          campaign: '–',
          adGroup: '–',
          adName: '–',
          keyword: '–',
          searchQuery: '–',
          landingPage: dims[0]?.value || '(not set)',
          cost: 0,
          clicks: 0,
          impressions: 0,
          cpc: 0,
          roas: 0,
          conversions: parseFloat(mets[1]?.value || '0'),
          sessions: parseInt(mets[0]?.value || '0', 10),
          engagedSessions: parseInt(mets[2]?.value || '0', 10),
        };
      });

      logger.debug(`[Google Ads] LP-Call B (ohne Kosten): ${landingPageRows.length} Landingpages`);
    } catch (e) {
      console.warn('[Google Ads] LP-Call B fehlgeschlagen (ignoriert):', e);
    }
  }

  // Mit festgelegten Abschlüssen auch pro Landingpage nur diese Ereignisse
  if (goalFilter && landingPageRows.length > 0) {
    try {
      const lpGoals = await ga4RunReport(analytics, {
        property: formattedPropertyId,
        requestBody: {
          dateRanges: [{ startDate, endDate }],
          dimensions: [{ name: 'landingPagePlusQueryString' }],
          metrics: [{ name: conversionMetric }],
          limit: '500',
          dimensionFilter: withGoals(landingPageFilter),
        },
      });
      const byPage = new Map<string, number>();
      for (const row of lpGoals.data.rows || []) {
        const page = row.dimensionValues?.[0]?.value || '(not set)';
        byPage.set(page, (byPage.get(page) ?? 0) + parseFloat(row.metricValues?.[0]?.value || '0'));
      }
      // Versuch A teilt eine Seite nach Kampagnen auf; der Wert pro Seite kommt einmal dazu.
      const assigned = new Set<string>();
      for (const row of landingPageRows) {
        row.conversions = assigned.has(row.landingPage) ? 0 : byPage.get(row.landingPage) ?? 0;
        assigned.add(row.landingPage);
      }
    } catch (e) {
      console.warn('[Google Ads] Abschlüsse pro Landingpage nicht ladbar (ignoriert):', e);
    }
  }

  // ═════════════════════════════════════════
  // Totals aus Call 0 (dimensionsfrei = kein Thresholding)
  // ═════════════════════════════════════════
  const totals = {
    cost: totalCost,
    clicks: totalClicks,
    avgCpc: totalAvgCpc,
    roas: totalRoas,
    conversions: totalConversions,
    sessions: totalSessions,
    engagedSessions: totalEngagedSessions,
  };

  return { rows, landingPageRows, totals, conversionsByCampaign, conversionsByAdGroup, conversionsByQuery, metricsByCampaign, metricsByAdGroup };
}

/**
 * Schlanke GA4-Abfrage für Projekte mit Sheet-Quelle: Kosten und Klicks dienen
 * nur dem Admin-Abgleich, Sitzungen ergänzen die Sheet-Tabelle.
 */
export async function getGoogleAdsGa4Supplement(
  propertyId: string,
  startDate: string,
  endDate: string,
): Promise<GoogleAdsGa4Supplement> {
  return withGa4ResultCache(
    `adsga4sup:${propertyId}:${startDate}:${endDate}`,
    () => getGoogleAdsGa4SupplementUncached(propertyId, startDate, endDate),
  );
}

async function getGoogleAdsGa4SupplementUncached(
  propertyId: string,
  startDate: string,
  endDate: string,
): Promise<GoogleAdsGa4Supplement> {
  const property = propertyId.startsWith('properties/') ? propertyId : `properties/${propertyId}`;
  const analytics = google.analyticsdata({ version: 'v1beta', auth: createAuth(), ...requestBudgetOptions() });
  const dimensionFilter = {
    notExpression: {
      filter: {
        fieldName: 'sessionGoogleAdsCampaignName',
        stringFilter: { matchType: 'EXACT' as const, value: '(not set)' },
      },
    },
  };
  const metrics = [
    { name: 'advertiserAdCost' },
    { name: 'advertiserAdClicks' },
    { name: 'sessions' },
    { name: 'engagedSessions' },
  ];
  const report = (dimension?: string) => ga4RunReport(analytics, {
    property,
    requestBody: {
      dateRanges: [{ startDate, endDate }],
      dimensions: dimension ? [{ name: dimension }] : [],
      metrics: dimension ? metrics : [...metrics, { name: GA4_KEY_EVENTS_METRIC }],
      dimensionFilter,
      ...(dimension ? { limit: '1000' } : {}),
    },
  });
  const toLookup = (values: Array<{ value?: string | null }> = []): GoogleAdsMetricLookup => ({
    cost: parseFloat(values[0]?.value || '0'),
    clicks: parseInt(values[1]?.value || '0', 10),
    sessions: parseInt(values[2]?.value || '0', 10),
    engagedSessions: parseInt(values[3]?.value || '0', 10),
  });

  const [totalsResponse, campaignResponse, adGroupResponse] = await Promise.all([
    report(),
    report('sessionGoogleAdsCampaignName'),
    report('sessionGoogleAdsAdGroupName'),
  ]);

  const totalsValues = totalsResponse.data.rows?.[0]?.metricValues || [];
  const byName = (rows: typeof campaignResponse.data.rows) => {
    const result: Record<string, GoogleAdsMetricLookup> = {};
    for (const row of rows || []) {
      const name = row.dimensionValues?.[0]?.value || '(not set)';
      result[name] = toLookup(row.metricValues || []);
    }
    return result;
  };

  return {
    totals: { ...toLookup(totalsValues), conversions: parseFloat(totalsValues[4]?.value || '0') },
    byCampaign: byName(campaignResponse.data.rows),
    byAdGroup: byName(adGroupResponse.data.rows),
  };
}
