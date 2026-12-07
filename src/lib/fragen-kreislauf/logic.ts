// src/lib/fragen-kreislauf/logic.ts
// Reine Rechenlogik des Widgets „Was Ihre Kunden wissen wollen“, ohne Datenbank und Netz (testbar in tests/data-modules).
// Die Empfehlung folgt festen Regeln aus den Suchdaten; die KI sagt nur, ob eine Frage das Angebot betrifft,
// und liefert einen Satz dazu. Zahlen kommen nur aus den gemessenen Werten, nie aus der KI.
import type {
  FragenKreislaufAskKind,
  FragenKreislaufCategory,
  FragenKreislaufEffect,
  FragenKreislaufEffectStat,
  FragenKreislaufStage,
  FragenKreislaufStoredStage,
  FragenKreislaufTopic,
} from './types';

/** Ab so vielen Einblendungen in 28 Tagen wird ein Thema bei Google gesucht */
export const MIN_IMPRESSIONS = 50;
/** Bis zu dieser Position beantwortet eine vorhandene Seite das Thema bei Google schon */
export const GOOD_POSITION = 10;
/** Bis zu dieser Position gilt eine Seite als vorhanden, aber ausbaufähig */
export const RANKING_POSITION = 20;
/** Vergleichszeitraum vor und nach „Habe ich umgesetzt“ */
export const EFFECT_WINDOW_DAYS = 30;
/** Search Console ergänzt die letzten Tage oft noch */
export const GSC_LAG_DAYS = 3;
/** So lange bewahrt Charlotte die Fragetexte auf; danach leert DataPeak sie */
export const CHAT_TEXT_RETENTION_DAYS = 30;

export interface GscQueryRow {
  query: string;
  page: string;
  clicks: number;
  impressions: number;
  position: number;
}

export interface QuerySummary {
  impressions: number;
  clicks: number;
  /** Nach Einblendungen gewichtete Position; null ohne Einblendungen */
  position: number | null;
  topQuery: string | null;
  /** Am besten platzierte Seite bis RANKING_POSITION */
  bestPage: { page: string; position: number } | null;
}

const DAY = 24 * 60 * 60 * 1000;

function round1(value: number) {
  return Math.round(value * 10) / 10;
}

/** Pfad einer URL für die Anzeige (https://kanzlei.at/kosten/ → /kosten/) */
export function pathOf(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}` || '/';
  } catch {
    return url;
  }
}

export function addDays(isoDate: string, days: number): string {
  return new Date(Date.parse(`${isoDate.slice(0, 10)}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

/** Heutiges Datum in Wien (für „Umgesetzt am“) */
export function todayInVienna(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vienna' }).format(now);
}

export function summarizeQueries(rows: GscQueryRow[]): QuerySummary {
  let impressions = 0;
  let clicks = 0;
  let positionSum = 0;
  const perQuery = new Map<string, number>();
  const perPage = new Map<string, { impressions: number; positionSum: number }>();
  for (const row of rows) {
    impressions += row.impressions;
    clicks += row.clicks;
    positionSum += row.position * row.impressions;
    perQuery.set(row.query, (perQuery.get(row.query) ?? 0) + row.impressions);
    const page = perPage.get(row.page) ?? { impressions: 0, positionSum: 0 };
    page.impressions += row.impressions;
    page.positionSum += row.position * row.impressions;
    perPage.set(row.page, page);
  }
  let topQuery: string | null = null;
  let topImpressions = -1;
  for (const [query, value] of perQuery) {
    if (value > topImpressions) {
      topQuery = query;
      topImpressions = value;
    }
  }
  let bestPage: QuerySummary['bestPage'] = null;
  for (const [page, value] of perPage) {
    if (!page || value.impressions <= 0) continue;
    const position = value.positionSum / value.impressions;
    if (position <= RANKING_POSITION && (!bestPage || position < bestPage.position)) bestPage = { page, position: round1(position) };
  }
  return {
    impressions,
    clicks,
    position: impressions > 0 ? round1(positionSum / impressions) : null,
    topQuery,
    bestPage,
  };
}

