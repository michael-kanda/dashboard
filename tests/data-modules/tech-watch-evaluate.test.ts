import assert from 'node:assert/strict';
import test from 'node:test';
import type { HttpProbe } from '../../src/lib/tech-watch/checks.ts';
import { evaluateProject, homepageLoaded, type ProjectProbes } from '../../src/lib/tech-watch/evaluate.ts';
import { applyResult, type StoredCheck } from '../../src/lib/tech-watch/state.ts';

const NOW = new Date('2026-12-16T06:00:00Z');
const page = (body: string, status = 200): HttpProbe => ({ kind: 'response', status, headers: {}, body });
const HOME = '<html><head><title>Muster</title><script src="https://www.googletagmanager.com/gtag/js?id=G-ABC123XYZ"></script></head><body>Willkommen bei Muster.</body></html>';
const validCert = { host: 'muster.at', primary: true, probe: { kind: 'cert' as const, validTo: new Date('2027-03-01T00:00:00Z'), authorized: true } };

function healthy(overrides: Partial<ProjectProbes> = {}): ProjectProbes {
  return {
    homepage: page(HOME),
    certificates: [validCert],
    robots: page('User-agent: *\nDisallow: /wp-admin/'),
    topPages: [{ url: 'https://muster.at/', probe: page(HOME) }],
    tracking: null,
    ...overrides,
  };
}

const previousWith = (key: 'reachable' | 'top_pages', status: StoredCheck['status']) =>
  new Map([[key, applyResult(null, { status, reason: 'x' }, NOW)]]);

test('Gesunde Website: alle Prüfungen ok, ohne GA4 ist die Besucherzählung nicht prüfbar', () => {
  const results = evaluateProject(healthy(), { hasGa4: false }, new Map(), NOW);
  assert.deepEqual([...results.keys()], ['reachable', 'ssl', 'robots', 'noindex', 'top_pages', 'tracking']);
  for (const key of ['reachable', 'ssl', 'robots', 'noindex', 'top_pages'] as const) {
    assert.equal(results.get(key)?.status, 'ok', key);
  }
  assert.equal(results.get('tracking')?.reason, 'no_ga4');
});

test('Ausfall: erster Versuch Verdacht, nach Verdacht oder bestehendem Problem bestätigt', () => {
  const down = healthy({ homepage: { kind: 'error', error: 'timeout' }, topPages: 'site_down' });
  assert.equal(evaluateProject(down, { hasGa4: false }, new Map(), NOW).get('reachable')?.status, 'verdacht');
  assert.equal(evaluateProject(down, { hasGa4: false }, previousWith('reachable', 'verdacht'), NOW).get('reachable')?.status, 'problem');
  assert.equal(evaluateProject(down, { hasGa4: false }, previousWith('reachable', 'problem'), NOW).get('reachable')?.status, 'problem');
  const results = evaluateProject(down, { hasGa4: false }, new Map(), NOW);
  assert.deepEqual(results.get('top_pages'), { status: 'nicht_pruefbar', reason: 'site_down' });
  assert.equal(results.get('noindex')?.status, 'nicht_pruefbar');
});

test('Top-Seiten: Bestätigung getrennt von der Erreichbarkeit, fehlende Search Console', () => {
  const broken = healthy({ topPages: [{ url: 'https://muster.at/alt/', probe: page('Not found', 404) }] });
  assert.equal(evaluateProject(broken, { hasGa4: false }, new Map(), NOW).get('top_pages')?.status, 'verdacht');
  assert.equal(evaluateProject(broken, { hasGa4: false }, previousWith('top_pages', 'verdacht'), NOW).get('top_pages')?.status, 'problem');
  assert.equal(evaluateProject(healthy({ topPages: 'no_gsc' }), { hasGa4: false }, new Map(), NOW).get('top_pages')?.reason, 'no_gsc');
  assert.equal(evaluateProject(healthy({ topPages: 'gsc_error' }), { hasGa4: false }, new Map(), NOW).get('top_pages')?.reason, 'gsc_error');
});

test('Besucherzählung nutzt den Datenstand und den Google-Tag der Startseite', () => {
  const day = (i: number) => Date.UTC(2026, 10, 1 + i);
  const clicks = Array.from({ length: 22 }, (_, i) => ({ date: day(i), value: 10 }));
  const users = Array.from({ length: 18 }, (_, i) => ({ date: day(i), value: 20 }));
  const tracking = evaluateProject(healthy({ tracking: { users, clicks } }), { hasGa4: true }, new Map(), NOW).get('tracking');
  assert.equal(tracking?.status, 'problem');
  assert.equal(tracking?.details?.googleTagFound, true);
  assert.equal(evaluateProject(healthy(), { hasGa4: true }, new Map(), NOW).get('tracking')?.reason, 'no_data');
});

test('Startseite geladen nur mit Status 2xx', () => {
  assert.equal(homepageLoaded(page(HOME)), true);
  assert.equal(homepageLoaded(page('Fehler', 500)), false);
  assert.equal(homepageLoaded({ kind: 'error', error: 'dns' }), false);
});
