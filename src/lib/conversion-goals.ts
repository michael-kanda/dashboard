// src/lib/conversion-goals.ts
// „Abschlüsse & Anfragen“: Welche GA4-Ereignisse eines Projekts als echter Abschluss zählen
// (Kauf, Formular-Anfrage, Terminbuchung) und welche nur ein Kontakt-Signal sind (Klick auf
// Telefon oder E-Mail). Die Zuordnung legt die Agentur pro Projekt im Admin-Bereich fest
// (Spalte users.conversion_setup, Migration 026). Reine Funktionen ohne Datenbank und ohne
// @/-Importe, damit Tests, Admin-Formular und Datenabgleich sie gemeinsam nutzen.
import { channelLabel, isPaidChannel } from './channel-labels.ts';
import { wholeDailyCounts } from './whole-daily-counts.ts';

export type ConversionProjectType = 'shop' | 'service' | 'both';

/** Kanal der Conversions aus Google Ads in der Herkunft */
export const GOOGLE_ADS_CHANNEL = 'Google Ads';
export type ConversionEventGroup = 'goal' | 'contact' | 'ignore';

export interface ConversionEventMapping {
  /** Ereignisname in GA4, z. B. generate_lead */
  name: string;
  group: ConversionEventGroup;
  /** Name im Dashboard; Ereignisse mit gleichem Namen werden zusammengezählt */
  label: string;
}

export interface ConversionSetup {
  projectType: ConversionProjectType;
  events: ConversionEventMapping[];
}

export interface ConversionPeriodCounts {
  current: number;
  previous: number;
  /** Gleicher Zeitraum ein Jahr davor; fehlt, wenn nicht abgefragt */
  previousYear?: number;
}

export interface ConversionEntryPage {
  /** Pfad ohne Domain, Parameter und Schrägstrich am Ende, wie in der Search Console */
  path: string;
  count: number;
}

export interface ConversionPurchasedItem {
  /** Artikelname, wie ihn der Shop an GA4 meldet */
  name: string;
  /** Gekaufte Stück, nicht Bestellungen */
  count: number;
  revenue: number;
}

export interface ConversionGoalItem extends ConversionPeriodCounts {
  label: string;
  /** Häufigste Einstiegsseiten der Besuche mit diesem Abschluss im Zeitraum, größte zuerst */
  pages?: ConversionEntryPage[];
  /** Nur bei Online-Käufen: meistgekaufte Artikel im Zeitraum, größte zuerst */
  items?: ConversionPurchasedItem[];
}

export interface ConversionGoalsData {
  /** Summe aller Abschlüsse */
  total: ConversionPeriodCounts;
  /** Je Name im Dashboard, größte zuerst */
  goals: ConversionGoalItem[];
  /** Klicks auf Telefon oder E-Mail; fehlt, wenn keine Kontakt-Signale zugeordnet sind */
  contacts?: ConversionPeriodCounts & { items: ConversionGoalItem[] };
  /** Abschlüsse pro Tag (Zeitstempel in ms) im Zeitraum und im Zeitraum davor */
  daily: { date: number; value: number }[];
  previousDaily: { date: number; value: number }[];
  /** Herkunft der Abschlüsse nach Channel, größte zuerst */
  channels: { name: string; value: number }[];
  /** Nur bei Online-Käufen (Ereignis purchase) */
  revenue?: ConversionPeriodCounts & { currency: string; purchases: number };
  /**
   * Abschlüsse über Google-Anzeigen sind herausgerechnet (Projekt mit Bereich Google Ads). Das Dashboard
   * rechnet dann die Conversions über Anzeigen dazu, siehe resolveGoogleAdsConversions.
   */
  excludesGoogleAds?: boolean;
  /**
   * Die herausgerechneten Abschlüsse über Google-Anzeigen laut GA4, im Zeitraum. Quelle 2, wenn kein
   * Google-Ads-Sheet Zahlen liefert. Gezählt mit demselben Filter, mit dem sie oben fehlen: Website und
   * Anzeigen ergeben zusammen genau alle Abschlüsse.
   */
  googleAdsGa4?: GoogleAdsGa4Conversions;
}

/** Conversions über Google-Anzeigen pro Tag (YYYY-MM-DD), nur Tage mit Conversions */
export interface GoogleAdsDailyCounts {
  byDate: Record<string, number>;
  /** Frühester Tag mit Daten der Quelle; davor zählt nur die Website */
  firstDataDate?: string;
}

export interface GoogleAdsGa4Conversions {
  conversions: number;
  /** Umsatz der Käufe über Anzeigen laut GA4, nur bei Online-Käufen */
  value?: number;
  daily: GoogleAdsDailyCounts;
}

/** Woher die Conversions über Google-Anzeigen kommen: 1. Google-Ads-Sheet, 2. GA4 */
export type GoogleAdsConversionSourceName = 'sheet' | 'ga4';

export interface GoogleAdsConversionSource {
  source: GoogleAdsConversionSourceName;
  conversions: number;
  /** Umsatz über Anzeigen; beim Sheet nur, wenn es die Spalte hat */
  value?: number;
  /** Tageswerte im Zeitraum, für den Verlauf; fehlen bei älteren Daten */
  daily?: GoogleAdsDailyCounts;
}

