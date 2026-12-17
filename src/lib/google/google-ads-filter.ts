// src/lib/google/google-ads-filter.ts
// Ein Filter für „Besuch über Google-Anzeigen“ in GA4, gemeinsam für Abschlüsse & Anfragen (herausrechnen
// und zählen), den Kalender und die Kennzahl Google-Anzeigen im Verlauf.
import type { analyticsdata_v1beta } from 'googleapis';

/** Medium, mit dem Google Ads Besuche kennzeichnet (automatisch „cpc“, von Hand oft „ppc“). */
const GOOGLE_ADS_MEDIUMS = ['cpc', 'ppc', 'paid', 'paidsearch'];

/**
 * Nur Besuche über Google-Anzeigen: Such-Anzeigen (google / cpc und Verwandte), kanalübergreifende
 * Kampagnen wie Performance Max (Kanal „Cross-network“, Quelle dort „(data not available)“) und jeder
 * Besuch mit Kampagne aus dem verknüpften Google-Ads-Konto, wie in Google Ads Performance.
 * Microsoft Ads (bing / cpc) gehören nicht dazu, die zählt Google Ads nicht.
 */
export const googleAdsSessionFilter: analyticsdata_v1beta.Schema$FilterExpression = {
  orGroup: {
    expressions: [
      {
        andGroup: {
          expressions: [
            { filter: { fieldName: 'sessionSource', stringFilter: { matchType: 'EXACT', value: 'google', caseSensitive: false } } },
            { filter: { fieldName: 'sessionMedium', inListFilter: { values: GOOGLE_ADS_MEDIUMS, caseSensitive: false } } },
          ],
        },
      },
      { filter: { fieldName: 'sessionDefaultChannelGroup', stringFilter: { matchType: 'EXACT', value: 'Cross-network' } } },
      { notExpression: { filter: { fieldName: 'sessionGoogleAdsCampaignName', stringFilter: { matchType: 'EXACT', value: '(not set)' } } } },
    ],
  },
};
