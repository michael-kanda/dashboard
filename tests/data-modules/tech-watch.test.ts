import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyNoindex,
  classifyReachable,
  classifySiteSsl,
  classifyRobots,
  classifySsl,
  classifyTopPages,
  classifyTracking,
  dayKey,
  detectTrackingGap,
  findGoogleTag,
  headerHasNoindex,
  inspectPageContent,
  isBotBlock,
  isPathAllowed,
  metaHasNoindex,
  parseRobotsTxt,
  pickTopPages,
  worstStatus,
  type HttpProbe,
} from '../../src/lib/tech-watch/checks.ts';

const page = (body: string, status = 200, headers: Record<string, string> = {}): HttpProbe =>
  ({ kind: 'response', status, headers, body });
const GOOD_HTML = '<html><head><title>Tischlerei Muster</title></head><body><h1>Willkommen</h1><p>Wir fertigen Möbel nach Maß.</p></body></html>';

// --- Erreichbarkeit -------------------------------------------------------

test('Erreichbar: normale Seite ist ok', () => {
  assert.deepEqual(classifyReachable(page(GOOD_HTML), true), { status: 'ok', reason: 'ok', details: { httpStatus: 200 } });
});

test('Erreichbar: erster Fehlschlag ist nur Verdacht, der bestätigte ein Problem', () => {
  const down: HttpProbe = { kind: 'error', error: 'timeout' };
  assert.equal(classifyReachable(down, false).status, 'verdacht');
  assert.equal(classifyReachable(down, true).status, 'problem');
  assert.equal(classifyReachable(down, true).reason, 'timeout');
  assert.equal(classifyReachable({ kind: 'error', error: 'dns' }, true).reason, 'dns');
  assert.equal(classifyReachable({ kind: 'error', error: 'too_many_redirects' }, true).reason, 'redirect_loop');
});

test('Erreichbar: Serverfehler, 404 und Wartungsseite (503 ohne Sperrmerkmal) sind Probleme', () => {
  assert.equal(classifyReachable(page('Internal Server Error', 500), true).reason, 'http_error');
  assert.equal(classifyReachable(page('Not found', 404), true).reason, 'http_error');
  const maintenance = classifyReachable(page('<title>Wartung</title>Wir sind gleich zurück.', 503), true);
  assert.equal(maintenance.status, 'problem');
  assert.deepEqual(maintenance.details, { httpStatus: 503 });
});

test('Erreichbar: Zertifikatsfehler meldet die SSL-Prüfung, nicht diese', () => {
  assert.equal(classifyReachable({ kind: 'error', error: 'tls' }, true).status, 'nicht_pruefbar');
});

test('Erreichbar: Sperre durch Cloudflare oder Wordfence ist kein Ausfall', () => {
  assert.equal(classifyReachable(page('Forbidden', 403), true).status, 'blockiert');
  assert.equal(classifyReachable(page('Too many requests', 429), true).status, 'blockiert');
  assert.equal(classifyReachable(page('<title>Just a moment...</title>', 503), true).status, 'blockiert');
  assert.equal(classifyReachable(page('', 503, { 'cf-mitigated': 'challenge' }), true).status, 'blockiert');
  assert.equal(isBotBlock(page('Your access to this site has been limited by the site owner', 503)), true);
  assert.equal(isBotBlock(page('Service Unavailable', 503)), false);
  assert.equal(isBotBlock({ kind: 'error', error: 'timeout' }), false);
});

test('Erreichbar: Fehlerseite mit Status 200 und leere Seite werden erkannt', () => {
  assert.equal(inspectPageContent('<h1>Error establishing a database connection</h1>'), 'error_page');
  assert.equal(inspectPageContent('<p>Es gab einen kritischen Fehler auf deiner Website.</p>'), 'error_page');
  assert.equal(inspectPageContent(''), 'empty_page');
  assert.equal(inspectPageContent('<html><body>   </body></html>'), 'empty_page');
  assert.equal(classifyReachable(page('<html><body><script>var a=1;</script></body></html>'), true).reason, 'empty_page');
});

test('Erreichbar: Seite mit Titel, aber per JavaScript aufgebaut, ist kein Fehlalarm', () => {
  assert.equal(inspectPageContent('<html><head><title>Kanzlei Huber</title></head><body><div id="root"></div></body></html>'), 'ok');
  // Auskommentierter Titel zählt nicht
  assert.equal(inspectPageContent('<!-- <title>Alt</title> --><div></div>'), 'empty_page');
});

// --- Zertifikat -----------------------------------------------------------

