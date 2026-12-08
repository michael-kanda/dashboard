import assert from 'node:assert/strict';
import test from 'node:test';
import { checkLoginChallenge, createLoginChallenge, LOGIN_CHALLENGE_MS } from '../../src/lib/passkeys/login-challenge.ts';

const secret = 'test-secret';
const encode = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url');

test('a fresh signed challenge is accepted until it expires', () => {
  const now = 1_800_000_000_000;
  const challenge = encode(createLoginChallenge(secret, now));
  const checked = checkLoginChallenge(challenge, secret, now + 1000);
  assert.equal(checked.ok, true);
  assert.equal(checked.ok && checked.expiresAt.getTime(), now + LOGIN_CHALLENGE_MS);
  assert.equal(checkLoginChallenge(challenge, secret, now + LOGIN_CHALLENGE_MS).ok, false);
});

test('challenges are random', () => {
  assert.notEqual(encode(createLoginChallenge(secret)), encode(createLoginChallenge(secret)));
});

test('forged, altered or foreign challenges are rejected', () => {
  const now = Date.now();
  const bytes = createLoginChallenge(secret, now);
  assert.equal(checkLoginChallenge(encode(bytes), 'other-secret', now).ok, false);

  // Ablaufzeit verlängert, Signatur passt nicht mehr
  const extended = Buffer.from(bytes);
  extended.writeBigUInt64BE(BigInt(now + 60 * 60 * 1000), 16);
  assert.equal(checkLoginChallenge(encode(extended), secret, now).ok, false);

  for (const value of ['', 'abc', encode(new Uint8Array(56)), `${encode(bytes)}=`, 'ü'.repeat(10)]) {
    assert.equal(checkLoginChallenge(value, secret, now).ok, false, value);
  }
  assert.equal(checkLoginChallenge(encode(bytes), '', now).ok, false);
});

test('no challenge without a secret', () => {
  assert.throws(() => createLoginChallenge(''));
});
