// src/app/(app)/demo-anwalt/demo-ranges.ts
// Demo-Daten je Zeitraum. Basis sind die 30 Tage aus demo-dashboard-data.ts (unverändert für „30 Tage“).
// Für 3 bis 24 Monate wird der Tagesverlauf nach hinten fortgeschrieben: Vor dem Relaunch war die
// Kanzlei kleiner, Interaktion etwas schwächer, KI-Traffic gab es kaum. KPIs, Veränderung zur
// Vorperiode, Vorjahr, Tabellen, Fragen-Radar und KI-Traffic werden daraus hochgerechnet.
// Alles deterministisch (keine Zufallszahlen), damit jeder Besucher dieselben Werte sieht.
import type { DateRangeOption } from '@/types/date-range';
import type { ChartPoint, LocalSeoData, ProjectDashboardData } from '@/lib/dashboard-shared';
import type { AiTrafficExtendedData } from '@/lib/ai-traffic-v2/types';
import type { ConversionGoalItem, ConversionGoalsData } from '@/lib/conversion-goals';
import { buildDemoYearOverYear } from '@/lib/demo-year-over-year';
import { DEMO_PREVIOUS_YEAR, demoData, demoSnapshot } from './demo-dashboard-data';
import { DEMO_START, demoAiTrafficExtended } from './demo-extras';
import { buildDemoPromptTracking } from './demo-prompt-tracking';
import { buildDemoCharlotte } from './demo-charlotte';
import { getDemoDailyActivity } from './demo-daily-activity';

const DAY = 24 * 60 * 60 * 1000;

/** Tage je Zeitraum (wie die echten Abfragen ungefähr: Monate × 30,4 Tage). */
export const DEMO_RANGE_DAYS: Record<DateRangeOption, number> = {
  '30d': 30,
  '3m': 91,
  '6m': 182,
  '12m': 365,
  '18m': 547,
  '24m': 730,
};

type Kpis = NonNullable<ProjectDashboardData['kpis']>;
type Charts = NonNullable<ProjectDashboardData['charts']>;
type KpiKey = keyof Kpis & keyof Charts;

const KPI_KEYS: KpiKey[] = [
  'clicks', 'impressions', 'sessions', 'totalUsers', 'newUsers', 'conversions',
  'engagementRate', 'bounceRate', 'avgEngagementTime', 'paidSearch',
];

// Raten: vor dem Relaunch etwas schlechter (Interaktion niedriger, Absprünge höher)
const RATE_DRIFT: Partial<Record<KpiKey, number>> = { engagementRate: -0.1, bounceRate: 0.18, avgEngagementTime: -0.15 };

/** Fester Pseudo-Zufall zwischen 0 und 1. */
function noise(index: number, salt: number) {
  const x = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}

function round1(value: number) {
  return Math.round(value * 10) / 10;
}

function isRate(key: KpiKey) {
  return key in RATE_DRIFT;
}

/** Tageswert d Tage vor dem ersten Tag der 30-Tage-Basis (d ≥ 1). */
function olderValue(key: KpiKey, first: number, d: number, salt: number) {
  const drift = RATE_DRIFT[key];
  if (drift !== undefined) {
    const value = first * (1 + drift * (1 - Math.exp(-d / 180))) * (1 + (noise(d, salt) - 0.5) * 0.06);
    return key === 'avgEngagementTime' ? Math.round(value) : round1(value);
  }
  // Wachstum seit dem Relaunch: weiter zurück flacht es auf rund 40 % des heutigen Startniveaus ab.
  const level = first * (0.42 + 0.58 * Math.exp(-d / 160));
  const weekday = new Date(DEMO_START - d * DAY).getUTCDay();
  const week = weekday === 0 ? 0.72 : weekday === 6 ? 0.8 : 1.08;
  return Math.max(0, Math.round(level * week * (0.85 + noise(d, salt) * 0.3)));
}

