import type {
  ActiveKpi,
  ChartPoint,
  KpiDatum,
  ProjectDashboardData,
} from '@/lib/dashboard-shared';
import type { ProjectIndexingStatus } from '@/lib/indexing-status';
import {
  normalizeDashboardWidgetVisibility,
  type DashboardWidgetVisibility,
} from '@/lib/dashboard-widget-visibility';
import { createDashboardDataModules } from '@/lib/data-modules';
import { aggregateLandingPages } from '@/lib/utils';
import { buildDashboardRenderPolicy } from './render-policy';
import { describeMissingYoy } from '@/lib/comparison';
import { withGoogleAdsDaily } from '@/lib/daily-activity';
import { addGoogleAdsDaily, conversionChange, googleAdsSourceLabel, resolveGoogleAdsConversions, seriesPeriod, withGoogleAdsConversions } from '@/lib/conversion-goals';

/** Kennzahl-Namen im Verlauf, wenn Abschlüsse & Anfragen eingerichtet sind (feste Referenz). */
const CONVERSION_GOALS_TREND_LABELS = { conversions: 'Abschlüsse & Anfragen' };

export interface DashboardExportKpi {
  label: string;
  value: string;
  change: number;
  unit?: string;
}

interface BuildDashboardViewModelInput {
  data: ProjectDashboardData;
  indexingStatus?: ProjectIndexingStatus;
  userRole: string;
  showLandingPages: boolean;
  showGoogleAds: boolean;
  showPromptTracking: boolean;
  widgetVisibility?: Partial<DashboardWidgetVisibility> | null;
  semrushTrackingId?: string | null;
  semrushTrackingId02?: string | null;
}

function safeKpi(kpi?: KpiDatum): KpiDatum {
  return kpi ?? { value: 0, change: 0 };
}