/** „Google Ads“ oder „Google Analytics“, für „laut …“ */
export function googleAdsSourceLabel(source: GoogleAdsConversionSourceName | undefined): string {
  return source === 'ga4' ? 'Google Analytics' : 'Google Ads';
}

/** Hinweis zur Zahl über Google-Anzeigen, je nach Quelle */
export function googleAdsConversionsHint(source: GoogleAdsConversionSourceName | undefined): string {
  return source === 'ga4'
    ? 'Abschlüsse über Google-Anzeigen laut Google Analytics, weil für dieses Projekt kein Google-Ads-Sheet hinterlegt ist. Google Analytics zählt nur Besucher mit Zustimmung im Cookie-Banner. Website und Anzeigen sind getrennt gezählt, nichts zählt doppelt. Der Vergleich mit dem Zeitraum davor gilt nur für die Website.'
    : 'Conversions laut Google Ads, wie in Google Ads Performance: Google Ads zählt auch Besucher ohne Zustimmung im Cookie-Banner. Die Website-Zahlen sind ohne Besuche über Google-Anzeigen, damit nichts doppelt zählt. Google Ads liefert keinen Vergleichszeitraum, der Vergleich gilt deshalb nur für die Website.';
}

/**
 * Welche Zahl über Google-Anzeigen gilt: das Sheet, wenn es Conversions liefert, sonst GA4. Nur, wenn die
 * Abschlüsse ohne Anzeigen gezählt sind, sonst stecken die Anzeigen schon drin.
 */
export function resolveGoogleAdsConversions(
  data: Pick<ConversionGoalsData, 'excludesGoogleAds' | 'googleAdsGa4'>,
  sheet?: { conversions?: number; value?: number; daily?: GoogleAdsDailyCounts },
): GoogleAdsConversionSource | undefined {
  if (!data.excludesGoogleAds) return undefined;
  const valid = (value: number | undefined): value is number => value !== undefined && Number.isFinite(value) && value >= 0;
  if (sheet && valid(sheet.conversions)) {
    return {
      source: 'sheet',
      conversions: sheet.conversions,
      ...(valid(sheet.value) ? { value: sheet.value } : {}),
      ...(sheet.daily ? { daily: sheet.daily } : {}),
    };
  }
  const ga4 = data.googleAdsGa4;
  if (ga4 && valid(ga4.conversions)) {
    return { source: 'ga4', conversions: ga4.conversions, ...(valid(ga4.value) ? { value: ga4.value } : {}), daily: ga4.daily };
  }
  return undefined;
}

const DAY_MS = 86_400_000;
/** YYYY-MM-DD eines Tages-Zeitstempels, egal in welcher Zeitzone er als Mitternacht entstand */
const dayKey = (ms: number) => new Date(ms + DAY_MS / 2).toISOString().slice(0, 10);

/** Erster und letzter Tag (YYYY-MM-DD) einer Tagesreihe; Ersatz, wenn der Zeitraum fehlt (Demo, alte Daten) */
export function seriesPeriod(points: { date: number }[] | undefined): { from: string; to: string } | undefined {
  if (!points?.length) return undefined;
  const dates = points.map((point) => point.date);
  return { from: dayKey(Math.min(...dates)), to: dayKey(Math.max(...dates)) };
}

/**
 * Website-Abschlüsse pro Tag plus Conversions über Anzeigen pro Tag, für den Verlauf. Nur Tage von from
 * bis to (YYYY-MM-DD) und ab dem ersten Tag der Quelle. Neue Tage bekommen denselben Zeitversatz wie die
 * Website-Werte.
 */
export function addGoogleAdsDaily(
  daily: { date: number; value: number }[],
  ads: GoogleAdsDailyCounts | undefined,
  from: string,
  to: string,
): { date: number; value: number }[] {
  if (!ads) return daily;
  const start = ads.firstDataDate && ads.firstDataDate > from ? ads.firstDataDate : from;
  const offset = daily.length ? daily[0].date - Date.parse(`${dayKey(daily[0].date)}T00:00:00Z`) : 0;
  const byKey = new Map(daily.map((point) => [dayKey(point.date), { ...point }]));
  // Ganze Abschlüsse pro Tag, Summe im Zeitraum unverändert
  const inPeriod = Object.fromEntries(Object.entries(ads.byDate).filter(([date]) => date >= start && date <= to));
  for (const [date, value] of Object.entries(wholeDailyCounts(inPeriod))) {
    const point = byKey.get(date);
    if (point) point.value += value;
    else byKey.set(date, { date: Date.parse(`${date}T00:00:00Z`) + offset, value });
  }
  return Array.from(byKey.values()).sort((a, b) => a.date - b.date);
}

export const CONVERSION_GROUP_LABELS: Record<ConversionEventGroup, string> = {
  goal: 'Abschluss',
  contact: 'Kontakt-Signal',
  ignore: 'Ignorieren',
};

export const CONVERSION_PROJECT_TYPE_LABELS: Record<ConversionProjectType, string> = {
  shop: 'Onlineshop',
  service: 'Dienstleister',
  both: 'Beides',
};

const MAX_EVENTS = 40;
const EVENT_NAME_PATTERN = /^[A-Za-z0-9_]{1,40}$/;
const LABEL_MAX_LENGTH = 40;