/** Verlauf über `days` Tage, der mit der 30-Tage-Basis endet. */
function extendSeries(key: KpiKey, base: ChartPoint[], days: number, salt: number): ChartPoint[] {
  if (days <= base.length) return base.slice(-days);
  const first = base[0].value;
  const extra = days - base.length;
  const older = Array.from({ length: extra }, (_, k) => {
    const d = extra - k;
    return { date: base[0].date - d * DAY, value: olderValue(key, first, d, salt) };
  });
  return [...older, ...base];
}

function scaleBy<T extends number | undefined>(value: T, factor: number): T {
  return (value === undefined ? value : Math.round(value * factor)) as T;
}

type BrandSplit = NonNullable<ProjectDashboardData['brandSplit']>;

/** Aufteilung der Demo-Klicks auf andere Summen umlegen; Rundungsrest landet bei „nicht genannt“ */
function scaleBrandSplitCounts(base: BrandSplit['current'], total: number): BrandSplit['current'] {
  const baseTotal = base.brand + base.topic + base.hidden;
  const brand = Math.round((base.brand / baseTotal) * total);
  const topic = Math.round((base.topic / baseTotal) * total);
  return { brand, topic, hidden: Math.max(0, total - brand - topic) };
}

const previousOf = (kpi: { value: number; change: number }) => Math.round(kpi.value / (1 + kpi.change / 100));

function scaleBrandSplit(
  base: BrandSplit | undefined,
  clicks: Kpis['clicks'] | undefined,
  impressions: Kpis['impressions'] | undefined,
): BrandSplit | undefined {
  if (!base || !clicks?.value || !base.previous) return base;
  return {
    ...base,
    current: scaleBrandSplitCounts(base.current, clicks.value),
    previous: scaleBrandSplitCounts(base.previous, previousOf(clicks)),
    ...(base.impressions?.previous && impressions?.value
      ? {
          impressions: {
            current: scaleBrandSplitCounts(base.impressions.current, impressions.value),
            previous: scaleBrandSplitCounts(base.impressions.previous, previousOf(impressions)),
          },
        }
      : {}),
  };
}

type Breakdown = NonNullable<ProjectDashboardData['visitorBreakdown']>;
type BreakdownItems = NonNullable<Breakdown['usersByDevice']>;

/** Demo-Aufteilung im Verhältnis der Kennzahl umlegen (aktuell und Vorperiode getrennt) */
function scaleBreakdownItems(items: BreakdownItems | undefined, base: { value: number; change: number } | undefined, kpi: { value: number; change: number } | undefined): BreakdownItems | undefined {
  if (!items || !base?.value || !kpi?.value) return items;
  const factor = kpi.value / base.value;
  const previousFactor = previousOf(kpi) / previousOf(base);
  return items.map((item) => ({
    ...item,
    current: Math.round(item.current * factor),
    ...(item.previous !== undefined ? { previous: Math.round(item.previous * previousFactor) } : {}),
  }));
}

function scaleVisitorBreakdown(base: Breakdown | undefined, kpis: Kpis): Breakdown | undefined {
  if (!base) return base;
  return {
    newUsersByChannel: scaleBreakdownItems(base.newUsersByChannel, demoSnapshot.kpis?.newUsers, kpis.newUsers),
    usersByDevice: scaleBreakdownItems(base.usersByDevice, demoSnapshot.kpis?.totalUsers, kpis.totalUsers),
  };
}

