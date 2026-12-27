import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SHARE_LINK_HOURS,
  SHARE_LINK_DURATIONS,
  isShareLinkHours,
  shareLinkExpiry,
} from '../../src/lib/share-link-duration.ts';

test('offers 24 h, 48 h, 3 days and 4 weeks', () => {
  assert.deepEqual(SHARE_LINK_DURATIONS.map((duration) => duration.hours), [24, 48, 72, 672]);
  assert.equal(DEFAULT_SHARE_LINK_HOURS, 24);
});

test('accepts only the offered durations', () => {
  for (const { hours } of SHARE_LINK_DURATIONS) assert.ok(isShareLinkHours(hours));
  for (const value of [0, -24, 25, 8760, '24', null, undefined, NaN, {}]) assert.equal(isShareLinkHours(value), false);
});

test('computes the expiry from the chosen duration', () => {
  const from = Date.parse('2026-01-01T10:00:00Z');
  assert.equal(shareLinkExpiry(72, from).toISOString(), '2026-01-04T10:00:00.000Z');
  assert.equal(shareLinkExpiry(672, from).toISOString(), '2026-01-29T10:00:00.000Z');
});
