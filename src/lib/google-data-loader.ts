
import { sql } from '@vercel/postgres';
import { type User } from '@/lib/schemas';
import { getSearchConsoleData, getGoogleGenAiPerformanceData, getAnalyticsData, getPaidSearchData, getTopQueries, getAiTrafficData, getGa4DimensionReport, getLandingPageMetricsForPaths, getTopConvertingPages, getGscPageCtr, getGscPageTotals, getQueriesByLandingPageObject, getGoogleAdsReport, getGoogleAdsFromSheet, getGoogleAdsGa4Supplement, getPromptLikeQueries, DEFAULT_PROMPT_TRACKING_MIN_WORDS, type GoogleAdsData } from '@/lib/google-api';
import type { AiTrafficData } from '@/types/ai-traffic';
import { normalizeManualGoogleGenAiData } from '@/lib/google-genai-manual';
import { emptyGoogleGenAiPerformance, isGenAiRangeFullyCovered } from '@/lib/google/gsc-genai';
import { buildGenAiDisplacement, selectDisplacementCandidates } from '@/lib/google/genai-displacement';
import { addDisplacementTips } from '@/lib/genai-displacement-tips';
import { ProjectDashboardData, TOP_QUERIES_DATA_VERSION, ChartEntry, ApiErrorStatus, ConvertingPageData, LandingPageQueries, PromptTrackingResult, PromptTrackingPrevious } from '@/lib/dashboard-shared';
import type { GoogleGenAiPerformanceData } from '@/lib/dashboard-shared';
import type { TopQueryData, ChartPoint } from '@/types/dashboard';
import { getDemoAnalyticsData } from '@/lib/demo-data';
import { fetchWeatherData, weatherMapToObject } from '@/lib/weather';
import { attachDashboardMetricMetadata, extractDashboardMetricValues } from '@/lib/metric-metadata';
import { persistMetricSnapshotsWithClient } from '@/lib/metric-snapshot-store';
import { DASHBOARD_SNAPSHOT_VERSION, readDashboardSnapshot } from '@/lib/sync/dashboard-snapshot';
import { GOOGLE_ADS_CHANNEL_KEY, mergeGoogleAdsChannel } from '@/lib/channel-labels';
import { getReportingWindow } from '@/lib/sync/cache-policy';
import { resolveYearOverYear } from '@/lib/sync/year-over-year';
import { buildShareTrend } from '@/lib/prompt-tracking/share-trend';
import { classifyGoogleApiError } from '@/lib/sync/google-api-error';
import { isDemoProject } from '@/lib/demo-project';
import { requestBudgetOptions, withRequestBudget } from './sync/request-budget';
import { parseGa4PropertyId } from '@/lib/ga4-property-id';
import { logger } from '@/lib/logger';
import { errorFields, getErrorMessage } from '@/lib/errors';
import { readAnalyticsSettings } from '@/lib/vercel-analytics/settings';
import { loadVercelAnalyticsDashboard, toLoaderSeries, type VercelAnalyticsDashboard } from '@/lib/vercel-analytics/dashboard';
import { getShortGoogleError as getShortErrorMessage } from '@/lib/google/ga4-runtime';
import { loadCharlotteForSnapshot } from '@/lib/charlotte/snapshot';
import { normalizeCharlotteTenantId, type CharlotteDashboardData } from '@/lib/charlotte/types';
import { getQueryRows } from './google/gsc-brand-split';
import { getVisitorBreakdown } from './google/ga4-visitor-breakdown';
import { splitBrandBy, type BrandSplitData } from './brand-split';
import type { VisitorBreakdownData } from './visitor-breakdown';
import { getConversionGoalsData } from './google/ga4-conversion-goals';
import { getDailyActivityData } from './google/ga4-daily-activity';
import type { DailyActivityData } from './daily-activity';
import { conversionGoalEventNames, normalizeConversionSetup, type ConversionGoalsData } from './conversion-goals';
import { getYearOverYearPeriod } from './comparison';
import { toPercent, calculateChange, createEmptyGoogleAdsSheetData, normalizePath, addLandingPageConversions, buildLocalSeoData, getBrandKeywordsForUser } from './google-data-helpers';

interface RawApiData {
  clicks: { total: number; daily: ChartPoint[] };
  impressions: { total: number; daily: ChartPoint[] };
  sessions: { total: number; daily: ChartPoint[] };
  totalUsers: { total: number; daily: ChartPoint[] };
  conversions: { total: number; daily: ChartPoint[] };
  engagementRate: { total: number; daily: ChartPoint[] };
  bounceRate: { total: number; daily: ChartPoint[] };
  newUsers: { total: number; daily: ChartPoint[] };
  avgEngagementTime: { total: number; daily: ChartPoint[] };
  paidSearch: { total: number; daily: ChartPoint[] };
}