function scaleLocalSeo(localSeo: LocalSeoData, search: number, sessions: number, conversions: number): LocalSeoData {
  return {
    ...localSeo,
    locations: localSeo.locations.map((location) => ({
      ...location,
      clicks: scaleBy(location.clicks, search),
      impressions: scaleBy(location.impressions, search),
      sessions: scaleBy(location.sessions, sessions),
      newUsers: scaleBy(location.newUsers, sessions),
      conversions: scaleBy(location.conversions, conversions),
      topQueries: location.topQueries.map((query) => ({
        ...query,
        clicks: scaleBy(query.clicks, search),
        impressions: scaleBy(query.impressions, search),
      })),
      topLandingPages: location.topLandingPages.map((page) => ({
        ...page,
        conversions: scaleBy(page.conversions, conversions),
        sessions: scaleBy(page.sessions, sessions),
        newUsers: scaleBy(page.newUsers, sessions),
      })),
    })),
    totals: {
      clicks: scaleBy(localSeo.totals.clicks, search),
      impressions: scaleBy(localSeo.totals.impressions, search),
      sessions: scaleBy(localSeo.totals.sessions, sessions),
      newUsers: scaleBy(localSeo.totals.newUsers, sessions),
      conversions: scaleBy(localSeo.totals.conversions, conversions),
    },
  };
}

// ── KI-Traffic ─────────────────────────────────────────────────

function isoDay(timestamp: number) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

const AI_SOURCE_NAMES = demoAiTrafficExtended.sources.map((source) => source.source);

/** Sitzungen je Quelle und Tag über `days` Tage (endet mit der Basis). KI-Traffic kam erst in den letzten Monaten. */
function aiSeriesBySource(days: number): Map<string, { date: number; sessions: number }[]> {
  const result = new Map<string, { date: number; sessions: number }[]>();
  AI_SOURCE_NAMES.forEach((source, sourceIndex) => {
    const base = demoAiTrafficExtended.trendBySource
      .filter((row) => row.source === source)
      .map((row) => ({ date: Date.parse(`${row.date}T00:00:00Z`), sessions: row.sessions }));
    const startLevel = sum(base.slice(0, 7).map((row) => row.sessions)) / 7;
    const extra = Math.max(0, days - base.length);
    const older = Array.from({ length: extra }, (_, k) => {
      const d = extra - k;
      // Kleine Werte zufällig auf- oder abrunden, damit vereinzelte Besuche aus der Frühzeit sichtbar bleiben
      const level = startLevel * (0.1 + 0.9 * Math.exp(-d / 120)) * (0.4 + noise(d, 40 + sourceIndex) * 1.2);
      const whole = Math.floor(level);
      return { date: base[0].date - d * DAY, sessions: whole + (noise(d, 90 + sourceIndex) < level - whole ? 1 : 0) };
    });
    result.set(source, [...older, ...base].slice(-days));
  });
  return result;
}

function buildAiTrafficExtended(days: number): AiTrafficExtendedData {
  const series = aiSeriesBySource(days * 2);
  const current = new Map([...series].map(([source, rows]) => [source, rows.slice(-days)]));
  const totalsOf = (rows: Map<string, { sessions: number }[]>) =>
    sum([...rows.values()].map((list) => sum(list.map((row) => row.sessions))));
  const totalSessions = totalsOf(current);
  const previousSessions = totalsOf(new Map([...series].map(([source, rows]) => [source, rows.slice(0, -days)])));
  const baseSessions = demoAiTrafficExtended.totalSessions;
  const factor = baseSessions ? totalSessions / baseSessions : 1;

  const sources = demoAiTrafficExtended.sources.map((source) => {
    const sessions = sum((current.get(source.source) ?? []).map((row) => row.sessions));
    const ratio = source.sessions ? sessions / source.sessions : 0;
    const conversions = Math.round(source.conversions * ratio);
    const topLandingPage = source.topLandingPage
      ? { ...source.topLandingPage, sessions: Math.max(1, Math.round(sessions * 0.45)), conversions }
      : source.topLandingPage;
    return {
      ...source,
      sessions,
      users: Math.round(source.users * ratio),
      conversions,
      percentage: totalSessions ? round1((sessions / totalSessions) * 100) : 0,
      conversionRate: sessions ? round1((conversions / sessions) * 100) : 0,
      topPages: topLandingPage ? [topLandingPage] : source.topPages,
      topLandingPage,
    };
  });

  const dates = (current.get(AI_SOURCE_NAMES[0]) ?? []).map((row) => row.date);
  const trend = dates.map((date, index) => {
    const sessions = sum(AI_SOURCE_NAMES.map((source) => current.get(source)?.[index]?.sessions ?? 0));
    return { date: isoDay(date), sessions, users: sessions };
  });
  const trendBySource = AI_SOURCE_NAMES.flatMap((source) =>
    (current.get(source) ?? []).map((row) => ({ date: isoDay(row.date), source, sessions: row.sessions, users: row.sessions })),
  );
  const change = previousSessions ? round1(((totalSessions - previousSessions) / previousSessions) * 100) : 100;

  return {
    ...demoAiTrafficExtended,
    totalSessions,
    totalUsers: sum(sources.map((source) => source.users)),
    totalSessionsChange: change,
    totalUsersChange: round1(change * 0.85),
    conversions: Math.round(demoAiTrafficExtended.conversions * factor),
    sources,
    trend,
    trendBySource,
  };
}

