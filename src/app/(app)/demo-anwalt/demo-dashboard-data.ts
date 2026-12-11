// src/app/(app)/demo-anwalt/demo-dashboard-data.ts
// Fiktive Dashboard-Daten der öffentlichen Demo (Kanzlei), genutzt von Demo und Demo-Bericht.
import type {
  ConvertingPageData,
  GoogleAdsData,
  ProjectDashboardData,
  TopQueryData,
} from '@/lib/dashboard-shared';
import { DEMO_START, demoAiTrafficExtended, demoLocalSeo, demoWeatherData } from './demo-extras';
import { buildDemoPromptTracking } from './demo-prompt-tracking';
import { buildDemoYearOverYear } from '@/lib/demo-year-over-year';

const DAY = 24 * 60 * 60 * 1000;
const START = DEMO_START;

const AI_SOURCE_LABELS: Record<string, string> = {
  'chatgpt.com': 'ChatGPT',
  'perplexity.ai': 'Perplexity',
  'gemini.google.com': 'Gemini',
  'copilot.microsoft.com': 'Copilot',
  'claude.ai': 'Claude',
};

function trend(values: number[]) {
  return values.map((value, index) => ({
    date: START + index * DAY,
    value,
  }));
}

function aiTrend(values: number[]) {
  return values.map((sessions, index) => ({
    date: START + index * DAY,
    sessions,
  }));
}

// Wie im Loader (addLandingPageConversions): Conversions der zugeordneten Landingpage
function withLandingPageConversions(queries: TopQueryData[], pages: ConvertingPageData[]): TopQueryData[] {
  const byPath = new Map(pages.map((page) => [page.path, page.conversions]));
  return queries.map((query) =>
    query.url && byPath.has(query.url) ? { ...query, landingPageConversions: byPath.get(query.url) } : query,
  );
}

const topConvertingPages: ConvertingPageData[] = [
  { path: '/verkehrsrecht/fuehrerschein-entzug/', conversions: 39, conversionRate: 7.8, engagementRate: 72.4, sessions: 498, newUsers: 344, ctr: 5.6 },
  { path: '/familienrecht/scheidung/', conversions: 34, conversionRate: 6.9, engagementRate: 70.1, sessions: 493, newUsers: 381, ctr: 6.2 },
  { path: '/rechtsanwalt-wien/', conversions: 31, conversionRate: 4.4, engagementRate: 63.8, sessions: 704, newUsers: 552, ctr: 2.6 },
  { path: '/erbrecht/testament/', conversions: 22, conversionRate: 6.1, engagementRate: 69.3, sessions: 361, newUsers: 278, ctr: 5.5 },
  { path: '/strafrecht/', conversions: 18, conversionRate: 5.8, engagementRate: 66.7, sessions: 309, newUsers: 244, ctr: 4.3 },
  { path: '/arbeitsrecht/kuendigung/', conversions: 14, conversionRate: 5.2, engagementRate: 65.9, sessions: 269, newUsers: 211, ctr: 4.7 },
  { path: '/familienrecht/unterhalt/', conversions: 9, conversionRate: 4.9, engagementRate: 64.2, sessions: 184, newUsers: 149, ctr: 5.3 },
];

const googleAdsRows: GoogleAdsData['rows'] = [
  {
    campaign: 'Demo | Rechtsanwalt Wien',
    adGroup: 'Verkehrsrecht',
    adName: 'Fuehrerschein Soforthilfe',
    keyword: 'fuehrerschein entzogen anwalt',
    searchQuery: 'fuehrerschein entzogen anwalt wien',
    landingPage: '/verkehrsrecht/fuehrerschein-entzug/',
    cost: 312.4,
    clicks: 74,
    impressions: 1840,
    cpc: 4.22,
    roas: 6.1,
    conversions: 11,
    sessions: 69,
    engagedSessions: 48,
  },
  {
    campaign: 'Demo | Rechtsanwalt Wien',
    adGroup: 'Familienrecht',
    adName: 'Scheidung Erstberatung',
    keyword: 'scheidungsanwalt wien',
    searchQuery: 'scheidungsanwalt wien erstberatung',
    landingPage: '/familienrecht/scheidung/',
    cost: 428.9,
    clicks: 91,
    impressions: 2210,
    cpc: 4.71,
    roas: 4.8,
    conversions: 14,
    sessions: 86,
    engagedSessions: 61,
  },
  {
    campaign: 'Demo | Rechtsanwalt Wien',
    adGroup: 'Erbrecht',
    adName: 'Testament Beratung',
    keyword: 'erbrecht anwalt wien',
    searchQuery: 'anwalt erbrecht testament wien',
    landingPage: '/erbrecht/testament/',
    cost: 226.3,
    clicks: 43,
    impressions: 1190,
    cpc: 5.26,
    roas: 5.4,
    conversions: 7,
    sessions: 41,
    engagedSessions: 31,
  },
];

