// src/lib/conversion-google-ads.ts
// „Abschlüsse & Anfragen“: Conversions über Google-Anzeigen, ihre Quelle (Sheet oder GA4), Tageswerte und
// Gesamtzahl mit der Website (aus conversion-goals.ts ausgelagert). Reine Funktionen ohne @/-Importe.
import type { ConversionGoalsData } from './conversion-goals.ts';
import { wholeDailyCounts } from './whole-daily-counts.ts';

/** Kanal der Conversions aus Google Ads in der Herkunft */
export const GOOGLE_ADS_CHANNEL = 'Google Ads';

/** Conversions über Google-Anzeigen pro Tag (YYYY-MM-DD), nur Tage mit Conversions */
export interface GoogleAdsDailyCounts {
  byDate: Record<string, number>;
  /** Frühester Tag mit Daten der Quelle; davor zählt nur die Website */
  firstDataDate?: string;
}

export interface GoogleAdsGa4Conversions {
  conversions: number;
  /** Umsatz der Käufe über Anzeigen laut GA4, nur bei Online-Käufen */
  value?: number;
  daily: GoogleAdsDailyCounts;
}

/** Woher die Conversions über Google-Anzeigen kommen: 1. Google-Ads-Sheet, 2. GA4 */
export type GoogleAdsConversionSourceName = 'sheet' | 'ga4';

export interface GoogleAdsConversionSource {
  source: GoogleAdsConversionSourceName;
  conversions: number;
  /** Umsatz über Anzeigen; beim Sheet nur, wenn es die Spalte hat */
  value?: number;
  /** Tageswerte im Zeitraum, für den Verlauf; fehlen bei älteren Daten */
  daily?: GoogleAdsDailyCounts;
}

/** „Google Ads“ oder „Google Analytics“, für „laut …“ */
export function googleAdsSourceLabel(source: GoogleAdsConversionSourceName | undefined): string {
  return source === 'ga4' ? 'Google Analytics' : 'Google Ads';
}

/** Hinweis zur Zahl über Google-Anzeigen, je nach Quelle */
export function googleAdsConversionsHint(source: GoogleAdsConversionSourceName | undefined): string {
  return source === 'ga4'
    ? 'Abschlüsse über Google-Anzeigen laut Google Analytics, weil für dieses Projekt kein Google-Ads-Sheet hinterlegt ist. Google Analytics zählt nur Besucher mit Zustimmung im Cookie-Banner. Website und Anzeigen sind getrennt gezählt, nichts zählt doppelt. Der Vergleich mit dem Zeitraum davor gilt nur für die Website.'
    : 'Conversions laut Google Ads, wie in Google Ads Performance: Google Ads zählt auch Besucher ohne Zustimmung im Cookie-Banner. Die Website-Zahlen sind ohne Besuche über Google-Anzeigen, damit nichts doppelt zählt. Google Ads liefert keinen Vergleichszeitraum, der Vergleich gilt deshalb nur für die Website.';
}

/**
 * Welche Zahl über Google-Anzeigen gilt: das Sheet, wenn es Conversions liefert, sonst GA4. Nur, wenn die
 * Abschlüsse ohne Anzeigen gezählt sind, sonst stecken die Anzeigen schon drin.
 */
export function resolveGoogleAdsConversions(
  data: Pick<ConversionGoalsData, 'excludesGoogleAds' | 'googleAdsGa4'>,
  sheet?: { conversions?: number; value?: number; daily?: GoogleAdsDailyCounts },
): GoogleAdsConversionSource | undefined {
  if (!data.excludesGoogleAds) return undefined;
  const valid = (value: number | undefined): value is number => value !== undefined && Number.isFinite(value) && value >= 0;
  if (sheet && valid(sheet.conversions)) {
    return {
      source: 'sheet',
      conversions: sheet.conversions,
      ...(valid(sheet.value) ? { value: sheet.value } : {}),
      ...(sheet.daily ? { daily: sheet.daily } : {}),
    };
  }
  const ga4 = data.googleAdsGa4;
  if (ga4 && valid(ga4.conversions)) {
    return { source: 'ga4', conversions: ga4.conversions, ...(valid(ga4.value) ? { value: ga4.value } : {}), daily: ga4.daily };
  }
  return undefined;
}

const DAY_MS = 86_400_000;
/** YYYY-MM-DD eines Tages-Zeitstempels, egal in welcher Zeitzone er als Mitternacht entstand */
const dayKey = (ms: number) => new Date(ms + DAY_MS / 2).toISOString().slice(0, 10);