// ── Dashboard-Daten ────────────────────────────────────────────

function buildRange(range: DateRangeOption): { data: ProjectDashboardData; ai: AiTrafficExtendedData } {
  const days = DEMO_RANGE_DAYS[range];
  const kpis: Kpis = { ...demoSnapshot.kpis };
  const charts: Charts = { ...demoSnapshot.charts };
  const factors: Partial<Record<KpiKey, number>> = {};

  KPI_KEYS.forEach((key, salt) => {
    const base = demoSnapshot.charts?.[key];
    const baseKpi = demoSnapshot.kpis?.[key];
    if (!base?.length || !baseKpi) return;
    const doubled = extendSeries(key, base, days * 2, salt + 1);
    const current = doubled.slice(-days);
    const previous = doubled.slice(0, -days);
    charts[key] = current;
    if (isRate(key)) {
      const mean = (list: ChartPoint[]) => sum(list.map((point) => point.value)) / list.length;
      const value = mean(current) * (baseKpi.value / mean(base));
      kpis[key] = {
        ...baseKpi,
        value: key === 'avgEngagementTime' ? Math.round(value) : round1(value),
        change: round1((mean(current) / mean(previous) - 1) * 100),
      };
    } else {
      const total = (list: ChartPoint[]) => sum(list.map((point) => point.value));
      const value = Math.round(total(current) * (baseKpi.value / total(base)));
      factors[key] = value / baseKpi.value;
      kpis[key] = { ...baseKpi, value, change: round1((total(current) / total(previous) - 1) * 100) };
    }
  });

  const search = factors.clicks ?? 1;
  const impressions = factors.impressions ?? search;
  const sessions = factors.sessions ?? 1;
  const conversions = factors.conversions ?? sessions;
  const paid = factors.paidSearch ?? sessions;

  const ai = buildAiTrafficExtended(days);
  const aiLabels = new Map((demoSnapshot.aiTraffic?.topAiSources ?? []).map((row, index) => [AI_SOURCE_NAMES[index], row.source]));

  const ads = demoSnapshot.googleAdsData;
  // Kosten, Klicks und Conversions wachsen mit; CPC und ROAS bleiben gleich.
  const scaleAdsRow = <T extends { cost: number; clicks: number; conversions: number; impressions?: number; sessions?: number; engagedSessions?: number }>(row: T): T => ({
    ...row,
    cost: Math.round(row.cost * paid * 10) / 10,
    clicks: scaleBy(row.clicks, paid),
    impressions: scaleBy(row.impressions, paid),
    conversions: scaleBy(row.conversions, paid),
    sessions: scaleBy(row.sessions, paid),
    engagedSessions: scaleBy(row.engagedSessions, paid),
  });
  const scaleMap = (map: Record<string, number> | undefined) =>
    map ? Object.fromEntries(Object.entries(map).map(([key, value]) => [key, scaleBy(value, paid)])) : map;

  const snapshot: ProjectDashboardData = {
    ...demoSnapshot,
    kpis,
    charts,
    topQueries: demoSnapshot.topQueries?.map((query) => ({
      ...query,
      clicks: scaleBy(query.clicks, search),
      impressions: scaleBy(query.impressions, impressions),
      ...(query.landingPageConversions !== undefined ? { landingPageConversions: scaleBy(query.landingPageConversions, conversions) } : {}),
    })),
    topConvertingPages: demoSnapshot.topConvertingPages?.map((page) => ({
      ...page,
      conversions: scaleBy(page.conversions, conversions),
      sessions: scaleBy(page.sessions, sessions),
      newUsers: scaleBy(page.newUsers, sessions),
    })),
    landingPageQueries: demoSnapshot.landingPageQueries
      ? Object.fromEntries(
          Object.entries(demoSnapshot.landingPageQueries).map(([path, queries]) => [
            path,
            queries.map((query) => ({ ...query, clicks: scaleBy(query.clicks, search), impressions: scaleBy(query.impressions, impressions) })),
          ]),
        )
      : demoSnapshot.landingPageQueries,
    aiTraffic: demoSnapshot.aiTraffic
      ? {
          ...demoSnapshot.aiTraffic,
          totalSessions: ai.totalSessions,
          totalUsers: ai.totalUsers,
          totalSessionsChange: ai.totalSessionsChange,
          totalUsersChange: ai.totalUsersChange,
          sessionsBySource: Object.fromEntries(ai.sources.map((source) => [aiLabels.get(source.source) ?? source.source, source.sessions])),
          topAiSources: ai.sources.map((source) => ({
            source: aiLabels.get(source.source) ?? source.source,
            sessions: source.sessions,
            users: source.users,
            percentage: source.percentage,
          })),
          trend: ai.trend.map((day) => ({ date: Date.parse(`${day.date}T00:00:00Z`), sessions: day.sessions })),
        }
      : demoSnapshot.aiTraffic,
    promptTracking: buildDemoPromptTracking(kpis.impressions?.value ?? 0, charts.impressions ?? [], impressions),
    brandSplit: scaleBrandSplit(demoSnapshot.brandSplit, kpis.clicks, kpis.impressions),
    visitorBreakdown: scaleVisitorBreakdown(demoSnapshot.visitorBreakdown, kpis),
    googleAdsData: ads
      ? {
          ...ads,
          rows: ads.rows.map(scaleAdsRow),
          landingPageRows: ads.landingPageRows?.map(scaleAdsRow),
          campaignRows: ads.campaignRows?.map(scaleAdsRow),
          adGroupRows: ads.adGroupRows?.map(scaleAdsRow),
          adRows: ads.adRows?.map(scaleAdsRow),
          searchQueryRows: ads.searchQueryRows?.map(scaleAdsRow),
          totals: ads.totals ? scaleAdsRow(ads.totals) : ads.totals,
          conversionsByCampaign: scaleMap(ads.conversionsByCampaign),
          conversionsByAdGroup: scaleMap(ads.conversionsByAdGroup),
          conversionsByQuery: scaleMap(ads.conversionsByQuery),
        }
      : ads,
    localSeo: demoSnapshot.localSeo ? scaleLocalSeo(demoSnapshot.localSeo, search, sessions, conversions) : demoSnapshot.localSeo,
    countryData: demoSnapshot.countryData?.map((row) => ({ ...row, value: scaleBy(row.value, sessions) })),
    channelData: demoSnapshot.channelData?.map((row) => ({ ...row, value: scaleBy(row.value, sessions) })),
    deviceData: demoSnapshot.deviceData?.map((row) => ({ ...row, value: scaleBy(row.value, sessions) })),
  };

  // Vorjahr: gleiches Wachstum wie bei den 30 Tagen, Raten wie im Vorjahr.
  const previousYear = Object.fromEntries(
    Object.entries(DEMO_PREVIOUS_YEAR).map(([key, value]) => {
      const factor = factors[key as KpiKey];
      return [key, factor === undefined ? value : Math.round(value * factor)];
    }),
  );

  return {
    data: { ...snapshot, yearOverYear: buildDemoYearOverYear(snapshot, previousYear) },
    ai,
  };
}

