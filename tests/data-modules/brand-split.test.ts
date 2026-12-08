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
