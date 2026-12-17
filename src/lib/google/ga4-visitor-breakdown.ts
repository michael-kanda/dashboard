// src/lib/google/ga4-visitor-breakdown.ts
// GA4-Abfragen für die Aufteilung in den Kacheln Neue Besucher (Kanal des ersten Besuchs) und
// Besucher (Gerät), jeweils mit dem gleich langen Zeitraum davor in derselben Abfrage.
import { google } from 'googleapis';
import { createAuth } from './client';
import { ga4RunReport } from './ga4-runtime';
import { requestBudgetOptions } from '../sync/request-budget';
import { parseGa4Metric } from '@/lib/ga4-metrics';
import { groupBreakdown, type BreakdownItem, type VisitorBreakdownData } from '@/lib/visitor-breakdown';
import { mergeGoogleAdsChannel } from '@/lib/channel-labels';

interface Window { startDate: string; endDate: string }

async function breakdown(
  propertyId: string,
  dimension: string,
  metric: string,
  current: Window,
  previous: Window,
  mergeKey?: (key: string) => string,
): Promise<BreakdownItem[]> {
  const analytics = google.analyticsdata({ version: 'v1beta', auth: createAuth(), ...requestBudgetOptions() });
  const response = await ga4RunReport(analytics, {
    property: propertyId.startsWith('properties/') ? propertyId : `properties/${propertyId}`,
    requestBody: {
      dateRanges: [{ ...current, name: 'current' }, { ...previous, name: 'previous' }],
      dimensions: [{ name: dimension }],
      metrics: [{ name: metric }],
      limit: '100',
    },
  });
  // Mit zwei benannten Datumsbereichen hängt GA4 den Namen des Bereichs als letzte Dimension an.
  const rows = (response.data.rows ?? []).map((row) => ({
    key: row.dimensionValues?.[0]?.value ?? '',
    range: row.dimensionValues?.[1]?.value ?? 'current',
    value: parseGa4Metric(row.metricValues?.[0]?.value),
  }));
  return groupBreakdown(rows, 3, mergeKey);
}

/** Neue Besucher nach erstem Kanal und Besucher nach Gerät; einzelne Fehler lassen den Teil weg. */
export async function getVisitorBreakdown(propertyId: string, current: Window, previous: Window): Promise<VisitorBreakdownData | undefined> {
  const result: VisitorBreakdownData = {};
  try {
    // Such-Anzeigen, Performance Max und Shopping-Anzeigen als eine Zeile „Google-Anzeigen“
    const items = await breakdown(propertyId, 'firstUserDefaultChannelGroup', 'newUsers', current, previous, mergeGoogleAdsChannel);
    if (items.length) result.newUsersByChannel = items;
  } catch (e) {
    console.warn('[Besucher-Aufteilung] Kanal fehlgeschlagen (ignoriert):', e instanceof Error ? e.message : e);
  }
  try {
    const items = await breakdown(propertyId, 'deviceCategory', 'totalUsers', current, previous);
    if (items.length) result.usersByDevice = items;
  } catch (e) {
    console.warn('[Besucher-Aufteilung] Gerät fehlgeschlagen (ignoriert):', e instanceof Error ? e.message : e);
  }
  return result.newUsersByChannel || result.usersByDevice ? result : undefined;
}
