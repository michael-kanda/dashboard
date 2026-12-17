// src/lib/dashboard-shared.ts

import type {
  KpiDatum,
  KpiComparison,
  ChartPoint,
  TopQueryData,
  ActiveKpi as BaseActiveKpi
} from '@/types/dashboard';

import type { AiTrafficData } from '@/types/ai-traffic';
import type { DailyWeather } from '@/lib/weather';
import type { QuestionType } from '@/lib/prompt-tracking/query-classifier';
import type { MetricMetadata } from '@/lib/metric-metadata';
import type { DashboardComparison, YearOverYearData } from '@/lib/comparison';
import type { CharlotteDashboardData } from '@/lib/charlotte/types';
import type { BrandSplitData } from '@/lib/brand-split';
import type { VisitorBreakdownData } from '@/lib/visitor-breakdown';
import type { ConversionGoalsData } from '@/lib/conversion-goals';
import type { GoogleAdsDailyConversions } from '@/lib/google-ads-sheet';
import type { DailyActivityData } from '@/lib/daily-activity';

export type { KpiDatum, KpiComparison, ChartPoint, TopQueryData, AiTrafficData };

export type ActiveKpi =
  | BaseActiveKpi
  | 'conversions'
  | 'engagementRate'
  | 'bounceRate'
  | 'newUsers'
  | 'avgEngagementTime'
  | 'aiTraffic'
  | 'genAiImpressions'
  | 'paidSearch';

export const KPI_TAB_META: Record<string, { label: string; color: string }> = {
  clicks:            { label: 'Klicks',          color: '#3b82f6' },
  impressions:       { label: 'Impressionen',    color: '#8b5cf6' },
  sessions:          { label: 'Sitzungen',       color: '#10b981' },
  totalUsers:        { label: 'Nutzer',          color: '#f97316' },
  conversions:       { label: 'Conversions',     color: '#f59e0b' },
  engagementRate:    { label: 'Engagement Rate', color: '#ec4899' },
  bounceRate:        { label: 'Bounce Rate',     color: '#ef4444' },
  newUsers:          { label: 'Neue Nutzer',     color: '#06b6d4' },
  avgEngagementTime: { label: 'Ø Zeit',          color: '#6366f1' },
  genAiImpressions:  { label: 'Google GenAI',    color: '#4285f4' },
  paidSearch:        { label: 'Google-Anzeigen', color: '#14b8a6' },
};

export interface ChartEntry {
  name: string; value: number; fill?: string;
  subValue?: string; subLabel?: string;
  subValue2?: number; subLabel2?: string;
  newUsers?: number;
}

export interface BingDataPoint { date: string; clicks: number; impressions: number; }

export interface ApiErrorStatus {
  gsc?: string; ga4?: string; semrush?: string; bing?: string; genAi?: string; googleAds?: string; charlotte?: string;
}

export interface LandingPageQueryData { query: string; clicks: number; impressions: number; }
export interface LandingPageQueries { [path: string]: LandingPageQueryData[]; }

export type { FollowUpPath, LandingPageFollowUpData } from '@/types/landing-page';

export interface ConvertingPageData {
  path: string; conversions: number; conversionRate: number;
  engagementRate?: number; sessions?: number; newUsers?: number; ctr?: number;
}

export interface GoogleAdsRow {
  campaign: string; adGroup: string; adName: string; keyword: string;
  searchQuery: string; landingPage: string; cost: number; clicks: number;
  impressions: number; cpc: number; roas: number; conversions: number;
  sessions: number; engagedSessions: number;
}

export interface GoogleAdsMetricLookup {
  cost: number; clicks: number; sessions: number; engagedSessions: number;
}

/** GA4-Werte zu Google Ads, ergänzend zur Sheet-Quelle (Sitzungen + Abgleich). */
export interface GoogleAdsGa4Supplement {
  totals: GoogleAdsMetricLookup & { conversions: number };
  byCampaign: Record<string, GoogleAdsMetricLookup>;
  byAdGroup: Record<string, GoogleAdsMetricLookup>;
}

