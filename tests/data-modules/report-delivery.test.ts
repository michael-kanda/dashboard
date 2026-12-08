import assert from 'node:assert/strict';
import test from 'node:test';
import { deliverToRecipients, isRetryableRun, RUN_RETRY_AFTER_MINUTES } from '../../src/lib/monthly-report/delivery.ts';

const now = new Date('2026-12-01T08:00:00Z');
const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

test('a run that stopped before any mail went out is retried after the wait', () => {
  assert.equal(isRetryableRun(null, now), true);
  assert.equal(isRetryableRun({ status: 'failed', recipient_count: 0, created_at: minutesAgo(RUN_RETRY_AFTER_MINUTES + 1) }, now), true);
  // noch nicht lange genug her: könnte noch laufen
  assert.equal(isRetryableRun({ status: 'failed', recipient_count: 0, created_at: minutesAgo(2) }, now), false);
});

test('runs that delivered mail or ended otherwise are never repeated', () => {
  const old = minutesAgo(120);
  for (const status of ['sent', 'no_data', 'no_recipients']) {
    assert.equal(isRetryableRun({ status, recipient_count: 0, created_at: old }, now), false, status);
  }
  assert.equal(isRetryableRun({ status: 'failed', recipient_count: 1, created_at: old }, now), false);
});

test('each delivered mail is counted right away, failures are collected', async () => {
  const delivered: string[] = [];
  let counted = 0;
  const result = await deliverToRecipients(
    ['a@example.test', 'b@example.test', 'c@example.test'],
    async (email) => {
      if (email === 'b@example.test') throw new Error('abgelehnt');
      delivered.push(email);
    },
    async () => { counted += 1; },
  );
  assert.deepEqual(delivered, ['a@example.test', 'c@example.test']);
  assert.equal(counted, 2);
  assert.deepEqual(result, { sent: 2, errors: ['abgelehnt'] });
});

test('a failing counter does not stop the delivery', async () => {
  const original = console.warn;
  console.warn = () => {};
  try {
    const result = await deliverToRecipients(['a@example.test', 'b@example.test'], async () => {}, async () => {
      throw new Error('Datenbank weg');
    });
    assert.deepEqual(result, { sent: 2, errors: [] });
  } finally {
    console.warn = original;
  }
});
