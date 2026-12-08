// src/lib/google/ga4-conversion-goals.ts
// GA4-Abfragen für „Abschlüsse & Anfragen“: Anzahl je zugeordnetem Ereignis (Zeitraum, Vorperiode,
// Vorjahr), Tageswerte, Herkunft nach Channel und bei Online-Käufen der Umsatz. Gezählt wird
// eventCount des Ereignisses, unabhängig davon, ob es in GA4 als Schlüsselereignis markiert ist.
// Außerdem die Ereignisliste der letzten 90 Tage für die Zuordnung im Admin-Bereich.
import { google } from 'googleapis';
import type { analyticsdata_v1beta } from 'googleapis';
import { createAuth } from './client';
import { parseGa4Date } from './dates';
import { ga4RunReport } from './ga4-runtime';
import { requestBudgetOptions } from '../sync/request-budget';
import { parseGa4Metric } from '@/lib/ga4-metrics';
import {
  buildConversionGoals,
  countedEvents,
  hasConversionGoals,
  type ConversionDailyRow,
  type ConversionEventRow,
  type ConversionGoalsData,
  type ConversionPeriod,
  type ConversionSetup,
} from '@/lib/conversion-goals';

interface Window { startDate: string; endDate: string }

export interface ConversionGoalsWindows {
  current: Window;
  previous: Window;
  /** Gleicher Zeitraum ein Jahr davor */
  previousYear: Window;
}

function client() {
  return google.analyticsdata({ version: 'v1beta', auth: createAuth(), ...requestBudgetOptions() });
}

function propertyName(propertyId: string) {
  return propertyId.startsWith('properties/') ? propertyId : `properties/${propertyId}`;
}

function eventFilter(names: string[]): analyticsdata_v1beta.Schema$FilterExpression {
  return { filter: { fieldName: 'eventName', inListFilter: { values: names } } };
}

const PERIOD_NAMES: ConversionPeriod[] = ['current', 'previous', 'previousYear'];

/** Bei mehreren Zeiträumen hängt GA4 die Spalte dateRange mit dem vergebenen Namen an. */
function periodOf(value: string | null | undefined): ConversionPeriod | null {
  return PERIOD_NAMES.includes(value as ConversionPeriod) ? value as ConversionPeriod : null;
}

export async function getConversionGoalsData(
  propertyId: string,
  setup: ConversionSetup,
  windows: ConversionGoalsWindows,
): Promise<ConversionGoalsData | null> {
  if (!hasConversionGoals(setup)) return null;
  const analytics = client();
  const property = propertyName(propertyId);
  const counted = countedEvents(setup).map((event) => event.name);
  const goalNames = setup.events.filter((event) => event.group === 'goal').map((event) => event.name);
  const ranges = (periods: ConversionPeriod[]) => periods.map((name) => ({ ...windows[name], name }));

  // 1) Summen je Ereignis für alle drei Zeiträume in einer Abfrage.
  const totalsResponse = await ga4RunReport(analytics, {
    property,
    requestBody: {
      dateRanges: ranges(['current', 'previous', 'previousYear']),
      dimensions: [{ name: 'eventName' }],
      metrics: [{ name: 'eventCount' }],
      dimensionFilter: eventFilter(counted),
      limit: '1000',
    },
  });
  const totals: ConversionEventRow[] = [];
  for (const row of totalsResponse.data.rows ?? []) {
    const eventName = row.dimensionValues?.[0]?.value ?? '';
    const period = periodOf(row.dimensionValues?.[1]?.value);
    if (eventName && period) totals.push({ eventName, period, count: parseGa4Metric(row.metricValues?.[0]?.value) });
  }

  // 2) Abschlüsse pro Tag im Zeitraum und davor, für den Verlauf.
  const dailyResponse = await ga4RunReport(analytics, {
    property,
    requestBody: {
      dateRanges: ranges(['current', 'previous']),
      dimensions: [{ name: 'date' }, { name: 'eventName' }],
      metrics: [{ name: 'eventCount' }],
      dimensionFilter: eventFilter(goalNames),
      limit: '10000',
    },
  });
  const daily: ConversionDailyRow[] = [];
  for (const row of dailyResponse.data.rows ?? []) {
    const date = row.dimensionValues?.[0]?.value ?? '';
    const eventName = row.dimensionValues?.[1]?.value ?? '';
    const period = periodOf(row.dimensionValues?.[2]?.value);
    if (date && eventName && (period === 'current' || period === 'previous')) {
      daily.push({ eventName, period, date: parseGa4Date(date), count: parseGa4Metric(row.metricValues?.[0]?.value) });
    }
  }

  // 3) Herkunft der Abschlüsse im Zeitraum.
  let channels: { name: string; value: number }[] = [];
  try {
    const channelResponse = await ga4RunReport(analytics, {
      property,
      requestBody: {
        dateRanges: [windows.current],
        dimensions: [{ name: 'sessionDefaultChannelGroup' }],
        metrics: [{ name: 'eventCount' }],
        dimensionFilter: eventFilter(goalNames),
        limit: '20',
      },
    });
    channels = (channelResponse.data.rows ?? []).map((row) => ({
      name: row.dimensionValues?.[0]?.value || 'Unbekannt',
      value: parseGa4Metric(row.metricValues?.[0]?.value),
    }));
  } catch (error) {
    console.warn('[Abschlüsse] Herkunft nicht verfügbar (ignoriert):', error instanceof Error ? error.message : error);
  }

  // 4) Umsatz nur, wenn Online-Käufe als Abschluss zählen.
  let revenue: { current: number; previous: number; previousYear: number; currency: string } | undefined;
  if (goalNames.includes('purchase')) {
    try {
      const revenueResponse = await ga4RunReport(analytics, {
        property,
        requestBody: {
          dateRanges: ranges(['current', 'previous', 'previousYear']),
          metrics: [{ name: 'purchaseRevenue' }],
        },
      });
      revenue = { current: 0, previous: 0, previousYear: 0, currency: revenueResponse.data.metadata?.currencyCode || 'EUR' };
      for (const row of revenueResponse.data.rows ?? []) {
        const period = periodOf(row.dimensionValues?.[0]?.value);
        if (period) revenue[period] = parseGa4Metric(row.metricValues?.[0]?.value);
      }
    } catch (error) {
      console.warn('[Abschlüsse] Umsatz nicht verfügbar (ignoriert):', error instanceof Error ? error.message : error);
    }
  }

  return buildConversionGoals(setup, { totals, daily, channels, withPreviousYear: true, revenue });
}

export interface Ga4EventCount {
  name: string;
  count: number;
}

/** Alle Ereignisse der letzten 90 Tage mit Anzahl, für die Zuordnung im Admin-Bereich. */
export async function listGa4Events(propertyId: string): Promise<Ga4EventCount[]> {
  const response = await ga4RunReport(client(), {
    property: propertyName(propertyId),
    requestBody: {
      dateRanges: [{ startDate: '90daysAgo', endDate: 'yesterday' }],
      dimensions: [{ name: 'eventName' }],
      metrics: [{ name: 'eventCount' }],
      orderBys: [{ metric: { metricName: 'eventCount' }, desc: true }],
      limit: '500',
    },
  });
  return (response.data.rows ?? [])
    .map((row) => ({ name: row.dimensionValues?.[0]?.value ?? '', count: parseGa4Metric(row.metricValues?.[0]?.value) }))
    .filter((event) => event.name);
}
