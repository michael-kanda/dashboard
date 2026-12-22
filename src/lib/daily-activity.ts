// src/lib/daily-activity.ts
// „Wann kommen Ihre Besucher?“: Tageswerte der letzten 26 Wochen als Kalender (eine Spalte je Woche,
// Montag oben). Reine Rechenlogik ohne Abrufe, damit sie sich testen lässt.
// Besucher pro Tag werden bewusst nicht zu einer Summe addiert: Wer an zwei Tagen kommt, zählt an
// beiden Tagen. Eine Summe würde mehr Menschen vorgaukeln, als die Website hatte.

import { wholeDailyCounts } from './whole-daily-counts.ts';

export const DAILY_ACTIVITY_WEEKS = 26;

export interface DailyActivityDay {
  /** YYYY-MM-DD */
  date: string;
  visitors: number;
  /** Nur gesetzt, wenn im Projekt Abschlüsse & Anfragen zugeordnet sind. */
  conversions?: number;
  /** Conversions über Google-Anzeigen (Sheet oder GA4); nur, wenn conversions ohne Google-Anzeigen gezählt sind. */
  adsConversions?: number;
}

export interface DailyActivityData {
  /** Erster Tag des Kalenders (immer ein Montag), YYYY-MM-DD */
  startDate: string;
  /** Letzter Tag mit Daten, YYYY-MM-DD */
  endDate: string;
  days: DailyActivityDay[];
  hasConversions: boolean;
  /** Abschlüsse ohne Besuche über Google-Anzeigen (Projekt mit Bereich Google Ads) */
  excludesGoogleAds?: boolean;
  /** Erster Tag mit Conversions über Google-Anzeigen; gesetzt, sobald sie dazugerechnet sind */
  googleAdsFrom?: string;
  /** Woher die Conversions über Anzeigen kommen: 1. Google-Ads-Sheet, 2. GA4 */
  googleAdsSource?: 'sheet' | 'ga4';
  /** Die herausgerechneten Abschlüsse über Google-Anzeigen laut GA4, pro Tag (Quelle 2) */
  googleAdsGa4?: { byDate: Record<string, number> };
}

export type DailyActivityMetric = 'visitors' | 'conversions';

export interface DailyActivityCell {
  date: string;
  /** 0 = Montag … 6 = Sonntag */
  weekday: number;
  /** null: außerhalb des Zeitraums oder vor dem ersten Tag mit Daten */
  value: number | null;
  /** 0 bis 4, für die Farbe */
  level: number;
  /** Davon Conversions laut Google Ads (nur bei Abschlüssen) */
  ads?: number;
}

export interface DailyActivityStats {
  total: number;
  averagePerDay: number;
  bestDay: { date: string; value: number } | null;
  /** 0 = Montag … 6 = Sonntag; null, wenn die Daten nicht reichen */
  bestWeekday: number | null;
  daysWithValue: number;
  daysCounted: number;
  /** Wochenende gegenüber Werktagen, z. B. -0,4 = 40 % weniger; null ohne Daten */
  weekendChange: number | null;
  /** Bei Abschlüssen mit Google Ads: Anteil Website und Google Ads an total */
  websiteTotal?: number;
  adsTotal?: number;
}

export const WEEKDAY_NAMES = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
export const WEEKDAY_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

/** Unter so vielen Abschlüssen ist ein „bester Wochentag“ eher Zufall. */
export const MIN_CONVERSIONS_FOR_WEEKDAY = 10;

function toUtc(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const value = toUtc(date);
  value.setUTCDate(value.getUTCDate() + days);
  return isoDate(value);
}

/** 0 = Montag … 6 = Sonntag */
export function weekdayOf(date: string): number {
  return (toUtc(date).getUTCDay() + 6) % 7;
}

/** Montag der Woche, die `weeks - 1` Wochen vor der Woche von `endDate` liegt. */
export function dailyActivityStart(endDate: string, weeks = DAILY_ACTIVITY_WEEKS): string {
  const monday = addDays(endDate, -weekdayOf(endDate));
  return addDays(monday, -7 * (weeks - 1));
}

