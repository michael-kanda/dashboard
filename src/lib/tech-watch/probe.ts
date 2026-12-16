// src/lib/tech-watch/probe.ts
// Technik-Wächter: Abrufe für die tägliche Prüfung. Bewertet wird in checks.ts.
// Ohne @/-Importe, damit Tests und der Probelauf (scripts/tech-watch-probe.mjs) die Datei direkt laden.
//
// Schutzgrenzen: 15 Sekunden pro Abruf, höchstens 5 Weiterleitungen, höchstens 1 MB der Antwort.
// Jede Adresse, auch nach einer Weiterleitung, muss auf eine öffentliche IP-Adresse zeigen; interne
// Adressen (localhost, 10.x, 169.254.x, …) ruft der Wächter nie ab.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import tls from 'node:tls';
import type { HttpProbe, SslProbe } from './checks.ts';

export const USER_AGENT = 'DataPeak-Technikwaechter/1.0 (+https://www.datapeak.at)';
export const PAGE_TIMEOUT_MS = 15_000;
export const MAX_REDIRECTS = 5;
export const MAX_BODY_BYTES = 1_000_000;
/** Google liest von der robots.txt nur die ersten 500 KiB. */
export const ROBOTS_MAX_BYTES = 500 * 1024;
/** Für die Top-Seiten reicht der Status; vom Inhalt lesen wir nur den Anfang. */
export const TOP_PAGE_MAX_BYTES = 64 * 1024;

/** Startadresse aus users.domain: „muster.at“, „www.muster.at“ oder „https://muster.at/pfad“. */
export function siteOrigin(domain: string, protocol: 'https:' | 'http:' = 'https:'): string | null {
  const value = domain.trim();
  if (!value) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (!url.hostname.includes('.')) return null;
    return `${protocol}//${url.host}`;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Öffentliche Adressen

function ipv4Private(address: string): boolean {
  const [a, b] = address.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127)   // Carrier-grade NAT
    || (a === 169 && b === 254)             // Link-local, Cloud-Metadaten
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 192 && b === 0)
    || (a === 198 && (b === 18 || b === 19));
}

/** Private, lokale und reservierte Adressen (IPv4 und IPv6). */
export function isPrivateAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return ipv4Private(address);
  if (version !== 6) return true;
  const lower = address.toLowerCase();
  const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return ipv4Private(mapped[1]);
  return lower === '::' || lower === '::1'
    || lower.startsWith('fc') || lower.startsWith('fd')        // Unique local
    || /^fe[89ab]/.test(lower)                                  // Link-local
    || lower.startsWith('ff');                                  // Multicast
}

type Resolver = (hostname: string) => Promise<string[]>;

const defaultResolver: Resolver = async (hostname) =>
  (await lookup(hostname, { all: true, verbatim: true })).map((entry) => entry.address);

class ProbeError extends Error {
  readonly kind: Extract<HttpProbe, { kind: 'error' }>['error'];
  constructor(kind: ProbeError['kind'], message: string) {
    super(message);
    this.kind = kind;
  }
}

async function assertPublicHost(hostname: string, resolve: Resolver): Promise<void> {
  const bare = hostname.replace(/^\[|\]$/g, '');
  if (bare === 'localhost' || bare.endsWith('.localhost') || bare.endsWith('.local') || bare.endsWith('.internal')) {
    throw new ProbeError('other', `Interne Adresse: ${hostname}`);
  }
  let addresses: string[];
  if (isIP(bare)) {
    addresses = [bare];
  } else {
    try {
      addresses = await resolve(bare);
    } catch (error) {
      throw new ProbeError('dns', error instanceof Error ? error.message : String(error));
    }
  }
  if (addresses.length === 0) throw new ProbeError('dns', `Keine Adresse für ${hostname}`);
  if (addresses.some(isPrivateAddress)) throw new ProbeError('other', `Interne Adresse: ${hostname}`);
}

// ---------------------------------------------------------------------------
// Fehler von fetch (undici) einordnen

const TLS_CODES = new Set([
  'CERT_HAS_EXPIRED', 'CERT_NOT_YET_VALID', 'ERR_TLS_CERT_ALTNAME_INVALID', 'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'UNABLE_TO_GET_ISSUER_CERT', 'CERT_REVOKED', 'CERT_UNTRUSTED',
]);
const DNS_CODES = new Set(['ENOTFOUND', 'EAI_AGAIN', 'EAI_NONAME', 'ENODATA']);
const CONNECTION_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH', 'ENETUNREACH', 'EPIPE', 'UND_ERR_SOCKET', 'UND_ERR_CLOSED']);
const TIMEOUT_CODES = new Set(['ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT']);

function errorCode(error: unknown): string {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === 'object'; depth += 1) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === 'string') return code;
    current = (current as { cause?: unknown }).cause;
  }
  return '';
}

