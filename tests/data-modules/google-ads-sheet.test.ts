import assert from 'node:assert/strict';
import test from 'node:test';
import {
  googleAdsDailyConversions,
  parseGoogleAdsSheetNumber,
  sheetIsoDate,
  sumGoogleAdsConversionValue,
  readGoogleAdsConversions,
  reconcileGoogleAdsCampaignConversions,
} from '../../src/lib/google-ads-sheet.ts';
import type { GoogleAdsRow } from '../../src/lib/dashboard-shared.ts';

function row(campaign: string, conversions: number): GoogleAdsRow {
  return {
    campaign,
    adGroup: '–',
    adName: '–',
    keyword: '–',
    searchQuery: '–',
    landingPage: '–',
    cost: 10,
    clicks: 5,
    impressions: 100,
    cpc: 2,
    roas: 0,
    conversions,
    sessions: 0,
    engagedSessions: 0,
  };
}

test('parses German and English Google Ads number formats', () => {
  assert.equal(parseGoogleAdsSheetNumber('1.234,56'), 1234.56);
  assert.equal(parseGoogleAdsSheetNumber('1,234.56'), 1234.56);
  assert.equal(parseGoogleAdsSheetNumber('2,00'), 2);
  assert.equal(parseGoogleAdsSheetNumber(2), 2);
});

test('recognizes conversion header variants', () => {
  assert.equal(readGoogleAdsConversions({ 'Conversions': '2,00' }), 2);
  assert.equal(readGoogleAdsConversions({ 'Conv.': '1.5' }), 1.5);
  assert.equal(readGoogleAdsConversions({ 'Alle Conversions': '3' }), 3);
});

test('uses one detail level when campaign conversions are missing', () => {
  const result = reconcileGoogleAdsCampaignConversions(
    [row('Steiermark', 0), row('Wien', 0)],
    [
      [row('Steiermark', 2), row('Wien', 1)],
      [row('Steiermark', 2), row('Wien', 1)],
    ],
  );

  assert.equal(result.conversions, 3);
  assert.equal(result.fallbackUsed, true);
  assert.deepEqual(result.rows.map((item) => item.conversions), [2, 1]);
});

test('keeps campaign conversions and does not double count detail levels', () => {
  const result = reconcileGoogleAdsCampaignConversions(
    [row('Steiermark', 2)],
    [[row('Steiermark', 2)]],
  );

  assert.equal(result.conversions, 2);
  assert.equal(result.fallbackUsed, false);
});

test('Conversions pro Tag aus dem Sheet: Kampagnenebene, nur im Fenster, sonst Detailebene', () => {
  const campaigns = [
    { Datum: '2026-04-30', Kampagne: 'A', Conversions: '5' },
    { Datum: '2026-05-04', Kampagne: 'A', Conversions: '1,5' },
    { Datum: '2026-05-04', Kampagne: 'B', Conversions: '1' },
    { Datum: '2026-05-06', Kampagne: 'A', Conversions: '0' },
    { Datum: '2026-05-08', Kampagne: 'A', Conversions: '9' },
  ];
  const result = googleAdsDailyConversions([campaigns], '2026-05-01', '2026-05-07');
  assert.equal(result.firstDataDate, '2026-04-30');
  assert.deepEqual(result.byDate, { '2026-05-04': 2.5 });

  // Kampagnenebene ohne Conversions im Fenster: erste Detailebene mit Conversions
  const empty = [{ Datum: '2026-05-04', Kampagne: 'A', Conversions: '0' }];
  const adGroups = [{ Datum: '2026-05-05', Kampagne: 'A', Conversions: '2' }];
  const fallback = googleAdsDailyConversions([empty, [], adGroups], '2026-05-01', '2026-05-07');
  assert.deepEqual(fallback.byDate, { '2026-05-05': 2 });
  assert.equal(fallback.firstDataDate, '2026-05-04');

  assert.equal(sheetIsoDate('2026-05-04'), '2026-05-04');
  assert.equal(sheetIsoDate(''), null);
  assert.equal(sheetIsoDate('kein Datum'), null);
});

test('Conversion-Wert aus dem Sheet: nur mit Spalte, erste Ebene mit Spalte zählt', () => {
  const campaigns = [
    { Datum: '2026-12-01', Kampagne: 'A', Conversions: '2', 'Conv. value': '120,50' },
    { Datum: '2026-12-02', Kampagne: 'B', Conversions: '1', 'Conv. value': '99.5' },
  ];
  assert.equal(sumGoogleAdsConversionValue([campaigns]), 220);
  // deutsche Spaltennamen
  assert.equal(sumGoogleAdsConversionValue([[{ Kampagne: 'A', 'Conversion-Wert': '1.234,56' }]]), 1234.56);
  // ohne Spalte: kein Wert statt 0
  assert.equal(sumGoogleAdsConversionValue([[{ Kampagne: 'A', Conversions: '2' }]]), undefined);
  // Kampagnen ohne Spalte, Anzeigengruppen mit Spalte: nur diese eine Ebene
  assert.equal(sumGoogleAdsConversionValue([[{ Kampagne: 'A' }], [{ Kampagne: 'A', 'Conv. value': '50' }], [{ 'Conv. value': '50' }]]), 50);
});

test('Conversions pro Tag am Tag der Anfrage, wenn das Sheet „nach Conv.-Zeit“ hat; Summen bleiben bei Conversions', () => {
  // Ein Abschluss: Klicks am 11. und 16. Dez., Anfrage am 18. Dez. (wie bei anwalt-hofer.at)
  const campaigns = [
    { Datum: '2026-12-11', Kampagne: 'Suche', Conversions: '0,333336', 'Conversions (nach Conv.-Zeit)': '0' },
    { Datum: '2026-12-16', Kampagne: 'PMax', Conversions: '0,666664', 'Conversions (nach Conv.-Zeit)': '0' },
    { Datum: '2026-12-18', Kampagne: 'Suche', Conversions: '0', 'Conversions (nach Conv.-Zeit)': '0,333336' },
    { Datum: '2026-12-18', Kampagne: 'PMax', Conversions: '0', 'Conversions (nach Conv.-Zeit)': '0,666664' },
  ];
  const result = googleAdsDailyConversions([campaigns], '2026-12-01', '2026-12-21');
  assert.equal(result.byConversionDate, true);
  assert.deepEqual(Object.keys(result.byDate), ['2026-12-18']);
  assert.ok(Math.abs(result.byDate['2026-12-18'] - 1) < 1e-9);

  // Summen: „Conversions“ wie in Google Ads, auch wenn die zweite Spalte davor steht
  assert.equal(readGoogleAdsConversions({ 'Conversions (nach Conv.-Zeit)': '3', Conversions: '2' }), 2);

  // Altes Sheet ohne die Spalte: wie bisher am Tag des Klicks
  const old = googleAdsDailyConversions([[{ Datum: '2026-12-16', Kampagne: 'A', Conversions: '1' }]], '2026-12-01', '2026-12-21');
  assert.equal(old.byConversionDate, undefined);
  assert.deepEqual(old.byDate, { '2026-12-16': 1 });
});
