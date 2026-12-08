import assert from 'node:assert/strict';
import test from 'node:test';
import {
  adsPromptData,
  buildAdsReportContent,
  buildAdsReportEmail,
  hasAdsActivity,
  previousWindow,
} from '../../src/lib/google-ads-report/content.ts';
import { optOutUrl, verifyOptOut } from '../../src/lib/monthly-report/token.ts';
import type { GoogleAdsData, GoogleAdsRow } from '../../src/lib/dashboard-shared.ts';

/** Intl setzt vor „€“ ein geschütztes Leerzeichen. */
const plain = (value: string) => value.replace(/\u00a0/g, ' ');

function row(values: Partial<GoogleAdsRow>): GoogleAdsRow {
  return {
    campaign: '–', adGroup: '–', adName: '–', keyword: '–', searchQuery: '–', landingPage: '–',
    cost: 0, clicks: 0, impressions: 0, cpc: 0, roas: 0, conversions: 0, sessions: 0, engagedSessions: 0,
    ...values,
  };
}

const sheet: GoogleAdsData = {
  source: 'sheet',
  rows: [],
  landingPageRows: [],
  totals: { cost: 1240, clicks: 684, avgCpc: 1.81, roas: 0, conversions: 21, sessions: 0, engagedSessions: 0, impressions: 18420 },
  campaignRows: [
    row({ campaign: 'Familienrecht', cost: 400, clicks: 200, conversions: 9 }),
    row({ campaign: 'Familienrecht', cost: 240, clicks: 152, conversions: 5 }),
    row({ campaign: 'Erbrecht', cost: 390, clicks: 214, conversions: 7 }),
    row({ campaign: 'Verkehrsrecht', cost: 210, clicks: 118, conversions: 0 }),
  ],
  searchQueryRows: [
    row({ searchQuery: 'scheidungsanwalt wien', clicks: 96 }),
    row({ searchQuery: 'anwalt erbrecht', clicks: 71 }),
    row({ searchQuery: 'scheidung kosten', clicks: 54 }),
  ],
};

test('Vorperiode: gleich lang und direkt davor', () => {
  assert.deepEqual(previousWindow('2026-11-01', '2026-11-30'), { startDate: '2026-10-02', endDate: '2026-10-31' });
  assert.deepEqual(previousWindow('2026-03-01', '2026-03-30'), { startDate: '2026-01-30', endDate: '2026-02-28' });
  assert.equal(previousWindow('2026-11-30', '2026-11-01'), null);
});

test('Ads-Bericht: Kennzahlen mit Vergleich, Kampagnen nach Kosten, Suchanfragen nach Klicks', () => {
  const content = buildAdsReportContent(sheet, { cost: 1170, clicks: 611, avgCpc: 0, roas: 0, conversions: 16, sessions: 0, engagedSessions: 0, impressions: 17880 });
  const byLabel = Object.fromEntries(content.metrics.map((m) => [m.label, m]));
  assert.equal(plain(byLabel['Kosten'].value), '1.240 €');
  assert.equal(Math.round(byLabel['Klicks'].change!), 12);
  assert.equal(Math.round(byLabel['Conversions'].change!), 31);
  assert.equal(plain(byLabel['Kosten pro Conversion'].value), '59,05 €');
  assert.ok(byLabel['Kosten pro Conversion'].change! < 0);
  assert.equal(byLabel['Kosten pro Conversion'].better, 'down');
  assert.ok(byLabel['Impressionen']);
  assert.equal(byLabel['Umsatz je Euro Werbung (ROAS)'], undefined, 'ROAS nur mit Umsatz');
  assert.deepEqual(content.campaigns.map((c) => [c.label, plain(c.cost), c.conversions, plain(c.costPerConversion)]), [
    ['Familienrecht', '640 €', '14', '45,71 €'],
    ['Erbrecht', '390 €', '7', '55,71 €'],
    ['Verkehrsrecht', '210 €', '0', '–'],
  ]);
  assert.deepEqual(content.queries.map((q) => q.query), ['scheidungsanwalt wien', 'anwalt erbrecht', 'scheidung kosten']);
});

test('Ads-Bericht ohne Vorperiode: kein Vergleich, bei wenigen Conversions keine Bewertung', () => {
  const few = { ...sheet, totals: { ...sheet.totals, conversions: 3 } };
  const content = buildAdsReportContent(few, null);
  assert.ok(content.metrics.every((m) => m.change === null));
  assert.match(adsPromptData('kanzlei-demo.at', '01.11.2026 bis 30.11.2026', content), /Bewerte die Kosten pro Conversion nicht/);
  assert.doesNotMatch(adsPromptData('kanzlei-demo.at', 'x', buildAdsReportContent(sheet, null)), /Bewerte die Kosten/);
  assert.equal(hasAdsActivity({ ...sheet, totals: { ...sheet.totals, cost: 0, clicks: 0 } }), false);
  assert.equal(hasAdsActivity(undefined), false);
});

test('Ads-Mail: Betreff, eigener Abmeldelink, Hinweis zur Quelle, HTML ohne eingeschleusten Code', () => {
  const content = buildAdsReportContent({ ...sheet, campaignRows: [row({ campaign: '<b>Aktion</b>', cost: 10, clicks: 5 })] }, null);
  const unsubscribeUrl = optOutUrl('https://app.datapeak.at', '00000000-0000-0000-0000-000000000001', 'chef@firma.at', 'k', 'ads');
  const mail = buildAdsReportEmail({
    domain: 'kanzlei-demo.at', periodLabel: 'November 2026', windowLabel: '01.11.2026 bis 30.11.2026', content,
    summary: 'Gut gelaufen.', reportUrl: 'https://app.datapeak.at/projekt/1', unsubscribeUrl,
  });
  assert.equal(mail.subject, 'DataPeak Google Ads Bericht November 2026 · kanzlei-demo.at');
  assert.match(mail.html, /&lt;b&gt;Aktion&lt;\/b&gt;/);
  assert.doesNotMatch(mail.html, /<b>Aktion/);
  assert.match(mail.text, /Conversions laut Google Ads/);
  assert.match(mail.text, /Keinen Google Ads Bericht mehr erhalten/);
  assert.match(unsubscribeUrl, /k=ads/);
});

test('Abmeldelinks: Ads-Link meldet nicht vom Monatsbericht ab und umgekehrt', () => {
  const projectId = '00000000-0000-0000-0000-000000000001';
  const adsUrl = new URL(optOutUrl('https://app.datapeak.at', projectId, 'chef@firma.at', 'k', 'ads'));
  const monthlyUrl = new URL(optOutUrl('https://app.datapeak.at', projectId, 'chef@firma.at', 'k'));
  const [r, adsSig, monthlySig] = [adsUrl.searchParams.get('r')!, adsUrl.searchParams.get('s')!, monthlyUrl.searchParams.get('s')!];
  assert.equal(verifyOptOut(projectId, r, adsSig, 'k', 'ads'), true);
  assert.equal(verifyOptOut(projectId, r, adsSig, 'k', 'monthly'), false);
  assert.equal(verifyOptOut(projectId, r, monthlySig, 'k', 'ads'), false);
  assert.equal(verifyOptOut(projectId, r, monthlySig, 'k'), true);
  assert.equal(monthlyUrl.searchParams.get('k'), null);
});