const INITIAL_DATA: RawApiData = {
  clicks: { total: 0, daily: [] },
  impressions: { total: 0, daily: [] },
  sessions: { total: 0, daily: [] },
  totalUsers: { total: 0, daily: [] },
  conversions: { total: 0, daily: [] },
  engagementRate: { total: 0, daily: [] },
  bounceRate: { total: 0, daily: [] },
  newUsers: { total: 0, daily: [] },
  avgEngagementTime: { total: 0, daily: [] },
  paidSearch: { total: 0, daily: [] }
};

export async function getOrFetchGoogleData(
  user: User,
  dateRange: string,
  forceRefresh = false,
  options: { enqueueIfMissing?: boolean; deadlineAt?: number } = {},
): Promise<ProjectDashboardData | null> {
  if (!forceRefresh) return loadGoogleData(user, dateRange, false, options);
  const deadline = Math.min(options.deadlineAt ?? Infinity, Date.now() + 220_000) - 10_000;
  return withRequestBudget(deadline, () => loadGoogleData(user, dateRange, true, options));
}

async function loadGoogleData(
  user: User,
  dateRange: string,
  forceRefresh = false,
  options: { enqueueIfMissing?: boolean; deadlineAt?: number } = {},
): Promise<ProjectDashboardData | null> {
  if (!user.id) return null;
  const userId = user.id;

  logger.debug(
    `[Google Data Loader] User: ${user.email} | google_ads_sheet_id: ${user.google_ads_sheet_id || '(nicht gesetzt)'}`
  );

  if (isDemoProject(user)) {
    logger.debug('[Google Data Loader] Demo-User erkannt. Lade Demo-Daten...');
    return attachDashboardMetricMetadata(getDemoAnalyticsData(dateRange), dateRange);
  }

  if (!forceRefresh) {
    const snapshot = await readDashboardSnapshot(user, dateRange, {
      enqueueIfStale: true,
      enqueueIfMissing: options.enqueueIfMissing,
      priority: 50,
    });
    logger.debug(`[Google Cache] ${snapshot.data ? '✅ SNAPSHOT' : '⏳ AUSSTEHEND'} für ${user.id}`);
    return snapshot.data;
  }

  logger.debug(`[Google Cache] 🔄 Lade frische Daten für ${user.id}...`);

  const reportingWindow = getReportingWindow(dateRange);
  const startDateStr = reportingWindow.startDate;
  const endDateStr = reportingWindow.endDate;
  const prevStartStr = reportingWindow.previousStartDate;
  const prevEndStr = reportingWindow.previousEndDate;

  let currentData: RawApiData = { ...INITIAL_DATA };
  let prevData: RawApiData = { ...INITIAL_DATA };

  let topQueries: TopQueryData[] = [];
  let topConvertingPages: ConvertingPageData[] = [];
  let aiTraffic: AiTrafficData | undefined;
  let countryData: ChartEntry[] = [];
  let cityData: ChartEntry[] = [];
  let channelData: ChartEntry[] = [];
  let deviceData: ChartEntry[] = [];
  const bingData: any[] = [];
  const apiErrors: ApiErrorStatus = {};
  let landingPageQueries: LandingPageQueries = {};
  let googleAdsData: GoogleAdsData | undefined;
  let googleAdsGa4Supplement: GoogleAdsData['ga4Supplement'];
  let googleGenAi: GoogleGenAiPerformanceData | undefined;
  let promptTracking: PromptTrackingResult | undefined;
  let brandSplit: BrandSplitData | undefined;
  let visitorBreakdown: VisitorBreakdownData | undefined;
  let conversionGoals: ConversionGoalsData | undefined;
  let dailyActivity: DailyActivityData | undefined;
  let currentPaidSearchLoaded = false;

  if (user.gsc_site_url) {
    try {
      const gscRaw = await getSearchConsoleData(user.gsc_site_url, startDateStr, endDateStr);
      currentData = {
        ...currentData,
        clicks: { total: gscRaw.clicks?.total || 0, daily: gscRaw.clicks?.daily || [] },
        impressions: { total: gscRaw.impressions?.total || 0, daily: gscRaw.impressions?.daily || [] }
      };

      const gscPrevRaw = await getSearchConsoleData(user.gsc_site_url, prevStartStr, prevEndStr);
      prevData = {
        ...prevData,
        clicks: { ...prevData.clicks, total: gscPrevRaw.clicks?.total || 0 },
        impressions: { ...prevData.impressions, total: gscPrevRaw.impressions?.total || 0 }
      };

      topQueries = await getTopQueries(user.gsc_site_url, startDateStr, endDateStr);
      // Derselbe GSC-Call liefert auch den Content-Studio-Kontext. Mehr Queries
      // pro URL erhöhen nur die lokale Auswertung, nicht die API-Last.
      landingPageQueries = await getQueriesByLandingPageObject(user.gsc_site_url, startDateStr, endDateStr, 20);

      try {
        // Vergleich nur, wenn Google für den ganzen Vorzeitraum GenAI-Daten hat (ab 18.05.2026).
        const [genAiFetched, genAiPrevious] = await Promise.all([
          getGoogleGenAiPerformanceData(user.gsc_site_url, startDateStr, endDateStr),
          isGenAiRangeFullyCovered(prevStartStr)
            ? getGoogleGenAiPerformanceData(user.gsc_site_url, prevStartStr, prevEndStr)
            : Promise.resolve(null),
        ]);
        let genAiCurrent = genAiFetched;
        // Schutz: Liefert die API mit scope dieselbe Summe wie ohne, wurde scope ignoriert.
        // Dann lieber nichts zeigen als die Gesamtzahlen als KI-Zahlen auszugeben.
        const gscImpressionsTotal = gscRaw.impressions?.total || 0;
        if (
          genAiCurrent.status === 'available'
          && !genAiCurrent.availableFrom
          && gscImpressionsTotal > 0
          && genAiCurrent.totalImpressions === gscImpressionsTotal
        ) {
          console.error('[Google GenAI] scope=generativeAi liefert die Gesamtsumme, Daten verworfen.');
          apiErrors.genAi = 'GenAI-Abfrage lieferte Gesamtzahlen (scope ignoriert)';
          genAiCurrent = emptyGoogleGenAiPerformance(
            'api_unsupported',
            'Google hat die Zahlen zu KI-Antworten für diese Website gerade nicht getrennt geliefert. Beim nächsten Abgleich versuchen wir es erneut.',
          );
        }
        const canCompare = genAiCurrent.status !== 'api_unsupported'
          && genAiPrevious !== null
          && genAiPrevious.status !== 'api_unsupported';
        googleGenAi = {
          ...genAiCurrent,
          impressionsChange: canCompare
            ? calculateChange(genAiCurrent.totalImpressions, genAiPrevious.totalImpressions)
            : undefined,
          clicksChange: canCompare
            ? calculateChange(genAiCurrent.totalClicks ?? 0, genAiPrevious.totalClicks ?? 0)
            : undefined,
        };

        // KI-Verdrängungs-Check: nur mit vollständigem Vorzeitraum und Seitenzahlen beider Zeiträume.
        if (canCompare && genAiCurrent.status === 'available' && genAiCurrent.topPages.length > 0) {
          try {
            const candidates = selectDisplacementCandidates(genAiCurrent.topPages, genAiPrevious.topPages);
            if (candidates.length > 0) {
              const [overall, overallPrevious] = await Promise.all([
                getGscPageTotals(user.gsc_site_url, candidates, startDateStr, endDateStr),
                getGscPageTotals(user.gsc_site_url, candidates, prevStartStr, prevEndStr),
              ]);
              const displacement = buildGenAiDisplacement({
                genAiPages: genAiCurrent.topPages.filter((page) => candidates.includes(page.key)),
                genAiPagesPrevious: genAiPrevious.topPages,
                overall,
                overallPrevious,
              });
              displacement.items = await addDisplacementTips(displacement.items, landingPageQueries, user.domain);
              googleGenAi.displacement = displacement;
            } else {
              googleGenAi.displacement = { items: [], checkedPages: 0 };
            }
          } catch (e: unknown) {
            console.warn('[KI-Verdrängung] Fehler (ignoriert):', e);
          }
        }
      } catch (e: unknown) {
        console.warn('[Google GenAI] Fehler (ignoriert):', e);
        apiErrors.genAi = errorFields(e).message || 'Google GenAI Report nicht verfügbar';
      }

      const manualGenAi = normalizeManualGoogleGenAiData(user.google_genai_manual_data);
      // Manueller Export nur noch als Notlösung, wenn die API selbst fehlschlägt.
      // Liefert sie keine Zeilen, hatte die Website schlicht keine KI-Einblendungen.
      if (manualGenAi && (!googleGenAi || googleGenAi.status === 'api_unsupported')) {
        googleGenAi = manualGenAi;
        logger.info('[Google GenAI] Nutze manuellen GSC-Export-Fallback.');
      }

      // Marken-Begriffe für Fragen-Radar und Marken-Aufteilung der Klicks (einmal laden)
      let brandKeywords: string[] | null = null;
      let autoDetected = false;
      try {
        ({ keywords: brandKeywords, autoDetected } = await getBrandKeywordsForUser(user, startDateStr, endDateStr));
      } catch (e) {
        console.warn('[Brand Keywords] Fehler (ignoriert):', e);
      }

      try {
        const keywordsSource = brandKeywords?.length ? (autoDetected ? 'auto-detected' : 'configured') : 'domain-heuristic';
        if (brandKeywords?.length || user.domain) {
          const currentRows = await getQueryRows(user.gsc_site_url, startDateStr, endDateStr);
          brandSplit = {
            current: splitBrandBy(currentRows, 'clicks', gscRaw.clicks?.total || 0, user.domain, brandKeywords),
            keywordsSource,
            impressions: {
              current: splitBrandBy(currentRows, 'impressions', gscRaw.impressions?.total || 0, user.domain, brandKeywords),
            },
          };
          try {
            const previousRows = await getQueryRows(user.gsc_site_url, prevStartStr, prevEndStr);
            brandSplit.previous = splitBrandBy(previousRows, 'clicks', gscPrevRaw.clicks?.total || 0, user.domain, brandKeywords);
            if (brandSplit.impressions) brandSplit.impressions.previous = splitBrandBy(previousRows, 'impressions', gscPrevRaw.impressions?.total || 0, user.domain, brandKeywords);
          } catch (e) {
            console.warn('[Marken-Aufteilung] Vorperiode fehlgeschlagen (ignoriert):', e);
          }
        }
      } catch (e) {
        console.warn('[Marken-Aufteilung] Fehler (ignoriert):', e);
      }

      try {
        const totalImpressionsAll = gscRaw.impressions?.total || 0;
        const totalImpressionsAllPrev = gscPrevRaw.impressions?.total || 0;

        promptTracking = await getPromptLikeQueries(
          user.gsc_site_url, startDateStr, endDateStr,
          user.domain ?? undefined,
          brandKeywords,
          totalImpressionsAll, DEFAULT_PROMPT_TRACKING_MIN_WORDS
        );

        try {
          const prevPt = await getPromptLikeQueries(
            user.gsc_site_url, prevStartStr, prevEndStr,
            user.domain ?? undefined,
            brandKeywords,
            totalImpressionsAllPrev, DEFAULT_PROMPT_TRACKING_MIN_WORDS
          );
          const previous: PromptTrackingPrevious = {
            totalQueries: prevPt.totals.totalQueries,
            totalImpressions: prevPt.totals.totalImpressions,
            totalClicks: prevPt.totals.totalClicks,
            sharePercent: prevPt.totals.sharePercent,
          };
          promptTracking = { ...promptTracking, previous };
        } catch (e) {
          console.warn('[Prompt Tracking] Vorperiode fehlgeschlagen (ignoriert):', e);
        }

        const shareTrend = buildShareTrend(
          gscRaw.impressions?.daily || [],
          promptTracking.trend || [],
          reportingWindow.days
        );
        // Loader weiß, ob Keywords gerade auto-detected wurden (überschreibt die
        // 'configured'-Vermutung der Patch-Funktion in google-api).
        const finalBrandSource: 'configured' | 'auto-detected' | 'domain-heuristic' | 'none' =
          autoDetected ? 'auto-detected' : (promptTracking.brandKeywordsSource ?? 'none');
        promptTracking = {
          ...promptTracking,
          shareTrend,
          brandKeywordsSource: finalBrandSource,
        };

        logger.debug(
          `[Prompt Tracking] ✅ ${promptTracking.totals.totalQueries} Queries ` +
          `(${promptTracking.totals.sharePercent.toFixed(1)} % Anteil, ` +
          `${promptTracking.totals.brandedImpressionShare.toFixed(1)} % Brand-Impressions` +
          `${autoDetected ? ' – auto-detected' : ''}, ` +
          `Geo ${promptTracking.totals.geoImpressionShare.toFixed(1)} % Impressions, ` +
          `Top-Frage: ${promptTracking.totals.dominantQuestionType})`
        );
      } catch (e) {
        console.warn('[Prompt Tracking] Fehler (ignoriert):', e);
      }
    } catch (e: unknown) {
      console.error('[GSC Error]', e);
      apiErrors.gsc = errorFields(e).message || 'GSC Fehler';
    }
  }

  const analytics = readAnalyticsSettings(user);
  let vercelData: VercelAnalyticsDashboard | undefined;
  const ga4Property = parseGa4PropertyId(user.ga4_property_id);
  if (analytics.source === 'vercel') {
    try {
      vercelData = await loadVercelAnalyticsDashboard(analytics, { since: startDateStr, until: endDateStr }, { since: prevStartStr, until: prevEndStr });
      const series = toLoaderSeries(vercelData);
      currentData = { ...currentData, ...series.current };
      prevData = { ...prevData, ...series.previous };
      ({ aiTraffic, channelData, countryData, deviceData, topConvertingPages } = vercelData);
      topQueries = addLandingPageConversions(topQueries, topConvertingPages);
    } catch (e) { apiErrors.ga4 = getErrorMessage(e); console.warn('[Vercel Analytics]', apiErrors.ga4); }
  } else if (!ga4Property.ok) {
    // Ohne gültige ID nicht bei Google anfragen; GSC-Daten werden trotzdem gespeichert.
    console.warn(`[GA4] ${ga4Property.message}`);
    apiErrors.ga4 = ga4Property.message;
  } else if (ga4Property.value) {
    try {
      const propertyId = ga4Property.value;

      // GA4 drosselt parallele Reports pro Property hart und große Date-Trends
      // laufen leicht in Timeouts. Deshalb sequenziell laden: aktuelle Periode
      // zuerst, Vorperiode danach isoliert.
      const gaCurrent = await getAnalyticsData(propertyId, startDateStr, endDateStr);
      currentData = {
        ...currentData,
        sessions: gaCurrent.sessions, totalUsers: gaCurrent.totalUsers,
        conversions: gaCurrent.conversions, engagementRate: gaCurrent.engagementRate,
        bounceRate: gaCurrent.bounceRate, newUsers: gaCurrent.newUsers,
        avgEngagementTime: gaCurrent.avgEngagementTime
      };

      try {
        currentData.paidSearch = await getPaidSearchData(propertyId, startDateStr, endDateStr);
        currentPaidSearchLoaded = true;
      } catch (paidSearchError) {
        console.warn('[GA4] Paid Search Trend nicht verfügbar:', getShortErrorMessage(paidSearchError));
      }

      try {
        const gaPrevious = await getAnalyticsData(propertyId, prevStartStr, prevEndStr);
        prevData = {
          ...prevData,
          sessions: gaPrevious.sessions, totalUsers: gaPrevious.totalUsers,
          conversions: gaPrevious.conversions, engagementRate: gaPrevious.engagementRate,
          bounceRate: gaPrevious.bounceRate, newUsers: gaPrevious.newUsers,
          avgEngagementTime: gaPrevious.avgEngagementTime
        };
        try {
          prevData.paidSearch = await getPaidSearchData(propertyId, prevStartStr, prevEndStr);
        } catch (paidSearchError) {
          console.warn('[GA4] Paid Search Vorperiode nicht verfügbar:', getShortErrorMessage(paidSearchError));
        }
      } catch (previousError) {
        console.warn(
          '[GA4] Vorperiode fehlgeschlagen (ignoriert, Veränderungen evtl. ungenau):',
          getShortErrorMessage(previousError)
        );
      }

      try { aiTraffic = await getAiTrafficData(propertyId, startDateStr, endDateStr, { startDate: prevStartStr, endDate: prevEndStr }); }
      catch (e) { console.warn('[AI Traffic] Fehler (ignoriert):', getShortErrorMessage(e)); }

      // Aufteilung in den Kacheln Neue Besucher (erster Kanal) und Besucher (Gerät)
      try {
        visitorBreakdown = await getVisitorBreakdown(
          propertyId,
          { startDate: startDateStr, endDate: endDateStr },
          { startDate: prevStartStr, endDate: prevEndStr },
        );
      } catch (e) { console.warn('[Besucher-Aufteilung] Fehler (ignoriert):', getShortErrorMessage(e)); }

      try {
        const rawPages = await getTopConvertingPages(propertyId, startDateStr, endDateStr);
        const configuredLocationPaths = Array.isArray(user.project_locations)
          ? user.project_locations
              .flatMap((location) => Array.isArray(location?.landingPages) ? location.landingPages : [])
              .map((path: unknown) => normalizePath(String(path || '')))
              .filter(Boolean)
          : [];
        const localSeoPages = configuredLocationPaths.length > 0
          ? await getLandingPageMetricsForPaths(propertyId, startDateStr, endDateStr, configuredLocationPaths)
          : [];
        let gscCtrData = new Map<string, number>();
        if (user.gsc_site_url) {
          gscCtrData = await getGscPageCtr(user.gsc_site_url, startDateStr, endDateStr);
        }
        const pageMap = new Map<string, ConvertingPageData>();
        [...rawPages, ...localSeoPages].forEach((p) => {
          const normalizedPath = normalizePath(p.path || '');
          if (!normalizedPath || pageMap.has(normalizedPath)) return;
          pageMap.set(normalizedPath, {
            path: p.path,
            conversions: p.conversions,
            conversionRate: typeof p.conversionRate === 'string' ? parseFloat(p.conversionRate) : Number(p.conversionRate),
            engagementRate: p.engagementRate,
            sessions: p.sessions,
            newUsers: p.newUsers,
            ctr: gscCtrData.get(p.path)
          });
        });
        topConvertingPages = Array.from(pageMap.values());
        topQueries = addLandingPageConversions(topQueries, topConvertingPages);
      } catch (e) { console.warn('[GA4] Konnte Top-Pages nicht laden:', getShortErrorMessage(e)); }

      try {
        const rawCountry = await getGa4DimensionReport(propertyId, startDateStr, endDateStr, 'country');
        const rawCity = await getGa4DimensionReport(propertyId, startDateStr, endDateStr, 'city');
        const rawChannel = await getGa4DimensionReport(propertyId, startDateStr, endDateStr, 'sessionDefaultChannelGroup');
        const rawDevice = await getGa4DimensionReport(propertyId, startDateStr, endDateStr, 'deviceCategory');
        countryData = rawCountry.map((item, index) => ({ ...item, fill: `hsl(var(--chart-${(index % 5) + 1}))` }));
        cityData = rawCity.map((item, index) => ({ ...item, fill: `hsl(var(--chart-${(index % 5) + 1}))` }));
        channelData = rawChannel.map((item, index) => ({ ...item, fill: `hsl(var(--chart-${(index % 5) + 1}))` }));
        // Ersatz, wenn die Tagesreihe fehlt: Summe der Kanäle der Google-Anzeigen
        const googleAdsSessions = rawChannel
          .filter((item) => mergeGoogleAdsChannel(item.name) === GOOGLE_ADS_CHANNEL_KEY)
          .reduce((sum, item) => sum + item.value, 0);
        if (googleAdsSessions > 0 && (!currentPaidSearchLoaded || currentData.paidSearch.total === 0)) {
          currentData.paidSearch = {
            total: googleAdsSessions,
            daily: currentData.paidSearch.daily,
          };
        }
        deviceData = rawDevice.map((item, index) => ({ ...item, fill: `hsl(var(--chart-${(index % 5) + 1}))` }));
      } catch (e) { console.warn('[GA4 Dimensions] Fehler (ignoriert):', getShortErrorMessage(e)); }

      // Abschlüsse & Anfragen: nur mit Zuordnung im Admin-Bereich (Migration 026).
      const conversionSetup = normalizeConversionSetup(user.conversion_setup);
      if (conversionSetup) {
        try {
          const previousYear = getYearOverYearPeriod({ from: startDateStr, to: endDateStr });
          conversionGoals = await getConversionGoalsData(propertyId, conversionSetup, {
            current: { startDate: startDateStr, endDate: endDateStr },
            previous: { startDate: prevStartStr, endDate: prevEndStr },
            previousYear: { startDate: previousYear.from, endDate: previousYear.to },
          }, {
            // Mit eigenem Bereich Google Ads ohne Besuche über Google-Anzeigen: Das Dashboard rechnet die
            // Conversions aus Google Ads dazu, sonst zählten sie doppelt.
            excludeGoogleAds: user.settings_show_google_ads === true,
          }) ?? undefined;
        } catch (e) { console.warn('[Abschlüsse] Fehler (ignoriert):', getShortErrorMessage(e)); }
      }

      // „Wann kommen Ihre Besucher?“: immer 26 Wochen, unabhängig vom gewählten Zeitraum.
      try {
        dailyActivity = await getDailyActivityData(propertyId, endDateStr, conversionSetup, {
          excludeGoogleAds: user.settings_show_google_ads === true,
        });
      } catch (e) { console.warn('[Tageswerte] Fehler (ignoriert):', getShortErrorMessage(e)); }

      if (!user.google_ads_sheet_id) {
        try {
          // Wie in „Abschlüsse & Anfragen“: nur die festgelegten Abschlüsse zählen als Conversions.
          googleAdsData = await getGoogleAdsReport(propertyId, startDateStr, endDateStr, {
            goalEvents: conversionGoalEventNames(normalizeConversionSetup(user.conversion_setup)),
          });
        }
        catch (e) { apiErrors.googleAds = getShortErrorMessage(e); }
      } else {
        // Sheet bleibt Hauptquelle; GA4 liefert Sitzungen und den Admin-Abgleich.
        try { googleAdsGa4Supplement = await getGoogleAdsGa4Supplement(propertyId, startDateStr, endDateStr); }
        catch (e) { console.warn('[Google Ads GA4-Ergänzung] Fehler (ignoriert):', getShortErrorMessage(e)); }
      }
    } catch (e: unknown) {
      const message = getShortErrorMessage(e);
      console.warn('[GA4] Basisdaten nicht verfügbar:', message);
      apiErrors.ga4 = message || 'GA4 Fehler';
    }
  }

  if (user.google_ads_sheet_id) {
    const sheetId = user.google_ads_sheet_id.trim();
    googleAdsData = createEmptyGoogleAdsSheetData(sheetId, startDateStr, endDateStr);
    try { googleAdsData = await getGoogleAdsFromSheet(sheetId, startDateStr, endDateStr); }
    catch (e: unknown) {
      const message = getShortErrorMessage(e);
      console.warn('[Google Ads Sheet] Fehler:', message);
      apiErrors.googleAds = message || 'Google Ads Sheet nicht verfügbar';
    }
  }

  if (apiErrors.googleAds) {
    const { rows } = await sql`
      SELECT data->'googleAdsData' AS ads, last_fetched FROM google_data_cache
      WHERE user_id = ${userId}::uuid AND date_range = ${dateRange} LIMIT 1
    `;
    const previous = rows[0]?.ads as GoogleAdsData | undefined;
    const sameSource = user.google_ads_sheet_id
      ? previous?.source === 'sheet' && previous.configuredSheetId === user.google_ads_sheet_id.trim()
      : previous && previous.source !== 'sheet';
    // Ohne passenden Vorstand bleibt der leere Sheet-Platzhalter stehen, damit der
    // Snapshot zur konfigurierten Sheet-ID passt.
    if (previous && sameSource) {
      googleAdsData = { ...previous, fetchedAt: previous.fetchedAt ?? new Date(rows[0].last_fetched).toISOString() };
    }
    if (googleAdsData?.source === 'sheet' && googleAdsGa4Supplement) {
      googleAdsData = { ...googleAdsData, ga4Supplement: googleAdsGa4Supplement };
    }
  } else if (googleAdsData) {
    googleAdsData = { ...googleAdsData, reportStartDate: startDateStr, reportEndDate: endDateStr,
      fetchedAt: googleAdsData.fetchedAt ?? new Date().toISOString(),
      ...(googleAdsData.source === 'sheet' && googleAdsGa4Supplement ? { ga4Supplement: googleAdsGa4Supplement } : {}) };
  }

  // Charlotte-Chatbot: nur Zahlen in den Snapshot; die Fragetexte legt loadCharlotteForSnapshot getrennt ab.
  let charlotte: CharlotteDashboardData | undefined;
  const charlotteTenantId = normalizeCharlotteTenantId(user.charlotte_tenant_id);
  if (charlotteTenantId) {
    const result = await loadCharlotteForSnapshot({
      projectId: userId, tenantId: charlotteTenantId, dateRange, from: startDateStr, to: endDateStr,
    });
    charlotte = result.data;
    if (result.error) {
      console.warn('[Charlotte] Fehler:', result.error);
      apiErrors.charlotte = result.error;
    }
  }

  // Bing Webmaster wird nicht mehr abgerufen: Die Daten erscheinen nirgends im Dashboard.

  let weatherData: Record<string, import('@/lib/weather').DailyWeather> = {};
  try {
    const weatherMap = await fetchWeatherData(user.domain, startDateStr, endDateStr);
    weatherData = weatherMapToObject(weatherMap);
  } catch (e) { console.warn('[Weather] Fetch fehlgeschlagen (ignoriert):', e); }

  const aiTrafficPercentage = (aiTraffic && currentData.sessions.total > 0)
    ? (aiTraffic.totalSessions / currentData.sessions.total) * 100 : 0;

  const freshData: ProjectDashboardData = {
    reportingPeriod: { from: startDateStr, to: endDateStr },
    // previous: Wert der Vorperiode, damit die Karten ihn nicht aus der Änderung zurückrechnen müssen.
    kpis: {
      clicks: { value: currentData.clicks.total, change: calculateChange(currentData.clicks.total, prevData.clicks.total), previous: prevData.clicks.total },
      impressions: { value: currentData.impressions.total, change: calculateChange(currentData.impressions.total, prevData.impressions.total), previous: prevData.impressions.total },
      sessions: {
        value: currentData.sessions.total,
        change: calculateChange(currentData.sessions.total, prevData.sessions.total),
        previous: prevData.sessions.total,
        aiTraffic: aiTraffic ? { value: aiTraffic.totalSessions, percentage: aiTrafficPercentage } : undefined
      },
      totalUsers: { value: currentData.totalUsers.total, change: calculateChange(currentData.totalUsers.total, prevData.totalUsers.total), previous: prevData.totalUsers.total },
      conversions: { value: currentData.conversions.total, change: calculateChange(currentData.conversions.total, prevData.conversions.total), previous: prevData.conversions.total },
      engagementRate: { value: toPercent(currentData.engagementRate.total), change: calculateChange(currentData.engagementRate.total, prevData.engagementRate.total), previous: toPercent(prevData.engagementRate.total) },
      bounceRate: { value: toPercent(currentData.bounceRate.total), change: calculateChange(currentData.bounceRate.total, prevData.bounceRate.total), previous: toPercent(prevData.bounceRate.total) },
      newUsers: { value: currentData.newUsers.total, change: calculateChange(currentData.newUsers.total, prevData.newUsers.total), previous: prevData.newUsers.total },
      avgEngagementTime: { value: currentData.avgEngagementTime.total, change: calculateChange(currentData.avgEngagementTime.total, prevData.avgEngagementTime.total), previous: prevData.avgEngagementTime.total },
      genAiImpressions: { value: googleGenAi?.totalImpressions || 0, change: googleGenAi?.impressionsChange || 0 },
      paidSearch: { value: currentData.paidSearch.total, change: calculateChange(currentData.paidSearch.total, prevData.paidSearch.total), previous: prevData.paidSearch.total }
    },
    charts: {
      clicks: currentData.clicks.daily || [],
      impressions: currentData.impressions.daily || [],
      sessions: currentData.sessions.daily || [],
      totalUsers: currentData.totalUsers.daily || [],
      conversions: currentData.conversions.daily || [],
      engagementRate: currentData.engagementRate.daily || [],
      bounceRate: currentData.bounceRate.daily || [],
      newUsers: currentData.newUsers.daily || [],
      avgEngagementTime: currentData.avgEngagementTime.daily || [],
      genAiImpressions: (googleGenAi?.trend || []).map(point => ({ date: point.date, value: point.impressions })),
      paidSearch: currentData.paidSearch.daily || []
    },
    topQueries,
    topQueriesDataVersion: TOP_QUERIES_DATA_VERSION,
    landingPageQueries,
    topConvertingPages,
    localSeo: buildLocalSeoData(user.project_locations, topQueries, topConvertingPages, cityData),
    aiTraffic, countryData, channelData, deviceData,
    bingData, weatherData, googleAdsData, googleGenAi, promptTracking,
    ...(brandSplit ? { brandSplit } : {}),
    ...(visitorBreakdown ? { visitorBreakdown } : {}),
    ...(conversionGoals ? { conversionGoals } : {}),
    ...(dailyActivity ? { dailyActivity } : {}),
    ...(charlotte ? { charlotte } : {}),
    analyticsSource: analytics.source,
    ...(vercelData ? { vercelAnalytics: { pageviews: { value: vercelData.current.pageviews.total, change: calculateChange(vercelData.current.pageviews.total, vercelData.previous.pageviews) }, pageviewsDaily: vercelData.current.pageviews.daily, conversionsConfigured: vercelData.conversionsConfigured } } : {}),
    apiErrors: Object.keys(apiErrors).length > 0 ? apiErrors : undefined,
    snapshotVersion: DASHBOARD_SNAPSHOT_VERSION,
  };

  // ════════════════════════════════════════════════════════════════════
  // Cache-Write nur bei "sauberem" Ergebnis.
  // Kritische Fehler (GSC/GA4) bedeuten i.d.R. genullte KPIs – diese NICHT
  // persistieren, sonst überschreibt ein transienter 502-Blip den letzten
  // guten Eintrag und der Kunde sieht stunden-/tagelang Nullen.
  // Nicht-kritische Quellen (Bing, Ads, Weather) sind hier bewusst egal.
  // ════════════════════════════════════════════════════════════════════
  const blockingSources = (['gsc', 'ga4'] as const).filter((source) => {
    const raw = apiErrors[source];
    return raw ? classifyGoogleApiError(raw).blocksSnapshotWrite : false;
  });
  const hasCriticalErrors = blockingSources.length > 0;

  // Vorjahr: gespeicherten Block wiederverwenden, solange Zeitraum und Quellen gleich sind.
  // Bei kritischen Fehlern wird nichts gespeichert, also auch nichts nachgeladen.
  const yearOverYear = await resolveYearOverYear(userId, dateRange, !hasCriticalErrors, {
    window: reportingWindow, gscSiteUrl: user.gsc_site_url, analyticsSource: analytics.source,
    ga4PropertyId: ga4Property.ok ? ga4Property.value : null,
  });

  const synchronizedAt = new Date().toISOString();
  const enrichedFreshData = attachDashboardMetricMetadata(
    yearOverYear ? { ...freshData, yearOverYear } : freshData,
    dateRange,
    synchronizedAt,
  );

  if (!hasCriticalErrors) {
    requestBudgetOptions();
    const client = await sql.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO google_data_cache (user_id, date_range, data, last_fetched)
         VALUES ($1::uuid, $2, $3::jsonb, NOW())
         ON CONFLICT (user_id, date_range)
         DO UPDATE SET data = EXCLUDED.data, last_fetched = NOW()`,
        [userId, dateRange, JSON.stringify(enrichedFreshData)],
      );
      await persistMetricSnapshotsWithClient(
        client,
        userId,
        dateRange,
        extractDashboardMetricValues(enrichedFreshData),
        enrichedFreshData.metricMetadata ?? {},
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      console.error('[Cache Write Error]', error);
      throw error;
    } finally {
      client.release();
    }
  } else {
    console.warn('[Cache Write] Übersprungen wegen behebbarer API-Fehler:', blockingSources, apiErrors);
  }

  return enrichedFreshData;
}