const googleAdsData: GoogleAdsData = {
  rows: googleAdsRows,
  landingPageRows: googleAdsRows,
  campaignRows: googleAdsRows,
  adGroupRows: googleAdsRows,
  adRows: googleAdsRows,
  searchQueryRows: googleAdsRows,
  totals: {
    cost: 967.6,
    clicks: 208,
    impressions: 5240,
    avgCpc: 4.65,
    roas: 5.4,
    conversions: 32,
    sessions: 196,
    engagedSessions: 140,
    interactionRate: 3.97,
  },
  conversionsByCampaign: {
    'Demo | Rechtsanwalt Wien': 32,
  },
  conversionsByAdGroup: {
    Verkehrsrecht: 11,
    Familienrecht: 14,
    Erbrecht: 7,
  },
  conversionsByQuery: {
    'fuehrerschein entzogen anwalt wien': 11,
    'scheidungsanwalt wien erstberatung': 14,
    'anwalt erbrecht testament wien': 7,
  },
  source: 'sheet',
};

const impressionsTrend = trend([1120, 1185, 1094, 1260, 1315, 1380, 1440, 1492, 1520, 1588, 1635, 1690, 1722, 1780, 1840, 1905, 1960, 2012, 2070, 2135, 2200, 2260, 2314, 2380, 2445, 2510, 2580, 2640, 2705, 2780]);

