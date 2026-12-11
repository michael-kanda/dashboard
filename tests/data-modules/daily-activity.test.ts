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
