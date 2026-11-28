import assert from 'node:assert/strict';
import test from 'node:test';
import { detectIndexDrop, detectSyncStuck, detectTrafficDrop, isoWeek, previousIsoWeek } from '../../src/lib/alerts/detect.ts';
import { buildAlertDigest, describeAlert } from '../../src/lib/alerts/digest.ts';

const DAY = 86_400_000;
const START = Date.UTC(2026, 10, 1);
const series = (values: number[]) => values.map((value, i) => ({ date: START + i * DAY, value }));

test('Einbruch: letzte 7 vollständige Tage gegen Wochenschnitt davor, jüngste 3 Tage ausgenommen', () => {
  // 20 Tage mit 20/Tag, dann 7 Tage mit 10/Tag, dann 3 Tage fast 0 (von Google noch nicht nachgetragen)
  const values = [...Array(20).fill(20), ...Array(7).fill(10), 1, 0, 0];
  const drop = detectTrafficDrop('clicks', series(values));
  assert.ok(drop);
  assert.equal(drop.recent, 70);
  assert.equal(drop.baselineWeekly, 140);
  assert.equal(drop.change, -50);
  assert.equal(drop.windowLabel, '21.11.–27.11.');
});

test('Kein Einbruch: leichter Rückgang, kleine Website, zu wenig Daten', () => {
  assert.equal(detectTrafficDrop('clicks', series([...Array(20).fill(20), ...Array(7).fill(16), 0, 0, 0])), null);
  assert.equal(detectTrafficDrop('clicks', series([...Array(20).fill(5), ...Array(7).fill(1), 0, 0, 0])), null);
  assert.equal(detectTrafficDrop('clicks', series(Array(20).fill(50))), null);
  assert.equal(detectTrafficDrop('clicks', undefined), null);
});

test('Indexierung: mindestens 5 Seiten und 10 % weniger als in der Vorwoche', () => {
  assert.deepEqual(detectIndexDrop(100, 85), { previous: 100, current: 85, change: -15 });
  assert.equal(detectIndexDrop(100, 96), null);
  assert.equal(detectIndexDrop(20, 17), null);
  assert.equal(detectIndexDrop(null, 10), null);
});

test('Synchronisierung hängt ab 72 Stunden', () => {
  const now = new Date('2026-11-30T07:30:00Z');
  assert.deepEqual(detectSyncStuck(new Date('2026-11-26T07:30:00Z'), now), { hours: 96 });
  assert.equal(detectSyncStuck(new Date('2026-11-28T07:30:00Z'), now), null);
  assert.equal(detectSyncStuck(null, now), null);
});

test('ISO-Woche, auch über den Jahreswechsel', () => {
  assert.equal(isoWeek(new Date('2026-11-30T07:30:00Z')), '2026-W49');
  assert.equal(isoWeek(new Date('2027-01-04T07:30:00Z')), '2027-W01');
  assert.equal(isoWeek(new Date('2026-12-31T07:30:00Z')), '2026-W53');
  assert.equal(previousIsoWeek(new Date('2026-11-30T07:30:00Z')), '2026-W48');
});

test('Sammel-E-Mail: Betreff, Texte, maskiertes HTML', () => {
  const mail = buildAlertDigest([
    { projectId: 'p1', domain: 'kanzlei-<a>.at', alerts: [
      { kind: 'traffic_drop', drop: { metric: 'clicks', recent: 70, baselineWeekly: 140, change: -50, windowLabel: '21.11.–27.11.' } },
      { kind: 'sync_stuck', hours: 96 },
    ] },
  ], '2026-W49', 'https://app.datapeak.at');
  assert.equal(mail.subject, 'DataPeak: 2 Warnungen in KW 49');
  assert.ok(mail.html.includes('kanzlei-&lt;a&gt;.at'));
  assert.ok(mail.text.includes('https://app.datapeak.at/projekt/p1?range=30d'));
  assert.equal(describeAlert({ kind: 'index_drop', drop: { previous: 100, current: 85, change: -15 } }),
    'Indexierte Seiten: 85 statt 100 in der Vorwoche (-15 %).');
});