/** Ereignisse, die GA4 selbst sendet: im Admin ausgeblendet, zählen nie. */
export const GA4_AUTOMATIC_EVENTS = new Set([
  'page_view', 'session_start', 'first_visit', 'user_engagement', 'scroll', 'click',
  'view_search_results', 'video_start', 'video_progress', 'video_complete', 'file_download',
  'form_start', 'first_open', 'app_remove', 'screen_view', 'notification_receive',
]);

interface Suggestion {
  group: ConversionEventGroup;
  label: string;
  note?: string;
}

/** Vorschläge für übliche Ereignisnamen. Alles andere bleibt offen, bis jemand es zuordnet. */
const KNOWN_EVENTS: Record<string, Suggestion> = {
  purchase: { group: 'goal', label: 'Online-Kauf' },
  generate_lead: { group: 'goal', label: 'Anfrage' },
  submit_lead_form: { group: 'goal', label: 'Anfrage' },
  contact_form: { group: 'goal', label: 'Anfrage' },
  contact_form_submit: { group: 'goal', label: 'Anfrage' },
  kontaktformular: { group: 'goal', label: 'Anfrage' },
  kontaktformular_gesendet: { group: 'goal', label: 'Anfrage' },
  anfrage: { group: 'goal', label: 'Anfrage' },
  book_appointment: { group: 'goal', label: 'Terminbuchung' },
  appointment_booked: { group: 'goal', label: 'Terminbuchung' },
  termin_gebucht: { group: 'goal', label: 'Terminbuchung' },
  sign_up: { group: 'goal', label: 'Registrierung' },
  click_to_call: { group: 'contact', label: 'Klick auf Telefon' },
  phone_click: { group: 'contact', label: 'Klick auf Telefon' },
  click_tel: { group: 'contact', label: 'Klick auf Telefon' },
  tel_click: { group: 'contact', label: 'Klick auf Telefon' },
  telefon_klick: { group: 'contact', label: 'Klick auf Telefon' },
  email_click: { group: 'contact', label: 'Klick auf E-Mail' },
  click_email: { group: 'contact', label: 'Klick auf E-Mail' },
  click_mail: { group: 'contact', label: 'Klick auf E-Mail' },
  mailto_click: { group: 'contact', label: 'Klick auf E-Mail' },
  mail_klick: { group: 'contact', label: 'Klick auf E-Mail' },
  whatsapp_click: { group: 'contact', label: 'Klick auf WhatsApp' },
  form_submit: { group: 'ignore', label: 'Formular gesendet', note: 'Zählt auch Suche und Newsletter' },
};

/** Vorschlag für ein Ereignis, das noch nicht zugeordnet ist; null = offen lassen. */
export function suggestEventMapping(name: string, projectType: ConversionProjectType): Suggestion | null {
  const known = KNOWN_EVENTS[name.toLowerCase()];
  if (known) {
    // Beim reinen Dienstleister ist ein purchase meist ein Gutschein: trotzdem Abschluss, aber anders benannt.
    if (name === 'purchase' && projectType === 'service') return { group: 'goal', label: 'Online-Bezahlung' };
    return known;
  }
  const lower = name.toLowerCase();
  if (/(^|_)(tel|phone|telefon|call)(_|$)/.test(lower)) return { group: 'contact', label: 'Klick auf Telefon' };
  if (/(^|_)(mail|email|mailto)(_|$)/.test(lower)) return { group: 'contact', label: 'Klick auf E-Mail' };
  return null;
}

function cleanLabel(value: unknown, fallback: string): string {
  const label = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, LABEL_MAX_LENGTH) : '';
  return label || fallback;
}

/** Liest gespeicherte oder gesendete Zuordnungen; Ungültiges fällt weg. Ohne Ereignisse: null. */
export function normalizeConversionSetup(value: unknown): ConversionSetup | null {
  let raw = value;
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch { return null; }
  }
  if (!raw || typeof raw !== 'object') return null;
  const input = raw as { projectType?: unknown; events?: unknown };
  const projectType: ConversionProjectType = input.projectType === 'shop' || input.projectType === 'both' ? input.projectType : 'service';
  const seen = new Set<string>();
  const events: ConversionEventMapping[] = [];
  for (const item of Array.isArray(input.events) ? input.events : []) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as { name?: unknown; group?: unknown; label?: unknown };
    const name = typeof entry.name === 'string' ? entry.name.trim() : '';
    if (!EVENT_NAME_PATTERN.test(name) || seen.has(name)) continue;
    const group: ConversionEventGroup = entry.group === 'goal' || entry.group === 'contact' ? entry.group : 'ignore';
    seen.add(name);
    events.push({ name, group, label: cleanLabel(entry.label, name) });
    if (events.length >= MAX_EVENTS) break;
  }
  return events.length > 0 ? { projectType, events } : null;
}

/** Ereignisse, die mitzählen (Abschluss oder Kontakt-Signal). */
export function countedEvents(setup: ConversionSetup | null | undefined): ConversionEventMapping[] {
  return setup ? setup.events.filter((event) => event.group !== 'ignore') : [];
}