export interface Recommendation {
  category: FragenKreislaufCategory;
  advice: string;
}

const FALLBACK_ADVICE = {
  angebot: 'Kunden fragen danach. Überlegen Sie, ob Sie das anbieten können. Wenn ja, schreiben Sie es auf Ihre Website.',
  website:
    'Ihre Website beantwortet diese Frage noch nicht. Schreiben Sie die Antwort auf die passende Seite, zum Beispiel zu Ihren Leistungen oder auf die Kontaktseite.',
} as const;

/**
 * Empfehlung aus Einordnung und Suchdaten:
 * - Angebot: Die Frage betrifft etwas, das der Betrieb (noch) nicht anbietet – das entscheidet der Kunde selbst.
 * - Chatbot: Eine eigene Seite wird bei Google schon gut gefunden; nur der Chatbot kennt die Antwort nicht.
 * - Eigene Seite: Bei Google wird danach gesucht, und keine Seite der Website taucht dafür vorne auf.
 * - Website ergänzen: sonst, mit Verweis auf eine Seite, die schon Besucher dafür bekommt.
 */
export function recommend(summary: QuerySummary, askKind: FragenKreislaufAskKind | null, aiAdvice: string | null): Recommendation {
  const searched = summary.impressions >= MIN_IMPRESSIONS;
  const { bestPage } = summary;
  if (askKind === 'angebot') {
    const extra = searched ? ' Bei Google wird auch danach gesucht: Bieten Sie es an, lohnt sich eine eigene Seite dazu.' : '';
    return { category: 'angebot', advice: `${aiAdvice ?? FALLBACK_ADVICE.angebot}${extra}` };
  }
  if (bestPage && bestPage.position <= GOOD_POSITION) {
    return {
      category: 'chatbot',
      advice: `Die Antwort steht schon auf Ihrer Seite ${pathOf(bestPage.page)}, aber der Chatbot kennt sie nicht. Ergänzen Sie die Antwort im Wissen Ihres Chatbots.`,
    };
  }
  if (searched && bestPage) {
    return {
      category: 'website',
      advice: `Ergänzen Sie die Antwort auf Ihrer Seite ${pathOf(bestPage.page)}. Über Google kommen schon Menschen mit dieser Frage dorthin, finden die Antwort aber nicht.`,
    };
  }
  if (searched) {
    return {
      category: 'seite',
      advice: 'Viele Menschen suchen danach bei Google, finden Sie aber nicht. Eine eigene Seite zu diesem Thema kann Ihnen neue Anfragen bringen.',
    };
  }
  return { category: 'website', advice: aiAdvice ?? FALLBACK_ADVICE.website };
}

/**
 * Rangfolge der offenen Themen: Suchnachfrage zählt, jede Chat-Frage wiegt 25 Einblendungen auf.
 * Beim Chatbot ist die Suchnachfrage schon gedeckt (eine Seite wird gefunden), dort zählt nur der Chat.
 */
export function topicScore(topic: Pick<FragenKreislaufTopic, 'chatCount' | 'googleImpressions' | 'category'>): number {
  return (topic.category === 'chatbot' ? 0 : topic.googleImpressions) + topic.chatCount * 25;
}

export interface StageInput {
  storedStage: FragenKreislaufStoredStage;
  implementedAt: string | null;
  hasEffect: boolean;
}

export function deriveStage(input: StageInput): FragenKreislaufStage {
  if (input.storedStage === 'erledigt') return 'ausgeblendet';
  if (input.hasEffect) return 'wirkung';
  if (input.implementedAt) return 'umgesetzt';
  return 'offen';
}