export interface GoogleAdsData {
  rows: GoogleAdsRow[];
  landingPageRows: GoogleAdsRow[];
  totals: {
    cost: number; clicks: number; avgCpc: number; roas: number;
    conversions: number; sessions: number; engagedSessions: number;
    impressions?: number; interactionRate?: number;
    /** Umsatz laut Google Ads (Conversion-Wert); nur, wenn das Sheet die Spalte hat */
    conversionValue?: number;
  };
  conversionsByCampaign?: Record<string, number>;
  conversionsByAdGroup?: Record<string, number>;
  conversionsByQuery?: Record<string, number>;
  metricsByCampaign?: Record<string, { cost: number; clicks: number; sessions: number; engagedSessions: number }>;
  metricsByAdGroup?: Record<string, { cost: number; clicks: number; sessions: number; engagedSessions: number }>;
  campaignRows?: GoogleAdsRow[];
  adGroupRows?: GoogleAdsRow[];
  adRows?: GoogleAdsRow[];
  searchQueryRows?: GoogleAdsRow[];
  source?: 'ga4' | 'sheet';
  configuredSheetId?: string;
  sheetDataVersion?: number;
  reportStartDate?: string;
  reportEndDate?: string;
  latestDataDate?: string;
  fetchedAt?: string;
  conversionFallbackUsed?: boolean;
  /** Nur aus dem Sheet: Conversions pro Tag für den Kalender */
  dailyConversions?: GoogleAdsDailyConversions;
  ga4Supplement?: GoogleAdsGa4Supplement;
}

export interface GoogleGenAiTrendPoint {
  date: number;
  impressions: number;
  /** Fehlt bei manuellem Export und älteren Snapshots. */
  clicks?: number;
}

export interface GoogleGenAiBreakdownItem {
  key: string;
  impressions: number;
  /** Fehlt bei manuellem Export und älteren Snapshots. */
  clicks?: number;
}

/**
 * Einstufung einer Seite im KI-Verdrängungs-Check:
 * - `ai_displacement`: öfter in KI-Antworten, normale Klickrate sinkt, Position stabil
 * - `ranking_drop`: dasselbe Muster, aber die Seite ist in Google abgerutscht
 * - `ai_gain`: öfter in KI-Antworten und mehr Klicks von dort
 */
export type GenAiDisplacementKind = 'ai_displacement' | 'ranking_drop' | 'ai_gain';

export interface GenAiDisplacementItem {
  /** Vollständige URL, wie die Search Console sie liefert. */
  page: string;
  kind: GenAiDisplacementKind;
  genAiImpressions: number;
  genAiImpressionsPrevious: number;
  genAiClicks: number;
  genAiClicksPrevious: number;
  /** Normale Suchergebnisse: Gesamt (scope overall) minus KI-Antworten. */
  classicImpressions: number;
  classicImpressionsPrevious: number;
  /** Klickrate der normalen Ergebnisse als Anteil (0–1). */
  classicCtr: number;
  classicCtrPrevious: number;
  /** Durchschnittliche Position (scope overall). */
  position: number;
  positionPrevious: number;
  /** Von DataMax formulierter Tipp für genau diese Seite. */
  tip?: string;
}

export interface GenAiDisplacementData {
  items: GenAiDisplacementItem[];
  /** Zahl der Seiten, die genug Daten für den Vergleich hatten. */
  checkedPages: number;
}

export interface GoogleGenAiPerformanceData {
  status: 'available' | 'unavailable' | 'api_unsupported';
  message: string;
  totalImpressions: number;
  impressionsChange?: number;
  /** Klicks aus AI Overviews und AI Mode; fehlt beim manuellen Export. */
  totalClicks?: number;
  clicksChange?: number;
  /** Klickrate als Anteil (0–1). */
  ctr?: number;
  /** Erster Tag mit Daten, wenn der Zeitraum vor dem Datenbeginn von Google lag (YYYY-MM-DD). */
  availableFrom?: string;
  trend: GoogleGenAiTrendPoint[];
  topPages: GoogleGenAiBreakdownItem[];
  countries: GoogleGenAiBreakdownItem[];
  devices: GoogleGenAiBreakdownItem[];
  /** KI-Verdrängungs-Check pro Seite; nur mit vollständigem Vorzeitraum. */
  displacement?: GenAiDisplacementData;
  /** Nur noch beim manuellen Export gesetzt. */
  detectedAppearances?: string[];
  /** `gsc-api-scope`: Search Analytics API mit `scope: generativeAi`. */
  source: 'gsc-api-scope' | 'gsc-manual-export';
  dataVersion?: number;
  manualSource?: {
    importedAt?: string;
    dateRange?: string;
  };
}

