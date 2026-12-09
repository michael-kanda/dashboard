import assert from 'node:assert/strict';
import test from 'node:test';
import { deviceNameFromUserAgent, relyingPartyFor, userHandleFor } from '../../src/lib/passkeys/relying-party.ts';
import { passkeyErrorMessage } from '../../src/lib/passkeys/client-messages.ts';

test('relying party follows the dashboard host', () => {
  assert.deepEqual(relyingPartyFor('app.datapeak.at'), { rpID: 'app.datapeak.at', origin: 'https://app.datapeak.at' });
  assert.deepEqual(relyingPartyFor('App.DataPeak.at'), { rpID: 'app.datapeak.at', origin: 'https://app.datapeak.at' });
  assert.deepEqual(relyingPartyFor('localhost:3000'), { rpID: 'localhost', origin: 'http://localhost:3000' });
  assert.deepEqual(relyingPartyFor('dashboard-git-x.vercel.app'), { rpID: 'dashboard-git-x.vercel.app', origin: 'https://dashboard-git-x.vercel.app' });
});

test('no passkeys on the marketing domain or with odd hosts', () => {
  for (const host of ['www.datapeak.at', 'datapeak.at', '', null, undefined, 'evil.com/path', 'a b.at']) {
    assert.equal(relyingPartyFor(host), null, String(host));
  }
});

test('device name from user agent', () => {
  assert.equal(deviceNameFromUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), 'iPhone');
  assert.equal(deviceNameFromUserAgent('Mozilla/5.0 (Linux; Android 15; Pixel 9)'), 'Android-Gerät');
  assert.equal(deviceNameFromUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), 'Mac');
  assert.equal(deviceNameFromUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'Windows-PC');
  assert.equal(deviceNameFromUserAgent(null), 'Passkey');
});

test('browser errors become plain messages', () => {
  const cancelled = Object.assign(new Error('x'), { name: 'NotAllowedError' });
  assert.match(passkeyErrorMessage(cancelled, 'login'), /abgebrochen/);
  assert.match(passkeyErrorMessage(cancelled, 'register'), /Einrichtung abgebrochen/);
  const duplicate = Object.assign(new Error('x'), { name: 'InvalidStateError' });
  assert.match(passkeyErrorMessage(duplicate, 'register'), /bereits ein Passkey/);
  assert.equal(passkeyErrorMessage(new Error('Höchstens 10 Passkeys pro Konto.'), 'register'), 'Höchstens 10 Passkeys pro Konto.');
  assert.match(passkeyErrorMessage({}, 'login'), /mit Passwort anmelden/);
});

test('user handle matches the id stored in the passkey', () => {
  for (const id of ['28e35d3b-78bf-4caf-a73d-2dddce9ff44c', 'a', 'äöü-ß']) {
    assert.equal(userHandleFor(id), Buffer.from(new TextEncoder().encode(id)).toString('base64url'), id);
  }
});