/** Ordnet einen Fehler von fetch einer Fehlerart zu. */
export function classifyFetchError(error: unknown): Extract<HttpProbe, { kind: 'error' }> {
  if (error instanceof ProbeError) return { kind: 'error', error: error.kind, message: error.message };
  const name = error instanceof Error ? error.name : '';
  const message = error instanceof Error ? error.message : String(error);
  const code = errorCode(error);
  if (name === 'TimeoutError' || name === 'AbortError' || TIMEOUT_CODES.has(code)) return { kind: 'error', error: 'timeout', message };
  if (DNS_CODES.has(code)) return { kind: 'error', error: 'dns', message: code };
  if (TLS_CODES.has(code) || code.startsWith('ERR_SSL') || code.startsWith('ERR_TLS')) return { kind: 'error', error: 'tls', message: code };
  if (CONNECTION_CODES.has(code)) return { kind: 'error', error: 'connection', message: code };
  return { kind: 'error', error: 'other', message: code ? `${code}: ${message}` : message };
}

// ---------------------------------------------------------------------------
// Seiten abrufen

export interface FetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  /** Für Tests; sonst DNS des Systems. */
  resolve?: Resolver;
  /** Für Tests; sonst globales fetch. */
  fetchImpl?: typeof fetch;
}

export type PageProbe = HttpProbe & { finalUrl: string };

