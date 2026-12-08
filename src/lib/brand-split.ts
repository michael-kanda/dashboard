// src/lib/brand-split.ts
// Google-Klicks und Impressionen aufgeteilt in Suchen nach dem eigenen Namen (Marke) und Suchen nach Themen.
// Den Rest nennt Google nicht: seltene Suchbegriffe hält die Search Console aus Datenschutzgründen zurück.
import { isBrandedQuery } from './prompt-tracking/query-classifier.ts';

export interface BrandSplitCounts {
  /** Über Suchen mit dem Firmen- oder Markennamen */
  brand: number;
  /** Über alle anderen genannten Suchbegriffe */
  topic: number;
  /** Suchbegriff nennt Google nicht */
  hidden: number;
}

export interface BrandSplitPeriods {
  current: BrandSplitCounts;
  /** Gleich langer Zeitraum davor; fehlt, wenn der Abruf scheiterte */
  previous?: BrandSplitCounts;
}

export interface BrandSplitData {
  current: BrandSplitCounts;
  /** Gleich langer Zeitraum davor; fehlt, wenn der Abruf scheiterte */
  previous?: BrandSplitCounts;
  /** Wie die Marken-Begriffe zustande kamen */
  keywordsSource: 'configured' | 'auto-detected' | 'domain-heuristic';
  /** Dieselbe Aufteilung für die Impressionen; fehlt bei älteren Snapshots */
  impressions?: BrandSplitPeriods;
}

export interface QueryClicks {
  query: string;
  clicks: number;
  impressions?: number;
}

/**
 * Teilt die Klicks nach Suchbegriff auf. `totalClicks` ist die Summe der Website ohne
 * Suchbegriff-Aufteilung; was darüber hinausgeht, nennt Google nicht.
 */
export function splitBrandClicks(
  rows: QueryClicks[],
  totalClicks: number,
  domain?: string | null,
  brandKeywords?: string[] | null,
): BrandSplitCounts {
  return splitBrandBy(rows, 'clicks', totalClicks, domain, brandKeywords);
}

/** Wie splitBrandClicks, aber für Klicks oder Impressionen; `total` ist die Summe der Website. */
export function splitBrandBy(
  rows: QueryClicks[],
  metric: 'clicks' | 'impressions',
  total: number,
  domain?: string | null,
  brandKeywords?: string[] | null,
): BrandSplitCounts {
  let brand = 0;
  let topic = 0;
  for (const row of rows) {
    const value = row[metric] ?? 0;
    if (!row.query || value <= 0) continue;
    if (isBrandedQuery(row.query, domain ?? undefined, brandKeywords)) brand += value;
    else topic += value;
  }
  const named = brand + topic;
  return { brand, topic, hidden: Math.max(0, Math.round(total) - named) };
}

/** Veränderung in Prozent; null, wenn es vorher nichts zu vergleichen gab */
export function brandSplitChange(current: number, previous: number | undefined): number | null {
  if (previous === undefined || previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

/** Marken- und Themen-Klicks als Text für DataMax, verglichen mit dem gleich langen Zeitraum davor. */
export function brandSplitChatContext(data: BrandSplitData): string {
  const number = new Intl.NumberFormat('de-AT');
  const lines = (periods: BrandSplitPeriods, unit: string) => {
    const line = (label: string, key: keyof BrandSplitCounts) => {
      const change = brandSplitChange(periods.current[key], periods.previous?.[key]);
      const compared = change === null ? 'kein Vergleich' : `${change > 0 ? '+' : ''}${change.toFixed(1)}% zur Vorperiode`;
      return `${label}: ${number.format(periods.current[key])} ${unit} (${compared})`;
    };
    return [
      line('Marken-Suchen (Firmen- oder Markenname)', 'brand'),
      line('Themen-Suchen (alle anderen genannten Suchbegriffe)', 'topic'),
      line('Suchbegriff von Google nicht genannt', 'hidden'),
    ];
  };
  return [
    '=== GOOGLE-KLICKS NACH MARKE UND THEMA ===',
    ...lines(data, 'Klicks'),
    ...(data.impressions
      ? [
          '=== GOOGLE-IMPRESSIONEN NACH MARKE UND THEMA ===',
          ...lines(data.impressions, 'Impressionen'),
          'HINWEIS: Bei Impressionen nennt Google deutlich mehr Suchbegriffe nicht als bei Klicks.',
        ]
      : []),
    'HINWEIS: Marken-Suchen kommen meist von Menschen, die die Firma schon kennen; neue Kunden finden die Website eher ueber Themen-Suchen.',
  ].join('\n');
}