export function buildDashboardViewModel({
  data,
  indexingStatus,
  userRole,
  showLandingPages,
  showGoogleAds,
  showPromptTracking,
  widgetVisibility,
  semrushTrackingId,
  semrushTrackingId02,
}: BuildDashboardViewModelInput) {
  const modules = createDashboardDataModules(data, indexingStatus);
  const visibility = normalizeDashboardWidgetVisibility(widgetVisibility, {
    landingPages: showLandingPages,
    googleAds: showGoogleAds,
    promptTracking: showPromptTracking,
  });
  const policy = buildDashboardRenderPolicy({
    userRole,
    visibility,
    hasGoogleAds: modules.googleAds.data.hasRenderableData,
    hasLocalSeo: modules.localSeo.data.hasLocations,
    hasIndexingStatus: Boolean(modules.indexing.data.report),
    hasPromptTracking: Boolean(data.promptTracking),
    charlotteStatus: data.charlotte?.status,
    hasConversionGoals: Boolean(data.conversionGoals) && data.analyticsSource !== 'vercel',
    semrushTrackingId,
    semrushTrackingId02,
  });

  // Vercel Web Analytics kennt weder Sitzungsqualität noch neue Besucher; diese
  // Kennzahlen entfallen statt als 0 zu erscheinen. Conversions nur mit Events.
  const analyticsSource = data.analyticsSource === 'vercel' ? 'vercel' as const : 'ga4' as const;
  const isVercel = analyticsSource === 'vercel';
  const ga4Only = <T,>(value: T) => (isVercel ? undefined : value);
  // Seitenaufrufe liegen außerhalb von data.kpis; Vercel liefert keine Vorjahreswerte.
  const pageviewsKpi = (): KpiDatum => {
    const kpi = safeKpi(data.vercelAnalytics?.pageviews);
    if (data.comparison?.mode !== 'vorjahr') return kpi;
    return {
      ...kpi,
      comparison: { mode: 'vorjahr', previous: null, change: null, note: describeMissingYoy('not_supported', 'web') },
    };
  };
  // Abschlüsse & Anfragen: Die Kachel „Conversions“ zeigt dann nur echte Abschlüsse.
  const conversionGoals = policy.render.conversionGoals ? data.conversionGoals : undefined;
  const conversionGoalsPreviousYear = data.yearOverYear?.web === 'available';
  // Mit Bereich Google Ads: GA4 ohne Anzeigen plus Conversions über Anzeigen, aus 1. dem Google-Ads-Sheet
  // oder 2. GA4. Dieselbe Quelle für Abschlüsse & Anfragen, Verlauf und Kalender.
  const sheetReport = modules.googleAds.data.report?.source === 'sheet' ? modules.googleAds.data.report : undefined;
  const googleAdsConversions = conversionGoals
    ? resolveGoogleAdsConversions(conversionGoals, sheetReport ? {
      conversions: modules.googleAds.data.conversions,
      value: modules.googleAds.data.conversionValue,
      daily: sheetReport.dailyConversions,
    } : undefined)
    : undefined;
  const conversionGoalsWithAds = conversionGoals && googleAdsConversions
    ? withGoogleAdsConversions(conversionGoals, googleAdsConversions.conversions, googleAdsConversions.value)
    : null;
  const reportingPeriod = data.reportingPeriod ?? data.metricMetadata?.['ga4.sessions']?.period;
  // Für die Anzeigen im Verlauf; ohne Zeitraum (Demo, alte Daten) die Tage der Besucher-Reihe
  const trendPeriod = reportingPeriod ?? seriesPeriod(data.charts?.totalUsers);
  const conversionGoalsKpi = (): KpiDatum | undefined => {
    if (!conversionGoals) return undefined;
    if (conversionGoalsWithAds) {
      // Die Anzeigen haben keinen Vergleichszeitraum, die Summe deshalb auch nicht.
      return {
        value: conversionGoalsWithAds.total,
        change: 0,
        comparison: {
          mode: data.comparison?.mode === 'vorjahr' ? 'vorjahr' : 'vorperiode',
          previous: null,
          change: null,
          note: `Website ${conversionGoalsWithAds.website} + Google-Anzeigen ${conversionGoalsWithAds.ads} laut ${googleAdsSourceLabel(googleAdsConversions?.source)}; Vergleich nur für die Website`,
        },
      };
    }
    const { current, previous, previousYear } = conversionGoals.total;
    const change = conversionChange(current, previous);
    const kpi: KpiDatum = { value: current, change: change ?? 0, previous };
    if (data.comparison?.mode === 'vorjahr') {
      const value = conversionGoalsPreviousYear ? previousYear : undefined;
      return {
        ...kpi,
        comparison: {
          mode: 'vorjahr',
          previous: value ?? null,
          change: conversionChange(current, value),
          ...(value === undefined ? { note: describeMissingYoy(data.yearOverYear?.web ?? 'pending', 'web') } : {}),
        },
      };
    }
    return data.comparison ? { ...kpi, comparison: { mode: 'vorperiode', previous, change } } : kpi;
  };
  const extendedKpis = data.kpis ? {
    clicks: modules.gsc.data.kpis.clicks,
    impressions: modules.gsc.data.kpis.impressions,
    sessions: modules.ga4.data.kpis.sessions,
    totalUsers: modules.ga4.data.kpis.totalUsers,
    conversions: conversionGoalsKpi()
      ?? (isVercel && !data.vercelAnalytics?.conversionsConfigured ? undefined : modules.ga4.data.kpis.conversions),
    engagementRate: ga4Only(modules.ga4.data.kpis.engagementRate),
    bounceRate: ga4Only(modules.ga4.data.kpis.bounceRate),
    newUsers: ga4Only(modules.ga4.data.kpis.newUsers),
    avgEngagementTime: ga4Only(modules.ga4.data.kpis.avgEngagementTime),
    pageviews: isVercel ? pageviewsKpi() : undefined,
    genAiImpressions: safeKpi(data.kpis.genAiImpressions),
  } : undefined;

  const aiTrafficTrend: ChartPoint[] = modules.ga4.data.aiTraffic.trend.map((item) => ({
    date: item.date,
    value: item.sessions,
  }));
  const allChartData: Record<ActiveKpi, ChartPoint[]> & { pageviews?: ChartPoint[] } = {
    pageviews: data.vercelAnalytics?.pageviewsDaily ?? [],
    clicks: data.charts?.clicks ?? [],
    impressions: data.charts?.impressions ?? [],
    sessions: data.charts?.sessions ?? [],
    totalUsers: data.charts?.totalUsers ?? [],
    // Mit Anzeigen wie in der Sektion: Website ohne Anzeigen plus Anzeigen pro Tag aus derselben Quelle.
    conversions: conversionGoals
      ? (conversionGoalsWithAds && trendPeriod
        ? addGoogleAdsDaily(conversionGoals.daily, googleAdsConversions?.daily, trendPeriod.from, trendPeriod.to)
        : conversionGoals.daily)
      : data.charts?.conversions ?? [],
    engagementRate: data.charts?.engagementRate ?? [],
    bounceRate: data.charts?.bounceRate ?? [],
    newUsers: data.charts?.newUsers ?? [],
    avgEngagementTime: data.charts?.avgEngagementTime ?? [],
    genAiImpressions: (data.googleGenAi?.trend ?? []).map((item) => ({
      date: item.date,
      value: item.impressions,
    })),
    aiTraffic: aiTrafficTrend,
    paidSearch: modules.ga4.data.charts.paidSearch ?? [],
  };

  const exportKpis: DashboardExportKpi[] = extendedKpis ? ([
    { label: 'Impressionen', kpi: extendedKpis.impressions },
    { label: 'Klicks', kpi: extendedKpis.clicks },
    { label: isVercel ? 'Besucher' : 'Nutzer', kpi: extendedKpis.totalUsers },
    { label: 'Sitzungen', kpi: ga4Only(extendedKpis.sessions) },
    { label: 'Seitenaufrufe', kpi: extendedKpis.pageviews },
    { label: 'Engagement', kpi: extendedKpis.engagementRate, unit: '%', decimals: 1 },
    { label: conversionGoals ? 'Abschlüsse & Anfragen' : 'Conversions', kpi: extendedKpis.conversions },
    { label: 'KI-Traffic', kpi: { value: modules.ga4.data.aiTraffic.totalUsers, change: modules.ga4.data.aiTraffic.totalUsersChange ?? 0 } },
    { label: 'Google GenAI', kpi: { value: data.googleGenAi?.totalImpressions ?? 0, change: data.googleGenAi?.impressionsChange ?? 0 } },
    { label: 'Ø Zeit', kpi: extendedKpis.avgEngagementTime },
  ] as Array<{ label: string; kpi?: KpiDatum; unit?: string; decimals?: number }>)
    .filter((row): row is { label: string; kpi: KpiDatum; unit?: string; decimals?: number } => Boolean(row.kpi))
    .map(({ label, kpi, unit, decimals }) => ({
      label,
      value: decimals !== undefined ? kpi.value.toFixed(decimals) : kpi.value.toLocaleString('de-DE'),
      change: kpi.change,
      ...(unit ? { unit } : {}),
    })) : [];

  return {
    modules,
    reportingPeriod,
    // Mit Abschlüssen gibt es keine Vorjahreslinie aus den GA4-Schlüsselereignissen (andere Zählung).
    comparison: conversionGoals && data.comparison?.chartSeries?.conversions
      ? { ...data.comparison, chartSeries: { ...data.comparison.chartSeries, conversions: undefined } }
      : data.comparison,
    trendKpiLabels: conversionGoals ? CONVERSION_GOALS_TREND_LABELS : undefined,
    isAdmin: policy.isAdmin,
    visibility,
    canShow: policy.canShow,
    extendedKpis,
    allChartData,
    aiTrafficTrend,
    exportKpis,
    cleanLandingPages: aggregateLandingPages(modules.ga4.data.landingPages),
    errors: {
      ...data.apiErrors,
      ga4: modules.ga4.data.displayError ?? undefined,
      gsc: modules.gsc.data.displayError ?? undefined,
    },
    render: policy.render,
    charlotte: data.charlotte,
    conversionGoals,
    conversionGoalsWithAds,
    googleAdsConversions,
    // Kalender wie die Sektion: Website ohne Anzeigen plus Anzeigen pro Tag, aus derselben Quelle
    dailyActivity: data.dailyActivity
      ? withGoogleAdsDaily(
        data.dailyActivity,
        googleAdsConversions?.source === 'sheet' ? sheetReport?.dailyConversions : undefined,
        { useGa4: googleAdsConversions?.source !== 'sheet' },
      )
      : undefined,
    conversionGoalsPreviousYear,
    hasAiTraffic: modules.ga4.data.aiTraffic.totalSessions > 0,
    analyticsSource,
    // Mit Vercel nur Kennzahlen mit echten Daten im Trend-Diagramm anbieten.
    trendKpis: isVercel
      ? ['impressions', 'clicks', 'totalUsers', 'pageviews', 'aiTraffic', 'genAiImpressions',
        ...(data.vercelAnalytics?.conversionsConfigured ? ['conversions'] : [])]
      : undefined,
  };
}

export type ProjectDashboardViewModel = ReturnType<typeof buildDashboardViewModel>;