const NOW = new Date('2026-12-16T06:00:00Z');
const inDays = (days: number) => new Date(NOW.getTime() + days * 86_400_000);

test('Zertifikat: Schwellen 21 Tage (Hinweis) und 14 Tage (Problem)', () => {
  assert.equal(classifySsl({ kind: 'cert', validTo: inDays(60), authorized: true }, NOW).status, 'ok');
  const hint = classifySsl({ kind: 'cert', validTo: inDays(20.5), authorized: true }, NOW);
  assert.equal(hint.status, 'hinweis');
  assert.deepEqual(hint.details, { validTo: '2027-01-05', daysLeft: 20 });
  assert.equal(classifySsl({ kind: 'cert', validTo: inDays(21.5), authorized: true }, NOW).status, 'ok');
  assert.equal(classifySsl({ kind: 'cert', validTo: inDays(13.5), authorized: true }, NOW).status, 'problem');
  assert.equal(classifySsl({ kind: 'cert', validTo: inDays(13.5), authorized: true }, NOW).reason, 'expiring');
});

test('Zertifikat: abgelaufen, falscher Name, selbst signiert, kein HTTPS', () => {
  assert.equal(classifySsl({ kind: 'cert', validTo: inDays(-2), authorized: false, authorizationError: 'CERT_HAS_EXPIRED' }, NOW).reason, 'expired');
  assert.equal(classifySsl({ kind: 'cert', validTo: inDays(80), authorized: false, authorizationError: 'ERR_TLS_CERT_ALTNAME_INVALID' }, NOW).reason, 'hostname');
  assert.equal(classifySsl({ kind: 'cert', validTo: inDays(80), authorized: false, authorizationError: 'DEPTH_ZERO_SELF_SIGNED_CERT' }, NOW).reason, 'invalid');
  assert.deepEqual(classifySsl({ kind: 'error', code: 'ECONNREFUSED' }, NOW), { status: 'problem', reason: 'no_https' });
  assert.equal(classifySsl({ kind: 'error', code: 'ETIMEDOUT' }, NOW).status, 'nicht_pruefbar');
});

test('Zertifikat mit und ohne www: das schlechtere zählt, Verbindungsfehler nur bei der Hauptadresse', () => {
  const good = { kind: 'cert' as const, validTo: inDays(60), authorized: true };
  const expiring = { kind: 'cert' as const, validTo: inDays(10.5), authorized: true };
  const both = classifySiteSsl([
    { host: 'www.muster.at', primary: true, probe: good },
    { host: 'muster.at', primary: false, probe: expiring },
  ], NOW);
  assert.equal(both.status, 'problem');
  assert.equal(both.details?.host, 'muster.at');
  // Port 443 ohne www zu: Browser weichen auf http aus, kein Problem
  const typedClosed = classifySiteSsl([
    { host: 'www.muster.at', primary: true, probe: good },
    { host: 'muster.at', primary: false, probe: { kind: 'error', code: 'ECONNREFUSED' } },
  ], NOW);
  assert.equal(typedClosed.status, 'ok');
  assert.equal(typedClosed.details?.host, 'www.muster.at');
  // Gar kein HTTPS
  assert.equal(classifySiteSsl([{ host: 'muster.at', primary: true, probe: { kind: 'error', code: 'ECONNREFUSED' } }], NOW).reason, 'no_https');
  assert.equal(classifySiteSsl([], NOW).status, 'nicht_pruefbar');
});

// --- robots.txt -----------------------------------------------------------

test('robots.txt: WordPress-Standard ist in Ordnung', () => {
  const wp = 'User-agent: *\nDisallow: /wp-admin/\nAllow: /wp-admin/admin-ajax.php\n\nSitemap: https://example.at/wp-sitemap.xml';
  assert.deepEqual(classifyRobots(page(wp)), { status: 'ok', reason: 'ok' });
});

test('robots.txt: „Disallow: /“ sperrt die Website, auch mit Kommentar, BOM und Windows-Zeilen', () => {
  assert.equal(classifyRobots(page('User-agent: *\nDisallow: /')).reason, 'blocks_site');
  assert.equal(classifyRobots(page('﻿# Staging\r\nUser-Agent: *\r\nDisallow: / # alles')).reason, 'blocks_site');
  assert.equal(classifyRobots(page('User-agent: *\nDisallow: /*')).reason, 'blocks_site');
  // Nur die Startseite erlaubt, alles andere gesperrt: trotzdem gesperrt
  assert.equal(classifyRobots(page('User-agent: *\nDisallow: /\nAllow: /$')).reason, 'blocks_site');
});

