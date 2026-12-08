// src/lib/brand-split.ts
// Google-Klicks aufgeteilt in Suchen nach dem eigenen Namen (Marke) und Suchen nach Themen.
// Den Rest nennt Google nicht: seltene Suchbegriffe hält die Search Console aus Datenschutzgründen zurück.
import { isBrandedQuery } from './prompt-tracking/query-classifier.ts';

export interface BrandSplitCounts {
  /** Klicks über Suchen mit dem Firmen- oder Markennamen */
  brand: number;
  /** Klicks über alle anderen genannten Suchbegriffe */
  topic: number;
  /** Klicks, deren Suchbegriff Google nicht nennt */
  hidden: number;
}

export interface BrandSplitData {
  current: BrandSplitCounts;
  /** Gleich langer Zeitraum davor; fehlt, wenn der Abruf scheiterte */
  previous?: BrandSplitCounts;
  /** Wie die Marken-Begriffe zustande kamen */
  keywordsSource: 'configured' | 'auto-detected' | 'domain-heuristic';
}

export interface QueryClicks {
  query: string;
  clicks: number;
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
  let brand = 0;
  let topic = 0;
  for (const row of rows) {
    if (!row.query || row.clicks <= 0) continue;
    if (isBrandedQuery(row.query, domain ?? undefined, brandKeywords)) brand += row.clicks;
    else topic += row.clicks;
  }
  const named = brand + topic;
  return { brand, topic, hidden: Math.max(0, Math.round(totalClicks) - named) };
}

/** Veränderung in Prozent; null, wenn es vorher nichts zu vergleichen gab */
export function brandSplitChange(current: number, previous: number | undefined): number | null {
  if (previous === undefined || previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}