/** Füllt fehlende Tage mit 0: GA4 lässt Tage ohne Werte weg. */
export function fillDailyActivity(
  startDate: string,
  endDate: string,
  visitorsByDate: Map<string, number>,
  conversionsByDate: Map<string, number> | null,
): DailyActivityData {
  const days: DailyActivityDay[] = [];
  for (let date = startDate; date <= endDate; date = addDays(date, 1)) {
    days.push({
      date,
      visitors: visitorsByDate.get(date) ?? 0,
      ...(conversionsByDate ? { conversions: conversionsByDate.get(date) ?? 0 } : {}),
    });
  }
  return { startDate, endDate, days, hasConversions: conversionsByDate !== null };
}

/** Tage ab dem ersten Tag mit Besuchern. Davor war die Messung vermutlich noch nicht eingebaut. */
function countedDays(data: DailyActivityData): DailyActivityDay[] {
  const first = data.days.findIndex((day) => day.visitors > 0);
  return first < 0 ? [] : data.days.slice(first);
}

function valueOf(day: DailyActivityDay, metric: DailyActivityMetric): number {
  return metric === 'visitors' ? day.visitors : (day.conversions ?? 0) + (day.adsConversions ?? 0);
}

/**
 * Rechnet die Conversions über Google-Anzeigen zu den Abschlüssen, wie in „Abschlüsse & Anfragen“:
 * Website ohne Anzeigen plus Anzeigen aus 1. dem Google-Ads-Sheet (sheetDaily) oder, ohne Sheet,
 * 2. GA4. Nur, wenn die Abschlüsse ohne Anzeigen gezählt sind, sonst zählten sie doppelt. Vor dem
 * ersten Tag im Sheet bleibt es bei der Website.
 */
export function withGoogleAdsDaily(
  data: DailyActivityData,
  sheetDaily?: { byDate: Record<string, number>; firstDataDate?: string },
  /** false, wenn das Sheet die Quelle ist: dann keine GA4-Werte, auch wenn Tageswerte im Sheet fehlen */
  options: { useGa4?: boolean } = {},
): DailyActivityData {
  if (!data.excludesGoogleAds || !data.hasConversions) return data;
  const source = sheetDaily ? 'sheet' as const : data.googleAdsGa4 && options.useGa4 !== false ? 'ga4' as const : undefined;
  const daily: { byDate: Record<string, number>; firstDataDate?: string } | undefined = source === 'sheet' ? sheetDaily : data.googleAdsGa4;
  if (!source || !daily) return data;
  const from = daily.firstDataDate && daily.firstDataDate > data.startDate ? daily.firstDataDate : data.startDate;
  if (from > data.endDate) return data;
  // Ganze Abschlüsse pro Tag; die Summe im Kalender bleibt gleich
  const inWindow = Object.fromEntries(Object.entries(daily.byDate).filter(([date]) => date >= from && date <= data.endDate));
  const byDate = wholeDailyCounts(inWindow);
  return {
    ...data,
    googleAdsFrom: from,
    googleAdsSource: source,
    days: data.days.map((day) => (day.date >= from ? { ...day, adsConversions: byDate[day.date] ?? 0 } : day)),
  };
}

/**
 * Stufe 0 bis 4. Besucher nach Vierteln der eigenen Tageswerte, damit auch eine kleine Website
 * Unterschiede sieht. Abschlüsse nach festen Stufen 0, 1, 2, 3, 4+: Bei wenigen Anfragen am Tag
 * wären Viertel irreführend.
 */
export function levelFunction(values: number[], metric: DailyActivityMetric): (value: number) => number {
  if (metric === 'conversions') return (value) => Math.max(0, Math.min(4, Math.round(value)));
  const sorted = values.filter((value) => value > 0).sort((a, b) => a - b);
  if (!sorted.length) return () => 0;
  const quantile = (share: number) => sorted[Math.floor(share * (sorted.length - 1))];
  const [q1, q2, q3] = [quantile(0.25), quantile(0.5), quantile(0.75)];
  return (value) => (value <= 0 ? 0 : value <= q1 ? 1 : value <= q2 ? 2 : value <= q3 ? 3 : 4);
}

