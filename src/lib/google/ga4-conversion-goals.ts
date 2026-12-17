// src/lib/google/ga4-conversion-goals.ts
// GA4-Abfragen für „Abschlüsse & Anfragen“: Anzahl je zugeordnetem Ereignis (Zeitraum, Vorperiode,
// Vorjahr), Tageswerte, Herkunft nach Channel und bei Online-Käufen Umsatz und meistgekaufte Artikel. Gezählt wird
// eventCount des Ereignisses, unabhängig davon, ob es in GA4 als Schlüsselereignis markiert ist.
// Mit Bereich Google Ads zählen Anzeigen getrennt: die Website ohne Besuche über Google-Anzeigen, dazu die
// Abschlüsse über Anzeigen aus 1. dem Google-Ads-Sheet oder, ohne Sheet, 2. GA4 (googleAdsGa4).
// Außerdem die Ereignisliste der letzten 90 Tage für die Zuordnung im Admin-Bereich.
import { google } from 'googleapis';
import type { analyticsdata_v1beta } from 'googleapis';
import { createAuth } from './client';
import { parseGa4Date } from './dates';
import { ga4RunReport } from './ga4-runtime';
import { requestBudgetOptions } from '../sync/request-budget';
import { parseGa4Metric } from '@/lib/ga4-metrics';
import {
  buildConversionGoals,
  confirmationPaths,
  countedEvents,
  hasConversionGoals,
  type ConversionDailyRow,
  type ConversionEventRow,
  type ConversionGoalsData,
  type ConversionPageRow,
  type ConversionPeriod,
  type ConversionPurchasedItem,
  type ConversionSetup,
  type GoogleAdsGa4Conversions,
} from '@/lib/conversion-goals';

interface Window { startDate: string; endDate: string }

export interface ConversionGoalsWindows {
  current: Window;
  previous: Window;
  /** Gleicher Zeitraum ein Jahr davor */
  previousYear: Window;
}

function client() {
  return google.analyticsdata({ version: 'v1beta', auth: createAuth(), ...requestBudgetOptions() });
}

function propertyName(propertyId: string) {
  return propertyId.startsWith('properties/') ? propertyId : `properties/${propertyId}`;
}

/** Medium, mit dem Google Ads Besuche kennzeichnet (automatisch „cpc“, von Hand oft „ppc“). */
const GOOGLE_ADS_MEDIUMS = ['cpc', 'ppc', 'paid', 'paidsearch'];

/**
 * Nur Besuche über Google-Anzeigen: Such-Anzeigen (google / cpc und Verwandte), kanalübergreifende
 * Kampagnen wie Performance Max (Kanal „Cross-network“, Quelle dort „(data not available)“) und jeder
 * Besuch mit Kampagne aus dem verknüpften Google-Ads-Konto, wie in Google Ads Performance.
 * Microsoft Ads (bing / cpc) gehören nicht dazu, die zählt Google Ads nicht.
 */
const googleAdsOnly: analyticsdata_v1beta.Schema$FilterExpression = {
  orGroup: {
    expressions: [
      {
        andGroup: {
          expressions: [
            { filter: { fieldName: 'sessionSource', stringFilter: { matchType: 'EXACT', value: 'google', caseSensitive: false } } },
            { filter: { fieldName: 'sessionMedium', inListFilter: { values: GOOGLE_ADS_MEDIUMS, caseSensitive: false } } },
          ],
        },
      },
      { filter: { fieldName: 'sessionDefaultChannelGroup', stringFilter: { matchType: 'EXACT', value: 'Cross-network' } } },
      { notExpression: { filter: { fieldName: 'sessionGoogleAdsCampaignName', stringFilter: { matchType: 'EXACT', value: '(not set)' } } } },
    ],
  },
};

/** Alles außer Besuchen über Google-Anzeigen. Für Abschlüsse und „Wann kommen Ihre Besucher?“. */
export const googleAdsExclusion: analyticsdata_v1beta.Schema$FilterExpression = { notExpression: googleAdsOnly };

export function eventFilter(names: string[], excludeGoogleAds = false): analyticsdata_v1beta.Schema$FilterExpression {
  const events: analyticsdata_v1beta.Schema$FilterExpression = { filter: { fieldName: 'eventName', inListFilter: { values: names } } };
  if (!excludeGoogleAds) return events;
  return { andGroup: { expressions: [events, googleAdsExclusion] } };
}