// ── Prompt Tracking Types ─────────────────────────────────────────

export interface PromptQueryData {
  query: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
  url: string;
  wordCount: number;
  isBranded: boolean;
  hasGeoReference: boolean;          // NEU v4
  questionType: QuestionType;        // NEU v4
}

export interface PromptTrackingTrendPoint {
  date: number; clicks: number; impressions: number;
}

export interface PromptTrackingShareBucket {
  bucket: string; label: string;
  totalImpressions: number; promptImpressions: number; sharePercent: number;
}

export interface PromptWordCountBucket {
  range: string; minWords: number; count: number; impressions: number;
}

export interface PromptTrackingPrevious {
  totalQueries: number; totalImpressions: number;
  totalClicks: number; sharePercent: number;
}

export type PromptTrackingSignal = 'strong' | 'weak' | 'insufficient';

export interface QuestionTypeDistribution {
  what: number; how: number; why: number; who: number;
  where: number; when: number; compare: number; price: number;
  recommendation: number; other: number;
}

export interface PromptTrackingResult {
  queries: PromptQueryData[];
  totals: {
    totalQueries: number;
    totalClicks: number;
    totalImpressions: number;
    avgCtr: number;
    avgPosition: number;
    brandedShare: number;
    nonBrandedShare: number;
    sharePercent: number;
    totalImpressionsAll: number;
    geoShare: number;                                // NEU v4
    brandedImpressionShare: number;
    nonBrandedImpressionShare: number;
    geoImpressionShare: number;
    questionTypeDistribution: QuestionTypeDistribution; // NEU v4
    dominantQuestionType: QuestionType;              // NEU v4
  };
  trend: PromptTrackingTrendPoint[];
  shareTrend: PromptTrackingShareBucket[];
  wordCountDistribution: PromptWordCountBucket[];
  previous?: PromptTrackingPrevious;
  minWords: number;
  brandKeywordsUsed?: string[] | null;
  brandKeywordsSource?: 'configured' | 'auto-detected' | 'domain-heuristic' | 'none';
}

export const TOP_QUERIES_DATA_VERSION = 1;

export interface ProjectDashboardData {
  reportingPeriod?: { from: string; to: string };
  kpis?: {
    clicks?: KpiDatum;
    impressions?: KpiDatum;
    sessions?: KpiDatum;
    totalUsers?: KpiDatum;
    conversions?: KpiDatum;
    engagementRate?: KpiDatum;
    bounceRate?: KpiDatum;
    newUsers?: KpiDatum;
    avgEngagementTime?: KpiDatum;
    genAiImpressions?: KpiDatum;
    paidSearch?: KpiDatum;
  };
  charts?: {
    clicks?: ChartPoint[];
    impressions?: ChartPoint[];
    sessions?: ChartPoint[];
    totalUsers?: ChartPoint[];
    conversions?: ChartPoint[];
    engagementRate?: ChartPoint[];
    bounceRate?: ChartPoint[];
    newUsers?: ChartPoint[];
    avgEngagementTime?: ChartPoint[];
    aiTraffic?: ChartPoint[];
    genAiImpressions?: ChartPoint[];
    paidSearch?: ChartPoint[];
  };
  topQueries?: TopQueryData[];
  topQueriesDataVersion?: number;
  topConvertingPages?: ConvertingPageData[];
  aiTraffic?: AiTrafficData;
  bingData?: BingDataPoint[];
  landingPageQueries?: LandingPageQueries;
  weatherData?: Record<string, DailyWeather>;
  googleAdsData?: GoogleAdsData;
  googleGenAi?: GoogleGenAiPerformanceData;
  promptTracking?: PromptTrackingResult;
  /** Google-Klicks und Impressionen nach Marken- und Themen-Suchen; fehlt bei älteren Snapshots */
  brandSplit?: BrandSplitData;
  /** Neue Besucher nach erstem Kanal, Besucher nach Gerät (nur GA4); fehlt bei älteren Snapshots */
  visitorBreakdown?: VisitorBreakdownData;
  /** Abschlüsse & Anfragen; nur mit Zuordnung der Ereignisse im Admin-Bereich */
  conversionGoals?: ConversionGoalsData;
  /** Besucher und Abschlüsse pro Tag, immer die letzten 26 Wochen (nur GA4); fehlt bei älteren Snapshots */
  dailyActivity?: DailyActivityData;
  localSeo?: LocalSeoData;
  countryData?: ChartEntry[];
  channelData?: ChartEntry[];
  deviceData?: ChartEntry[];
  apiErrors?: ApiErrorStatus;
  /** Charlotte-Chatbot: nur Zahlen. Fragetexte liegen nie im Snapshot (charlotte_questions_cache). */
  charlotte?: CharlotteDashboardData;
  /** Quelle der Website-Kennzahlen; fehlt bei älteren Snapshots (= GA4). */
  analyticsSource?: 'ga4' | 'vercel';
  /** Nur bei analyticsSource 'vercel': Sitzungs-/Nutzerfelder enthalten Besucher. */
  vercelAnalytics?: {
    pageviews: KpiDatum;
    pageviewsDaily: ChartPoint[];
    conversionsConfigured: boolean;
  };
  snapshotVersion?: number;
  /** Vorjahreswerte, kalendergleich zum Berichtszeitraum; fehlt bei älteren Snapshots. */
  yearOverYear?: YearOverYearData;
  /** Nur nach applyComparisonMode gesetzt, nie gespeichert. */
  comparison?: DashboardComparison;
  metricMetadata?: Record<string, MetricMetadata>;
  fromCache?: boolean;
  cacheStale?: boolean;
}