test('robots.txt: nur die Startseite gesperrt', () => {
  assert.equal(classifyRobots(page('User-agent: *\nDisallow: /$')).reason, 'blocks_homepage');
});

test('robots.txt: eigene Gruppe für den Googlebot hat Vorrang vor „*“', () => {
  const googleAllowed = 'User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nDisallow:';
  assert.equal(classifyRobots(page(googleAllowed)).status, 'ok');
  const googleBlocked = 'User-agent: *\nDisallow:\n\nUser-agent: Googlebot\nDisallow: /';
  const result = classifyRobots(page(googleBlocked));
  assert.equal(result.reason, 'blocks_site');
  assert.deepEqual(result.details, { agent: 'googlebot' });
  // Gesperrt nur für andere Bots
  assert.equal(classifyRobots(page('User-agent: AhrefsBot\nDisallow: /')).status, 'ok');
  // Mehrere User-agent-Zeilen bilden eine Gruppe
  assert.equal(classifyRobots(page('User-agent: Bingbot\nUser-agent: Googlebot\nDisallow: /')).reason, 'blocks_site');
});

test('robots.txt: fehlende Datei ist ok, Serverfehler ein Problem, Sperre und Ausfall nicht prüfbar', () => {
  assert.deepEqual(classifyRobots(page('Not found', 404)), { status: 'ok', reason: 'missing', details: { httpStatus: 404 } });
  assert.equal(classifyRobots(page('Bad gateway', 502)).reason, 'server_error');
  assert.equal(classifyRobots(page('Forbidden', 403)).status, 'blockiert');
  assert.equal(classifyRobots({ kind: 'error', error: 'timeout' }).status, 'nicht_pruefbar');
  assert.equal(classifyRobots(page('')).status, 'ok');
});

test('robots.txt: längste Regel gewinnt, bei Gleichstand Allow, Platzhalter und $', () => {
  const rules = parseRobotsTxt('User-agent: *\nDisallow: /shop\nAllow: /shop/produkte\nDisallow: /*.pdf$\nAllow: /gleich\nDisallow: /gleich')[0].rules;
  assert.equal(isPathAllowed(rules, '/shop/warenkorb'), false);
  assert.equal(isPathAllowed(rules, '/shop/produkte/stuhl'), true);
  assert.equal(isPathAllowed(rules, '/preise.pdf'), false);
  assert.equal(isPathAllowed(rules, '/preise.pdf?x=1'), true);
  assert.equal(isPathAllowed(rules, '/gleich'), true);
  assert.equal(isPathAllowed(rules, '/kontakt'), true);
});

// --- noindex --------------------------------------------------------------

test('noindex: Meta-Tag robots oder googlebot, Reihenfolge und Anführungszeichen egal', () => {
  assert.equal(metaHasNoindex('<meta name="robots" content="noindex, follow">'), true);
  assert.equal(metaHasNoindex("<meta content='NOINDEX,NOFOLLOW' name='Robots' />"), true);
  assert.equal(metaHasNoindex('<meta name="googlebot" content="none">'), true);
  assert.equal(metaHasNoindex('<meta name="robots" content="index, follow, max-image-preview:large">'), false);
  assert.equal(metaHasNoindex('<meta name="bingbot" content="noindex">'), false);
  assert.equal(metaHasNoindex('<!-- <meta name="robots" content="noindex"> -->'), false);
});

test('noindex: X-Robots-Tag für alle oder für den Googlebot, nicht für andere Bots', () => {
  assert.equal(headerHasNoindex('noindex'), true);
  assert.equal(headerHasNoindex('noarchive, NoIndex'), true);
  assert.equal(headerHasNoindex('googlebot: noindex'), true);
  assert.equal(headerHasNoindex('otherbot: noindex, nofollow'), false);
  assert.equal(headerHasNoindex('unavailable_after: 2027-01-01, max-snippet: 50'), false);
  assert.equal(headerHasNoindex(''), false);
});

test('noindex: Bewertung der Startseite', () => {
  assert.deepEqual(classifyNoindex(page(GOOD_HTML)), { status: 'ok', reason: 'ok' });
  assert.equal(classifyNoindex(page(GOOD_HTML, 200, { 'x-robots-tag': 'noindex' })).reason, 'header');
  assert.equal(classifyNoindex(page(`<meta name='robots' content='noindex, nofollow' />${GOOD_HTML}`)).reason, 'meta');
  assert.equal(classifyNoindex(page('Fehler', 500)).status, 'nicht_pruefbar');
  assert.equal(classifyNoindex({ kind: 'error', error: 'dns' }).status, 'nicht_pruefbar');
});