/**
 * Genau die Abschlüsse, die eventFilter(names, true) weglässt: über Google-Anzeigen. Quelle 2 für die
 * Zahl über Anzeigen, wenn kein Google-Ads-Sheet Zahlen liefert.
 */
export function googleAdsEventFilter(names: string[]): analyticsdata_v1beta.Schema$FilterExpression {
  return { andGroup: { expressions: [{ filter: { fieldName: 'eventName', inListFilter: { values: names } } }, googleAdsOnly] } };
}

/** Tageszeilen (date, eventCount) als Werte je YYYY-MM-DD, nur Tage mit Abschlüssen */
export function countsByIsoDate(rows: analyticsdata_v1beta.Schema$Row[] | undefined): Record<string, number> {
  const byDate: Record<string, number> = {};
  for (const row of rows ?? []) {
    const date = row.dimensionValues?.[0]?.value ?? '';
    const count = parseGa4Metric(row.metricValues?.[0]?.value);
    if (/^\d{8}$/.test(date) && count > 0) byDate[`${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`] = count;
  }
  return byDate;
}

const PERIOD_NAMES: ConversionPeriod[] = ['current', 'previous', 'previousYear'];

/** Bei mehreren Zeiträumen hängt GA4 die Spalte dateRange mit dem vergebenen Namen an. */
function periodOf(value: string | null | undefined): ConversionPeriod | null {
  return PERIOD_NAMES.includes(value as ConversionPeriod) ? value as ConversionPeriod : null;
}

