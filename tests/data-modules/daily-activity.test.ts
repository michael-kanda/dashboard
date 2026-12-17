import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addDays,
  buildDailyActivityGrid,
  dailyActivityInsight,
  dailyActivityStart,
  dailyActivityStats,
  fillDailyActivity,
  levelFunction,
  weekdayOf,
  withGoogleAdsDaily,
} from '../../src/lib/daily-activity.ts';

test('Kalender beginnt an einem Montag, 26 Wochen vor der Woche des letzten Tages', () => {
  // 12.05.2026 ist ein Dienstag
  assert.equal(weekdayOf('2026-05-12'), 1);
  const start = dailyActivityStart('2026-05-12');
  assert.equal(weekdayOf(start), 0);
  assert.equal(start, '2025-11-17');
  assert.equal(addDays(start, 7 * 25), '2026-05-11');
});

test('fehlende Tage werden mit 0 gefüllt, Abschlüsse nur mit Zuordnung', () => {
  const data = fillDailyActivity('2026-05-04', '2026-05-06', new Map([['2026-05-05', 10]]), null);
  assert.deepEqual(data.days.map((day) => day.visitors), [0, 10, 0]);
  assert.equal(data.hasConversions, false);
  assert.equal(data.days[0].conversions, undefined);
  const withConversions = fillDailyActivity('2026-05-04', '2026-05-04', new Map(), new Map());
  assert.equal(withConversions.hasConversions, true);
  assert.equal(withConversions.days[0].conversions, 0);
});

test('Gitter: Spalten je Woche, Tage nach dem letzten Datum und vor der ersten Messung bleiben leer', () => {
  const visitors = new Map([['2026-05-06', 5], ['2026-05-07', 8], ['2026-05-12', 3]]);
  const data = fillDailyActivity('2026-05-04', '2026-05-12', visitors, null);
  const grid = buildDailyActivityGrid(data, 'visitors');
  assert.equal(grid.length, 2);
  assert.ok(grid.every((week) => week.length === 7));
  assert.equal(grid[0][0].date, '2026-05-04');
  // Mo, Di vor dem ersten Besuch: keine Daten statt 0
  assert.equal(grid[0][0].value, null);
  assert.equal(grid[0][1].value, null);
  assert.equal(grid[0][2].value, 5);
  // Fr nach dem ersten Besuch ohne Besucher: echte 0
  assert.equal(grid[0][4].value, 0);
  // Mi der zweiten Woche liegt nach dem letzten Tag
  assert.equal(grid[1][2].value, null);
});

test('Stufen: Besucher nach Vierteln, Abschlüsse fest 0 bis 4+', () => {
  const visitors = levelFunction([10, 20, 30, 40, 0], 'visitors');
  assert.equal(visitors(0), 0);
  assert.equal(visitors(10), 1);
  assert.equal(visitors(40), 4);
  const conversions = levelFunction([0, 1, 9], 'conversions');
  assert.deepEqual([0, 1, 2, 3, 4, 9].map(conversions), [0, 1, 2, 3, 4, 4]);
});

function weeksOf(valueFor: (weekday: number) => number, weeks = 4) {
  const start = '2026-04-13';
  const visitors = new Map<string, number>();
  const conversions = new Map<string, number>();
  for (let i = 0; i < weeks * 7; i += 1) {
    const date = addDays(start, i);
    visitors.set(date, valueFor(weekdayOf(date)));
    conversions.set(date, weekdayOf(date) === 0 ? 3 : 0);
  }
  return fillDailyActivity(start, addDays(start, weeks * 7 - 1), visitors, conversions);
}

test('Kennzahlen: Schnitt pro Tag, stärkster Tag, bester Wochentag, Wochenende', () => {
  const data = weeksOf((weekday) => (weekday >= 5 ? 50 : weekday === 1 ? 120 : 100));
  const stats = dailyActivityStats(data, 'visitors');
  assert.equal(stats.bestWeekday, 1);
  assert.equal(stats.bestDay?.value, 120);
  assert.equal(stats.daysCounted, 28);
  // Werktage im Schnitt 104, Wochenende 50
  assert.ok(Math.abs((stats.weekendChange ?? 0) - (50 / 104 - 1)) < 1e-9);
  assert.equal(dailyActivityInsight(stats, 'visitors'), 'Am Wochenende kommen rund 52 % weniger Besucher als unter der Woche.');

  const conversions = dailyActivityStats(data, 'conversions');
  assert.equal(conversions.total, 12);
  assert.equal(conversions.daysWithValue, 4);
  assert.equal(conversions.bestWeekday, 0);
  assert.equal(dailyActivityInsight(conversions, 'conversions'), 'Montags kommen im Schnitt die meisten Abschlüsse und Anfragen.');
});

test('zu wenige Abschlüsse: kein bester Wochentag', () => {
  const data = weeksOf(() => 100, 2);
  const stats = dailyActivityStats(data, 'conversions');
  assert.equal(stats.total, 6);
  assert.equal(stats.bestWeekday, null);
  assert.equal(dailyActivityInsight(stats, 'conversions'), 'Noch zu wenige Abschlüsse, um einen Wochentag hervorzuheben.');
});

