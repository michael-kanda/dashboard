import { test } from 'node:test';
import assert from 'node:assert/strict';
import { greetingForTime } from '../../src/lib/greeting.ts';

const at = (hours: number, minutes = 0) => new Date(2026, 11, 7, hours, minutes);

test('Begrüßung wechselt mit der Tageszeit', () => {
  assert.equal(greetingForTime(at(5)), 'Guten Morgen');
  assert.equal(greetingForTime(at(8, 59)), 'Guten Morgen');
  assert.equal(greetingForTime(at(9)), 'Schönen Vormittag');
  assert.equal(greetingForTime(at(11, 29)), 'Schönen Vormittag');
  assert.equal(greetingForTime(at(11, 30)), 'Mahlzeit');
  assert.equal(greetingForTime(at(13, 29)), 'Mahlzeit');
  assert.equal(greetingForTime(at(13, 30)), 'Schönen Nachmittag');
  assert.equal(greetingForTime(at(17, 29)), 'Schönen Nachmittag');
  assert.equal(greetingForTime(at(17, 30)), 'Guten Abend');
  assert.equal(greetingForTime(at(23, 45)), 'Guten Abend');
  assert.equal(greetingForTime(at(0, 0)), 'Guten Abend');
  assert.equal(greetingForTime(at(4, 59)), 'Guten Abend');
});
