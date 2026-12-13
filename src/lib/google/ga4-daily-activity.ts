// src/lib/google/ga4-daily-activity.ts
// Tageswerte der letzten 26 Wochen für „Wann kommen Ihre Besucher?“: Besucher pro Tag und, wenn im
// Projekt zugeordnet, Abschlüsse & Anfragen pro Tag. Zwei kleine GA4-Abfragen, unabhängig vom
// gewählten Zeitraum, damit der Kalender immer 26 Wochen zeigt.
import { google } from 'googleapis';
import { createAuth } from './client';
import { ga4RunReport } from './ga4-runtime';
import { eventFilter } from './ga4-conversion-goals';
import { requestBudgetOptions } from '../sync/request-budget';
import { parseGa4Metric } from '@/lib/ga4-metrics';
import { hasConversionGoals, type ConversionSetup } from '@/lib/conversion-goals';
import { dailyActivityStart, fillDailyActivity, type DailyActivityData } from '@/lib/daily-activity';

function ga4IsoDate(value: string): string {
  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
}

export async function getDailyActivityData(
  propertyId: string,
  endDate: string,
  setup: ConversionSetup | null,
  options: { excludeGoogleAds?: boolean } = {},
): Promise<DailyActivityData> {
  const analytics = google.analyticsdata({ version: 'v1beta', auth: createAuth(), ...requestBudgetOptions() });
  const property = propertyId.startsWith('properties/') ? propertyId : `properties/${propertyId}`;
  const startDate = dailyActivityStart(endDate);
  const dateRanges = [{ startDate, endDate }];

  const visitorsResponse = await ga4RunReport(analytics, {
    property,
    requestBody: { dateRanges, dimensions: [{ name: 'date' }], metrics: [{ name: 'totalUsers' }], limit: '400' },
  });
  const visitors = new Map<string, number>();
  for (const row of visitorsResponse.data.rows ?? []) {
    const date = row.dimensionValues?.[0]?.value;
    if (date) visitors.set(ga4IsoDate(date), parseGa4Metric(row.metricValues?.[0]?.value));
  }

  let conversions: Map<string, number> | null = null;
  const goalNames = setup && hasConversionGoals(setup)
    ? setup.events.filter((event) => event.group === 'goal').map((event) => event.name)
    : [];
  if (goalNames.length) {
    const conversionsResponse = await ga4RunReport(analytics, {
      property,
      requestBody: {
        dateRanges,
        dimensions: [{ name: 'date' }],
        metrics: [{ name: 'eventCount' }],
        dimensionFilter: eventFilter(goalNames, options.excludeGoogleAds === true),
        limit: '400',
      },
    });
    conversions = new Map();
    for (const row of conversionsResponse.data.rows ?? []) {
      const date = row.dimensionValues?.[0]?.value;
      if (date) conversions.set(ga4IsoDate(date), parseGa4Metric(row.metricValues?.[0]?.value));
    }
  }

  const data = fillDailyActivity(startDate, endDate, visitors, conversions);
  return conversions && options.excludeGoogleAds === true ? { ...data, excludesGoogleAds: true } : data;
}