export const demoSnapshot: ProjectDashboardData = {
  kpis: {
    clicks: { value: 1848, change: 14.7 },
    impressions: { value: 48210, change: 22.4 },
    sessions: { value: 3216, change: 12.8 },
    totalUsers: { value: 2474, change: 10.5 },
    newUsers: { value: 1986, change: 9.3 },
    conversions: { value: 184, change: 18.9 },
    engagementRate: { value: 67.4, change: 6.2 },
    bounceRate: { value: 32.6, change: -5.4 },
    avgEngagementTime: { value: 104, change: 11.6 },
    paidSearch: { value: 208, change: 16.1 },
  },
  charts: {
    clicks: trend([42, 45, 39, 51, 48, 52, 58, 61, 55, 63, 66, 64, 71, 70, 76, 73, 79, 84, 82, 88, 91, 90, 94, 99, 103, 101, 108, 112, 118, 121]),
    impressions: impressionsTrend,
    sessions: trend([82, 88, 84, 96, 101, 97, 106, 111, 108, 115, 119, 122, 128, 131, 126, 135, 141, 144, 149, 151, 156, 160, 164, 169, 172, 176, 181, 184, 189, 194]),
    totalUsers: trend([61, 66, 64, 72, 76, 73, 80, 82, 81, 87, 91, 92, 96, 99, 97, 103, 107, 111, 114, 116, 119, 123, 126, 129, 132, 136, 139, 142, 146, 151]),
    conversions: trend([4, 5, 4, 6, 5, 7, 6, 8, 7, 8, 9, 8, 10, 9, 11, 10, 12, 12, 11, 13, 14, 13, 15, 16, 15, 17, 18, 18, 19, 20]),
    engagementRate: trend([58, 59, 61, 60, 62, 63, 64, 62, 65, 66, 64, 67, 68, 66, 69, 68, 70, 69, 71, 70, 72, 73, 71, 74, 73, 75, 74, 76, 75, 77]),
    bounceRate: trend([41, 40, 39, 40, 38, 37, 36, 38, 35, 34, 36, 33, 32, 34, 31, 32, 30, 31, 29, 30, 28, 27, 29, 26, 27, 25, 26, 24, 25, 23]),
    newUsers: trend([49, 53, 50, 57, 61, 58, 64, 66, 65, 69, 72, 74, 77, 79, 78, 82, 85, 88, 91, 92, 95, 98, 100, 103, 106, 109, 111, 114, 117, 121]),
    avgEngagementTime: trend([76, 78, 81, 79, 83, 86, 88, 84, 90, 92, 89, 94, 96, 95, 99, 101, 98, 103, 105, 104, 107, 109, 108, 111, 113, 112, 115, 117, 119, 121]),
    paidSearch: trend([4, 5, 3, 6, 7, 6, 8, 7, 9, 10, 8, 11, 10, 12, 13, 11, 14, 13, 15, 16, 14, 17, 16, 18, 19, 17, 20, 21, 22, 23]),
  },
  topQueries: withLandingPageConversions([
    { query: 'rechtsanwalt wien', clicks: 214, impressions: 8240, ctr: 0.026, position: 7.8, url: '/rechtsanwalt-wien/' },
    { query: 'fuehrerschein entzogen anwalt', clicks: 168, impressions: 2980, ctr: 0.056, position: 3.2, url: '/verkehrsrecht/fuehrerschein-entzug/' },
    { query: 'scheidungsanwalt wien erstberatung', clicks: 132, impressions: 2140, ctr: 0.062, position: 2.9, url: '/familienrecht/scheidung/' },
    { query: 'anwalt erbrecht testament', clicks: 96, impressions: 1740, ctr: 0.055, position: 4.1, url: '/erbrecht/testament/' },
    { query: 'strafverteidiger wien', clicks: 84, impressions: 1960, ctr: 0.043, position: 5.6, url: '/strafrecht/' },
    { query: 'arbeitsrecht kuendigung anwalt', clicks: 73, impressions: 1560, ctr: 0.047, position: 6.4, url: '/arbeitsrecht/kuendigung/' },
    { query: 'unterhaltsrecht anwalt wien', clicks: 51, impressions: 970, ctr: 0.053, position: 4.8, url: '/familienrecht/unterhalt/' },
  ], topConvertingPages),
  topConvertingPages,
  landingPageQueries: {
    '/verkehrsrecht/fuehrerschein-entzug/': [
      { query: 'fuehrerschein entzogen anwalt', clicks: 168, impressions: 2980 },
      { query: 'fuehrerschein entzogen oesterreich', clicks: 74, impressions: 1860 },
    ],
    '/familienrecht/scheidung/': [
      { query: 'scheidungsanwalt wien erstberatung', clicks: 132, impressions: 2140 },
      { query: 'scheidung kosten anwalt', clicks: 49, impressions: 980 },
    ],
    '/rechtsanwalt-wien/': [
      { query: 'rechtsanwalt wien', clicks: 214, impressions: 8240 },
      { query: 'anwalt wien erstberatung', clicks: 58, impressions: 1420 },
    ],
    '/erbrecht/testament/': [
      { query: 'anwalt erbrecht testament', clicks: 96, impressions: 1740 },
      { query: 'testament aufsetzen lassen wien', clicks: 31, impressions: 690 },
    ],
    '/strafrecht/': [
      { query: 'strafverteidiger wien', clicks: 84, impressions: 1960 },
      { query: 'anwalt strafrecht wien', clicks: 37, impressions: 820 },
    ],
    '/arbeitsrecht/kuendigung/': [
      { query: 'arbeitsrecht kuendigung anwalt', clicks: 73, impressions: 1560 },
      { query: 'kuendigung im krankenstand', clicks: 28, impressions: 940 },
    ],
    '/familienrecht/unterhalt/': [
      { query: 'unterhaltsrecht anwalt wien', clicks: 51, impressions: 970 },
      { query: 'kindesunterhalt berechnen', clicks: 22, impressions: 760 },
    ],
  },
  aiTraffic: {
    totalSessions: demoAiTrafficExtended.totalSessions,
    totalUsers: demoAiTrafficExtended.totalUsers,
    totalSessionsChange: 42.6,
    totalUsersChange: 36.4,
    sessionsBySource: Object.fromEntries(
      demoAiTrafficExtended.sources.map((source) => [AI_SOURCE_LABELS[source.source] ?? source.source, source.sessions]),
    ),
    topAiSources: demoAiTrafficExtended.sources.map((source) => ({
      source: AI_SOURCE_LABELS[source.source] ?? source.source,
      sessions: source.sessions,
      users: source.users,
      percentage: source.percentage,
    })),
    trend: aiTrend(demoAiTrafficExtended.trend.map((day) => day.sessions)),
  },
  promptTracking: buildDemoPromptTracking(48210, impressionsTrend),
  // Google-Klicks nach Suche: 1.848 jetzt, 1.611 davor (+14,7 %)
  brandSplit: {
    current: { brand: 700, topic: 900, hidden: 248 },
    previous: { brand: 642, topic: 692, hidden: 277 },
    keywordsSource: 'configured',
    // Impressionen: 48.210 jetzt, 39.387 davor (+22,4 %); Google nennt hier viel mehr Begriffe nicht
    impressions: {
      current: { brand: 6900, topic: 24800, hidden: 16510 },
      previous: { brand: 6100, topic: 19600, hidden: 13687 },
    },
  },
  // Neue Besucher 1.986 (davor 1.817), Besucher 2.474 (davor 2.239); Geräte zählen doppelt
  visitorBreakdown: {
    newUsersByChannel: [
      { key: 'Organic Search', current: 1180, previous: 1102 },
      { key: 'Direct', current: 352, previous: 341 },
      { key: 'AI Assistant', current: 138, previous: 74 },
      { key: '__other', current: 316, previous: 300 },
    ],
    usersByDevice: [
      { key: 'mobile', current: 1488, previous: 1320 },
      { key: 'desktop', current: 912, previous: 860 },
      { key: 'tablet', current: 118, previous: 104 },
    ],
  },
  weatherData: demoWeatherData,
  localSeo: demoLocalSeo,
  // Fiktive Werte in der Form der Search-Console-API (scope generativeAi).
  googleGenAi: {
    status: 'available',
    message: 'Offizielle Zahlen der Google Search Console zu AI Overviews und AI Mode.',
    totalImpressions: 3267,
    impressionsChange: 31.4,
    totalClicks: 99,
    clicksChange: 26.8,
    ctr: 99/3267,
    trend: [62, 68, 59, 74, 79, 71, 83, 88, 80, 92, 97, 90, 101, 106, 99, 112, 118, 109, 121, 127, 119, 131, 138, 129, 142, 149, 140, 154, 161, 168].map((impressions, index) => ({
      date: START + index * DAY,
      impressions,
      clicks: [1, 2, 1, 2, 2, 1, 3, 2, 2, 3, 3, 2, 3, 4, 3, 3, 4, 3, 4, 4, 3, 5, 4, 4, 5, 5, 4, 5, 6, 6][index] ?? 0,
    })),
    topPages: [
      { key: '/verkehrsrecht/fuehrerschein-entzug/', impressions: 842, clicks: 31 },
      { key: '/familienrecht/scheidung/', impressions: 691, clicks: 22 },
      { key: '/erbrecht/testament/', impressions: 518, clicks: 15 },
      { key: '/arbeitsrecht/kuendigung/', impressions: 403, clicks: 11 },
      { key: '/familienrecht/unterhalt/', impressions: 287, clicks: 6 },
      { key: '/strafrecht/', impressions: 179, clicks: 4 },
    ],
    countries: [
      { key: 'aut', impressions: 2855, clicks: 88 },
      { key: 'deu', impressions: 412, clicks: 11 },
    ],
    devices: [
      { key: 'MOBILE', impressions: 2091, clicks: 59 },
      { key: 'DESKTOP', impressions: 1176, clicks: 40 },
    ],
    // Fiktiver KI-Verdrängungs-Check mit sechs Seiten, damit „Alle anzeigen“ sichtbar ist.
    displacement: {
      checkedPages: 6,
      items: [
        {
          page: '/familienrecht/scheidung/', kind: 'ai_displacement',
          genAiImpressions: 691, genAiImpressionsPrevious: 240, genAiClicks: 22, genAiClicksPrevious: 9,
          classicImpressions: 2410, classicImpressionsPrevious: 2380, classicCtr: 0.023, classicCtrPrevious: 0.041,
          position: 3.0, positionPrevious: 3.2,
          tip: 'Ergänzen Sie einen kurzen Kostenüberblick für eine einvernehmliche Scheidung und laden Sie direkt zum kostenlosen Erstgespräch ein.',
        },
        {
          page: '/familienrecht/unterhalt/', kind: 'ai_displacement',
          genAiImpressions: 287, genAiImpressionsPrevious: 104, genAiClicks: 6, genAiClicksPrevious: 3,
          classicImpressions: 1320, classicImpressionsPrevious: 1290, classicCtr: 0.024, classicCtrPrevious: 0.036,
          position: 4.6, positionPrevious: 4.8,
          tip: 'Bieten Sie einen einfachen Unterhaltsrechner oder eine Beispielrechnung an, die über eine kurze Antwort hinausgeht.',
        },
        {
          page: '/arbeitsrecht/kuendigung/', kind: 'ai_displacement',
          genAiImpressions: 403, genAiImpressionsPrevious: 190, genAiClicks: 11, genAiClicksPrevious: 7,
          classicImpressions: 1880, classicImpressionsPrevious: 1750, classicCtr: 0.027, classicCtrPrevious: 0.035,
          position: 5.1, positionPrevious: 5.0,
          tip: 'Zeigen Sie eine Checkliste mit den Fristen nach einer Kündigung und wie schnell Sie einen Termin anbieten können.',
        },
        {
          page: '/erbrecht/testament/', kind: 'ranking_drop',
          genAiImpressions: 518, genAiImpressionsPrevious: 260, genAiClicks: 15, genAiClicksPrevious: 10,
          classicImpressions: 1150, classicImpressionsPrevious: 1080, classicCtr: 0.029, classicCtrPrevious: 0.05,
          position: 6.4, positionPrevious: 2.9,
          tip: 'Prüfen Sie, ob die Seite noch die aktuelle Rechtslage zeigt, und ergänzen Sie die häufigsten Fragen zum handschriftlichen Testament.',
        },
        {
          page: '/verkehrsrecht/fuehrerschein-entzug/', kind: 'ai_gain',
          genAiImpressions: 842, genAiImpressionsPrevious: 410, genAiClicks: 31, genAiClicksPrevious: 12,
          classicImpressions: 2950, classicImpressionsPrevious: 2900, classicCtr: 0.044, classicCtrPrevious: 0.045,
          position: 2.4, positionPrevious: 2.5,
          tip: 'Platzieren Sie Telefonnummer und Rückruf-Formular gut sichtbar oben, damit Besucher aus der KI-Antwort sofort anfragen.',
        },
        {
          page: '/strafrecht/', kind: 'ai_gain',
          genAiImpressions: 179, genAiImpressionsPrevious: 80, genAiClicks: 9, genAiClicksPrevious: 3,
          classicImpressions: 760, classicImpressionsPrevious: 740, classicCtr: 0.031, classicCtrPrevious: 0.03,
          position: 4.0, positionPrevious: 4.1,
          tip: 'Erklären Sie oben in zwei Sätzen, wie ein erstes Gespräch abläuft, damit sich Besucher schneller melden.',
        },
      ],
    },
    source: 'gsc-api-scope',
  },
  googleAdsData,
  countryData: [
    { name: 'Oesterreich', value: 2741, fill: '#188BDB' },
    { name: 'Deutschland', value: 294, fill: '#34A853' },
    { name: 'Schweiz', value: 112, fill: '#FBBC05' },
    { name: 'Sonstige', value: 69, fill: '#EA4335' },
  ],
  channelData: [
    { name: 'Organic Search', value: 1842, fill: '#188BDB' },
    { name: 'Direct', value: 521, fill: '#34A853' },
    { name: 'Paid Search', value: 196, fill: '#FBBC05' },
    { name: 'AI Referrals', value: 86, fill: '#8B5CF6' },
    { name: 'Referral', value: 71, fill: '#EA4335' },
  ],
  deviceData: [
    { name: 'Mobile', value: 2014, fill: '#188BDB' },
    { name: 'Desktop', value: 1028, fill: '#34A853' },
    { name: 'Tablet', value: 174, fill: '#FBBC05' },
  ],
  apiErrors: {},
};

// Vorjahr: Die Kanzlei ist seit dem Relaunch deutlich gewachsen; im Vergleich zur
// Vorperiode (März/April) wirkt das Plus kleiner, weil der Frühling ohnehin stärker ist.
export const DEMO_PREVIOUS_YEAR = {
  clicks: 1339,
  impressions: 31870,
  sessions: 2580,
  totalUsers: 2051,
  newUsers: 1662,
  conversions: 131,
  engagementRate: 61.8,
  bounceRate: 38.2,
  avgEngagementTime: 92,
} as const;

// Basis: die letzten 30 Tage. Längere Zeiträume rechnet demo-ranges.ts daraus hoch.
export const demoData: ProjectDashboardData = {
  ...demoSnapshot,
  yearOverYear: buildDemoYearOverYear(demoSnapshot, { ...DEMO_PREVIOUS_YEAR }),
};