// --- Wichtigste Seiten ----------------------------------------------------

test('Top-Seiten: nur eigene Domain (mit oder ohne www), nach Klicks, ohne Doppelte und ohne Klicks', () => {
  const rows = [
    { url: 'https://www.muster.at/kontakt/', clicks: 5 },
    { url: 'https://muster.at/', clicks: 50 },
    { url: 'https://www.muster.at/leistungen/#preise', clicks: 20 },
    { url: 'https://www.muster.at/leistungen/', clicks: 10 },
    { url: 'https://andere-seite.at/', clicks: 100 },
    { url: 'kein-link', clicks: 30 },
    { url: 'https://www.muster.at/alt/', clicks: 0 },
  ];
  assert.deepEqual(pickTopPages(rows, 'www.muster.at'), [
    'https://muster.at/',
    'https://www.muster.at/leistungen/',
    'https://www.muster.at/kontakt/',
  ]);
  assert.deepEqual(pickTopPages(rows, 'https://muster.at', 1), ['https://muster.at/']);
  assert.deepEqual(pickTopPages(rows, ''), []);
});

test('Top-Seiten: 404, 410 und 5xx sind kaputt, Zeitüberschreitung und Weiterleitungsziel nicht', () => {
  const results = [
    { url: 'https://muster.at/', probe: page(GOOD_HTML) },
    { url: 'https://muster.at/alt/', probe: page('Not found', 404) },
    { url: 'https://muster.at/weg/', probe: page('Gone', 410) },
    { url: 'https://muster.at/langsam/', probe: { kind: 'error', error: 'timeout' } as HttpProbe },
    { url: 'https://muster.at/kaputt/', probe: page('Error', 500) },
  ];
  const first = classifyTopPages(results, false);
  assert.equal(first.status, 'verdacht');
  const confirmed = classifyTopPages(results, true);
  assert.equal(confirmed.status, 'problem');
  assert.deepEqual(confirmed.details, {
    checked: 5,
    broken: [
      { url: 'https://muster.at/alt/', httpStatus: 404 },
      { url: 'https://muster.at/weg/', httpStatus: 410 },
      { url: 'https://muster.at/kaputt/', httpStatus: 500 },
    ],
  });
});

test('Top-Seiten: alles in Ordnung, alles gesperrt, keine Seiten', () => {
  assert.equal(classifyTopPages([{ url: 'https://muster.at/', probe: page(GOOD_HTML) }], true).status, 'ok');
  assert.equal(classifyTopPages([{ url: 'https://muster.at/', probe: page('', 403) }], true).status, 'blockiert');
  assert.equal(classifyTopPages([], true).status, 'nicht_pruefbar');
});

// --- Besucherzählung ------------------------------------------------------

// GA4 als lokale Mitternacht, Search Console als UTC-Mitternacht, wie in src/lib/google/dates.ts.
// Lokal heißt hier: Mitternacht in Wien (UTC+1), wo die Daten geschrieben werden (Vercel schreibt in UTC).
// So hängt der Test nicht von der Zeitzone des Rechners ab, auf dem er läuft.
const HOUR = 3_600_000;
const viennaMidnight = (day: number) => Date.UTC(2026, 10, day) - HOUR;
const ga4Series = (values: number[]) => values.map((value, i) => ({ date: viennaMidnight(1 + i), value }));
const gscSeries = (values: number[]) => values.map((value, i) => ({ date: Date.UTC(2026, 10, 1 + i), value }));

test('Tage: lokale und UTC-Mitternacht ergeben denselben Tag', () => {
  assert.equal(dayKey(Date.UTC(2026, 10, 5)), '2026-11-05');
  assert.equal(dayKey(viennaMidnight(5)), '2026-11-05'); // 23:00 UTC am Vortag
  assert.equal(dayKey(Date.UTC(2026, 10, 5) + 5 * HOUR), '2026-11-05'); // Mitternacht in New York
});

// 17 Tage normal, dann 3 Prüftage, dann 2 Tage, die noch nachgetragen werden
const BASE_USERS = Array(17).fill(20);
const BASE_CLICKS = Array(22).fill(10);

test('Tracking: GA4 zählt nichts mehr, obwohl Klicks aus Google kommen', () => {
  const gap = detectTrackingGap(ga4Series([...BASE_USERS, 20, 0, 0, 0, 0]), gscSeries(BASE_CLICKS));
  assert.deepEqual(gap, { since: '2026-11-19', zeroDays: 2, clicksOnZeroDays: 20, baselineUsersPerDay: 20 });
});