// ── Abschlüsse & Anfragen ──────────────────────────────────────

/** Anteil der echten Abschlüsse an den GA4-Conversions der Demo (dort zählen auch Klicks mit). */
const DEMO_GOAL_SHARE = 0.16;
const DEMO_GOALS = [
  {
    label: 'Formular-Anfrage',
    share: 0.77,
    pages: [
      { path: '/familienrecht/scheidung', share: 0.36 },
      { path: '/verkehrsrecht/fuehrerschein-entzug', share: 0.24 },
      { path: '/rechtsanwalt-wien', share: 0.17 },
    ],
  },
  {
    label: 'Terminbuchung',
    share: 0.23,
    pages: [
      { path: '/rechtsanwalt-wien', share: 0.5 },
      { path: '/erbrecht/testament', share: 0.25 },
    ],
  },
];
const DEMO_CONTACTS = [
  { label: 'Klick auf Telefon', share: 0.7 },
  { label: 'Klick auf E-Mail', share: 0.3 },
];
/** Anteil der Abschlüsse über Google-Anzeigen in der Demo */
const DEMO_GOOGLE_ADS_SHARE = 0.17;

const DEMO_GOAL_CHANNELS = [
  { name: 'Organic Search', share: 0.45 },
  { name: 'Direct', share: 0.26 },
  { name: 'AI Assistant', share: 0.11 },
  { name: 'Referral', share: 0.1 },
  { name: 'Organic Social', share: 0.08 },
];