/** Nur wenn mindestens ein Abschluss zugeordnet ist, gibt es die Sektion. */
export function hasConversionGoals(setup: ConversionSetup | null | undefined): boolean {
  return Boolean(setup?.events.some((event) => event.group === 'goal'));
}

/**
 * Namen der Abschluss-Ereignisse, sortiert und ohne Doppelte. Google Ads ohne Sheet zählt damit
 * dieselben Abschlüsse wie „Abschlüsse & Anfragen“ statt aller Schlüsselereignisse in GA4.
 */
export function conversionGoalEventNames(setup: ConversionSetup | null | undefined): string[] {
  if (!setup) return [];
  return [...new Set(setup.events.filter((event) => event.group === 'goal').map((event) => event.name))].sort();
}

export type ConversionPeriod = 'current' | 'previous' | 'previousYear';

export interface ConversionEventRow {
  eventName: string;
  period: ConversionPeriod;
  count: number;
}

export interface ConversionDailyRow {
  eventName: string;
  period: 'current' | 'previous';
  /** Zeitstempel in ms */
  date: number;
  count: number;
}

export interface ConversionGoalsInput {
  totals: ConversionEventRow[];
  daily: ConversionDailyRow[];
  channels: { name: string; value: number }[];
  /** true, wenn der Vorjahreszeitraum abgefragt wurde */
  withPreviousYear: boolean;
  revenue?: ConversionPeriodCounts & { currency: string };
  /** Einstiegsseite × Ereignis im aktuellen Zeitraum */
  pages?: ConversionPageRow[];
  /** Danke-Seiten (siehe confirmationPaths); zählen nicht als Einstiegsseite */
  confirmationPaths?: string[];
  /** Gekaufte Artikel im aktuellen Zeitraum (GA4 itemName × itemsPurchased) */
  items?: ConversionPurchasedItem[];
  /** Alle Abfragen ohne Besuche über Google-Anzeigen */
  excludesGoogleAds?: boolean;
  /** Die herausgerechneten Abschlüsse über Google-Anzeigen laut GA4 */
  googleAdsGa4?: GoogleAdsGa4Conversions;
}

/** Artikelname, den GA4 ohne Angabe des Shops einsetzt */
const ITEM_NOT_SET = /^\(not set\)$|^\(not provided\)$/i;

/**
 * Meistgekaufte Artikel: gleiche Namen zusammengefasst (GA4 liefert je Herkunft eine Zeile), nach
 * Stück, bei Gleichstand nach Umsatz. Ohne Namen „(not set)“ und ohne Artikel ohne Kauf.
 */
export function topPurchasedItems(rows: ConversionPurchasedItem[], limit = 3): ConversionPurchasedItem[] {
  const byName = new Map<string, ConversionPurchasedItem>();
  for (const row of rows) {
    const name = row.name.replace(/\s+/g, ' ').trim();
    if (!name || ITEM_NOT_SET.test(name) || !(row.count > 0)) continue;
    const item = byName.get(name) ?? { name, count: 0, revenue: 0 };
    item.count += row.count;
    item.revenue += Number.isFinite(row.revenue) ? row.revenue : 0;
    byName.set(name, item);
  }
  return Array.from(byName.values())
    .sort((a, b) => b.count - a.count || b.revenue - a.revenue || a.name.localeCompare(b.name, 'de'))
    .slice(0, limit)
    .map((item) => ({ ...item, revenue: Math.round(item.revenue * 100) / 100 }));
}

export interface ConversionPageRow {
  eventName: string;
  path: string;
  count: number;
}

/** Einstiegsseiten je Abschluss, die im Dashboard genannt werden */
export const ENTRY_PAGES_PER_GOAL = 3;

