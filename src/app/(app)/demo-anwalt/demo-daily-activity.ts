// src/app/(app)/demo-anwalt/demo-daily-activity.ts
// Erfundene Tageswerte der Demo-Kanzlei für „Wann kommen Ihre Besucher?“. Die letzten 30 Tage folgen
// dem Verlauf der Demo und ergeben genau so viele Abschlüsse wie die Karte „Abschlüsse & Anfragen“.
// Darüber liegt das typische Wochenmuster einer Kanzlei: unter der Woche viel mehr als am Wochenende,
// montags die meisten Anfragen, ruhige Tage um Weihnachten und Ostern.
import type { ChartPoint } from '@/lib/dashboard-shared';
import type { GoogleAdsDailyConversions } from '@/lib/google-ads-sheet';
import { addDays, dailyActivityStart, fillDailyActivity, isoDate, weekdayOf, type DailyActivityData } from '@/lib/daily-activity';

const VISITOR_WEEKDAY = normalize([1.25, 1.18, 1.12, 1.08, 0.95, 0.45, 0.38]);
const CONVERSION_WEEKDAY = normalize([1.7, 1.3, 1.2, 1.1, 0.9, 0.25, 0.15]);
const QUIET_DAYS = [['2025-12-22', '2026-01-06'], ['2026-04-03', '2026-04-06']];

function normalize(values: number[]) {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return values.map((value) => value / mean);
}

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

/** Rundet so, dass die Summe genau `total` ergibt (größte Reste zuerst). */
function roundToTotal(values: number[], total: number): number[] {
  const scale = values.reduce((sum, value) => sum + value, 0);
  const scaled = values.map((value) => (scale > 0 ? (value / scale) * total : 0));
  const result = scaled.map(Math.floor);
  let missing = total - result.reduce((sum, value) => sum + value, 0);
  scaled
    .map((value, index) => ({ index, rest: value - Math.floor(value) }))
    .sort((a, b) => b.rest - a.rest)
    .forEach(({ index }) => {
      if (missing > 0) {
        result[index] += 1;
        missing -= 1;
      }
    });
  return result;
}

let cached: DailyActivityData | null = null;

/**
 * @param visitorTrend Besucher pro Tag der letzten 30 Tage aus der Demo
 * @param conversions30d Abschlüsse & Anfragen der Demo in den letzten 30 Tagen
 */
export function getDemoDailyActivity(visitorTrend: ChartPoint[], conversions30d: number): DailyActivityData {
  if (cached) return cached;
  const recent = visitorTrend.map((point) => point.value);
  const endDate = isoDate(new Date(visitorTrend[visitorTrend.length - 1]?.date ?? Date.UTC(2026, 4, 12)));
  const startDate = dailyActivityStart(endDate);
  const recentStart = addDays(endDate, -(recent.length - 1));
  const random = seeded(42);

  const dates: string[] = [];
  for (let date = startDate; date <= endDate; date = addDays(date, 1)) dates.push(date);
  const earlyDays = dates.filter((date) => date < recentStart).length;
  const firstRecent = recent[0] ?? 60;
  const recentRate = conversions30d / Math.max(1, recent.length);

  const visitors = new Map<string, number>();
  const expectedConversions: number[] = [];
  dates.forEach((date, index) => {
    const weekday = weekdayOf(date);
    const quiet = QUIET_DAYS.some(([from, to]) => date >= from && date <= to) ? 0.45 : 1;
    const isRecent = date >= recentStart;
    // Vor den letzten 30 Tagen langsam von 80 % auf das Niveau zu Beginn des Zeitraums steigend.
    const level = isRecent ? recent[index - earlyDays] : firstRecent * (0.8 + (0.2 * index) / Math.max(1, earlyDays));
    visitors.set(date, Math.max(0, Math.round(level * VISITOR_WEEKDAY[weekday] * quiet * (0.85 + random() * 0.3))));
    const rate = isRecent ? recentRate : recentRate * (0.65 + (0.25 * index) / Math.max(1, earlyDays));
    expectedConversions.push(rate * CONVERSION_WEEKDAY[weekday] * quiet * (0.6 + random() * 0.8));
  });

  // Ältere Wochen: zufällig gerundet; letzte 30 Tage: genau die Summe der Demo-Karte.
  const early = expectedConversions.slice(0, earlyDays).map((value) => Math.floor(value + random()));
  const late = roundToTotal(expectedConversions.slice(earlyDays), conversions30d);
  const conversions = new Map(dates.map((date, index) => [date, index < earlyDays ? early[index] : late[index - earlyDays]]));

  // Abschlüsse ohne Google-Anzeigen, wie die Demo-Karte „Abschlüsse & Anfragen“
  cached = { ...fillDailyActivity(startDate, endDate, visitors, conversions), excludesGoogleAds: true };
  return cached;
}

let cachedAds: GoogleAdsDailyConversions | null = null;

/**
 * Erfundene Conversions aus Google Ads pro Tag, wie sie das Google-Ads-Sheet liefert. Die letzten
 * 30 Tage ergeben genau die Conversions des Demo-Berichts; Anzeigen laufen nur werktags.
 */
export function getDemoGoogleAdsDaily(activity: DailyActivityData, ads30d: number): GoogleAdsDailyConversions {
  if (cachedAds) return cachedAds;
  const random = seeded(7);
  const recentStart = addDays(activity.endDate, -29);
  const dates = activity.days.map((day) => day.date);
  const expected = dates.map((date) => {
    const weekday = weekdayOf(date);
    const quiet = QUIET_DAYS.some(([from, to]) => date >= from && date <= to) ? 0.3 : 1;
    return weekday > 4 ? 0 : (ads30d / 22) * CONVERSION_WEEKDAY[weekday] * quiet * (0.5 + random());
  });
  const earlyDays = dates.filter((date) => date < recentStart).length;
  const early = expected.slice(0, earlyDays).map((value) => Math.floor(value * 0.8 + random()));
  const late = roundToTotal(expected.slice(earlyDays), Math.round(ads30d));
  const byDate: Record<string, number> = {};
  dates.forEach((date, index) => {
    const value = index < earlyDays ? early[index] : late[index - earlyDays];
    if (value > 0) byDate[date] = value;
  });
  cachedAds = { startDate: activity.startDate, endDate: activity.endDate, firstDataDate: activity.startDate, byDate };
  return cachedAds;
}