/** Summe auf Anteile verteilen; Rundungsreste bekommen die größten Nachkommastellen. */
function splitByShare(total: number, shares: number[]): number[] {
  const raw = shares.map((share) => total * share);
  const parts = raw.map(Math.floor);
  const rest = total - sum(parts);
  raw
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction)
    .slice(0, rest)
    .forEach(({ index }) => { parts[index] += 1; });
  return parts;
}

/** Tageswerte skalieren, ohne dass Rundung die Summe verschiebt. */
function scaleSeries(series: ChartPoint[], factor: number): ChartPoint[] {
  let running = 0;
  let given = 0;
  return series.map((point) => {
    running += point.value * factor;
    const value = Math.round(running) - given;
    given += value;
    return { date: point.date, value };
  });
}

/**
 * Abschlüsse & Anfragen der Demo-Kanzlei für `days` Tage, abgeleitet aus dem Conversions-Verlauf.
 * Die Veränderung zum Zeitraum davor folgt der Conversions-Kachel (`change` in Prozent).
 */
function buildDemoConversionGoals(days: number, change: number): ConversionGoalsData {
  const base = demoSnapshot.charts?.conversions ?? [];
  const series = extendSeries('conversions', base, days * 2, KPI_KEYS.indexOf('conversions') + 1);
  const daily = scaleSeries(series.slice(-days), DEMO_GOAL_SHARE);
  const current = sum(daily.map((point) => point.value));
  const previous = Math.round(current / (1 + change / 100));
  const previousRaw = series.slice(0, -days);
  const previousDaily = scaleSeries(previousRaw, previous / Math.max(1, sum(previousRaw.map((point) => point.value))));
  const previousYear = Math.round(current * (DEMO_PREVIOUS_YEAR.conversions / (demoSnapshot.kpis?.conversions?.value ?? 1)));

  const items = (list: { label: string; share: number }[], counts: { current: number; previous: number; previousYear: number }): ConversionGoalItem[] => {
    const shares = list.map((item) => item.share);
    const now = splitByShare(counts.current, shares);
    const before = splitByShare(counts.previous, shares);
    const lastYear = splitByShare(counts.previousYear, shares);
    return list.map((item, index) => ({ label: item.label, current: now[index], previous: before[index], previousYear: lastYear[index] }));
  };

  const contactCounts = { current: Math.round(current * 1.2), previous: Math.round(previous * 1.25), previousYear: Math.round(previousYear * 1.3) };
  // Davon über Google-Anzeigen; in der Herkunft als eigener Kanal „Paid Search“.
  const viaAds = { current: Math.round(current * DEMO_GOOGLE_ADS_SHARE), previous: Math.round(previous * DEMO_GOOGLE_ADS_SHARE), previousYear: Math.round(previousYear * DEMO_GOOGLE_ADS_SHARE) };
  const channelValues = splitByShare(current - viaAds.current, DEMO_GOAL_CHANNELS.map((channel) => channel.share));
  const goalItems = items(DEMO_GOALS, { current, previous, previousYear });
  const adsByGoal = splitByShare(viaAds.current, DEMO_GOALS.map((goal) => goal.share));

  return {
    total: { current, previous, previousYear },
    goals: goalItems.map((goal, index) => {
      const pages = DEMO_GOALS[index].pages;
      // Einstiegsseiten: Anteile wie bei der Kanzlei üblich, der Rest verteilt sich auf andere Seiten.
      const counts = pages.map((page) => Math.round(goal.current * page.share));
      return { ...goal, pages: pages.map((page, i) => ({ path: page.path, count: counts[i] })).filter((page) => page.count > 0) };
    }),
    contacts: { ...contactCounts, items: items(DEMO_CONTACTS, contactCounts) },
    daily,
    previousDaily,
    channels: [
      ...DEMO_GOAL_CHANNELS.map((channel, index) => ({ name: channel.name, value: channelValues[index] })),
      { name: 'Paid Search', value: viaAds.current },
    ].sort((a, b) => b.value - a.value),
    googleAds: {
      ...viaAds,
      byGoal: Object.fromEntries(goalItems.map((goal, index) => [goal.label, adsByGoal[index]]).filter(([, value]) => Number(value) > 0)),
    },
  };
}

