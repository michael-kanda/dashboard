import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  OTHER_KEY,
  deviceLabel,
  firstChannelLabel,
  groupBreakdown,
  visitorBreakdownChatContext,
} from '../../src/lib/visitor-breakdown.ts';

test('größte drei einzeln, Rest als Sonstige, Vorperiode passend zugeordnet', () => {
  const items = groupBreakdown([
    { key: 'Organic Search', range: 'current', value: 1180 },
    { key: 'Direct', range: 'current', value: 352 },
    { key: 'AI Assistant', range: 'current', value: 138 },
    { key: 'Referral', range: 'current', value: 200 },
    { key: 'Organic Social', range: 'current', value: 116 },
    { key: 'Organic Search', range: 'previous', value: 1102 },
    { key: 'Direct', range: 'previous', value: 341 },
    { key: 'Referral', range: 'previous', value: 210 },
    { key: 'Email', range: 'previous', value: 90 },
  ]);
  assert.deepEqual(items, [
    { key: 'Organic Search', current: 1180, previous: 1102 },
    { key: 'Direct', current: 352, previous: 341 },
    { key: 'Referral', current: 200, previous: 210 },
    { key: OTHER_KEY, current: 254, previous: 90 },
  ]);
});

test('nur ein Eintrag mehr: kein „Sonstige“, ohne Vorperiode kein Vergleichswert', () => {
  const items = groupBreakdown([
    { key: 'mobile', range: 'current', value: 10 },
    { key: 'desktop', range: 'current', value: 8 },
    { key: 'tablet', range: 'current', value: 2 },
    { key: 'smart tv', range: 'current', value: 1 },
    { key: 'leer', range: 'current', value: 0 },
  ]);
  assert.deepEqual(items.map((item) => item.key), ['mobile', 'desktop', 'tablet', 'smart tv']);
  assert.ok(items.every((item) => item.previous === undefined));
});

test('Namen für Laien', () => {
  assert.equal(deviceLabel('mobile'), 'Handy');
  assert.equal(deviceLabel('desktop'), 'Computer');
  assert.equal(deviceLabel('smart tv'), 'Fernseher');
  assert.equal(deviceLabel(OTHER_KEY), 'Sonstige');
  assert.equal(firstChannelLabel('Organic Search'), 'Google & Suche');
  assert.equal(firstChannelLabel('AI Assistant'), 'KI-Assistenten');
  assert.equal(firstChannelLabel(OTHER_KEY), 'Sonstige');
});

test('DataMax-Kontext mit Vergleich und Hinweis zu mehreren Geräten', () => {
  const text = visitorBreakdownChatContext({
    newUsersByChannel: [{ key: 'Organic Search', current: 120, previous: 100 }],
    usersByDevice: [{ key: 'mobile', current: 50 }],
  });
  assert.match(text, /Google & Suche: 120 neue Besucher \(\+20\.0% zur Vorperiode\)/);
  assert.match(text, /Handy: 50 Besucher \(kein Vergleich\)/);
  assert.match(text, /zwei Geraeten/);
  assert.equal(visitorBreakdownChatContext({}), '');
});
