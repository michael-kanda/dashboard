// src/lib/tech-watch/checks.ts
// Technik-Wächter: Regeln für die tägliche Prüfung (Plan: docs/TECHNIK_WAECHTER_PLAN.md).
// Ohne Datenbank, ohne Abrufe und ohne @/-Importe, damit die Tests die Regeln direkt prüfen können.
// Die Abrufe selbst (Startseite, robots.txt, Zertifikat, Top-Seiten) liegen in probe.ts.

export const TECH_CHECK_KEYS = ['reachable', 'ssl', 'robots', 'noindex', 'top_pages', 'tracking'] as const;
export type TechCheckKey = typeof TECH_CHECK_KEYS[number];

/**
 * ok: alles in Ordnung · hinweis: nur im Widget, keine E-Mail · problem: E-Mail, wenn eingeschaltet
 * verdacht: erster Fehlschlag, der nächste Lauf prüft erneut · blockiert: die Website sperrt unseren Abruf
 * nicht_pruefbar: Daten fehlen oder die Prüfung ist hier nicht möglich
 */
export const TECH_CHECK_STATUSES = ['ok', 'hinweis', 'problem', 'verdacht', 'blockiert', 'nicht_pruefbar'] as const;
export type TechCheckStatus = typeof TECH_CHECK_STATUSES[number];

export interface TechCheckResult<Reason extends string = string> {
  status: TechCheckStatus;
  reason: Reason;
  details?: Record<string, unknown>;
}

/** Antwort auf einen Abruf, wie probe.ts sie liefert. Header-Namen in Kleinbuchstaben. */
export type HttpProbe =
  | { kind: 'response'; status: number; headers: Record<string, string>; body: string }
  | { kind: 'error'; error: 'timeout' | 'dns' | 'connection' | 'tls' | 'too_many_redirects' | 'other'; message?: string };

// ---------------------------------------------------------------------------
// Hilfen

/** Entfernt HTML-Kommentare, damit auskommentierte Tags nicht zählen. */
function stripComments(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, '');
}

/** Sichtbarer Text einer Seite, grob: ohne Skripte, Styles und Tags, Leerraum zusammengefasst. */
export function visibleText(html: string): string {
  return stripComments(html)
    .replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pageTitle(html: string): string {
  const match = stripComments(html).match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i);
  return match ? match[1].replace(/\s+/g, ' ').trim() : '';
}

