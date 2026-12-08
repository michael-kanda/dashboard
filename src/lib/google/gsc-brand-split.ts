// src/lib/google/gsc-brand-split.ts
// Klicks je Suchbegriff aus der Search Console für die Aufteilung Marke / Themen (brand-split.ts).
import { google } from 'googleapis';
import { createAuth } from './client';
import { requestBudgetOptions } from '../sync/request-budget';
import type { QueryClicks } from '@/lib/brand-split';

/** Zeilen pro Abruf (Höchstwert der Search Console) */
const PAGE_SIZE = 25_000;
/** Höchstens so viele Abrufe; bei KMU-Websites reicht fast immer einer */
const MAX_PAGES = 2;

/** Suchbegriffe mit mindestens einem Klick im Zeitraum */
export async function getClicksByQuery(siteUrl: string, startDate: string, endDate: string): Promise<QueryClicks[]> {
  const searchconsole = google.searchconsole({ version: 'v1', auth: createAuth(), ...requestBudgetOptions() });
  const result: QueryClicks[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const response = await searchconsole.searchanalytics.query({
      siteUrl,
      requestBody: {
        dataState: 'all', // frische Daten bis gestern, wie die Kennzahlen
        startDate,
        endDate,
        dimensions: ['query'],
        rowLimit: PAGE_SIZE,
        startRow: page * PAGE_SIZE,
      },
    });
    const rows = response.data.rows ?? [];
    for (const row of rows) {
      const clicks = row.clicks ?? 0;
      const query = row.keys?.[0] ?? '';
      // Nach Klicks absteigend sortiert: ab dem ersten Suchbegriff ohne Klick kommt nichts mehr
      if (clicks <= 0) return result;
      if (query) result.push({ query, clicks });
    }
    if (rows.length < PAGE_SIZE) break;
  }
  return result;
}
