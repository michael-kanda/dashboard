import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wholeDailyCounts } from '../../src/lib/whole-daily-counts.ts';

test('Bruchteile aus Google Ads werden ganze Abschlüsse, die Summe bleibt', () => {
  // Ein Abschluss, von Google Ads auf zwei Klick-Tage verteilt (wie bei anwalt-hofer.at)
  assert.deepEqual(wholeDailyCounts({ '2026-12-16': 0.666664, '2026-12-11': 0.333336 }), { '2026-12-16': 1 });
  // Ganze Zahlen bleiben, wie sie sind
  assert.deepEqual(wholeDailyCounts({ '2026-12-01': 2, '2026-12-03': 1 }), { '2026-12-01': 2, '2026-12-03': 1 });
  // Summe aller Tage = gerundete Summe der Bruchteile
  const result = wholeDailyCounts({ a: 0.4, b: 0.4, c: 0.4, d: 1.3, e: 0.5 });
  assert.equal(Object.values(result).reduce((sum, value) => sum + value, 0), 3);
  assert.ok(Object.values(result).every(Number.isInteger));
  assert.deepEqual(wholeDailyCounts({ a: 0, b: -1 }), {});
});