/** Attribute eines Tags, Namen in Kleinbuchstaben. */
function tagAttributes(tag: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  for (const match of tag.matchAll(pattern)) {
    attributes[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return attributes;
}

function header(headers: Record<string, string>, name: string): string {
  return headers[name] ?? '';
}

// ---------------------------------------------------------------------------
// Sperrseiten von Firewalls und Bot-Schutz

const BLOCK_MARKERS = [
  /cf-chl/i,
  /challenge-platform/i,
  /<title>\s*just a moment/i,
  /attention required!\s*\|\s*cloudflare/i,
  /wordfence/i,
  /your access to this site has been limited/i,
  /sucuri website firewall/i,
  /access denied\s*-\s*sucuri/i,
];

/**
 * Sperrt die Website unseren Abruf (Cloudflare, Wordfence, Sucuri, Hoster)? Dann ist das kein Ausfall.
 * 403 und 429 gelten immer als Sperre, 503 nur mit eindeutigem Merkmal: ohne Merkmal ist 503 meist
 * Wartung oder Überlastung und damit ein echtes Problem.
 */
export function isBotBlock(probe: HttpProbe): boolean {
  if (probe.kind !== 'response') return false;
  if (probe.status === 403 || probe.status === 429) return true;
  if (probe.status !== 503) return false;
  if (header(probe.headers, 'cf-mitigated')) return true;
  return BLOCK_MARKERS.some((marker) => marker.test(probe.body));
}

// ---------------------------------------------------------------------------
// Erreichbarkeit der Startseite

/** Texte, mit denen WordPress und Co. einen Fehler melden, manchmal mit Status 200. */
const ERROR_PAGE_MARKERS = [
  /error establishing a database connection/i,
  /fehler beim aufbau einer datenbankverbindung/i,
  /there has been a critical error on (this|your) website/i,
  /es gab einen kritischen fehler auf (dieser|deiner|ihrer) website/i,
  /briefly unavailable for scheduled maintenance/i,
  /wegen planmäßiger wartungsarbeiten kurzzeitig nicht verfügbar/i,
];

export const MIN_VISIBLE_TEXT = 50;

export type ReachableReason =
  | 'ok' | 'blocked' | 'dns' | 'timeout' | 'connection' | 'tls' | 'redirect_loop'
  | 'http_error' | 'error_page' | 'empty_page' | 'other';

/**
 * Leere oder kaputte Seite trotz Status 2xx: bekannter Fehlertext, gar kein Inhalt, oder weder Titel
 * noch nennenswerter Text. Seiten mit Titel und wenig Text (z. B. per JavaScript aufgebaut) gelten
 * bewusst als in Ordnung, sonst gäbe es Fehlalarme.
 */
export function inspectPageContent(html: string): 'ok' | 'error_page' | 'empty_page' {
  if (ERROR_PAGE_MARKERS.some((marker) => marker.test(html))) return 'error_page';
  if (!html.trim()) return 'empty_page';
  if (!pageTitle(html) && visibleText(html).length < MIN_VISIBLE_TEXT) return 'empty_page';
  return 'ok';
}

/**
 * Bewertet den Abruf der Startseite. confirmed = false beim ersten Versuch des Tages: Dann wird aus
 * einem Problem nur ein Verdacht, und der nächste Lauf prüft erneut.
 * Ein Zertifikatsfehler ist hier nicht prüfbar; den meldet die Prüfung 'ssl'.
 */
export function classifyReachable(probe: HttpProbe, confirmed: boolean): TechCheckResult<ReachableReason> {
  const problem = (reason: ReachableReason, details?: Record<string, unknown>): TechCheckResult<ReachableReason> =>
    ({ status: confirmed ? 'problem' : 'verdacht', reason, details });

  if (probe.kind === 'error') {
    switch (probe.error) {
      case 'tls': return { status: 'nicht_pruefbar', reason: 'tls' };
      case 'dns': return problem('dns');
      case 'timeout': return problem('timeout');
      case 'connection': return problem('connection');
      case 'too_many_redirects': return problem('redirect_loop');
      default: return problem('other', probe.message ? { message: probe.message } : undefined);
    }
  }
  if (isBotBlock(probe)) return { status: 'blockiert', reason: 'blocked', details: { httpStatus: probe.status } };
  if (probe.status < 200 || probe.status >= 300) return problem('http_error', { httpStatus: probe.status });
  const content = inspectPageContent(probe.body);
  if (content !== 'ok') return problem(content, { httpStatus: probe.status });
  return { status: 'ok', reason: 'ok', details: { httpStatus: probe.status } };
}

// ---------------------------------------------------------------------------
// Sicherheitszertifikat

export const SSL_PROBLEM_DAYS = 14;
export const SSL_HINT_DAYS = 21;
const DAY_MS = 86_400_000;

export type SslProbe =
  | { kind: 'cert'; validTo: Date; authorized: boolean; authorizationError?: string }
  | { kind: 'error'; code: string };

export type SslReason = 'ok' | 'expiring' | 'expired' | 'invalid' | 'hostname' | 'no_https' | 'unreachable';

/** Ablaufdatum und Gültigkeit des Zertifikats. Abläufe unter 14 Tagen sind ein Problem, unter 21 ein Hinweis. */
export function classifySsl(probe: SslProbe, now = new Date()): TechCheckResult<SslReason> {
  if (probe.kind === 'error') {
    // Port 443 lehnt ab: Die Website hat kein HTTPS, Browser zeigen „Nicht sicher“.
    if (probe.code === 'ECONNREFUSED') return { status: 'problem', reason: 'no_https' };
    return { status: 'nicht_pruefbar', reason: 'unreachable', details: { code: probe.code } };
  }
  const daysLeft = Math.floor((probe.validTo.getTime() - now.getTime()) / DAY_MS);
  const details = { validTo: probe.validTo.toISOString().slice(0, 10), daysLeft };
  if (daysLeft < 0 || probe.authorizationError === 'CERT_HAS_EXPIRED') return { status: 'problem', reason: 'expired', details };
  if (!probe.authorized) {
    const hostname = probe.authorizationError === 'ERR_TLS_CERT_ALTNAME_INVALID';
    return { status: 'problem', reason: hostname ? 'hostname' : 'invalid', details: { ...details, error: probe.authorizationError ?? null } };
  }
  if (daysLeft < SSL_PROBLEM_DAYS) return { status: 'problem', reason: 'expiring', details };
  if (daysLeft < SSL_HINT_DAYS) return { status: 'hinweis', reason: 'expiring', details };
  return { status: 'ok', reason: 'ok', details };
}

// ---------------------------------------------------------------------------
// robots.txt

interface RobotsRule { allow: boolean; pattern: string }
interface RobotsGroup { agents: string[]; rules: RobotsRule[] }

/** Zerlegt eine robots.txt in Gruppen (aufeinanderfolgende User-agent-Zeilen und ihre Regeln). */
export function parseRobotsTxt(text: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | null = null;
  let lastWasAgent = false;
  for (const rawLine of text.replace(/^﻿/, '').split(/\r?\n|\r/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    const match = line.match(/^([a-zA-Z-]+)\s*:\s*(.*)$/);
    if (!match) continue;
    const field = match[1].toLowerCase();
    const value = match[2].trim();
    if (field === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    // Ein leeres Disallow erlaubt alles und ist deshalb keine Regel.
    if ((field === 'allow' || field === 'disallow') && value) {
      current.rules.push({ allow: field === 'allow', pattern: value });
    }
  }
  return groups;
}

/** Regeln, die für den Googlebot gelten: Gruppen mit „googlebot“, sonst die Gruppen mit „*“. */
function googlebotRules(groups: RobotsGroup[]): { rules: RobotsRule[]; agent: 'googlebot' | '*' | null } {
  const google = groups.filter((group) => group.agents.includes('googlebot'));
  if (google.length) return { rules: google.flatMap((group) => group.rules), agent: 'googlebot' };
  const all = groups.filter((group) => group.agents.includes('*'));
  if (all.length) return { rules: all.flatMap((group) => group.rules), agent: '*' };
  return { rules: [], agent: null };
}

function patternMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const regex = body.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp(`^${regex}${anchored ? '$' : ''}`).test(path);
}

/** Wie Google: Die längste passende Regel gewinnt, bei Gleichstand Allow. */
export function isPathAllowed(rules: RobotsRule[], path: string): boolean {
  let best: RobotsRule | null = null;
  for (const rule of rules) {
    if (!patternMatches(rule.pattern, path)) continue;
    if (!best || rule.pattern.length > best.pattern.length || (rule.pattern.length === best.pattern.length && rule.allow)) {
      best = rule;
    }
  }
  return best ? best.allow : true;
}

/** Ein beliebiger Pfad, den keine Website absichtlich sperrt; steht für „alle übrigen Seiten“. */
const SAMPLE_PATH = '/datapeak-pruefseite/';

export type RobotsReason = 'ok' | 'missing' | 'blocks_site' | 'blocks_homepage' | 'server_error' | 'blocked' | 'unreachable';

/**
 * Sperrt die robots.txt Google aus? Geprüft werden die Startseite und ein beliebiger Unterpfad, also
 * „Disallow: /“ und Varianten. Einzelne gesperrte Ordner (z. B. /wp-admin/) sind in Ordnung.
 * Fehlt die Datei (4xx), darf Google alles. Liefert sie einen Serverfehler (5xx), liest Google die
 * Website vorerst gar nicht.
 */
export function classifyRobots(probe: HttpProbe): TechCheckResult<RobotsReason> {
  if (probe.kind === 'error') return { status: 'nicht_pruefbar', reason: 'unreachable' };
  if (isBotBlock(probe)) return { status: 'blockiert', reason: 'blocked', details: { httpStatus: probe.status } };
  if (probe.status >= 500) return { status: 'problem', reason: 'server_error', details: { httpStatus: probe.status } };
  if (probe.status >= 400) return { status: 'ok', reason: 'missing', details: { httpStatus: probe.status } };
  const { rules, agent } = googlebotRules(parseRobotsTxt(probe.body));
  if (!isPathAllowed(rules, SAMPLE_PATH)) return { status: 'problem', reason: 'blocks_site', details: { agent } };
  if (!isPathAllowed(rules, '/')) return { status: 'problem', reason: 'blocks_homepage', details: { agent } };
  return { status: 'ok', reason: 'ok' };
}

// ---------------------------------------------------------------------------
// noindex auf der Startseite

/** Anweisungen im X-Robots-Tag, die selbst einen Wert mit Doppelpunkt haben (und kein Bot-Name sind). */
const DIRECTIVES_WITH_VALUE = new Set(['unavailable_after', 'max-snippet', 'max-image-preview', 'max-video-preview']);

function hasNoindex(directives: string): boolean {
  return directives.split(',').map((item) => item.trim().toLowerCase()).some((item) => item === 'noindex' || item === 'none');
}

/** noindex im X-Robots-Tag, für alle Bots oder für den Googlebot. „otherbot: noindex“ zählt nicht. */
export function headerHasNoindex(value: string): boolean {
  let agent: string | null = null;
  for (const part of value.split(',')) {
    let directive = part.trim().toLowerCase();
    const match = directive.match(/^([a-z0-9_-]+)\s*:\s*(.*)$/);
    if (match && !DIRECTIVES_WITH_VALUE.has(match[1])) {
      agent = match[1];
      directive = match[2].trim();
    }
    if ((agent === null || agent === 'googlebot') && hasNoindex(directive)) return true;
  }
  return false;
}

/** noindex in einem Meta-Tag „robots“ oder „googlebot“. Auskommentierte Tags zählen nicht. */
export function metaHasNoindex(html: string): boolean {
  for (const tag of stripComments(html).match(/<meta\b[^>]*>/gi) ?? []) {
    const attributes = tagAttributes(tag);
    const name = (attributes.name ?? '').trim().toLowerCase();
    if ((name === 'robots' || name === 'googlebot') && hasNoindex(attributes.content ?? '')) return true;
  }
  return false;
}

export type NoindexReason = 'ok' | 'meta' | 'header' | 'not_checked';

/** Ist die Startseite für Google gesperrt? Nur sinnvoll, wenn die Startseite mit 2xx geladen wurde. */
export function classifyNoindex(probe: HttpProbe): TechCheckResult<NoindexReason> {
  if (probe.kind !== 'response' || probe.status < 200 || probe.status >= 300) {
    return { status: 'nicht_pruefbar', reason: 'not_checked' };
  }
  if (headerHasNoindex(header(probe.headers, 'x-robots-tag'))) return { status: 'problem', reason: 'header' };
  if (metaHasNoindex(probe.body)) return { status: 'problem', reason: 'meta' };
  return { status: 'ok', reason: 'ok' };
}

// ---------------------------------------------------------------------------
// Wichtigste Seiten

export const TOP_PAGES_LIMIT = 10;

function hostKey(value: string): string | null {
  try {
    return new URL(value.includes('://') ? value : `https://${value}`).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

/**
 * Die Seiten mit den meisten Klicks auf der Domain des Projekts (mit oder ohne www), ohne Doppelte
 * und ohne Sprungmarken. Seiten ohne Klicks fallen weg.
 */
export function pickTopPages(rows: Array<{ url: string; clicks: number }>, domain: string, limit = TOP_PAGES_LIMIT): string[] {
  const projectHost = hostKey(domain);
  if (!projectHost) return [];
  const seen = new Set<string>();
  const picked: string[] = [];
  for (const row of [...rows].filter((item) => item.clicks > 0).sort((a, b) => b.clicks - a.clicks)) {
    let url: URL;
    try {
      url = new URL(row.url);
    } catch {
      continue;
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') continue;
    if (hostKey(url.hostname) !== projectHost) continue;
    url.hash = '';
    const key = url.href;
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(key);
    if (picked.length >= limit) break;
  }
  return picked;
}

export type TopPagesReason = 'ok' | 'broken' | 'blocked' | 'no_pages' | 'no_gsc' | 'gsc_error' | 'site_down';

/**
 * Kaputt sind Seiten mit 404, 410 oder 5xx. Zeitüberschreitungen einzelner Seiten zählen nicht, sie
 * sind meist vorübergehend. Sperrt die Website alle Abrufe, ist das kein Problem der Seiten.
 */
export function classifyTopPages(results: Array<{ url: string; probe: HttpProbe }>, confirmed: boolean): TechCheckResult<TopPagesReason> {
  if (results.length === 0) return { status: 'nicht_pruefbar', reason: 'no_pages' };
  const blocked = results.filter((item) => isBotBlock(item.probe));
  if (blocked.length === results.length) return { status: 'blockiert', reason: 'blocked' };
  const broken = results
    .filter((item) => item.probe.kind === 'response' && !isBotBlock(item.probe)
      && (item.probe.status === 404 || item.probe.status === 410 || item.probe.status >= 500))
    .map((item) => ({ url: item.url, httpStatus: item.probe.kind === 'response' ? item.probe.status : null }));
  const details = { checked: results.length, broken };
  if (broken.length > 0) return { status: confirmed ? 'problem' : 'verdacht', reason: 'broken', details };
  return { status: 'ok', reason: 'ok', details };
}

// ---------------------------------------------------------------------------
// Besucherzählung (GA4)

export interface SeriesPoint { date: number; value: number }

/** Tage, die wegen Nachträgen bei Google noch nicht verlässlich sind (gestern und vorgestern). */
export const TRACKING_LAG_DAYS = 2;
export const TRACKING_WINDOW_DAYS = 3;
export const TRACKING_BASELINE_DAYS = 14;
export const TRACKING_MIN_ZERO_DAYS = 2;
export const TRACKING_MIN_CLICKS = 5;
export const TRACKING_MIN_BASELINE_USERS = 5;

/**
 * Tag als YYYY-MM-DD. GA4-Tage stehen als lokale Mitternacht des schreibenden Servers in den Reihen
 * (src/lib/google/dates.ts), Search-Console-Tage als UTC-Mitternacht. Mit 12 Stunden Versatz landen
 * beide auf demselben Tag, solange der Server zwischen UTC−12 und UTC+12 liegt (Vercel: UTC, lokal: Wien).
 */
export function dayKey(timestamp: number): string {
  return new Date(timestamp + 12 * 3_600_000).toISOString().slice(0, 10);
}

export interface TrackingGap {
  since: string;          // erster Tag ohne gezählte Besucher im Prüfzeitraum, YYYY-MM-DD
  zeroDays: number;
  clicksOnZeroDays: number;
  baselineUsersPerDay: number;
}

/**
 * GA4 zählt keine Besucher mehr, obwohl Besucher über Google kommen. Die Tage der Search Console sind
 * der Kalender: GA4 lässt Tage ohne Besucher ganz weg, statt sie mit 0 zu liefern. Fällt die Zählung
 * aus, fehlen also genau die gesuchten Tage; ein fehlender GA4-Tag zählt deshalb als 0 Besucher.
 * Ausgewertet wird ohne die jüngsten TRACKING_LAG_DAYS. Davon die letzten 3 Tage:
 * - an mindestens 2 Tagen 0 Besucher, darunter der jüngste Tag (die Zählung fehlt noch immer),
 * - an diesen Tagen zusammen mindestens 5 Klicks aus der Google-Suche,
 * - in den 14 Tagen davor im Schnitt mindestens 5 Besucher pro Tag.
 * Trägt die Search Console die jüngsten Tage noch mit 0 Klicks, schlägt die Regel nicht an.
 */
export function detectTrackingGap(users: SeriesPoint[] | undefined, clicks: SeriesPoint[] | undefined): TrackingGap | null {
  if (!users?.length || !clicks?.length) return null;
  const usersByDay = new Map(users.filter((point) => Number.isFinite(point.value)).map((point) => [dayKey(point.date), point.value]));
  const joint = clicks
    .filter((point) => Number.isFinite(point.value))
    .map((point) => ({ day: dayKey(point.date), users: usersByDay.get(dayKey(point.date)) ?? 0, clicks: point.value }))
    .sort((a, b) => a.day.localeCompare(b.day));
  const usable = joint.slice(0, Math.max(0, joint.length - TRACKING_LAG_DAYS));
  if (usable.length < TRACKING_WINDOW_DAYS + TRACKING_BASELINE_DAYS) return null;

  const window = usable.slice(-TRACKING_WINDOW_DAYS);
  const baseline = usable.slice(-(TRACKING_WINDOW_DAYS + TRACKING_BASELINE_DAYS), -TRACKING_WINDOW_DAYS);
  const zero = window.filter((point) => point.users === 0);
  if (zero.length < TRACKING_MIN_ZERO_DAYS || window[window.length - 1].users !== 0) return null;
  const clicksOnZeroDays = zero.reduce((total, point) => total + point.clicks, 0);
  if (clicksOnZeroDays < TRACKING_MIN_CLICKS) return null;
  const baselineUsersPerDay = baseline.reduce((total, point) => total + point.users, 0) / baseline.length;
  if (baselineUsersPerDay < TRACKING_MIN_BASELINE_USERS) return null;
  return {
    since: zero[0].day,
    zeroDays: zero.length,
    clicksOnZeroDays,
    baselineUsersPerDay: Math.round(baselineUsersPerDay * 10) / 10,
  };
}

/** Steht ein Google-Tag (GA4 oder Tag Manager) im HTML? Nur ein Zusatzhinweis, kein eigener Alarm. */
export function findGoogleTag(html: string): boolean {
  return /\bG-[A-Z0-9]{6,}\b/.test(html) || /\bGTM-[A-Z0-9]{4,}\b/.test(html) || /googletagmanager\.com/i.test(html);
}

export type TrackingReason = 'ok' | 'gap' | 'no_ga4' | 'no_data';

export function classifyTracking(input: {
  hasGa4: boolean;
  users?: SeriesPoint[];
  clicks?: SeriesPoint[];
  homepageHtml?: string;
}): TechCheckResult<TrackingReason> {
  if (!input.hasGa4) return { status: 'nicht_pruefbar', reason: 'no_ga4' };
  if (!input.users?.length || !input.clicks?.length) return { status: 'nicht_pruefbar', reason: 'no_data' };
  const gap = detectTrackingGap(input.users, input.clicks);
  if (!gap) return { status: 'ok', reason: 'ok' };
  const details: Record<string, unknown> = { ...gap };
  if (typeof input.homepageHtml === 'string') details.googleTagFound = findGoogleTag(input.homepageHtml);
  return { status: 'problem', reason: 'gap', details };
}

// ---------------------------------------------------------------------------
// Gesamtbild

export const STATUS_RANK: Record<TechCheckStatus, number> = {
  problem: 5, verdacht: 4, hinweis: 3, blockiert: 2, ok: 1, nicht_pruefbar: 0,
};

/** Schlimmster Status, für die Ampel im Widget. Ohne Ergebnisse: nicht_pruefbar. */
export function worstStatus(statuses: TechCheckStatus[]): TechCheckStatus {
  return statuses.reduce<TechCheckStatus>((worst, status) => (STATUS_RANK[status] > STATUS_RANK[worst] ? status : worst), 'nicht_pruefbar');
}

// ---------------------------------------------------------------------------
// Zertifikate mit und ohne www

/**
 * Eine Website kann mit und ohne www verschiedene Zertifikate haben (z. B. datapeak.at). Geprüft
 * werden die Adresse nach der Weiterleitung (primary) und die eingetippte Domain; das schlechtere
 * Ergebnis zählt. Für die eingetippte Domain zählen nur echte Zertifikatsbefunde: Ist dort Port 443
 * zu, weichen Browser auf http aus und landen über die Weiterleitung trotzdem richtig.
 */
export function classifySiteSsl(results: Array<{ host: string; primary: boolean; probe: SslProbe }>, now = new Date()): TechCheckResult<SslReason> {
  let best: { result: TechCheckResult<SslReason>; host: string; primary: boolean } | null = null;
  for (const item of results) {
    if (!item.primary && item.probe.kind === 'error') continue;
    const result = classifySsl(item.probe, now);
    const worse = !best
      || STATUS_RANK[result.status] > STATUS_RANK[best.result.status]
      || (STATUS_RANK[result.status] === STATUS_RANK[best.result.status] && item.primary && !best.primary);
    if (worse) best = { result, host: item.host, primary: item.primary };
  }
  if (!best) return { status: 'nicht_pruefbar', reason: 'unreachable' };
  return { ...best.result, details: { ...best.result.details, host: best.host } };
}
