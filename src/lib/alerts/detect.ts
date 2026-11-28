// src/lib/alerts/detect.ts
// Erkennung für die wöchentlichen Warnungen an die Betreuer. Ohne Datenbank und ohne @/-Importe,
// damit die Tests die Regeln direkt prüfen können.

export interface SeriesPoint { date: number; value: number }

export interface TrafficDrop {
  metric: 'clicks' | 'totalUsers';
  recent: number;          // Summe der letzten 7 ausgewerteten Tage
  baselineWeekly: number;  // Durchschnitt pro 7 Tage im Zeitraum davor
  change: number;          // Prozent, negativ
  windowLabel: string;
}

export const DROP_THRESHOLD = -30;      // ab −30 %
export const MIN_WEEKLY_BASELINE = 50;  // kleine Websites schwanken zu stark
// Google trägt die letzten Tage in der Search Console noch nach; sie fließen nicht ein.
export const LAG_DAYS = 3;
const WEEK = 7;

function sum(points: SeriesPoint[]) {
  return points.reduce((total, point) => total + (Number.isFinite(point.value) ? point.value : 0), 0);
}

function formatDay(timestamp: number) {
  const iso = new Date(timestamp).toISOString().slice(0, 10);
  const [, m, d] = iso.split('-');
  return `${d}.${m}.`;
}

/**
 * Letzte 7 vollständige Tage (ohne die jüngsten LAG_DAYS) gegen den Wochenschnitt der Tage davor.
 * Aus dem 30-Tage-Datenstand sind das gut drei Wochen Vergleichszeitraum.
 */
export function detectTrafficDrop(metric: TrafficDrop['metric'], series: SeriesPoint[] | undefined): TrafficDrop | null {
  const points = [...(series ?? [])].sort((a, b) => a.date - b.date);
  const usable = points.slice(0, Math.max(0, points.length - LAG_DAYS));
  if (usable.length < WEEK * 3) return null;
  const recentPoints = usable.slice(-WEEK);
  const baselinePoints = usable.slice(0, -WEEK);
  const recent = sum(recentPoints);
  const baselineWeekly = (sum(baselinePoints) / baselinePoints.length) * WEEK;
  if (baselineWeekly < MIN_WEEKLY_BASELINE) return null;
  const change = ((recent - baselineWeekly) / baselineWeekly) * 100;
  if (change > DROP_THRESHOLD) return null;
  return {
    metric,
    recent: Math.round(recent),
    baselineWeekly: Math.round(baselineWeekly),
    change: Math.round(change * 10) / 10,
    windowLabel: `${formatDay(recentPoints[0].date)}–${formatDay(recentPoints[recentPoints.length - 1].date)}`,
  };
}

export interface IndexDrop { previous: number; current: number; change: number }

export const INDEX_DROP_MIN_PAGES = 5;
export const INDEX_DROP_MIN_PERCENT = 10;

/** Weniger indexierte Seiten als in der Vorwoche (mindestens 5 Seiten und 10 %). */
export function detectIndexDrop(previous: number | null | undefined, current: number): IndexDrop | null {
  if (typeof previous !== 'number' || previous <= 0) return null;
  const lost = previous - current;
  const change = (lost / previous) * 100;
  if (lost < INDEX_DROP_MIN_PAGES || change < INDEX_DROP_MIN_PERCENT) return null;
  return { previous, current, change: -Math.round(change * 10) / 10 };
}

export const SYNC_STALE_HOURS = 72;

/** Daten seit mehr als 3 Tagen nicht aktualisiert (der Morgenlauf aktualisiert täglich). */
export function detectSyncStuck(lastFetched: Date | null, now = new Date()): { hours: number } | null {
  if (!lastFetched) return null;
  const hours = Math.floor((now.getTime() - lastFetched.getTime()) / 3_600_000);
  return hours >= SYNC_STALE_HOURS ? { hours } : null;
}

/** ISO-Woche, z. B. '2026-W49'. */
export function isoWeek(date: Date): string {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const weekday = day.getUTCDay() || 7;
  day.setUTCDate(day.getUTCDate() + 4 - weekday);
  const yearStart = new Date(Date.UTC(day.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((day.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${day.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function previousIsoWeek(date: Date): string {
  return isoWeek(new Date(date.getTime() - 7 * 86_400_000));
}