export async function getConversionGoalsData(
  propertyId: string,
  setup: ConversionSetup,
  windows: ConversionGoalsWindows,
  options: { excludeGoogleAds?: boolean } = {},
): Promise<ConversionGoalsData | null> {
  if (!hasConversionGoals(setup)) return null;
  // Mit eigenem Bereich Google Ads zählen Anzeigen getrennt: aus dem Sheet (Google Ads zählt auch Besucher
  // ohne Zustimmung im Cookie-Banner), sonst aus GA4. Das Dashboard rechnet die Zahl dazu.
  const excludeGoogleAds = options.excludeGoogleAds === true;
  const analytics = client();
  const property = propertyName(propertyId);
  const counted = countedEvents(setup).map((event) => event.name);
  const goalNames = setup.events.filter((event) => event.group === 'goal').map((event) => event.name);
  const ranges = (periods: ConversionPeriod[]) => periods.map((name) => ({ ...windows[name], name }));

  // 1) Summen je Ereignis für alle drei Zeiträume in einer Abfrage.
  const totalsResponse = await ga4RunReport(analytics, {
    property,
    requestBody: {
      dateRanges: ranges(['current', 'previous', 'previousYear']),
      dimensions: [{ name: 'eventName' }],
      metrics: [{ name: 'eventCount' }],
      dimensionFilter: eventFilter(counted, excludeGoogleAds),
      limit: '1000',
    },
  });
  const totals: ConversionEventRow[] = [];
  for (const row of totalsResponse.data.rows ?? []) {
    const eventName = row.dimensionValues?.[0]?.value ?? '';
    const period = periodOf(row.dimensionValues?.[1]?.value);
    if (eventName && period) totals.push({ eventName, period, count: parseGa4Metric(row.metricValues?.[0]?.value) });
  }

  // 2) Abschlüsse pro Tag im Zeitraum und davor, für den Verlauf.
  const dailyResponse = await ga4RunReport(analytics, {
    property,
    requestBody: {
      dateRanges: ranges(['current', 'previous']),
      dimensions: [{ name: 'date' }, { name: 'eventName' }],
      metrics: [{ name: 'eventCount' }],
      dimensionFilter: eventFilter(goalNames, excludeGoogleAds),
      limit: '10000',
    },
  });
  const daily: ConversionDailyRow[] = [];
  for (const row of dailyResponse.data.rows ?? []) {
    const date = row.dimensionValues?.[0]?.value ?? '';
    const eventName = row.dimensionValues?.[1]?.value ?? '';
    const period = periodOf(row.dimensionValues?.[2]?.value);
    if (date && eventName && (period === 'current' || period === 'previous')) {
      daily.push({ eventName, period, date: parseGa4Date(date), count: parseGa4Metric(row.metricValues?.[0]?.value) });
    }
  }

  // 3) Herkunft der Abschlüsse im Zeitraum.
  let channels: { name: string; value: number }[] = [];
  try {
    const channelResponse = await ga4RunReport(analytics, {
      property,
      requestBody: {
        dateRanges: [windows.current],
        dimensions: [{ name: 'sessionDefaultChannelGroup' }],
        metrics: [{ name: 'eventCount' }],
        dimensionFilter: eventFilter(goalNames, excludeGoogleAds),
        limit: '20',
      },
    });
    channels = (channelResponse.data.rows ?? []).map((row) => ({
      name: row.dimensionValues?.[0]?.value || 'Unbekannt',
      value: parseGa4Metric(row.metricValues?.[0]?.value),
    }));
  } catch (error) {
    console.warn('[Abschlüsse] Herkunft nicht verfügbar (ignoriert):', error instanceof Error ? error.message : error);
  }

  // 4) Umsatz nur, wenn Online-Käufe als Abschluss zählen.
  let revenue: { current: number; previous: number; previousYear: number; currency: string } | undefined;
  if (goalNames.includes('purchase')) {
    try {
      const revenueResponse = await ga4RunReport(analytics, {
        property,
        requestBody: {
          dateRanges: ranges(['current', 'previous', 'previousYear']),
          metrics: [{ name: 'purchaseRevenue' }],
          dimensionFilter: eventFilter(['purchase'], excludeGoogleAds),
        },
      });
      revenue = { current: 0, previous: 0, previousYear: 0, currency: revenueResponse.data.metadata?.currencyCode || 'EUR' };
      for (const row of revenueResponse.data.rows ?? []) {
        const period = periodOf(row.dimensionValues?.[0]?.value);
        if (period) revenue[period] = parseGa4Metric(row.metricValues?.[0]?.value);
      }
    } catch (error) {
      console.warn('[Abschlüsse] Umsatz nicht verfügbar (ignoriert):', error instanceof Error ? error.message : error);
    }
  }

  // 5) Einstiegsseiten der Besuche mit Abschluss, je Ereignis; die Suchbegriffe dazu kommen aus der Search Console.
  let pages: ConversionPageRow[] = [];
  try {
    const pageResponse = await ga4RunReport(analytics, {
      property,
      requestBody: {
        dateRanges: [windows.current],
        dimensions: [{ name: 'landingPage' }, { name: 'eventName' }],
        metrics: [{ name: 'eventCount' }],
        dimensionFilter: eventFilter(goalNames, excludeGoogleAds),
        orderBys: [{ metric: { metricName: 'eventCount' }, desc: true }],
        limit: '500',
      },
    });
    pages = (pageResponse.data.rows ?? []).map((row) => ({
      path: row.dimensionValues?.[0]?.value ?? '',
      eventName: row.dimensionValues?.[1]?.value ?? '',
      count: parseGa4Metric(row.metricValues?.[0]?.value),
    }));
  } catch (error) {
    console.warn('[Abschlüsse] Einstiegsseiten nicht verfügbar (ignoriert):', error instanceof Error ? error.message : error);
  }

  // 6) Danke-Seiten erkennen (Abschlüsse je Seitenaufruf), damit sie nicht als Einstiegsseite erscheinen.
  let confirmation: string[] = [];
  if (pages.length) {
    try {
      const viewResponse = await ga4RunReport(analytics, {
        property,
        requestBody: {
          dateRanges: [windows.current],
          dimensions: [{ name: 'pagePath' }, { name: 'eventName' }],
          metrics: [{ name: 'eventCount' }],
          dimensionFilter: eventFilter([...goalNames, 'page_view'], excludeGoogleAds),
          orderBys: [{ metric: { metricName: 'eventCount' }, desc: true }],
          limit: '2000',
        },
      });
      confirmation = confirmationPaths(
        (viewResponse.data.rows ?? []).map((row) => ({
          path: row.dimensionValues?.[0]?.value ?? '',
          eventName: row.dimensionValues?.[1]?.value ?? '',
          count: parseGa4Metric(row.metricValues?.[0]?.value),
        })),
        goalNames,
      );
    } catch (error) {
      console.warn('[Abschlüsse] Danke-Seiten nicht erkennbar (ignoriert):', error instanceof Error ? error.message : error);
    }
  }

  // 7) Meistgekaufte Artikel, nur wenn Online-Käufe als Abschluss zählen. itemsPurchased zählt nur
  // Käufe, ein Ereignisfilter braucht es nicht.
  let items: ConversionPurchasedItem[] = [];
  if (goalNames.includes('purchase')) {
    try {
      const itemResponse = await ga4RunReport(analytics, {
        property,
        requestBody: {
          dateRanges: [windows.current],
          dimensions: [{ name: 'itemName' }],
          metrics: [{ name: 'itemsPurchased' }, { name: 'itemRevenue' }],
          ...(excludeGoogleAds ? { dimensionFilter: googleAdsExclusion } : {}),
          orderBys: [{ metric: { metricName: 'itemsPurchased' }, desc: true }],
          limit: '50',
        },
      });
      items = (itemResponse.data.rows ?? []).map((row) => ({
        name: row.dimensionValues?.[0]?.value ?? '',
        count: parseGa4Metric(row.metricValues?.[0]?.value),
        revenue: parseGa4Metric(row.metricValues?.[1]?.value),
      }));
    } catch (error) {
      console.warn('[Abschlüsse] Gekaufte Artikel nicht verfügbar (ignoriert):', error instanceof Error ? error.message : error);
    }
  }

  // 8) Die herausgerechneten Abschlüsse über Google-Anzeigen laut GA4, pro Tag und beim Kauf mit Umsatz.
  // Das Dashboard nimmt sie, wenn kein Google-Ads-Sheet Zahlen liefert (Quelle 2).
  let googleAdsGa4: GoogleAdsGa4Conversions | undefined;
  if (excludeGoogleAds) {
    try {
      const [adsDaily, adsRevenue] = await Promise.all([
        ga4RunReport(analytics, {
          property,
          requestBody: {
            dateRanges: [windows.current],
            dimensions: [{ name: 'date' }],
            metrics: [{ name: 'eventCount' }],
            dimensionFilter: googleAdsEventFilter(goalNames),
            limit: '1000',
          },
        }),
        goalNames.includes('purchase')
          ? ga4RunReport(analytics, {
            property,
            requestBody: {
              dateRanges: [windows.current],
              metrics: [{ name: 'purchaseRevenue' }],
              dimensionFilter: googleAdsEventFilter(['purchase']),
            },
          })
          : Promise.resolve(null),
      ]);
      const byDate = countsByIsoDate(adsDaily.data.rows);
      const value = adsRevenue ? parseGa4Metric(adsRevenue.data.rows?.[0]?.metricValues?.[0]?.value) : undefined;
      googleAdsGa4 = {
        conversions: Object.values(byDate).reduce((sum, count) => sum + count, 0),
        ...(value !== undefined ? { value } : {}),
        daily: { byDate },
      };
    } catch (error) {
      console.warn('[Abschlüsse] Anzeigen laut GA4 nicht verfügbar (ignoriert):', error instanceof Error ? error.message : error);
    }
  }

  return buildConversionGoals(setup, {
    totals, daily, channels, withPreviousYear: true, revenue, pages, confirmationPaths: confirmation, items,
    // Ohne diese Markierung rechnet das Dashboard die Conversions über Anzeigen nicht dazu.
    excludesGoogleAds: excludeGoogleAds,
    ...(googleAdsGa4 ? { googleAdsGa4 } : {}),
  });
}

export interface Ga4EventCount {
  name: string;
  count: number;
}

/** Alle Ereignisse der letzten 90 Tage mit Anzahl, für die Zuordnung im Admin-Bereich. */
export async function listGa4Events(propertyId: string): Promise<Ga4EventCount[]> {
  const response = await ga4RunReport(client(), {
    property: propertyName(propertyId),
    requestBody: {
      dateRanges: [{ startDate: '90daysAgo', endDate: 'yesterday' }],
      dimensions: [{ name: 'eventName' }],
      metrics: [{ name: 'eventCount' }],
      orderBys: [{ metric: { metricName: 'eventCount' }, desc: true }],
      limit: '500',
    },
  });
  return (response.data.rows ?? [])
    .map((row) => ({ name: row.dimensionValues?.[0]?.value ?? '', count: parseGa4Metric(row.metricValues?.[0]?.value) }))
    .filter((event) => event.name);
}
