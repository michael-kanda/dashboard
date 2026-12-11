import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GOOGLE_GENAI_DATA_START,
  buildGoogleGenAiPerformance,
  clampGenAiDateRange,
  genAiPromptSummary,
  isGenAiRangeFullyCovered,
  toGenAiBreakdown,
} from '../../src/lib/google/gsc-genai.ts';

test('GenAI date range is cut to the first day Google has data for', () => {
  assert.equal(clampGenAiDateRange('2026-04-01', '2026-05-17'), null);
  assert.deepEqual(clampGenAiDateRange('2026-05-01', '2026-05-31'), {
    startDate: GOOGLE_GENAI_DATA_START,
    endDate: '2026-05-31',
    clamped: true,
  });
  assert.deepEqual(clampGenAiDateRange('2026-11-01', '2026-11-30'), {
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    clamped: false,
  });
  assert.equal(isGenAiRangeFullyCovered('2026-05-17'), false);
  assert.equal(isGenAiRangeFullyCovered('2026-05-18'), true);
});

test('GenAI breakdown merges duplicate keys and sorts by impressions', () => {
  const rows = toGenAiBreakdown([
    { keys: ['https://example.com/b'], clicks: 1, impressions: 10 },
    { keys: ['https://example.com/a'], clicks: 4, impressions: 30 },
    { keys: ['https://example.com/b'], clicks: 2, impressions: 25 },
  ]);
  assert.deepEqual(rows, [
    { key: 'https://example.com/b', impressions: 35, clicks: 3 },
    { key: 'https://example.com/a', impressions: 30, clicks: 4 },
  ]);
});

test('GenAI performance sums clicks and impressions from the date rows', () => {
  const result = buildGoogleGenAiPerformance({
    dateRows: [
      { keys: ['2026-11-02'], clicks: 5, impressions: 200 },
      { keys: ['2026-11-01'], clicks: 3, impressions: 100 },
    ],
    pageRows: [{ keys: ['https://example.com/guide'], clicks: 8, impressions: 300 }],
    countryRows: [{ keys: ['aut'], clicks: 8, impressions: 300 }],
    deviceRows: [{ keys: ['MOBILE'], clicks: 8, impressions: 300 }],
  });

  assert.equal(result.status, 'available');
  assert.equal(result.source, 'gsc-api-scope');
  assert.equal(result.totalImpressions, 300);
  assert.equal(result.totalClicks, 8);
  assert.equal(result.ctr, 8 / 300);
  assert.equal(result.trend[0]?.date, new Date('2026-11-01').getTime());
  assert.equal(result.trend[1]?.clicks, 5);
  assert.equal(result.topPages[0]?.clicks, 8);
  assert.equal(result.availableFrom, undefined);
});

test('GenAI performance without rows reports no impressions instead of an error', () => {
  const result = buildGoogleGenAiPerformance({
    dateRows: undefined,
    pageRows: [],
    countryRows: [],
    deviceRows: [],
    availableFrom: GOOGLE_GENAI_DATA_START,
  });

  assert.equal(result.status, 'unavailable');
  assert.equal(result.totalImpressions, 0);
  assert.equal(result.totalClicks, 0);
  assert.equal(result.availableFrom, GOOGLE_GENAI_DATA_START);
});

test('GenAI prompt summary only with real figures, change labelled as Vorperiode', () => {
  assert.equal(genAiPromptSummary(undefined), null);
  assert.equal(genAiPromptSummary({ status: 'unavailable', totalImpressions: 0 } as never), null);
  const text = genAiPromptSummary({
    status: 'available',
    totalImpressions: 3267,
    impressionsChange: 31.4,
    totalClicks: 99,
    clicksChange: 26.8,
    ctr: 0.0303,
    topPages: [{ key: '/a/', impressions: 842, clicks: 31 }],
    availableFrom: '2026-05-18',
  } as never);
  assert.ok(text?.includes('Einblendungen in AI Overviews und AI Mode: 3.267 (+31,4 % zur Vorperiode)'));
  assert.ok(text?.includes('Klicks aus diesen KI-Antworten: 99 (+26,8 % zur Vorperiode), Klickrate 3,0 %'));
  assert.ok(text?.includes('/a/ (842, 31 Klicks)'));
  assert.ok(text?.includes('erst ab dem 18. Mai 2026'));
});

test('GenAI prompt summary lists the displacement check when present', () => {
  const summary = genAiPromptSummary({
    ...buildGoogleGenAiPerformance({
      dateRows: [{ keys: ['2026-11-01'], clicks: 2, impressions: 100 }],
      pageRows: [{ keys: ['https://example.com/a'], clicks: 2, impressions: 100 }],
      countryRows: [],
      deviceRows: [],
    }),
    displacement: {
      checkedPages: 1,
      items: [{
        page: 'https://example.com/a',
        kind: 'ranking_drop',
        genAiImpressions: 100,
        genAiImpressionsPrevious: 40,
        genAiClicks: 2,
        genAiClicksPrevious: 1,
        classicImpressions: 1000,
        classicImpressionsPrevious: 1000,
        classicCtr: 0.02,
        classicCtrPrevious: 0.04,
        position: 7,
        positionPrevious: 3,
      }],
    },
  });
  assert.match(summary ?? '', /KI-Verdrängungs-Check pro Seite/);
  assert.match(summary ?? '', /https:\/\/example\.com\/a: eher Platzierung gesunken/);
});
