import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GENAI_PAGE_ROW_LIMIT,
  buildGenAiDisplacement,
  displacementPromptLines,
  selectDisplacementCandidates,
  type PageTotals,
} from '../../src/lib/google/genai-displacement.ts';

const A = 'https://example.com/ratgeber/a';
const B = 'https://example.com/ratgeber/b';
const C = 'https://example.com/kontakt';

function totals(entries: Array<[string, PageTotals]>): Map<string, PageTotals> {
  return new Map(entries);
}

test('classic numbers are overall minus GenAI, and stable position with falling CTR means AI displacement', () => {
  const result = buildGenAiDisplacement({
    genAiPages: [{ key: A, impressions: 640, clicks: 4 }],
    genAiPagesPrevious: [{ key: A, impressions: 210, clicks: 2 }],
    // klassisch jetzt: 2640 - 640 = 2000 Einblendungen, 50 - 4 = 46 Klicks
    overall: totals([[A, { impressions: 2640, clicks: 50, position: 3.0 }]]),
    // klassisch vorher: 2210 - 210 = 2000 Einblendungen, 84 - 2 = 82 Klicks
    overallPrevious: totals([[A, { impressions: 2210, clicks: 84, position: 3.2 }]]),
  });
  assert.equal(result.checkedPages, 1);
  assert.equal(result.items.length, 1);
  const [item] = result.items;
  assert.equal(item.kind, 'ai_displacement');
  assert.equal(item.classicImpressions, 2000);
  assert.equal(item.classicImpressionsPrevious, 2000);
  assert.equal(item.classicCtr, 46 / 2000);
  assert.equal(item.classicCtrPrevious, 82 / 2000);
});

test('the same pattern with a clear ranking loss is a ranking topic, not AI', () => {
  const result = buildGenAiDisplacement({
    genAiPages: [{ key: A, impressions: 150, clicks: 1 }],
    genAiPagesPrevious: [{ key: A, impressions: 80, clicks: 1 }],
    overall: totals([[A, { impressions: 1150, clicks: 30, position: 6.4 }]]),
    overallPrevious: totals([[A, { impressions: 1080, clicks: 51, position: 2.9 }]]),
  });
  assert.equal(result.items[0]?.kind, 'ranking_drop');
});

test('falling demand (seasonal) is not flagged', () => {
  const result = buildGenAiDisplacement({
    genAiPages: [{ key: A, impressions: 300, clicks: 1 }],
    genAiPagesPrevious: [{ key: A, impressions: 100, clicks: 1 }],
    // klassisch: 500 statt 2000 Einblendungen
    overall: totals([[A, { impressions: 800, clicks: 6, position: 3 }]]),
    overallPrevious: totals([[A, { impressions: 2100, clicks: 61, position: 3 }]]),
  });
  assert.deepEqual(result.items, []);
});

test('small pages are skipped', () => {
  const result = buildGenAiDisplacement({
    genAiPages: [{ key: A, impressions: 40, clicks: 0 }],
    genAiPagesPrevious: [{ key: A, impressions: 10, clicks: 0 }],
    overall: totals([[A, { impressions: 120, clicks: 1, position: 4 }]]),
    overallPrevious: totals([[A, { impressions: 90, clicks: 5, position: 4 }]]),
  });
  assert.equal(result.checkedPages, 0);
  assert.deepEqual(result.items, []);
});

test('more clicks from AI answers is reported as a gain', () => {
  const result = buildGenAiDisplacement({
    genAiPages: [{ key: C, impressions: 310, clicks: 17 }],
    genAiPagesPrevious: [{ key: C, impressions: 120, clicks: 4 }],
    overall: totals([[C, { impressions: 1310, clicks: 57, position: 2 }]]),
    overallPrevious: totals([[C, { impressions: 1120, clicks: 44, position: 2 }]]),
  });
  assert.equal(result.items[0]?.kind, 'ai_gain');
});

test('items are ordered: displacement first, biggest loss on top', () => {
  const result = buildGenAiDisplacement({
    genAiPages: [
      { key: C, impressions: 310, clicks: 17 },
      { key: B, impressions: 260, clicks: 1 },
      { key: A, impressions: 640, clicks: 4 },
    ],
    genAiPagesPrevious: [
      { key: C, impressions: 120, clicks: 4 },
      { key: B, impressions: 95, clicks: 1 },
      { key: A, impressions: 210, clicks: 2 },
    ],
    overall: totals([
      [A, { impressions: 2640, clicks: 50, position: 3.0 }],
      [B, { impressions: 1260, clicks: 25, position: 4.6 }],
      [C, { impressions: 1310, clicks: 57, position: 2 }],
    ]),
    overallPrevious: totals([
      [A, { impressions: 2210, clicks: 84, position: 3.2 }],
      [B, { impressions: 1095, clicks: 37, position: 4.8 }],
      [C, { impressions: 1120, clicks: 44, position: 2 }],
    ]),
  });
  assert.deepEqual(result.items.map((item) => item.page), [A, B, C]);
});

test('candidates need clearly more AI impressions; pages missing from a full previous list are skipped', () => {
  const fullPrevious = Array.from({ length: GENAI_PAGE_ROW_LIMIT }, (_, i) => ({
    key: `https://example.com/p${i}`,
    impressions: 500,
    clicks: 0,
  }));
  assert.deepEqual(
    selectDisplacementCandidates([{ key: A, impressions: 90, clicks: 0 }], fullPrevious),
    [],
  );
  assert.deepEqual(
    selectDisplacementCandidates(
      [
        { key: A, impressions: 90, clicks: 0 },
        { key: B, impressions: 100, clicks: 0 },
        { key: C, impressions: 20, clicks: 0 },
      ],
      [{ key: B, impressions: 90, clicks: 0 }],
    ),
    [A],
  );
});

test('prompt lines name page, verdict and numbers', () => {
  const lines = displacementPromptLines({
    checkedPages: 1,
    items: [{
      page: A,
      kind: 'ai_displacement',
      genAiImpressions: 640,
      genAiImpressionsPrevious: 210,
      genAiClicks: 4,
      genAiClicksPrevious: 2,
      classicImpressions: 2000,
      classicImpressionsPrevious: 2000,
      classicCtr: 0.023,
      classicCtrPrevious: 0.041,
      position: 3.0,
      positionPrevious: 3.2,
    }],
  });
  assert.deepEqual(lines, [
    `${A}: vermutlich KI-Verdrängung (KI-Einblendungen 210 → 640, normale Klickrate 4,1 % → 2,3 %, Position 3,2 → 3,0)`,
  ]);
  assert.deepEqual(displacementPromptLines(undefined), []);
});