export interface LocalSeoLocationConfig {
  id?: string;
  name: string;
  postalCode?: string;
  city?: string;
  country?: string;
  lat?: number | null;
  lng?: number | null;
  mapX?: number | null;
  mapY?: number | null;
  googlePlaceId?: string | null;
  googleBusinessProfileUrl?: string | null;
  googleBusinessProfileImageUrl?: string | null;
  landingPages?: string[];
  keywords?: string[];
}

export interface LocalSeoLocationData extends LocalSeoLocationConfig {
  score: number;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number | null;
  sessions: number;
  newUsers: number;
  conversions: number;
  topQueries: TopQueryData[];
  topLandingPages: ConvertingPageData[];
}

export interface LocalSeoData {
  calculationVersion?: number;
  locations: LocalSeoLocationData[];
  totals: {
    clicks: number;
    impressions: number;
    sessions: number;
    newUsers?: number;
    conversions: number;
  };
}

export function calculatePromptTrackingSignal(
  pt: PromptTrackingResult
): { signal: PromptTrackingSignal; reasons: string[] } {
  const reasons: string[] = [];
  const total = pt.totals.totalQueries;
  const share = pt.totals.sharePercent;

  if (total < 30) {
    reasons.push(`Nur ${total} prompt-artige Queries (< 30) – Aussagekraft begrenzt`);
    return { signal: 'insufficient', reasons };
  }

  let isRising = false;
  let isSignificantTrend = false;
  if (pt.previous && pt.previous.sharePercent > 0) {
    const prevShare = pt.previous.sharePercent;
    const change = share - prevShare;
    isRising = change > 0;
    isSignificantTrend = prevShare > 0 && Math.abs(change / prevShare) >= 0.2;
  }

  if (share >= 10 && total >= 50 && isRising && isSignificantTrend) {
    reasons.push(`Hoher Anteil (${share.toFixed(1)} %)`);
    reasons.push(`Viele Treffer (${total})`);
    reasons.push(`Anstieg vs. Vorperiode`);
    return { signal: 'strong', reasons };
  }

  if (share >= 15 && total >= 80) {
    reasons.push(`Sehr hoher Anteil (${share.toFixed(1)} %)`);
    reasons.push(`Viele Treffer (${total})`);
    return { signal: 'strong', reasons };
  }

  if (share < 3) {
    reasons.push(`Niedriger Anteil (${share.toFixed(1)} %)`);
  }
  if (pt.previous && !isRising) {
    reasons.push(`Anteil sinkt oder stagniert vs. Vorperiode`);
  }
  if (reasons.length === 0) {
    reasons.push(`Erkennbare Tendenz, aber kein klares Signal`);
  }

  return { signal: 'weak', reasons };
}