/** Erster und letzter Tag (YYYY-MM-DD) einer Tagesreihe; Ersatz, wenn der Zeitraum fehlt (Demo, alte Daten) */
export function seriesPeriod(points: { date: number }[] | undefined): { from: string; to: string } | undefined {
  if (!points?.length) return undefined;
  const dates = points.map((point) => point.date);
  return { from: dayKey(Math.min(...dates)), to: dayKey(Math.max(...dates)) };
}

/**
 * Website-Abschlüsse pro Tag plus Conversions über Anzeigen pro Tag, für den Verlauf. Nur Tage von from
 * bis to (YYYY-MM-DD) und ab dem ersten Tag der Quelle. Neue Tage bekommen denselben Zeitversatz wie die
 * Website-Werte.
 */
export function addGoogleAdsDaily(
  daily: { date: number; value: number }[],
  ads: GoogleAdsDailyCounts | undefined,
  from: string,
  to: string,
): { date: number; value: number }[] {
  if (!ads) return daily;
  const start = ads.firstDataDate && ads.firstDataDate > from ? ads.firstDataDate : from;
  const offset = daily.length ? daily[0].date - Date.parse(`${dayKey(daily[0].date)}T00:00:00Z`) : 0;
  const byKey = new Map(daily.map((point) => [dayKey(point.date), { ...point }]));
  // Ganze Abschlüsse pro Tag, Summe im Zeitraum unverändert
  const inPeriod = Object.fromEntries(Object.entries(ads.byDate).filter(([date]) => date >= start && date <= to));
  for (const [date, value] of Object.entries(wholeDailyCounts(inPeriod))) {
    const point = byKey.get(date);
    if (point) point.value += value;
    else byKey.set(date, { date: Date.parse(`${date}T00:00:00Z`) + offset, value });
  }
  return Array.from(byKey.values()).sort((a, b) => a.date - b.date);
}

export interface GoogleAdsCombined {
  /** Website ohne Anzeigen (GA4) plus Google Ads */
  total: number;
  /** Abschlüsse über die Website ohne Google-Anzeigen, laut GA4 */
  website: number;
  /** Conversions laut Google Ads, gerundet */
  ads: number;
  /** Herkunft samt „Google Ads“; die Summe ist total */
  channels: { name: string; value: number }[];
  /**
   * Nur bei Käufen: Umsatz der Website (GA4) plus Conversion-Wert laut Google Ads. Fehlt der Wert aus
   * Google Ads, ist ads undefined; total und perOrder gelten dann nur für die Website.
   */
  revenue?: { total: number; website: number; ads?: number; perOrder: number | null };
}

/**
 * Gesamtzahl mit Google Ads: GA4 ohne Google-Anzeigen plus die Conversions aus Google Ads. Nur, wenn die
 * Daten Anzeigen herausrechnen, sonst wären sie doppelt. Google Ads liefert nur den Zeitraum selbst, ohne
 * Vorperiode und Tageswerte; Vergleich und Verlauf gelten deshalb nur für die Website.
 */
export function withGoogleAdsConversions(
  data: ConversionGoalsData,
  adsConversions?: number,
  /** Conversion-Wert laut Google Ads, gleicher Zeitraum */
  adsValue?: number,
): GoogleAdsCombined | null {
  if (!data.excludesGoogleAds || adsConversions === undefined || !Number.isFinite(adsConversions) || adsConversions < 0) return null;
  const ads = Math.round(adsConversions);
  const website = data.total.current;
  const channels = [...data.channels, { name: GOOGLE_ADS_CHANNEL, value: ads }]
    .filter((channel) => channel.value > 0)
    .sort((a, b) => b.value - a.value);
  let revenue: GoogleAdsCombined['revenue'];
  if (data.revenue) {
    const websiteRevenue = data.revenue.current;
    const hasAdsValue = adsValue !== undefined && Number.isFinite(adsValue) && adsValue >= 0;
    // Ø über dieselben Käufe wie der Umsatz: mit Wert aus Google Ads alle, sonst nur die der Website.
    const total = hasAdsValue ? websiteRevenue + adsValue : websiteRevenue;
    const orders = hasAdsValue ? data.revenue.purchases + ads : data.revenue.purchases;
    revenue = {
      total,
      website: websiteRevenue,
      ...(hasAdsValue ? { ads: adsValue } : {}),
      perOrder: orders > 0 ? total / orders : null,
    };
  }
  return { total: website + ads, website, ads, channels, ...(revenue ? { revenue } : {}) };
}