/** Ab wann gibt es Vorher-nachher-Werte? (30 Tage nach „Habe ich umgesetzt“ plus Verzögerung der Search Console) */
export function firstResultsAt(implementedAt: string): string {
  return addDays(implementedAt, EFFECT_WINDOW_DAYS + GSC_LAG_DAYS);
}

export function isEffectDue(implementedAt: string, today: string): boolean {
  return firstResultsAt(implementedAt) <= today.slice(0, 10);
}

/** Vergleichszeiträume: 30 Tage vor dem Tag der Umsetzung und 30 Tage ab ihm */
export function effectWindows(implementedAt: string) {
  return {
    before: { from: addDays(implementedAt, -EFFECT_WINDOW_DAYS), to: addDays(implementedAt, -1) },
    after: { from: implementedAt.slice(0, 10), to: addDays(implementedAt, EFFECT_WINDOW_DAYS - 1) },
  };
}

function percent(before: number, after: number) {
  return Math.round((Math.abs(after - before) / before) * 100);
}

function chatNote(before: number, after: number) {
  if (after < before) return before > 0 ? `${percent(before, after)} % seltener gefragt` : 'seltener gefragt';
  if (after === before) return 'gleich oft gefragt';
  return 'öfter gefragt als vorher';
}

function visitorsNote(before: number, after: number) {
  if (before === 0) return after === 0 ? 'noch keine Besucher' : 'neu dazugekommen';
  if (after >= before * 2) return 'mehr als doppelt so viele';
  if (after > before) return `${percent(before, after)} % mehr`;
  if (after === before) return 'gleich viele';
  return `${percent(before, after)} % weniger`;
}

export interface EffectInput {
  implementedAt: string;
  chatBefore: number;
  chatAfter: number;
  /** Klicks aus Google für die Suchanfragen des Themas; null ohne passende Suchanfragen */
  google: { before: number; after: number } | null;
  /** Klicks der ganzen Website im selben Zeitraum; null, wenn nicht abrufbar */
  site: { beforeClicks: number; afterClicks: number } | null;
}

export function buildEffect(input: EffectInput): FragenKreislaufEffect {
  const stats: FragenKreislaufEffectStat[] = [
    {
      label: 'Fragen im Chat dazu',
      before: input.chatBefore,
      after: input.chatAfter,
      note: chatNote(input.chatBefore, input.chatAfter),
      good: input.chatAfter <= input.chatBefore,
    },
  ];
  let siteTrendPercent: number | null = null;
  if (input.google) {
    const { before, after } = input.google;
    stats.push({ label: 'Besucher von Google', before, after, note: visitorsNote(before, after), good: after >= before });
    if (input.site) {
      const otherBefore = Math.max(0, input.site.beforeClicks - before);
      const otherAfter = Math.max(0, input.site.afterClicks - after);
      if (otherBefore > 0) siteTrendPercent = Math.round(((otherAfter - otherBefore) / otherBefore) * 100);
    }
  }
  return { since: input.implementedAt.slice(0, 10), stats, siteTrendPercent };
}

/** Einordnung des Website-Trends neben den Google-Besuchern des Themas */
export function trendNote(effect: FragenKreislaufEffect): string | null {
  const trend = effect.siteTrendPercent;
  const visitors = effect.stats.find((stat) => stat.label === 'Besucher von Google');
  if (trend === null || !visitors) return null;
  const topicPercent = visitors.before > 0 ? ((visitors.after - visitors.before) / visitors.before) * 100 : visitors.after > 0 ? Infinity : 0;
  if (topicPercent > trend + 10) return 'Ihr Thema hat stärker zugelegt als der Rest der Website.';
  if (topicPercent < trend - 10) return 'Ihr Thema hat sich schwächer entwickelt als der Rest der Website.';
  return 'Ähnlich wie der Rest der Website, also eher ein allgemeiner Trend.';
}

function quote(title: string) {
  return `„${title}“`;
}

