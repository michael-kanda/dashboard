// src/lib/google/ga4-followup.ts
// Folgepfade nach einer Landingpage aus GA4 (aus ga4.ts ausgelagert).
import { ga4RunReport } from './ga4-runtime';
import { createAuth } from './client';
import { google } from 'googleapis';
import { requestBudgetOptions } from '../sync/request-budget';
import type { FollowUpPath, LandingPageFollowUpData } from '@/types/landing-page';
import { logger } from '@/lib/logger';

export async function getLandingPageFollowUpPaths(
  propertyId: string,
  landingPage: string,
  startDate: string,
  endDate: string,
  _siteUrl?: string
): Promise<LandingPageFollowUpData> {
  const formattedPropertyId = propertyId.startsWith('properties/')
    ? propertyId
    : `properties/${propertyId}`;

  const auth = createAuth();
  const analytics = google.analyticsdata({ version: 'v1beta', auth, ...requestBudgetOptions() });

  let normalizedLandingPage = landingPage;

  if (landingPage.startsWith('http')) {
    try {
      const url = new URL(landingPage);
      normalizedLandingPage = url.pathname;
    } catch {
      // Fallback: Behalte Original
    }
  }

  const landingPageBase = normalizedLandingPage.split('?')[0];
  const cleanLandingPage = landingPageBase.startsWith('/')
    ? landingPageBase
    : `/${landingPageBase}`;

  logger.debug(`[GA4 Followup] Property: ${formattedPropertyId}`);
  logger.debug(`[GA4 Followup] Landing Page: "${cleanLandingPage}"`);
  logger.debug(`[GA4 Followup] Date Range: ${startDate} - ${endDate}`);

  try {
    const response = await ga4RunReport(analytics, {
      property: formattedPropertyId,
      requestBody: {
        dateRanges: [{ startDate, endDate }],
        dimensions: [{ name: 'pagePath' }],
        metrics: [{ name: 'screenPageViews' }, { name: 'activeUsers' }],
        dimensionFilter: {
          filter: {
            fieldName: 'landingPagePlusQueryString',
            stringFilter: {
              matchType: 'CONTAINS',
              value: cleanLandingPage,
              caseSensitive: false,
            },
          },
        },
        orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }],
        limit: '100',
      },
    });

    const rows = response.data.rows || [];
    logger.debug(`[GA4 Followup] Rows returned: ${rows.length}`);

    if (rows.length > 0) {
      logger.debug(
        `[GA4 Followup] Sample results:`,
        rows.slice(0, 3).map((r) => ({
          path: r.dimensionValues?.[0]?.value,
          views: r.metricValues?.[0]?.value,
        }))
      );
    }

    const followUpPaths: FollowUpPath[] = [];
    let totalPageViews = 0;
    let landingPageViews = 0;

    for (const row of rows) {
      const pagePath = row.dimensionValues?.[0]?.value || '';
      const pageViews = parseInt(row.metricValues?.[0]?.value || '0', 10);

      if (!pagePath || pagePath === '(not set)' || pagePath === '(not provided)') {
        continue;
      }

      const isLandingPage =
        pagePath === cleanLandingPage ||
        pagePath === `${cleanLandingPage}/` ||
        pagePath.replace(/\/$/, '') === cleanLandingPage.replace(/\/$/, '') ||
        (cleanLandingPage === '/' && pagePath === '/');

      if (isLandingPage) {
        landingPageViews = pageViews;
        continue;
      }

      totalPageViews += pageViews;
      followUpPaths.push({ path: pagePath, sessions: pageViews, percentage: 0 });
    }

    logger.debug(`[GA4 Followup] Landing page views: ${landingPageViews}`);
    logger.debug(`[GA4 Followup] Follow-up page views: ${totalPageViews}`);
    logger.debug(`[GA4 Followup] Unique follow-up paths: ${followUpPaths.length}`);

    for (const fp of followUpPaths) {
      fp.percentage =
        landingPageViews > 0 ? (fp.sessions / landingPageViews) * 100 : 0;
    }

    const sortedPaths = followUpPaths
      .sort((a, b) => b.sessions - a.sessions)
      .slice(0, 20);

    return {
      landingPage: cleanLandingPage,
      totalSessions: landingPageViews + totalPageViews,
      landingPageSessions: landingPageViews,
      followUpPaths: sortedPaths,
    };
  } catch (error) {
    console.error('[GA4 Followup] Error:', error);
    return {
      landingPage: cleanLandingPage,
      totalSessions: 0,
      landingPageSessions: 0,
      followUpPaths: [],
    };
  }
}