async function readLimited(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  await reader.cancel().catch(() => undefined);
  const bytes = new Uint8Array(Math.min(total, maxBytes));
  let offset = 0;
  for (const chunk of chunks) {
    const part = chunk.subarray(0, Math.max(0, bytes.length - offset));
    bytes.set(part, offset);
    offset += part.byteLength;
    if (offset >= bytes.length) break;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

/**
 * Ruft eine Seite ab und folgt Weiterleitungen selbst, damit jede Station auf eine öffentliche Adresse
 * geprüft wird. Wirft nie: Fehler kommen als { kind: 'error' } zurück.
 */
export async function fetchPage(url: string, options: FetchOptions = {}): Promise<PageProbe> {
  const timeoutMs = options.timeoutMs ?? PAGE_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? MAX_BODY_BYTES;
  const maxRedirects = options.maxRedirects ?? MAX_REDIRECTS;
  const resolve = options.resolve ?? defaultResolver;
  const fetchImpl = options.fetchImpl ?? fetch;
  // Ein Zeitlimit für den ganzen Abruf, Weiterleitungen eingeschlossen
  const signal = AbortSignal.timeout(timeoutMs);
  let current = url;
  try {
    for (let hop = 0; ; hop += 1) {
      const target = new URL(current);
      if (target.protocol !== 'https:' && target.protocol !== 'http:') throw new ProbeError('other', `Nicht unterstütztes Protokoll: ${target.protocol}`);
      await assertPublicHost(target.hostname, resolve);
      const response = await fetchImpl(target.href, {
        method: 'GET',
        redirect: 'manual',
        signal,
        cache: 'no-store',
        headers: {
          'user-agent': USER_AGENT,
          accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
          'accept-language': 'de-AT,de;q=0.9',
        },
      });
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location) {
        await response.body?.cancel().catch(() => undefined);
        if (hop >= maxRedirects) throw new ProbeError('too_many_redirects', `Mehr als ${maxRedirects} Weiterleitungen`);
        current = new URL(location, target).href;
        continue;
      }
      const headers: Record<string, string> = {};
      response.headers.forEach((value, key) => { headers[key.toLowerCase()] = value; });
      const body = await readLimited(response, maxBytes);
      return { kind: 'response', status: response.status, headers, body, finalUrl: target.href };
    }
  } catch (error) {
    return { ...classifyFetchError(error), finalUrl: current };
  }
}

/**
 * Startseite abrufen, zuerst per HTTPS. Klappt die Verbindung dort nicht (Zertifikat oder Port 443
 * zu), noch einmal per HTTP: Dann ist die Website erreichbar, und das fehlende HTTPS meldet die
 * Prüfung 'ssl'.
 */
export async function fetchHomepage(domain: string, options: FetchOptions = {}): Promise<PageProbe> {
  const https = siteOrigin(domain, 'https:');
  if (!https) return { kind: 'error', error: 'other', message: `Ungültige Domain: ${domain}`, finalUrl: domain };
  const first = await fetchPage(`${https}/`, options);
  if (first.kind === 'error' && (first.error === 'tls' || first.error === 'connection')) {
    const fallback = await fetchPage(`${siteOrigin(domain, 'http:')}/`, options);
    if (fallback.kind === 'response') return fallback;
  }
  return first;
}

/** robots.txt an der Adresse, an der die Startseite tatsächlich liegt (nach Weiterleitungen). */
export async function fetchRobots(homepageUrl: string, options: FetchOptions = {}): Promise<PageProbe> {
  const origin = new URL(homepageUrl).origin;
  return fetchPage(`${origin}/robots.txt`, { maxBytes: ROBOTS_MAX_BYTES, ...options });
}

/** Top-Seiten nacheinander in kleinen Gruppen abrufen, damit wir die Website nicht belasten. */
export async function fetchTopPages(urls: string[], options: FetchOptions & { concurrency?: number } = {}) {
  const concurrency = options.concurrency ?? 3;
  const results: Array<{ url: string; probe: PageProbe }> = [];
  for (let start = 0; start < urls.length; start += concurrency) {
    const batch = urls.slice(start, start + concurrency);
    results.push(...await Promise.all(batch.map(async (url) => ({
      url,
      probe: await fetchPage(url, { maxBytes: TOP_PAGE_MAX_BYTES, ...options }),
    }))));
  }
  return results;
}

// ---------------------------------------------------------------------------
// Zertifikat

/** Verbindungsabbrüche, die oft nur vorübergehend sind; dann ein zweiter Versuch nach einer Sekunde. */
const TRANSIENT_TLS_CODES = new Set(['ECONNRESET', 'ETIMEDOUT', 'EPIPE']);

/** Liest das Zertifikat über eine TLS-Verbindung zu Port 443, ohne es abzulehnen, wenn es ungültig ist. */
export async function probeCertificate(domain: string, options: { timeoutMs?: number; resolve?: Resolver } = {}): Promise<SslProbe> {
  const first = await probeCertificateOnce(domain, options);
  if (first.kind === 'cert' || !TRANSIENT_TLS_CODES.has(first.code)) return first;
  await new Promise((resolveDelay) => setTimeout(resolveDelay, 1_000));
  return probeCertificateOnce(domain, options);
}

async function probeCertificateOnce(domain: string, options: { timeoutMs?: number; resolve?: Resolver }): Promise<SslProbe> {
  const origin = siteOrigin(domain);
  if (!origin) return { kind: 'error', code: 'INVALID_DOMAIN' };
  const host = new URL(origin).hostname;
  try {
    await assertPublicHost(host, options.resolve ?? defaultResolver);
  } catch (error) {
    return { kind: 'error', code: error instanceof ProbeError && error.kind === 'dns' ? 'ENOTFOUND' : 'PRIVATE_ADDRESS' };
  }
  return new Promise<SslProbe>((resolvePromise) => {
    // rejectUnauthorized: false ist hier Absicht: Wir senden keine Daten, sondern wollen gerade ein
    // ungültiges oder abgelaufenes Zertifikat sehen und benennen. Die Prüfung von Kette und Name
    // läuft trotzdem; ihr Ergebnis steht in socket.authorized und socket.authorizationError.
    const socket = tls.connect({ host, port: 443, servername: host, rejectUnauthorized: false, timeout: options.timeoutMs ?? 10_000 });
    const finish = (result: SslProbe) => {
      socket.destroy();
      resolvePromise(result);
    };
    socket.once('secureConnect', () => {
      const certificate = socket.getPeerCertificate();
      const validTo = certificate?.valid_to ? new Date(certificate.valid_to) : null;
      if (!validTo || Number.isNaN(validTo.getTime())) {
        finish({ kind: 'error', code: 'NO_CERTIFICATE' });
        return;
      }
      // Node setzt hier den Fehlercode als Text (z. B. 'CERT_HAS_EXPIRED'), die Typen sagen Error
      const authorizationError = socket.authorizationError
        ? String((socket.authorizationError as unknown as { code?: string }).code ?? socket.authorizationError)
        : undefined;
      finish({ kind: 'cert', validTo, authorized: socket.authorized, ...(authorizationError ? { authorizationError } : {}) });
    });
    socket.once('timeout', () => finish({ kind: 'error', code: 'ETIMEDOUT' }));
    socket.once('error', (error) => finish({ kind: 'error', code: errorCode(error) || 'TLS_ERROR' }));
  });
}

/**
 * Zertifikate der Adresse nach der Weiterleitung (primary) und der eingetippten Domain, falls sie
 * sich unterscheiden. Liegt die Startseite nur per http vor, ist die eingetippte Domain primary.
 */
export async function probeSiteCertificates(domain: string, finalUrl: string, options: { timeoutMs?: number; resolve?: Resolver } = {}) {
  const typedOrigin = siteOrigin(domain);
  const typedHost = typedOrigin ? new URL(typedOrigin).hostname : null;
  let finalHost: string | null = null;
  try {
    const url = new URL(finalUrl);
    if (url.protocol === 'https:') finalHost = url.hostname;
  } catch {
    // keine gültige Adresse, dann nur die eingetippte Domain
  }
  const hosts: Array<{ host: string; primary: boolean }> = [];
  if (finalHost) hosts.push({ host: finalHost, primary: true });
  if (typedHost && typedHost !== finalHost) hosts.push({ host: typedHost, primary: !finalHost });
  return Promise.all(hosts.map(async ({ host, primary }) => ({ host, primary, probe: await probeCertificate(host, options) })));
}
