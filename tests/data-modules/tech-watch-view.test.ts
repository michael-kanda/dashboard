import assert from 'node:assert/strict';
import test from 'node:test';
import type { TechCheckKey, TechCheckStatus } from '../../src/lib/tech-watch/checks.ts';
import type { StoredCheck } from '../../src/lib/tech-watch/state.ts';
import { buildTechWatchView, formatCheckedLabel } from '../../src/lib/tech-watch/view.ts';

const NOW = new Date('2026-12-16T09:30:00Z');
const CHECKED = new Date('2026-12-16T06:02:00Z'); // 07:02 Uhr in Wien

const check = (status: TechCheckStatus, reason: string, details: Record<string, unknown> = {}, checkedAt = CHECKED): StoredCheck => ({
  status, reason, details, statusSince: checkedAt, checkedAt, notifiedAt: null, notifyCount: 0,
});

function allOk(): Map<TechCheckKey, StoredCheck> {
  return new Map<TechCheckKey, StoredCheck>([
    ['reachable', check('ok', 'ok')],
    ['ssl', check('ok', 'ok', { validTo: '2027-03-12', daysLeft: 86 })],
    ['robots', check('ok', 'missing')],
    ['noindex', check('ok', 'ok')],
    ['top_pages', check('ok', 'ok', { checked: 10, broken: [] })],
    ['tracking', check('ok', 'ok')],
  ]);
}

function ready(view: ReturnType<typeof buildTechWatchView>) {
  assert.equal(view.state, 'ready');
  return view as Extract<typeof view, { state: 'ready' }>;
}

test('Ohne Domain und vor der ersten Prüfung', () => {
  assert.deepEqual(buildTechWatchView({ domain: '  ', checks: allOk(), now: NOW }), { state: 'no_domain' });
  assert.deepEqual(buildTechWatchView({ domain: 'muster.at', checks: new Map(), now: NOW }), { state: 'pending' });
});

test('Alles in Ordnung: Reihenfolge fest, Datum und Uhrzeit in Wiener Zeit', () => {
  const view = ready(buildTechWatchView({ domain: 'muster.at', checks: allOk(), now: NOW }));
  assert.equal(view.tone, 'success');
  assert.equal(view.summary, 'Alles in Ordnung');
  assert.equal(view.checkedLabel, 'geprüft heute um 07:02 Uhr');
  assert.deepEqual(view.items, []);
  assert.deepEqual(view.passed, [
    'Website erreichbar', 'SSL-Zertifikat gültig', 'Google-Zugriff OK',
    'Startseite auffindbar', 'Top-10-Seiten fehlerfrei', 'Tracking aktiv',
  ]);
});

test('Auffälliges einzeln, das Schlimmste zuerst, Bestandenes in der Sammelzeile', () => {
  const checks = allOk();
  checks.set('top_pages', check('problem', 'broken', {
    checked: 10,
    broken: [{ url: 'https://muster.at/alt/', httpStatus: 404 }, { url: 'https://muster.at/shop/', httpStatus: 500 }],
  }));
  checks.set('ssl', check('hinweis', 'expiring', { validTo: '2027-01-01', daysLeft: 16 }));
  const view = ready(buildTechWatchView({ domain: 'muster.at', checks, now: NOW }));
  assert.equal(view.tone, 'danger');
  assert.equal(view.summary, '1 Problem gefunden');
  assert.equal(view.items[0].key, 'top_pages');
  assert.equal(view.items[0].label, 'Problem');
  assert.equal(view.items[0].headline, '2 von 10 Top-Seiten liefern einen Fehler');
  assert.deepEqual(view.items[0].urls, [
    { url: 'https://muster.at/alt/', label: 'nicht gefunden' },
    { url: 'https://muster.at/shop/', label: 'Fehler 500' },
  ]);
  assert.match(view.items[0].text ?? '', /wiederherstellen/);
  assert.equal(view.items[1].key, 'ssl');
  assert.equal(view.items[1].tone, 'warning');
  assert.equal(view.items[1].label, 'Hinweis');
  assert.equal(view.items[1].headline, 'SSL-Zertifikat läuft am 01.01.2027 ab (in 16 Tagen)');
  assert.equal(view.items[1].text, 'Die übliche automatische Erneuerung (30 Tage vor Ablauf) ist bislang ausgeblieben. Bitte automatische Verlängerung beim Webhoster prüfen lassen.');
  assert.deepEqual(view.passed, ['Website erreichbar', 'Google-Zugriff OK', 'Startseite auffindbar', 'Tracking aktiv']);
});

test('Verdacht: noch kein Alarm, erneute Prüfung angekündigt', () => {
  const checks = allOk();
  checks.set('reachable', check('verdacht', 'timeout'));
  const view = ready(buildTechWatchView({ domain: 'muster.at', checks, now: NOW }));
  assert.equal(view.summary, '1 Hinweis');
  assert.equal(view.items[0].label, 'Wird nachgeprüft');
  assert.equal(view.items[0].headline, 'Website antwortet nicht');
  assert.match(view.items[0].text ?? '', /prüfen in Kürze erneut/);
});

test('Nicht eingerichtete Prüfungen fehlen, Sperren sind grau', () => {
  const checks = allOk();
  checks.set('tracking', check('nicht_pruefbar', 'no_ga4'));
  checks.set('top_pages', check('nicht_pruefbar', 'no_gsc'));
  checks.set('robots', check('blockiert', 'blocked', { httpStatus: 403 }));
  const view = ready(buildTechWatchView({ domain: 'muster.at', checks, now: NOW }));
  assert.deepEqual(view.items.map((item) => item.key), ['robots']);
  assert.equal(view.items[0].tone, 'neutral');
  assert.equal(view.items[0].headline, 'Google-Zugriff nicht prüfbar');
  assert.deepEqual(view.passed, ['Website erreichbar', 'SSL-Zertifikat gültig', 'Startseite auffindbar']);
  assert.equal(view.summary, 'Alles in Ordnung');
});

test('Besucherzählung: Datum und fehlender Google-Tag', () => {
  const checks = allOk();
  checks.set('tracking', check('problem', 'gap', { since: '2026-12-12', googleTagFound: false }));
  const item = ready(buildTechWatchView({ domain: 'muster.at', checks, now: NOW })).items[0];
  assert.equal(item.headline, 'Tracking zählt seit 12.12. keine Besucher');
  assert.match(item.text ?? '', /^Besucher kommen weiterhin über Google\. Auf der Startseite fehlt der Google-Tag\./);
});

test('Zeitangabe: heute, gestern, älter, Tageswechsel in Wien', () => {
  assert.equal(formatCheckedLabel(new Date('2026-12-15T06:02:00Z'), NOW), 'geprüft gestern um 07:02 Uhr');
  assert.equal(formatCheckedLabel(new Date('2026-12-13T06:02:00Z'), NOW), 'geprüft am 13.12. um 07:02 Uhr');
  // 23:30 UTC ist in Wien schon der nächste Tag
  assert.equal(formatCheckedLabel(new Date('2026-12-15T23:30:00Z'), NOW), 'geprüft heute um 00:30 Uhr');
});
