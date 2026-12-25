import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCsp, CSP_HEADER_APP, CSP_HEADER_MARKETING } from '../../src/lib/csp.mjs';

test('CSP: Skripte nur von der eigenen Domain, Meldungen an Sentry, kein eval in Produktion', () => {
  const csp = buildCsp();
  assert.match(csp, /script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'(;|$)/);
  assert.ok(!csp.includes("'unsafe-eval'"));
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /report-uri https:\/\/[^ ]+ingest\.de\.sentry\.io\/api\/\d+\/security\//);
});

test('CSP: Charlotte nur, wenn ausdrücklich erlaubt (Landingpage)', () => {
  assert.ok(!buildCsp().includes('fragcharlotte.at'));
  const csp = buildCsp({ charlotte: true });
  assert.match(csp, /script-src 'self' 'unsafe-inline' https:\/\/fragcharlotte\.at(;|$)/);
  assert.match(csp, /connect-src [^;]*https:\/\/fragcharlotte\.at/);
  assert.match(csp, /frame-src 'none'/);
});

test('CSP in der Entwicklung erlaubt eval und meldet nichts', () => {
  const csp = buildCsp({ isDev: true });
  assert.match(csp, /'unsafe-eval'/);
  assert.ok(!csp.includes('report-uri'));
});

test('CSP: Landingpage scharf, Dashboard nur beobachtend', () => {
  assert.equal(CSP_HEADER_MARKETING, 'Content-Security-Policy');
  assert.equal(CSP_HEADER_APP, 'Content-Security-Policy-Report-Only');
});
