import assert from 'node:assert/strict';
import test from 'node:test';
import { selectTechRecipients } from '../../src/lib/tech-watch/recipients.ts';
import { hashRecipient, optOutUrl, parseOptOutKind, verifyOptOut } from '../../src/lib/monthly-report/token.ts';

const KEY = 'test-key';
const base = { stored: [], projectEmail: 'Kunde@Muster.at', staffEmails: ['betreuer@datapeak.at'], optedOut: new Set<string>() };

test('Ausgeschaltet: nur Betreuer', () => {
  assert.deepEqual(selectTechRecipients({ ...base, enabled: false }, KEY), { customer: [], staff: ['betreuer@datapeak.at'] });
});

test('Eingeschaltet ohne Liste: Login-Adresse; mit Liste: nur die Liste', () => {
  assert.deepEqual(selectTechRecipients({ ...base, enabled: true }, KEY).customer, ['kunde@muster.at']);
  assert.deepEqual(selectTechRecipients({ ...base, enabled: true, stored: ['chef@muster.at', 'kaputt'] }, KEY).customer, ['chef@muster.at']);
});

test('Abgemeldete fallen weg, Betreuer bekommen keine Kundenfassung', () => {
  const optedOut = new Set([hashRecipient('kunde@muster.at', KEY)]);
  assert.deepEqual(selectTechRecipients({ ...base, enabled: true, optedOut }, KEY).customer, []);
  const both = selectTechRecipients({ ...base, enabled: true, stored: ['betreuer@datapeak.at', 'chef@muster.at'] }, KEY);
  assert.deepEqual(both, { customer: ['chef@muster.at'], staff: ['betreuer@datapeak.at'] });
});

test('Abmeldelink k=tech meldet nur vom Technik-Wächter ab', () => {
  const url = new URL(optOutUrl('https://app.example', '11111111-1111-1111-1111-111111111111', 'kunde@muster.at', KEY, 'tech'));
  assert.equal(url.searchParams.get('k'), 'tech');
  assert.equal(parseOptOutKind('tech'), 'tech');
  const [p, r, s] = ['p', 'r', 's'].map((name) => url.searchParams.get(name) ?? '');
  assert.equal(verifyOptOut(p, r, s, KEY, 'tech'), true);
  assert.equal(verifyOptOut(p, r, s, KEY, 'monthly'), false);
  assert.equal(verifyOptOut(p, r, s, KEY, 'ads'), false);
});
