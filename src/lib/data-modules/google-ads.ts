import type { GoogleAdsData, ProjectDashboardData } from '../dashboard-shared';
import {
  createDataIssue,
  resolveDataStatus,
  selectMetricMetadata,
  type DataModuleResult,
} from './contracts.ts';

export interface GoogleAdsDashboardData {
  report: GoogleAdsData | null;
  source: 'ga4' | 'sheet' | null;
  configuredSheetId: string | null;
  hasRows: boolean;
  hasRenderableData: boolean;
  /**
   * Conversions laut Google Ads im Zeitraum, für „Abschlüsse & Anfragen“ und den Kalender. Unabhängig
   * davon, ob der Bereich Google Ads Performance sichtbar ist: GA4 zählt dann ohne Google-Anzeigen,
   * diese Zahl gehört immer dazu. undefined, wenn das Sheet nicht gelesen werden konnte (leerer Platzhalter).
   */
  conversions?: number;
  /** Umsatz laut Google Ads (Conversion-Wert), wie conversions; nur, wenn das Sheet die Spalte hat */
  conversionValue?: number;
}

export function hasGoogleAdsRows(data?: GoogleAdsData | null) {
  if (!data) return false;
  return data.rows.length > 0
    || (data.campaignRows?.length ?? 0) > 0
    || Object.keys(data.metricsByCampaign ?? {}).length > 0
    || (data.totals?.cost ?? 0) > 0;
}

export function createGoogleAdsDataModule(
  input: ProjectDashboardData,
): DataModuleResult<GoogleAdsDashboardData> {
  const report = input.googleAdsData ?? null;
  const error = input.apiErrors?.googleAds ?? null;
  const issues = createDataIssue('google_ads_request_failed', error);
  const configured = Boolean(report?.configuredSheetId || report || error);
  const hasRows = hasGoogleAdsRows(report);
  const hasRenderableData = hasRows || report?.source === 'sheet';

  return {
    meta: {
      source: 'google-ads',
      status: resolveDataStatus({ configured, hasData: hasRows, issues }),
      configured,
      fromCache: input.fromCache === true,
      lastUpdatedAt: input.metricMetadata?.['googleAds.cost']?.updatedAt ?? null,
      issues,
    },
    data: {
      report,
      source: report?.source ?? null,
      configuredSheetId: report?.configuredSheetId ?? null,
      hasRows,
      hasRenderableData,
      ...(report && !(error && !hasRows) && Number.isFinite(report.totals?.conversions)
        ? {
            conversions: report.totals.conversions,
            ...(Number.isFinite(report.totals.conversionValue) ? { conversionValue: report.totals.conversionValue } : {}),
          }
        : {}),
    },
    metrics: selectMetricMetadata(input.metricMetadata, ['googleAds.']),
  };
}