/** Pfad wie in der Search Console: ohne Parameter, ohne Schrägstrich am Ende. */
export function normalizeEntryPath(value: string): string {
  let path = value.trim();
  try {
    if (/^https?:\/\//i.test(path)) path = new URL(path).pathname;
  } catch { /* Pfad bleibt wie geliefert */ }
  path = path.split(/[?#]/)[0] || '/';
  if (!path.startsWith('/')) path = `/${path}`;
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

// Typische Namen von Seiten, die nach dem Absenden erscheinen.
// Shops: WooCommerce „/kasse/order-received/19489“ (deutsch „bestellung-erhalten“), Shopify „…/thank_you“.
// Jede Bestellnummer ist eine eigene Seite mit einem Aufruf; erkennbar ist sie daher nur am Namen.
const CONFIRMATION_NAME = /(^|\/)(danke|dankeschoen|dankeschön|vielen-?dank|thank[-_]?you|thanks|bestaetigung|bestätigung|bestellbestaetigung|bestellbestätigung|order-received|bestellung-erhalten|order[-_]?confirmation)([/._-]|$)/i;
/** Ab so vielen Aufrufen gilt eine Seite mit Abschluss bei jedem zweiten Aufruf als Danke-Seite. */
const CONFIRMATION_MIN_VIEWS = 5;

/**
 * Danke-Seiten: Seiten, die nur den Abschluss bestätigen. Erkannt am Namen (z. B. /danke) oder daran,
 * dass mindestens jeder zweite Aufruf einen Abschluss auslöst. Als Einstiegsseite sagen sie nichts:
 * GA4 nennt sie, wenn der Besuch für Analytics erst dort beginnt, meist weil die Zustimmung im
 * Cookie-Banner erst kurz vorher kam. rows: Seite (pagePath) × Ereignis, mit page_view.
 */
export function confirmationPaths(rows: ConversionPageRow[], goalNames: string[]): string[] {
  const goals = new Set(goalNames);
  const byPath = new Map<string, { views: number; goals: number }>();
  for (const row of rows) {
    if (!row.path || row.path.startsWith('(') || row.count <= 0) continue;
    const path = normalizeEntryPath(row.path);
    const entry = byPath.get(path) ?? { views: 0, goals: 0 };
    if (row.eventName === 'page_view') entry.views += row.count;
    else if (goals.has(row.eventName)) entry.goals += row.count;
    byPath.set(path, entry);
  }
  return Array.from(byPath)
    .filter(([path, { views, goals: count }]) => count > 0 && (CONFIRMATION_NAME.test(path) || (views >= CONFIRMATION_MIN_VIEWS && count * 2 >= views)))
    .map(([path]) => path)
    .sort();
}

function pagesByLabel(rows: ConversionPageRow[], events: ConversionEventMapping[], confirmation: string[] = []): Map<string, ConversionEntryPage[]> {
  const skip = new Set(confirmation);
  const labelOf = new Map(events.map((event) => [event.name, event.label]));
  const counts = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const label = labelOf.get(row.eventName);
    // „(not set)“ heißt bei GA4: Einstiegsseite unbekannt.
    if (!label || row.count <= 0 || !row.path || row.path.startsWith('(')) continue;
    const path = normalizeEntryPath(row.path);
    if (skip.has(path) || CONFIRMATION_NAME.test(path)) continue;
    const byPath = counts.get(label) ?? new Map<string, number>();
    byPath.set(path, (byPath.get(path) ?? 0) + row.count);
    counts.set(label, byPath);
  }
  const result = new Map<string, ConversionEntryPage[]>();
  for (const [label, byPath] of counts) {
    result.set(label, Array.from(byPath, ([path, count]) => ({ path, count }))
      .sort((a, b) => b.count - a.count || a.path.localeCompare(b.path))
      .slice(0, ENTRY_PAGES_PER_GOAL));
  }
  return result;
}

function emptyCounts(withPreviousYear: boolean): ConversionPeriodCounts {
  return withPreviousYear ? { current: 0, previous: 0, previousYear: 0 } : { current: 0, previous: 0 };
}

function addCount(target: ConversionPeriodCounts, period: ConversionPeriod, count: number) {
  if (period === 'previousYear') {
    if (target.previousYear !== undefined) target.previousYear += count;
  } else {
    target[period] += count;
  }
}

function sumByLabel(
  rows: ConversionEventRow[],
  events: ConversionEventMapping[],
  withPreviousYear: boolean,
): ConversionGoalItem[] {
  const byLabel = new Map<string, ConversionGoalItem>();
  const labelOf = new Map(events.map((event) => [event.name, event.label]));
  // Reihenfolge der Zuordnung bleibt bei Gleichstand erhalten.
  for (const event of events) {
    if (!byLabel.has(event.label)) byLabel.set(event.label, { label: event.label, ...emptyCounts(withPreviousYear) });
  }
  for (const row of rows) {
    const label = labelOf.get(row.eventName);
    if (!label) continue;
    addCount(byLabel.get(label)!, row.period, Math.max(0, row.count));
  }
  return Array.from(byLabel.values()).sort((a, b) => b.current - a.current);
}

function sumItems(items: ConversionGoalItem[], withPreviousYear: boolean): ConversionPeriodCounts {
  const total = emptyCounts(withPreviousYear);
  for (const item of items) {
    total.current += item.current;
    total.previous += item.previous;
    if (total.previousYear !== undefined) total.previousYear += item.previousYear ?? 0;
  }
  return total;
}

/**
 * Was gezählt wird, in Worten: reine Shops „Käufe“, Shops mit Anfragen „Käufe und Anfragen“,
 * sonst „Anfragen“. Online-Käufe erkennt man am Umsatz, den es nur mit purchase gibt.
 */
export function conversionSubject(data: Pick<ConversionGoalsData, 'revenue' | 'goals'>) {
  if (!data.revenue) return { headline: 'Anfragen und Buchungen über die Website', noun: 'Anfragen' };
  if (data.goals.length <= 1) return { headline: 'Käufe über die Website', noun: 'Käufe' };
  return { headline: 'Käufe und Anfragen über die Website', noun: 'Käufe und Anfragen' };
}

/**
 * Artikelnamen kürzen, wo der Shop selbst trennt („Produkt - Variante - Größe“), sonst am letzten
 * Leerzeichen; nie mitten im Wort.
 */
export function shortenItemName(name: string, max = 40) {
  if (name.length <= max) return name;
  const head = name.slice(0, max);
  const separator = Math.max(head.lastIndexOf(' - '), head.lastIndexOf(' | '));
  if (separator >= 12) return `${head.slice(0, separator).trimEnd()} …`;
  const space = head.lastIndexOf(' ');
  return `${(space >= 12 ? head.slice(0, space) : head.slice(0, max - 1)).trimEnd()}…`;
}

/**
 * Kurze Namen für die Liste. Ergeben zwei Artikel denselben kurzen Namen (Design 01 und Design 02A
 * eines Aufklebers), bekommen beide mehr Platz, notfalls den vollen Namen.
 */
export function purchasedItemLabels(names: string[]): string[] {
  let labels = names.map((name) => shortenItemName(name));
  for (const max of [64, Infinity]) {
    const seen = new Map<string, number>();
    for (const label of labels) seen.set(label, (seen.get(label) ?? 0) + 1);
    if (labels.every((label) => seen.get(label) === 1)) break;
    labels = labels.map((label, index) => (seen.get(label)! > 1 ? (max === Infinity ? names[index] : shortenItemName(names[index], max)) : label));
  }
  return labels;
}

/** Baut den Snapshot-Teil aus den GA4-Zeilen. Null, wenn kein Abschluss zugeordnet ist. */
export function buildConversionGoals(setup: ConversionSetup | null | undefined, input: ConversionGoalsInput): ConversionGoalsData | null {
  if (!setup || !hasConversionGoals(setup)) return null;
  const goalEvents = setup.events.filter((event) => event.group === 'goal');
  const contactEvents = setup.events.filter((event) => event.group === 'contact');
  const pages = input.pages ? pagesByLabel(input.pages, goalEvents, input.confirmationPaths) : new Map<string, ConversionEntryPage[]>();
  // Artikel gehören zur Art, der purchase zugeordnet ist (meist „Online-Kauf“).
  const purchaseLabel = goalEvents.find((event) => event.name === 'purchase')?.label;
  const items = purchaseLabel && input.items ? topPurchasedItems(input.items) : [];
  const goals = sumByLabel(input.totals, goalEvents, input.withPreviousYear)
    .map((goal) => (pages.get(goal.label)?.length ? { ...goal, pages: pages.get(goal.label) } : goal))
    .map((goal) => (goal.label === purchaseLabel && items.length ? { ...goal, items } : goal));
  const contactItems = sumByLabel(input.totals, contactEvents, input.withPreviousYear);
  const goalNames = new Set(goalEvents.map((event) => event.name));

  const dailyMaps = { current: new Map<number, number>(), previous: new Map<number, number>() };
  for (const row of input.daily) {
    // Bei zwei Zeiträumen in einer Abfrage liefert GA4 jedes Datum auch im anderen Zeitraum, mit 0.
    // Solche Zeilen gehören nicht in die Reihe: sie lägen vor oder nach dem Zeitraum.
    if (!goalNames.has(row.eventName) || !(row.count > 0)) continue;
    const map = dailyMaps[row.period];
    map.set(row.date, (map.get(row.date) ?? 0) + Math.max(0, row.count));
  }
  const toSeries = (map: Map<number, number>) =>
    Array.from(map.entries()).map(([date, value]) => ({ date, value })).sort((a, b) => a.date - b.date);

  const purchases = input.totals
    .filter((row) => row.period === 'current' && row.eventName === 'purchase' && goalNames.has('purchase'))
    .reduce((sum, row) => sum + row.count, 0);

  return {
    total: sumItems(goals, input.withPreviousYear),
    goals,
    ...(contactEvents.length > 0
      ? { contacts: { ...sumItems(contactItems, input.withPreviousYear), items: contactItems } }
      : {}),
    daily: toSeries(dailyMaps.current),
    previousDaily: toSeries(dailyMaps.previous),
    channels: input.channels.filter((channel) => channel.value > 0).sort((a, b) => b.value - a.value),
    ...(input.revenue && goalNames.has('purchase') ? { revenue: { ...input.revenue, purchases } } : {}),
    ...(input.excludesGoogleAds ? { excludesGoogleAds: true } : {}),
    ...(input.excludesGoogleAds && input.googleAdsGa4 ? { googleAdsGa4: input.googleAdsGa4 } : {}),
  };
}

export interface GoogleAdsCombined {
  /** Website ohne Anzeigen (GA4) plus Google Ads */
  total: number;
  /** Abschlüsse über die Website ohne Google-Anzeigen, laut GA4 */
  website: number;
  /** Conversions laut Google Ads, gerundet */
  ads: number;
  /** Herkunft samt „Google Ads“; die Summe ist total */
  channels: { name: string; value: number }[];
  /**
   * Nur bei Käufen: Umsatz der Website (GA4) plus Conversion-Wert laut Google Ads. Fehlt der Wert aus
   * Google Ads, ist ads undefined; total und perOrder gelten dann nur für die Website.
   */
  revenue?: { total: number; website: number; ads?: number; perOrder: number | null };
}

/**
 * Gesamtzahl mit Google Ads: GA4 ohne Google-Anzeigen plus die Conversions aus Google Ads. Nur, wenn die
 * Daten Anzeigen herausrechnen, sonst wären sie doppelt. Google Ads liefert nur den Zeitraum selbst, ohne
 * Vorperiode und Tageswerte; Vergleich und Verlauf gelten deshalb nur für die Website.
 */
export function withGoogleAdsConversions(
  data: ConversionGoalsData,
  adsConversions?: number,
  /** Conversion-Wert laut Google Ads, gleicher Zeitraum */
  adsValue?: number,
): GoogleAdsCombined | null {
  if (!data.excludesGoogleAds || adsConversions === undefined || !Number.isFinite(adsConversions) || adsConversions < 0) return null;
  const ads = Math.round(adsConversions);
  const website = data.total.current;
  const channels = [...data.channels, { name: GOOGLE_ADS_CHANNEL, value: ads }]
    .filter((channel) => channel.value > 0)
    .sort((a, b) => b.value - a.value);
  let revenue: GoogleAdsCombined['revenue'];
  if (data.revenue) {
    const websiteRevenue = data.revenue.current;
    const hasAdsValue = adsValue !== undefined && Number.isFinite(adsValue) && adsValue >= 0;
    // Ø über dieselben Käufe wie der Umsatz: mit Wert aus Google Ads alle, sonst nur die der Website.
    const total = hasAdsValue ? websiteRevenue + adsValue : websiteRevenue;
    const orders = hasAdsValue ? data.revenue.purchases + ads : data.revenue.purchases;
    revenue = {
      total,
      website: websiteRevenue,
      ...(hasAdsValue ? { ads: adsValue } : {}),
      perOrder: orders > 0 ? total / orders : null,
    };
  }
  return { total: website + ads, website, ads, channels, ...(revenue ? { revenue } : {}) };
}

/**
 * Häufige Suchbegriffe der Einstiegsseiten aus der Search Console, ohne Doppelte.
 * Sie gehören zur Seite, nicht zur einzelnen Anfrage: Google gibt Suchbegriffe einzelner Besucher nicht weiter.
 */
export function entrySearchTerms(
  pages: ConversionEntryPage[] | undefined,
  queriesByPath: Record<string, { query: string; clicks: number; impressions: number }[]> | undefined,
  max = 2,
): string[] {
  if (!pages?.length || !queriesByPath) return [];
  const terms: string[] = [];
  for (const page of pages) {
    const queries = queriesByPath[page.path] ?? queriesByPath[`${page.path}/`] ?? [];
    // Je Seite der stärkste noch nicht genannte Begriff, damit mehrere Seiten zu Wort kommen.
    const next = [...queries]
      .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions)
      .find((entry) => entry.clicks > 0 && entry.query.trim() && !terms.includes(entry.query.trim()));
    if (next) terms.push(next.query.trim());
    if (terms.length >= max) return terms;
  }
  return terms;
}

const CONTACT_KINDS: { pattern: RegExp; label: string }[] = [
  { pattern: /telefon|anruf|phone|call|\btel\b/i, label: 'Telefon' },
  { pattern: /e-?mail|mailto|\bmail\b/i, label: 'E-Mail' },
  { pattern: /whats\s?app/i, label: 'WhatsApp' },
];

/** „Telefon oder E-Mail“: Art der Kontakt-Signale, egal wie die einzelnen Ereignisse benannt sind. */
export function contactKindsLabel(items: { label: string }[]): string {
  const kinds: string[] = [];
  let other = false;
  for (const item of items) {
    const kind = CONTACT_KINDS.find((entry) => entry.pattern.test(item.label))?.label;
    if (kind) {
      if (!kinds.includes(kind)) kinds.push(kind);
    } else {
      other = true;
    }
  }
  const ordered = CONTACT_KINDS.map((entry) => entry.label).filter((label) => kinds.includes(label));
  if (other || ordered.length === 0) ordered.push('Kontakt-Links');
  return ordered.length === 1 ? ordered[0] : `${ordered.slice(0, -1).join(', ')} oder ${ordered[ordered.length - 1]}`;
}

/** Name eines Kontakt-Signals ohne „Klick auf“, für die Aufteilung hinter der Summe. */
export function contactItemLabel(label: string): string {
  return label.replace(/^Klicks? auf (die |das |den )?/i, '');
}

/** Prozentuale Veränderung; null, wenn es keinen Vergleichswert gibt. */
export function conversionChange(current: number, previous: number | undefined): number | null {
  if (previous === undefined || !Number.isFinite(previous) || previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

/** Fasst Tageswerte zu Wochen zusammen (7-Tage-Blöcke ab dem ersten Tag), für den Verlauf. */
/**
 * Summen je ganzer Woche, vom Ende des Zeitraums rückwärts gezählt. start ist der erste Tag des
 * Zeitraums (ms); ohne start gilt der erste Wert, was die Wochen verschiebt, sobald der erste
 * Abschluss nicht am ersten Tag liegt. Bei 30 Tagen sind das 4 Wochen: die 2 Tage davor zeigt der
 * Verlauf nicht, weil eine angebrochene Woche wie ein Einbruch aussähe (die Summe zählt sie).
 * Tage außerhalb des Zeitraums zählen nicht.
 */
export function weeklyTotals(daily: { date: number; value: number }[], days: number, start?: number): number[] {
  if (daily.length === 0 || days <= 0) return [];
  const from = start ?? Math.min(...daily.map((point) => point.date));
  const weeks = Math.max(1, Math.floor(days / 7));
  // Tage vor der ersten ganzen Woche; unter 7 Tagen negativ, dann ist alles eine Woche.
  const skipped = days - weeks * 7;
  const totals = new Array<number>(weeks).fill(0);
  for (const point of daily) {
    // Gerundet auf ganze Tage: Server und Browser können Mitternacht in anderen Zeitzonen meinen.
    const day = Math.round((point.date - from) / 86_400_000);
    if (day < Math.max(0, skipped) || day >= days) continue;
    totals[Math.floor((day - skipped) / 7)] += point.value;
  }
  return totals;
}

/**
 * „Abschlüsse & Anfragen“ als Text für DataMax: Summe, je Art mit Einstiegsseiten und deren
 * Suchbegriffen, Umsatz, Herkunft und getrennt die Klicks auf Telefon oder E-Mail.
 * Vergleich wie im Dashboard: Vorperiode oder Vorjahr (nur wenn das Vorjahr vorliegt).
 */
export function conversionGoalsChatContext(
  data: ConversionGoalsData,
  options: {
    yearOverYear?: boolean;
    previousYearAvailable?: boolean;
    searchTermsByPath?: Record<string, { query: string; clicks: number; impressions: number }[]>;
  } = {},
): string {
  const number = new Intl.NumberFormat('de-AT');
  const name = options.yearOverYear ? 'Vorjahr' : 'Vorperiode';
  const comparedTo = options.yearOverYear ? 'zum Vorjahr' : 'zur Vorperiode';
  const previousOf = (counts: ConversionPeriodCounts) => (options.yearOverYear
    ? (options.previousYearAvailable ? counts.previousYear : undefined)
    : counts.previous);
  const compare = (counts: ConversionPeriodCounts, format: (value: number) => string = (value) => number.format(Math.round(value))) => {
    const previous = previousOf(counts);
    const change = conversionChange(counts.current, previous);
    if (change === null) return `${format(counts.current)} (kein Vergleich ${comparedTo})`;
    return `${format(counts.current)} (${change > 0 ? '+' : ''}${change.toFixed(1)}% ${comparedTo}; ${name}: ${format(previous ?? 0)})`;
  };
  const pageLabel = (path: string) => (path === '/' ? 'Startseite' : path);

  const lines = ['=== ABSCHLUESSE & ANFRAGEN ===', `Gesamt: ${compare(data.total)}`];
  if (data.excludesGoogleAds) {
    lines.push('Ohne Abschluesse ueber Google-Anzeigen; die stehen im Bereich Google Ads.');
  }
  lines.push('Je Art:');
  for (const goal of data.goals) {
    let line = `- ${goal.label}: ${compare(goal)}`;
    if (goal.pages?.length) {
      line += `; meist ueber ${goal.pages.map((page) => `${pageLabel(page.path)} (${page.count})`).join(', ')}`;
      const terms = entrySearchTerms(goal.pages, options.searchTermsByPath, 3);
      if (terms.length) line += `; Suchbegriffe dieser Seiten: ${terms.map((term) => `"${term}"`).join(', ')}`;
    }
    if (goal.items?.length) {
      line += `; meistgekaufte Artikel: ${goal.items.map((item) => `${item.name} (${number.format(item.count)} Stueck)`).join(', ')}`;
    }
    lines.push(line);
  }
  if (data.revenue) {
    const currency = new Intl.NumberFormat('de-AT', { style: 'currency', currency: data.revenue.currency || 'EUR', maximumFractionDigits: 0 });
    const average = data.revenue.purchases > 0 ? `, Ø pro Bestellung ${currency.format(data.revenue.current / data.revenue.purchases)}` : '';
    lines.push(`Umsatz laut GA4: ${compare(data.revenue, (value) => currency.format(value))}, ${number.format(data.revenue.purchases)} Bestellungen${average}`);
  }
  if (data.channels.length) {
    const shown = data.channels.slice(0, 5);
    lines.push(`Herkunft der Abschluesse: ${shown.map((channel) => `${channelLabel(channel.name, data.excludesGoogleAds)} ${number.format(channel.value)}`).join(', ')}`);
    if (shown.some((channel) => isPaidChannel(channel.name))) {
      lines.push('Anzeigen nur, soweit GA4 sie sieht (Besucher mit Zustimmung im Cookie-Banner); was Anzeigen gebracht haben, steht in den Daten von Google Ads.');
    }
  }
  if (data.contacts && data.contacts.current > 0) {
    const breakdown = data.contacts.items.filter((item) => item.current > 0).map((item) => `${contactItemLabel(item.label)} ${number.format(item.current)}`).join(', ');
    lines.push(`Klicks auf ${contactKindsLabel(data.contacts.items)} (getrennt, nicht in der Summe): ${compare(data.contacts)}${breakdown ? `; ${breakdown}` : ''}`);
  }
  lines.push('HINWEIS: Die Suchbegriffe gehoeren zur Einstiegsseite, nicht zur einzelnen Anfrage; Google gibt Suchbegriffe einzelner Besucher nicht weiter. '
    + 'Klicks auf Telefon oder E-Mail zeigen die Absicht, nicht ob der Anruf oder die Mail erfolgt ist. Alle Werte nur bei Zustimmung im Cookie-Banner'
    + (data.revenue ? '; der Umsatz in GA4 zieht Stornos und Retouren nicht ab, massgeblich bleibt das Shop-System.' : '.'));
  return lines.join('\n');
}
