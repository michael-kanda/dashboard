import assert from 'node:assert/strict';
import test from 'node:test';
import { computeGoal, goalLabel, targetFromPercent, type StoredGoal } from '../../src/lib/project-goals.ts';
import { parseEventInput } from '../../src/lib/project-events.ts';

const goal: StoredGoal = {
  id: 1, metric: 'clicks', baselineValue: 1000, targetValue: 1150,
  dueDate: '2026-06-30', createdAt: '2026-01-01T00:00:00.000Z',
};

test('Ziel-Beschriftung: Prozent bei Startwert, sonst absolut', () => {
  assert.equal(goalLabel(goal), '+15\u00a0% Klicks bis Juni 2026');
  assert.equal(goalLabel({ ...goal, metric: 'conversions', baselineValue: 0, targetValue: 120 }), '120 Conversions bis Juni 2026');
  assert.equal(targetFromPercent(1000, 15), 1150);
});

test('Ziel-Status: erreicht, im Plan, hinter Plan, verpasst, keine Daten', () => {
  const april = new Date('2026-04-01T00:00:00Z'); // etwa halbe Laufzeit
  assert.equal(computeGoal(goal, 1200, april).status, 'reached');
  assert.equal(computeGoal(goal, 1200, april).progress, 1);
  assert.equal(computeGoal(goal, 1075, april).status, 'on_track');
  assert.equal(computeGoal(goal, 1010, april).status, 'behind');
  assert.equal(computeGoal(goal, 1100, new Date('2026-07-15T00:00:00Z')).status, 'missed');
  assert.equal(computeGoal(goal, null, april).status, 'no_data');
  assert.equal(computeGoal(goal, 900, april).progress, 0);
});

test('Markierung: Datum und Bezeichnung werden geprüft', () => {
  assert.deepEqual(parseEventInput({ date: '2026-04-21', label: '  Relaunch   Startseite ' }), { date: '2026-04-21', label: 'Relaunch Startseite' });
  assert.ok('error' in parseEventInput({ date: '21.04.2026', label: 'x' }));
  assert.ok('error' in parseEventInput({ date: '2026-04-21', label: '   ' }));
  assert.ok('error' in parseEventInput({ date: '2026-04-21', label: 'x'.repeat(81) }));
  assert.ok('error' in parseEventInput(null));
});