/** Spalten je Woche, in jeder Spalte Montag bis Sonntag. */
export function buildDailyActivityGrid(data: DailyActivityData, metric: DailyActivityMetric): DailyActivityCell[][] {
  const counted = countedDays(data);
  const firstCounted = counted[0]?.date;
  const byDate = new Map(data.days.map((day) => [day.date, day]));
  const level = levelFunction(counted.map((day) => valueOf(day, metric)), metric);
  const weeks: DailyActivityCell[][] = [];
  for (let monday = data.startDate; monday <= data.endDate; monday = addDays(monday, 7)) {
    const week: DailyActivityCell[] = [];
    for (let offset = 0; offset < 7; offset += 1) {
      const date = addDays(monday, offset);
      const day = byDate.get(date);
      const value = day && firstCounted && date >= firstCounted ? valueOf(day, metric) : null;
      const ads = metric === 'conversions' && value !== null ? day?.adsConversions : undefined;
      week.push({ date, weekday: offset, value, level: value === null ? 0 : level(value), ...(ads ? { ads } : {}) });
    }
    weeks.push(week);
  }
  return weeks;
}

export function dailyActivityStats(data: DailyActivityData, metric: DailyActivityMetric): DailyActivityStats {
  const days = countedDays(data);
  const values = days.map((day) => valueOf(day, metric));
  const total = values.reduce((sum, value) => sum + value, 0);
  let bestDay: DailyActivityStats['bestDay'] = null;
  days.forEach((day, index) => {
    if (values[index] > 0 && (!bestDay || values[index] > bestDay.value)) bestDay = { date: day.date, value: values[index] };
  });

  const sums = Array(7).fill(0);
  const counts = Array(7).fill(0);
  days.forEach((day, index) => {
    const weekday = weekdayOf(day.date);
    sums[weekday] += values[index];
    counts[weekday] += 1;
  });
  const averages = sums.map((sum, weekday) => (counts[weekday] ? sum / counts[weekday] : 0));
  const enoughData = metric === 'visitors' ? days.length >= 14 && total > 0 : total >= MIN_CONVERSIONS_FOR_WEEKDAY;
  const bestWeekday = enoughData ? averages.indexOf(Math.max(...averages)) : null;

  const workdays = averages.slice(0, 5).reduce((sum, value) => sum + value, 0) / 5;
  const weekend = (averages[5] + averages[6]) / 2;
  const weekendChange = enoughData && workdays > 0 ? weekend / workdays - 1 : null;

  const withAds = metric === 'conversions' && data.googleAdsFrom !== undefined;
  const adsTotal = withAds ? days.reduce((sum, day) => sum + (day.adsConversions ?? 0), 0) : 0;
  return {
    total,
    ...(withAds ? { websiteTotal: total - adsTotal, adsTotal } : {}),
    averagePerDay: days.length ? total / days.length : 0,
    bestDay,
    bestWeekday,
    daysWithValue: values.filter((value) => value > 0).length,
    daysCounted: days.length,
    weekendChange,
  };
}

/** Ein Satz in Klartext unter dem Kalender. */
export function dailyActivityInsight(stats: DailyActivityStats, metric: DailyActivityMetric): string {
  if (!stats.daysCounted) return 'Noch keine Tageswerte vorhanden.';
  if (metric === 'conversions') {
    if (stats.bestWeekday === null) {
      return 'Noch zu wenige Abschlüsse, um einen Wochentag hervorzuheben.';
    }
    return `${WEEKDAY_NAMES[stats.bestWeekday]}s kommen im Schnitt die meisten Abschlüsse und Anfragen.`;
  }
  if (stats.weekendChange === null) return 'Noch zu wenige Tage für eine Aussage über Wochentage.';
  const percent = Math.round(Math.abs(stats.weekendChange) * 100);
  if (percent < 10) return 'Am Wochenende kommen etwa gleich viele Besucher wie unter der Woche.';
  return stats.weekendChange < 0
    ? `Am Wochenende kommen rund ${percent} % weniger Besucher als unter der Woche.`
    : `Am Wochenende kommen rund ${percent} % mehr Besucher als unter der Woche.`;
}
