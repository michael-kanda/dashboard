import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyFetchError,
  fetchHomepage,
  fetchPage,
  isPrivateAddress,
  siteOrigin,
  USER_AGENT,
} from '../../src/lib/tech-watch/probe.ts';

const publicDns = async () => ['93.184.216.34'];

/** Simuliertes fetch: Antworten pro Adresse; merkt sich die Aufrufe. */
function fakeFetch(routes: Record<string, () => Response | Promise<Response>>) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    const route = routes[url];
    if (!route) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
    return route();
  }) as typeof fetch;
  return { impl, calls };
}

const redirect = (location: string, status = 301) => () => new Response(null, { status, headers: { location } });
const html = (body: string, status = 200, headers: Record<string, string> = {}) =>
  () => new Response(body, { status, headers: { 'content-type': 'text/html', ...headers } });

test('Startadresse aus der Domain', () => {
  assert.equal(siteOrigin('muster.at'), 'https://muster.at');
  assert.equal(siteOrigin(' www.Muster.at '), 'https://www.muster.at');
  assert.equal(siteOrigin('https://muster.at/pfad?x=1'), 'https://muster.at');
  assert.equal(siteOrigin('muster.at', 'http:'), 'http://muster.at');
  assert.equal(siteOrigin(''), null);
  assert.equal(siteOrigin('localhost'), null);
  assert.equal(siteOrigin('ftp://muster.at'), null);
});

test('Interne Adressen werden erkannt', () => {
  for (const address of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', 'kein-ip']) {
    assert.equal(isPrivateAddress(address), true, address);
  }
  for (const address of ['93.184.216.34', '172.32.0.1', '8.8.8.8', '2a00:1450:4001:80b::200e', '::ffff:8.8.8.8']) {
    assert.equal(isPrivateAddress(address), false, address);
  }
});

test('Fehler von fetch werden eingeordnet', () => {
  const wrap = (code: string) => Object.assign(new TypeError('fetch failed'), { cause: { code } });
  assert.equal(classifyFetchError(wrap('ENOTFOUND')).error, 'dns');
  assert.equal(classifyFetchError(wrap('ECONNREFUSED')).error, 'connection');
  assert.equal(classifyFetchError(wrap('CERT_HAS_EXPIRED')).error, 'tls');
  assert.equal(classifyFetchError(wrap('ERR_TLS_CERT_ALTNAME_INVALID')).error, 'tls');
  assert.equal(classifyFetchError(wrap('UND_ERR_CONNECT_TIMEOUT')).error, 'timeout');
  assert.equal(classifyFetchError(Object.assign(new Error('aborted'), { name: 'TimeoutError' })).error, 'timeout');
  assert.equal(classifyFetchError(new Error('seltsam')).error, 'other');
});

test('Abruf: folgt Weiterleitungen, Header in Kleinbuchstaben, eigener User-Agent', async () => {
  const { impl, calls } = fakeFetch({
    'https://muster.at/': redirect('https://www.muster.at/'),
    'https://www.muster.at/': html('<title>Muster</title>', 200, { 'X-Robots-Tag': 'noindex' }),
  });
  const result = await fetchPage('https://muster.at/', { fetchImpl: impl, resolve: publicDns });
  assert.equal(result.kind, 'response');
  if (result.kind !== 'response') return;
  assert.equal(result.status, 200);
  assert.equal(result.finalUrl, 'https://www.muster.at/');
  assert.equal(result.headers['x-robots-tag'], 'noindex');
  assert.equal(result.body, '<title>Muster</title>');
  assert.equal((calls[0].init?.headers as Record<string, string>)['user-agent'], USER_AGENT);
  assert.equal(calls[0].init?.redirect, 'manual');
});

test('Abruf: relative Weiterleitung und Endlosschleife', async () => {
  const relative = fakeFetch({
    'https://muster.at/': redirect('/de/'),
    'https://muster.at/de/': html('<title>DE</title>'),
  });
  const ok = await fetchPage('https://muster.at/', { fetchImpl: relative.impl, resolve: publicDns });
  assert.equal(ok.finalUrl, 'https://muster.at/de/');

  const loop = fakeFetch({
    'https://muster.at/a': redirect('/b'),
    'https://muster.at/b': redirect('/a'),
  });
  const result = await fetchPage('https://muster.at/a', { fetchImpl: loop.impl, resolve: publicDns, maxRedirects: 5 });
  assert.equal(result.kind, 'error');
  if (result.kind === 'error') assert.equal(result.error, 'too_many_redirects');
  assert.equal(loop.calls.length, 6);
});

test('Abruf: keine internen Adressen, auch nicht nach einer Weiterleitung', async () => {
  const { impl, calls } = fakeFetch({
    'https://muster.at/': redirect('http://169.254.169.254/latest/meta-data/'),
  });
  const result = await fetchPage('https://muster.at/', { fetchImpl: impl, resolve: publicDns });
  assert.equal(result.kind, 'error');
  assert.equal(calls.length, 1);

  const rebind = fakeFetch({ 'https://intern.muster.at/': html('geheim') });
  const viaDns = await fetchPage('https://intern.muster.at/', { fetchImpl: rebind.impl, resolve: async () => ['10.0.0.5'] });
  assert.equal(viaDns.kind, 'error');
  assert.equal(rebind.calls.length, 0);
  assert.equal((await fetchPage('http://localhost:3000/', { fetchImpl: rebind.impl, resolve: publicDns })).kind, 'error');
});

test('Abruf: DNS-Fehler und Antwortgröße begrenzt', async () => {
  const noDns = await fetchPage('https://gibtsnicht.at/', {
    fetchImpl: fakeFetch({}).impl,
    resolve: async () => { throw Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' }); },
  });
  assert.equal(noDns.kind === 'error' && noDns.error, 'dns');

  const big = fakeFetch({ 'https://muster.at/': html('x'.repeat(5000)) });
  const limited = await fetchPage('https://muster.at/', { fetchImpl: big.impl, resolve: publicDns, maxBytes: 1000 });
  assert.equal(limited.kind === 'response' && limited.body.length, 1000);
});

test('Startseite: ohne HTTPS noch einmal per HTTP', async () => {
  const { impl, calls } = fakeFetch({ 'http://muster.at/': html('<title>Muster</title>') });
  const result = await fetchHomepage('muster.at', { fetchImpl: impl, resolve: publicDns });
  assert.equal(result.kind, 'response');
  assert.equal(result.finalUrl, 'http://muster.at/');
  assert.deepEqual(calls.map((call) => call.url), ['https://muster.at/', 'http://muster.at/']);

  // Beide fehlgeschlagen: der HTTPS-Fehler zählt
  const down = await fetchHomepage('muster.at', { fetchImpl: fakeFetch({}).impl, resolve: publicDns });
  assert.equal(down.kind === 'error' && down.finalUrl, 'https://muster.at/');
  assert.equal((await fetchHomepage('', { fetchImpl: impl, resolve: publicDns })).kind, 'error');
});
