import assert from 'node:assert/strict';
import test from 'node:test';
import { createGoogleAdsDataModule } from '../../src/lib/data-modules/google-ads.ts';

const emptyTotals = {
  cost: 0,
  clicks: 0,
  avgCpc: 0,
  roas: 0,
  conversions: 0,
  sessions: 0,
  engagedSessions: 0,
};

test('Google Ads preserves a configured Sheet as a renderable report', () => {
  const result = createGoogleAdsDataModule({
    googleAdsData: {
      rows: [],
      landingPageRows: [],
      totals: emptyTotals,
      source: 'sheet',
      configuredSheetId: 'sheet-123',
    },
  });

  assert.equal(result.meta.configured, true);
  assert.equal(result.meta.status, 'empty');
  assert.equal(result.data.source, 'sheet');
  assert.equal(result.data.hasRows, false);
  assert.equal(result.data.hasRenderableData, true);
});

test('Google Ads is not configured without GA4 or Sheet data', () => {
  const result = createGoogleAdsDataModule({});
  assert.equal(result.meta.status, 'not_configured');
  assert.equal(result.data.report, null);
});

test('Conversions für Abschlüsse: aus Google Ads, auch ohne Zeilen; nicht aus einem leeren Platzhalter nach Fehler', () => {
  const sheet = { rows: [], landingPageRows: [], source: 'sheet' as const, configuredSheetId: 'sheet-123' };
  const withData = createGoogleAdsDataModule({
    googleAdsData: { ...sheet, totals: { ...emptyTotals, cost: 120, conversions: 7.6 } },
  });
  assert.equal(withData.data.conversions, 7.6);

  // Sheet gelesen, im Zeitraum keine Anzeigen: 0 ist eine echte Zahl
  const noAds = createGoogleAdsDataModule({ googleAdsData: { ...sheet, totals: emptyTotals } });
  assert.equal(noAds.data.conversions, 0);

  // Sheet nicht lesbar, nur der leere Platzhalter: keine Zahl statt falscher 0
  const failed = createGoogleAdsDataModule({
    googleAdsData: { ...sheet, totals: emptyTotals },
    apiErrors: { googleAds: 'Sheet nicht verfügbar' },
  });
  assert.equal(failed.data.conversions, undefined);

  assert.equal(createGoogleAdsDataModule({}).data.conversions, undefined);
});

test('Conversion-Wert für den Umsatz: nur, wenn das Sheet ihn liefert', () => {
  const sheet = { rows: [], landingPageRows: [], source: 'sheet' as const, configuredSheetId: 'sheet-123' };
  const withValue = createGoogleAdsDataModule({ googleAdsData: { ...sheet, totals: { ...emptyTotals, conversions: 4, conversionValue: 220 } } });
  assert.equal(withValue.data.conversionValue, 220);
  const without = createGoogleAdsDataModule({ googleAdsData: { ...sheet, totals: { ...emptyTotals, conversions: 4 } } });
  assert.equal(without.data.conversions, 4);
  assert.equal(without.data.conversionValue, undefined);
});
