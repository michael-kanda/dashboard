import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  OTHER_KEY,
  deviceLabel,
  firstChannelLabel,
  groupBreakdown,
  visitorBreakdownChatContext,
} from '../../src/lib/visitor-breakdown.ts';
import { mergeGoogleAdsChannel } from '../../src/lib/channel-labels.ts';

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

test('neue Besucher: Such-Anzeigen, Performance Max und Shopping als eine Zeile Google-Anzeigen', () => {
  // Zahlen wie bei einem Shop mit Performance Max und Such-Kampagnen
  const items = groupBreakdown([
    { key: 'Cross-network', range: 'current', value: 461 },
    { key: 'Organic Search', range: 'current', value: 298 },
    { key: 'Direct', range: 'current', value: 171 },
    { key: 'Paid Search', range: 'current', value: 120 },
    { key: 'Paid Shopping', range: 'current', value: 4 },
    { key: 'Referral', range: 'current', value: 30 },
    { key: 'Email', range: 'current', value: 10 },
    { key: 'Cross-network', range: 'previous', value: 480 },
    { key: 'Paid Search', range: 'previous', value: 100 },
  ], 3, mergeGoogleAdsChannel);
  assert.deepEqual(items[0], { key: 'Google Ads', current: 585, previous: 580 });
  assert.equal(firstChannelLabel(items[0].key), 'Google-Anzeigen');
  assert.deepEqual(items.map((item) => item.key), ['Google Ads', 'Organic Search', 'Direct', OTHER_KEY]);
  assert.equal(items[3].current, 40);
  // Ohne Zusammenfassen bleibt alles wie geliefert
  assert.equal(mergeGoogleAdsChannel('Organic Search'), 'Organic Search');
});
