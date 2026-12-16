import assert from 'node:assert/strict';
import test from 'node:test';
import {
  afterNotice,
  applyResult,
  needsConfirmation,
  pendingNotice,
  REMINDER_AFTER_DAYS,
  type StoredCheck,
} from '../../src/lib/tech-watch/state.ts';

const DAY = 86_400_000;
const T0 = new Date('2026-12-16T06:00:00Z');
const at = (days: number, minutes = 0) => new Date(T0.getTime() + days * DAY + minutes * 60_000);
const down = { status: 'problem' as const, reason: 'timeout' };
const ok = { status: 'ok' as const, reason: 'ok' };

/** Ein täglicher Lauf: Ergebnis übernehmen, fällige E-Mail ermitteln und als zugestellt verbuchen. */
function dailyRun(previous: StoredCheck | null, result: { status: StoredCheck['status']; reason: string }, now: Date, delivered = true) {
  const state = applyResult(previous, result, now);
  const notice = pendingNotice(state, now);
  return { state: notice ? afterNotice(state, notice, now, delivered) : state, notice };
}

test('Bestätigung nötig, außer es gab schon einen Verdacht oder das Problem bestand schon', () => {
  assert.equal(needsConfirmation(null), true);
  assert.equal(needsConfirmation({ status: 'ok' }), true);
  assert.equal(needsConfirmation({ status: 'blockiert' }), true);
  assert.equal(needsConfirmation({ status: 'verdacht' }), false);
  assert.equal(needsConfirmation({ status: 'problem' }), false);
});

test('Status seit: bleibt bei gleichem Status, wechselt sonst', () => {
  const first = applyResult(null, ok, at(0));
  assert.equal(first.statusSince.getTime(), at(0).getTime());
  const second = applyResult(first, { ...ok, details: { httpStatus: 200 } }, at(1));
  assert.equal(second.statusSince.getTime(), at(0).getTime());
  assert.equal(second.checkedAt.getTime(), at(1).getTime());
  assert.deepEqual(second.details, { httpStatus: 200 });
  assert.equal(applyResult(second, down, at(2)).statusSince.getTime(), at(2).getTime());
});

test('Aus einem bestehenden Problem wird kein Verdacht', () => {
  const problem = applyResult(null, down, at(0));
  const next = applyResult(problem, { status: 'verdacht', reason: 'timeout' }, at(1));
  assert.equal(next.status, 'problem');
  assert.equal(next.statusSince.getTime(), at(0).getTime());
});

test('Ablauf: Verdacht ohne E-Mail, Problem mit E-Mail, Erinnerung nach 7 Tagen, dann Ruhe, dann Entwarnung', () => {
  let run = dailyRun(null, { status: 'verdacht', reason: 'timeout' }, at(0));
  assert.equal(run.notice, null);
  run = dailyRun(run.state, down, at(0, 30));
  assert.equal(run.notice, 'problem');
  assert.equal(run.state.notifyCount, 1);
  for (let day = 1; day < REMINDER_AFTER_DAYS; day += 1) {
    run = dailyRun(run.state, down, at(day));
    assert.equal(run.notice, null, `Tag ${day}`);
  }
  run = dailyRun(run.state, down, at(REMINDER_AFTER_DAYS, 30));
  assert.equal(run.notice, 'reminder');
  assert.equal(run.state.notifyCount, 2);
  run = dailyRun(run.state, down, at(REMINDER_AFTER_DAYS * 3));
  assert.equal(run.notice, null);
  run = dailyRun(run.state, ok, at(REMINDER_AFTER_DAYS * 3 + 1));
  assert.equal(run.notice, 'resolved');
  assert.equal(run.state.notifyCount, 0);
  assert.equal(run.state.notifiedAt, null);
  run = dailyRun(run.state, ok, at(REMINDER_AFTER_DAYS * 3 + 2));
  assert.equal(run.notice, null);
});

test('Verdacht, der sich nicht bestätigt: keine E-Mail, keine Entwarnung', () => {
  let run = dailyRun(applyResult(null, ok, at(0)), { status: 'verdacht', reason: 'timeout' }, at(1));
  assert.equal(run.notice, null);
  run = dailyRun(run.state, ok, at(1, 30));
  assert.equal(run.notice, null);
});

test('Ohne Empfänger bleibt das Problem offen und geht raus, sobald es Empfänger gibt', () => {
  let run = dailyRun(null, down, at(0), false);
  assert.equal(run.notice, 'problem');
  assert.equal(run.state.notifyCount, 0);
  run = dailyRun(run.state, down, at(1), true);
  assert.equal(run.notice, 'problem');
  assert.equal(run.state.notifyCount, 1);
});

test('Entwarnung ohne Empfänger setzt trotzdem zurück', () => {
  const notified = dailyRun(null, down, at(0)).state;
  const run = dailyRun(notified, ok, at(1), false);
  assert.equal(run.notice, 'resolved');
  assert.equal(run.state.notifyCount, 0);
});

test('Hinweis zählt als behoben, Sperre und „nicht prüfbar“ nicht', () => {
  const notified = dailyRun(null, down, at(0)).state;
  assert.equal(dailyRun(notified, { status: 'hinweis', reason: 'expiring' }, at(1)).notice, 'resolved');
  const blocked = dailyRun(notified, { status: 'blockiert', reason: 'blocked' }, at(1));
  assert.equal(blocked.notice, null);
  assert.equal(blocked.state.notifyCount, 1);
  assert.equal(dailyRun(notified, { status: 'nicht_pruefbar', reason: 'tls' }, at(1)).notice, null);
  // Danach wieder ein Problem: keine zweite Problem-Mail, aber die Erinnerung nach 7 Tagen
  assert.equal(dailyRun(blocked.state, down, at(2)).notice, null);
  assert.equal(dailyRun(blocked.state, down, at(REMINDER_AFTER_DAYS)).notice, 'reminder');
});

test('Hinweis allein löst keine E-Mail aus', () => {
  assert.equal(dailyRun(null, { status: 'hinweis', reason: 'expiring' }, at(0)).notice, null);
});
