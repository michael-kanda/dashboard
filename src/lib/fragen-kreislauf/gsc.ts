// src/lib/fragen-kreislauf/gsc.ts
// Search-Console-Abrufe für den Fragen-Kreislauf: Suchanfragen mit Seite (für den Abgleich)
// und Summen für eine Seite bzw. die ganze Website (für den Vorher-nachher-Vergleich).
import { google } from 'googleapis';
import { createAuth } from '@/lib/google/client';
import { requestBudgetOptions } from '@/lib/sync/request-budget';
import type { GscQueryRow } from './logic';

/** Höchstens so viele Zeilen (Suchanfrage × Seite) pro Abgleich */
const QUERY_ROW_LIMIT = 5000;

function client() {
  return google.searchconsole({ version: 'v1', auth: createAuth(), ...requestBudgetOptions() });
}

/** Suchanfragen mit Seite im Zeitraum, nach Einblendungen absteigend */
export async function fetchQueryRows(siteUrl: string, from: string, to: string): Promise<GscQueryRow[]> {
  const response = await client().searchanalytics.query({
    siteUrl,
    requestBody: { dataState: 'all', startDate: from, endDate: to, dimensions: ['query', 'page'], rowLimit: QUERY_ROW_LIMIT },
  });
  return (response.data.rows ?? [])
    .map((row) => ({
      query: row.keys?.[0] ?? '',
      page: row.keys?.[1] ?? '',
      clicks: row.clicks ?? 0,
      impressions: row.impressions ?? 0,
      position: row.position ?? 0,
    }))
    .filter((row) => row.query && row.impressions > 0)
    .sort((a, b) => b.impressions - a.impressions);
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Filter auf genau eine Seite; relative Pfade (aus der Landingpage-Liste) gelten für jeden Host der Property. */
function pageFilter(pageUrl: string) {
  if (/^https?:\/\//i.test(pageUrl)) return { dimension: 'page', operator: 'equals', expression: pageUrl };
  const path = pageUrl.startsWith('/') ? pageUrl : `/${pageUrl}`;
  return { dimension: 'page', operator: 'includingRegex', expression: `^https?://[^/]+${escapeRegex(path)}$` };
}

export interface GscTotals {
  clicks: number;
  impressions: number;
  /** null ohne Einblendungen */
  position: number | null;
}

async function totals(siteUrl: string, from: string, to: string, pageUrl?: string): Promise<GscTotals> {
  const response = await client().searchanalytics.query({
    siteUrl,
    requestBody: {
      dataState: 'all',
      startDate: from,
      endDate: to,
      ...(pageUrl ? { dimensionFilterGroups: [{ filters: [pageFilter(pageUrl)] }] } : {}),
    },
  });
  const row = response.data.rows?.[0];
  const impressions = row?.impressions ?? 0;
  return { clicks: row?.clicks ?? 0, impressions, position: impressions > 0 ? row?.position ?? null : null };
}

export function fetchPageTotals(siteUrl: string, pageUrl: string, from: string, to: string) {
  return totals(siteUrl, from, to, pageUrl);
}

export function fetchSiteTotals(siteUrl: string, from: string, to: string) {
  return totals(siteUrl, from, to);
}
