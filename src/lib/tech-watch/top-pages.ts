// src/lib/tech-watch/top-pages.ts
// Technik-Wächter: die 10 Seiten mit den meisten Klicks der letzten 28 Tage aus der Search Console.
// Ein einziger Abruf pro Projekt; ausgewählt wird in checks.ts (pickTopPages).
import { google } from 'googleapis';
import { createGscAuth } from '@/lib/indexing/inspection';
import { pickTopPages, TOP_PAGES_LIMIT } from './checks.ts';

const DAYS = 28;
// Die jüngsten 2 Tage trägt Google noch nach
const LAG_DAYS = 2;
// Mehr Zeilen als nötig, weil pickTopPages fremde Hosts und Doppelte aussortiert
const ROW_LIMIT = 50;

function dateString(date: Date) {
  return date.toISOString().slice(0, 10);
}

/**
 * Adressen der meistbesuchten Seiten, oder null, wenn die Search Console nicht antwortet.
 * Eine leere Liste heißt: keine Seite mit Klicks.
 */
export async function loadTopPageUrls(siteUrl: string, domain: string, now = new Date()): Promise<string[] | null> {
  const end = new Date(now);
  end.setUTCDate(end.getUTCDate() - LAG_DAYS);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - (DAYS - 1));
  try {
    const searchconsole = google.searchconsole({ version: 'v1', auth: createGscAuth() });
    const response = await searchconsole.searchanalytics.query({
      siteUrl,
      requestBody: {
        startDate: dateString(start),
        endDate: dateString(end),
        dimensions: ['page'],
        rowLimit: ROW_LIMIT,
        dataState: 'all',
        type: 'web',
      },
    }, { timeout: 20_000 });
    const rows = (response.data.rows ?? [])
      .map((row) => ({ url: row.keys?.[0] ?? '', clicks: row.clicks ?? 0 }))
      .filter((row) => row.url);
    return pickTopPages(rows, domain, TOP_PAGES_LIMIT);
  } catch (error) {
    console.warn('[Technik-Wächter] Top-Seiten aus der Search Console nicht geladen:', error instanceof Error ? error.message : error);
    return null;
  }
}
