import { test } from 'node:test';
import assert from 'node:assert/strict';
import { brandSplitChange, splitBrandClicks } from '../../src/lib/brand-split.ts';

test('teilt Klicks in Marke, Themen und von Google nicht genannt', () => {
  const rows = [
    { query: 'kanzlei muster', clicks: 40 },
    { query: 'Kanzlei Müster Wien', clicks: 10 },
    { query: 'scheidung anwalt wien', clicks: 30 },
    { query: 'erstberatung arbeitsrecht kosten', clicks: 15 },
    { query: 'ohne klick', clicks: 0 },
  ];
  const split = splitBrandClicks(rows, 120, 'kanzlei-muster.at', ['kanzlei muster', 'müster']);
  assert.deepEqual(split, { brand: 50, topic: 45, hidden: 25 });
});

test('ohne Marken-Begriffe gilt der Domainname als Marke', () => {
  const split = splitBrandClicks([{ query: 'datapeak login', clicks: 5 }, { query: 'seo dashboard', clicks: 3 }], 8, 'datapeak.at');
  assert.deepEqual(split, { brand: 5, topic: 3, hidden: 0 });
});

test('nicht genannt wird nie negativ', () => {
  assert.equal(splitBrandClicks([{ query: 'thema', clicks: 12 }], 10, 'beispiel.at').hidden, 0);
});

test('Veränderung nur mit Vorher-Wert', () => {
  assert.equal(brandSplitChange(130, 100), 30);
  assert.equal(brandSplitChange(5, 0), null);
  assert.equal(brandSplitChange(5, undefined), null);
});

test('DataMax-Kontext: Marken- und Themen-Klicks mit Vergleich', async () => {
  const { brandSplitChatContext } = await import('../../src/lib/brand-split.ts');
  const text = brandSplitChatContext({ current: { brand: 120, topic: 300, hidden: 80 }, previous: { brand: 100, topic: 0, hidden: 80 }, keywordsSource: 'configured' });
  assert.match(text, /Marken-Suchen \(Firmen- oder Markenname\): 120 Klicks \(\+20\.0% zur Vorperiode\)/);
  assert.match(text, /Themen-Suchen \(alle anderen genannten Suchbegriffe\): 300 Klicks \(kein Vergleich\)/);
});