test('gleich viele Besucher am Wochenende: eigener Satz', () => {
  const stats = dailyActivityStats(weeksOf(() => 100), 'visitors');
  assert.equal(dailyActivityInsight(stats, 'visitors'), 'Am Wochenende kommen etwa gleich viele Besucher wie unter der Woche.');
});

test('Google Ads pro Tag: Website ohne Anzeigen plus Google Ads, Summen gehen auf', () => {
  // Mo 04.05. bis So 10.05.2026, Besucher an jedem Tag
  const visitors = new Map(['04', '05', '06', '07', '08', '09', '10'].map((day) => [`2026-05-${day}`, 20]));
  const website = new Map([['2026-05-04', 2], ['2026-05-05', 1], ['2026-05-07', 3]]);
  const base = { ...fillDailyActivity('2026-05-04', '2026-05-10', visitors, website), excludesGoogleAds: true };
  const data = withGoogleAdsDaily(base, { byDate: { '2026-05-05': 1, '2026-05-06': 2 }, firstDataDate: '2026-01-01' });
  assert.equal(data.googleAdsFrom, '2026-05-04');

  const stats = dailyActivityStats(data, 'conversions');
  assert.equal(stats.total, 9);
  assert.equal(stats.websiteTotal, 6);
  assert.equal(stats.adsTotal, 3);
  assert.equal(stats.daysWithValue, 4);

  const cells = buildDailyActivityGrid(data, 'conversions').flat();
  const tuesday = cells.find((cell) => cell.date === '2026-05-05')!;
  assert.equal(tuesday.value, 2);
  assert.equal(tuesday.ads, 1);
  assert.equal(cells.find((cell) => cell.date === '2026-05-04')!.ads, undefined);
  // Besucher-Ansicht bleibt unberührt
  assert.ok(buildDailyActivityGrid(data, 'visitors').flat().every((cell) => cell.ads === undefined));
  assert.equal(dailyActivityStats(data, 'visitors').adsTotal, undefined);
});

test('Google Ads pro Tag: nur bei Abschlüssen ohne Anzeigen, erst ab dem ersten Tag im Sheet', () => {
  const visitors = new Map([['2026-05-04', 5], ['2026-05-05', 5], ['2026-05-06', 5]]);
  const website = new Map([['2026-05-04', 1]]);
  const daily = { byDate: { '2026-05-04': 4, '2026-05-06': 1 }, firstDataDate: '2026-05-05' };

  // Abschlüsse mit Anzeigen gezählt: nichts dazurechnen, sonst doppelt
  const counted = fillDailyActivity('2026-05-04', '2026-05-06', visitors, website);
  assert.equal(withGoogleAdsDaily(counted, daily), counted);
  // Ohne Abschlüsse oder ohne Sheet: unverändert
  const noGoals = { ...fillDailyActivity('2026-05-04', '2026-05-06', visitors, null), excludesGoogleAds: true };
  assert.equal(withGoogleAdsDaily(noGoals, daily), noGoals);
  const base = { ...counted, excludesGoogleAds: true };
  assert.equal(withGoogleAdsDaily(base, undefined), base);

  // Sheet beginnt am 05.05.: der 04.05. bleibt bei der Website
  const data = withGoogleAdsDaily(base, daily);
  assert.equal(data.googleAdsFrom, '2026-05-05');
  assert.equal(data.days[0].adsConversions, undefined);
  assert.deepEqual(data.days.slice(1).map((day) => day.adsConversions), [0, 1]);
  assert.equal(dailyActivityStats(data, 'conversions').total, 2);
});

test('Anzeigen pro Tag: ohne Sheet aus GA4, mit Sheet nur aus dem Sheet', () => {
  const visitors = new Map([['2026-05-04', 5], ['2026-05-05', 5], ['2026-05-06', 5]]);
  const website = new Map([['2026-05-04', 1]]);
  const base = {
    ...fillDailyActivity('2026-05-04', '2026-05-06', visitors, website),
    excludesGoogleAds: true,
    googleAdsGa4: { byDate: { '2026-05-05': 2 } },
  };

  // Quelle 2: kein Sheet, GA4 liefert die Anzeigen ab dem ersten Kalendertag
  const ga4 = withGoogleAdsDaily(base, undefined);
  assert.equal(ga4.googleAdsSource, 'ga4');
  assert.equal(ga4.googleAdsFrom, '2026-05-04');
  assert.deepEqual(ga4.days.map((day) => day.adsConversions), [0, 2, 0]);
  assert.equal(dailyActivityStats(ga4, 'conversions').total, 3);

  // Quelle 1: Sheet geht vor, GA4 bleibt draußen
  const sheet = withGoogleAdsDaily(base, { byDate: { '2026-05-06': 4 } });
  assert.equal(sheet.googleAdsSource, 'sheet');
  assert.deepEqual(sheet.days.map((day) => day.adsConversions), [0, 0, 4]);

  // Sheet ist die Quelle, liefert aber keine Tageswerte: keine GA4-Werte untermischen
  assert.equal(withGoogleAdsDaily(base, undefined, { useGa4: false }), base);
});