const conversionGoalsCache = new Map<DateRangeOption, ConversionGoalsData>();

/** Abschlüsse & Anfragen der Demo für den gewählten Zeitraum (auch für den Demo-Bericht). */
export function getDemoConversionGoals(range: DateRangeOption): ConversionGoalsData {
  let data = conversionGoalsCache.get(range);
  if (!data) {
    data = buildDemoConversionGoals(DEMO_RANGE_DAYS[range], getRange(range).data.kpis?.conversions?.change ?? 0);
    conversionGoalsCache.set(range, data);
  }
  return data;
}

const cache = new Map<DateRangeOption, { data: ProjectDashboardData; ai: AiTrafficExtendedData }>();

function getRange(range: DateRangeOption) {
  if (range === '30d') return { data: demoData, ai: demoAiTrafficExtended };
  let entry = cache.get(range);
  if (!entry) {
    entry = buildRange(range);
    cache.set(range, entry);
  }
  return entry;
}

const withCharlotte = new Map<DateRangeOption, ProjectDashboardData>();

/** Dashboard-Daten der Demo für den gewählten Zeitraum (inkl. Charlotte-Chatbot und Abschlüssen & Anfragen). */
export function getDemoData(range: DateRangeOption): ProjectDashboardData {
  let data = withCharlotte.get(range);
  if (!data) {
    data = {
      ...getRange(range).data,
      charlotte: buildDemoCharlotte(DEMO_RANGE_DAYS[range]),
      conversionGoals: getDemoConversionGoals(range),
      dailyActivity: getDemoDailyActivity(
        demoData.charts?.totalUsers ?? [],
        getDemoConversionGoals('30d').daily.reduce((sum, point) => sum + point.value, 0),
      ),
    };
    withCharlotte.set(range, data);
  }
  return data;
}

/** KI-Traffic-Details der Demo für den gewählten Zeitraum. */
export function getDemoAiTrafficExtended(range: DateRangeOption): AiTrafficExtendedData {
  return getRange(range).ai;
}