/** Einordnung in festem Satzbau aus den angezeigten Themen */
export function buildSummary(topics: FragenKreislaufTopic[]): string {
  const open = topics.filter((topic) => topic.stage === 'offen').sort((a, b) => topicScore(b) - topicScore(a));
  const sentences: string[] = [];
  if (open.length === 1) {
    sentences.push(`Eine Frage Ihrer Kunden beantworten Website oder Angebot noch nicht: ${quote(open[0].title)}.`);
  } else if (open.length > 1) {
    sentences.push(`${open.length} Fragen Ihrer Kunden beantworten Website oder Angebot noch nicht. Am wichtigsten: ${quote(open[0].title)}.`);
  }
  const win = topics
    .map((topic) => ({ topic, chat: topic.effect?.stats[0] }))
    .filter((entry) => entry.chat && entry.chat.before > 0 && entry.chat.after < entry.chat.before)
    .sort((a, b) => (b.chat!.before - b.chat!.after) / b.chat!.before - (a.chat!.before - a.chat!.after) / a.chat!.before)[0];
  if (win?.chat) {
    sentences.push(
      `Seit Sie ${quote(win.topic.title)} umgesetzt haben, kommt die Frage im Chat ${percent(win.chat.before, win.chat.after)} % seltener.`,
    );
  }
  if (sentences.length === 0) {
    sentences.push(
      topics.some((topic) => topic.stage === 'umgesetzt' || topic.stage === 'wirkung')
        ? 'Alle offenen Fragen sind erledigt. Was Ihre Änderungen bewirken, misst DataPeak automatisch.'
        : 'Gerade gibt es keine offenen Fragen.',
    );
  }
  return sentences.join(' ');
}

export interface StoredTopicView {
  id: string;
  title: string;
  keyword: string | null;
  chatQuote: string | null;
  chatQuestions: string[];
  chatCount: number;
  queries: GscQueryRow[];
  askKind: FragenKreislaufAskKind | null;
  advice: string | null;
  storedStage: FragenKreislaufStoredStage;
  handedOverAt: string | null;
  /** Tag von „Habe ich umgesetzt“ (Spalte published_at) */
  implementedAt: string | null;
  effect: FragenKreislaufEffect | null;
}

/** Gespeichertes Thema → Anzeigeform des Widgets */
export function toTopic(row: StoredTopicView): FragenKreislaufTopic {
  const stage = deriveStage({ storedStage: row.storedStage, implementedAt: row.implementedAt, hasEffect: Boolean(row.effect) });
  const summary = summarizeQueries(row.queries);
  const { category, advice } = recommend(summary, row.askKind, row.advice);
  const topic: FragenKreislaufTopic = {
    id: row.id,
    title: row.title,
    chatQuote: row.chatQuote ?? row.title,
    chatCount: row.chatCount,
    googleImpressions: summary.impressions,
    category,
    advice,
    stage,
  };
  const queries = [...new Set(row.queries.map((query) => query.query))].slice(0, 5);
  if (row.chatQuestions.length > 1 || queries.length > 0) {
    topic.examples = { chatQuestions: row.chatQuestions.slice(0, 5), queries };
  }
  if (row.handedOverAt && stage === 'offen') topic.handedOverAt = row.handedOverAt.slice(0, 10);
  if (stage === 'umgesetzt' && row.implementedAt) {
    topic.implemented = { since: row.implementedAt, firstResultsAt: firstResultsAt(row.implementedAt) };
  }
  if (row.effect) topic.effect = row.effect;
  return topic;
}

const STAGE_ORDER: Record<FragenKreislaufStage, number> = { offen: 0, umgesetzt: 1, wirkung: 2, ausgeblendet: 3 };

/** Reihenfolge im Widget: Stand, dann Rangfolge */
export function sortTopics(topics: FragenKreislaufTopic[]): FragenKreislaufTopic[] {
  return [...topics].sort((a, b) => STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage] || topicScore(b) - topicScore(a));
}