test('Tracking: GA4 lässt Tage ohne Besucher weg; fehlende Tage zählen als 0', () => {
  // Zählung fällt am 19.11. aus: GA4 liefert ab dann gar keine Zeilen mehr
  const users = ga4Series([...BASE_USERS, 20]);
  const gap = detectTrackingGap(users, gscSeries(BASE_CLICKS));
  assert.deepEqual(gap, { since: '2026-11-19', zeroDays: 2, clicksOnZeroDays: 20, baselineUsersPerDay: 20 });
  // Kleine Website mit vielen Tagen ohne Besucher (wie marketing-rechtsanwalt.at): kein Alarm
  const sparse = ga4Series([2, 1, 2, 1, 1, 3, 2, 3, 1, 1, 1, 2, 4, 1, 1]).filter((_, i) => i % 2 === 0);
  assert.equal(detectTrackingGap(sparse, gscSeries(BASE_CLICKS)), null);
});

test('Tracking: kein Alarm bei fehlenden Klicks, wieder gezählten Besuchern, kleiner Seite, einem Nulltag', () => {
  // Search Console hat die Tage noch nicht nachgetragen (0 Klicks)
  assert.equal(detectTrackingGap(ga4Series([...BASE_USERS, 20, 0, 0, 0, 0]), gscSeries([...Array(18).fill(10), 0, 0, 0, 0])), null);
  // Jüngster Prüftag zählt wieder
  assert.equal(detectTrackingGap(ga4Series([...BASE_USERS, 0, 0, 12, 0, 0]), gscSeries(BASE_CLICKS)), null);
  // Kleine Website: im Schnitt 3 Besucher pro Tag
  assert.equal(detectTrackingGap(ga4Series([...Array(17).fill(3), 3, 0, 0, 0, 0]), gscSeries(BASE_CLICKS)), null);
  // Nur ein Tag ohne Besucher
  assert.equal(detectTrackingGap(ga4Series([...BASE_USERS, 20, 20, 0, 0, 0]), gscSeries(BASE_CLICKS)), null);
  // Zu wenig Daten
  assert.equal(detectTrackingGap(ga4Series([20, 0, 0, 0, 0]), gscSeries([10, 10, 10, 10, 10])), null);
  assert.equal(detectTrackingGap(undefined, gscSeries(BASE_CLICKS)), null);
});

test('Tracking: Bewertung mit Hinweis auf den Google-Tag', () => {
  const users = ga4Series([...BASE_USERS, 20, 0, 0, 0, 0]);
  const clicks = gscSeries(BASE_CLICKS);
  const withoutTag = classifyTracking({ hasGa4: true, users, clicks, homepageHtml: GOOD_HTML });
  assert.equal(withoutTag.status, 'problem');
  assert.equal(withoutTag.details?.googleTagFound, false);
  const withTag = classifyTracking({ hasGa4: true, users, clicks, homepageHtml: '<script src="https://www.googletagmanager.com/gtag/js?id=G-ABC123XYZ"></script>' });
  assert.equal(withTag.details?.googleTagFound, true);
  assert.equal(classifyTracking({ hasGa4: false }).reason, 'no_ga4');
  assert.equal(classifyTracking({ hasGa4: true, users: [], clicks }).reason, 'no_data');
  assert.deepEqual(classifyTracking({ hasGa4: true, users: ga4Series([...BASE_USERS, 20, 20, 20, 20, 20]), clicks }), { status: 'ok', reason: 'ok' });
});

test('Google-Tag: GA4, Tag Manager, keiner', () => {
  assert.equal(findGoogleTag("gtag('config', 'G-1A2B3C4D5E');"), true);
  assert.equal(findGoogleTag('<!-- Google Tag Manager --> GTM-ABCD12'), true);
  assert.equal(findGoogleTag(GOOD_HTML), false);
});

// --- Gesamtbild -----------------------------------------------------------

test('Ampel: schlimmster Status gewinnt', () => {
  assert.equal(worstStatus(['ok', 'hinweis', 'ok']), 'hinweis');
  assert.equal(worstStatus(['ok', 'blockiert']), 'blockiert');
  assert.equal(worstStatus(['verdacht', 'problem', 'ok']), 'problem');
  assert.equal(worstStatus(['nicht_pruefbar', 'ok']), 'ok');
  assert.equal(worstStatus([]), 'nicht_pruefbar');
});
