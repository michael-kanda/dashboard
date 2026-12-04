// src/lib/fragen-kreislauf/logic.ts
// Reine Rechenlogik des Fragen-Kreislaufs, ohne Datenbank und Netz (testbar in tests/data-modules).
// Potenzial und Seitenlage folgen festen Schwellen, die Einordnung ist ein fester Satzbau:
// Zahlen kommen nur aus den gemessenen Werten, nie aus der KI.
import type {
  FragenKreislaufEffect,
  FragenKreislaufEffectRow,
  FragenKreislaufKurzReason,
  FragenKreislaufPageState,
  FragenKreislaufPotential,
  FragenKreislaufStage,
  FragenKreislaufStoredStage,
  FragenKreislaufTopic,
} from './types';

/** Ab so vielen Einblendungen in 28 Tagen lohnt eine eigene Seite deutlich */
export const HIGH_IMPRESSIONS = 300;
/** Darunter wird ein Thema bei Google kaum gesucht */
export const MIN_IMPRESSIONS = 50;
/** Bis zu dieser Position gilt eine Seite als gut gefunden */
export const GOOD_POSITION = 10;
/** Bis zu dieser Position gilt eine Seite als vorhanden, aber ausbaufähig */
export const RANKING_POSITION = 20;
/** Vergleichszeitraum vor und nach der Veröffentlichung */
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

function formatDecimal(value: number) {
  return round1(value).toLocaleString('de-AT');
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

export interface TopicAssessment {
  potential: FragenKreislaufPotential;
  kurzReason?: FragenKreislaufKurzReason;
  page: { label: string; state: FragenKreislaufPageState };
}

/** Potenzial und Seitenlage eines erkannten Themas aus den Suchdaten */
export function assessTopic(summary: QuerySummary): TopicAssessment {
  if (summary.impressions < MIN_IMPRESSIONS) {
    return { potential: 'kurz', kurzReason: 'kaum-gesucht', page: { label: 'keine eigene Seite nötig', state: 'unnoetig' } };
  }
  const { bestPage } = summary;
  if (bestPage && bestPage.position <= GOOD_POSITION) {
    return {
      potential: 'kurz',
      kurzReason: 'seite-vorhanden',
      page: { label: `${pathOf(bestPage.page)} rankt bereits auf Pos. ${formatDecimal(bestPage.position)}`, state: 'unnoetig' },
    };
  }
  const potential: FragenKreislaufPotential = summary.impressions >= HIGH_IMPRESSIONS ? 'hoch' : 'mittel';
  if (bestPage) {
    return {
      potential,
      page: { label: `${pathOf(bestPage.page)} rankt nur auf Pos. ${formatDecimal(bestPage.position)}`, state: 'teilweise' },
    };
  }
  return { potential, page: { label: 'keine passende Seite', state: 'keine' } };
}

/** Rangfolge der offenen Themen: Suchnachfrage zählt, jede Chat-Frage wiegt 25 Einblendungen auf. */
export function topicScore(topic: Pick<FragenKreislaufTopic, 'chatCount' | 'google'>): number {
  return (topic.google?.impressions ?? 0) + topic.chatCount * 25;
}

export interface StageInput {
  storedStage: FragenKreislaufStoredStage;
  handedOverAt: string | null;
  landingpageId: number | null;
  publishedAt: string | null;
  hasEffect: boolean;
}

/** Angezeigter Stand; null für ausgeblendete Themen */
export function deriveStage(input: StageInput): FragenKreislaufStage | null {
  if (input.storedStage === 'erledigt') return null;
  if (input.hasEffect) return 'wirkung';
  if (input.publishedAt) return 'online';
  if (input.handedOverAt || input.landingpageId) return 'beauftragt';
  return 'erkannt';
}

/** Ab wann gibt es Vorher-nachher-Werte? (30 Tage nach der Veröffentlichung plus Verzögerung der Search Console) */
export function firstResultsAt(publishedAt: string): string {
  return addDays(publishedAt, EFFECT_WINDOW_DAYS + GSC_LAG_DAYS);
}

export function isEffectDue(publishedAt: string, today: string): boolean {
  return firstResultsAt(publishedAt) <= today.slice(0, 10);
}

/** Vergleichszeiträume: 30 Tage vor dem Veröffentlichungstag und 30 Tage ab ihm */
export function effectWindows(publishedAt: string) {
  return {
    before: { from: addDays(publishedAt, -EFFECT_WINDOW_DAYS), to: addDays(publishedAt, -1) },
    after: { from: publishedAt.slice(0, 10), to: addDays(publishedAt, EFFECT_WINDOW_DAYS - 1) },
  };
}

function percentChange(before: number, after: number): string {
  if (before === 0) return after === 0 ? '±0' : 'neu';
  const pct = Math.round(((after - before) / before) * 100);
  if (pct === 0) return '±0 %';
  return `${pct > 0 ? '+' : '−'}${Math.abs(pct)} %`;
}

export interface EffectInput {
  publishedAt: string;
  chatBefore: number;
  chatAfter: number;
  page: {
    before: { clicks: number; impressions: number; position: number | null };
    after: { clicks: number; impressions: number; position: number | null };
  };
  /** Klicks der ganzen Website im selben Zeitraum; null, wenn nicht abrufbar */
  site: { beforeClicks: number; afterClicks: number } | null;
}

export function buildEffect(input: EffectInput): FragenKreislaufEffect {
  const { page } = input;
  const rows: FragenKreislaufEffectRow[] = [
    {
      label: 'Fragen im Chat ohne Antwort',
      before: input.chatBefore.toLocaleString('de-AT'),
      after: input.chatAfter.toLocaleString('de-AT'),
      change: percentChange(input.chatBefore, input.chatAfter),
      good: input.chatAfter <= input.chatBefore,
    },
    {
      label: 'Klicks aus Google',
      before: page.before.clicks.toLocaleString('de-AT'),
      after: page.after.clicks.toLocaleString('de-AT'),
      change: percentChange(page.before.clicks, page.after.clicks),
      good: page.after.clicks >= page.before.clicks,
    },
  ];
  const beforePos = page.before.impressions > 0 ? page.before.position : null;
  const afterPos = page.after.impressions > 0 ? page.after.position : null;
  if (beforePos !== null || afterPos !== null) {
    const diff = beforePos !== null && afterPos !== null ? round1(beforePos - afterPos) : null;
    rows.push({
      label: 'Position bei Google',
      before: beforePos === null ? '–' : formatDecimal(beforePos),
      after: afterPos === null ? '–' : formatDecimal(afterPos),
      change: diff === null ? (afterPos !== null ? 'neu' : '–') : diff === 0 ? '±0' : `${diff > 0 ? '+' : '−'}${formatDecimal(Math.abs(diff))}`,
      good: diff === null ? afterPos !== null : diff >= 0,
    });
  }
  let siteTrendPercent: number | null = null;
  if (input.site) {
    const otherBefore = Math.max(0, input.site.beforeClicks - page.before.clicks);
    const otherAfter = Math.max(0, input.site.afterClicks - page.after.clicks);
    if (otherBefore > 0) siteTrendPercent = Math.round(((otherAfter - otherBefore) / otherBefore) * 100);
  }
  return { since: input.publishedAt.slice(0, 10), rows, siteTrendPercent };
}

function quote(title: string) {
  return `„${title}“`;
}

/** Einordnung in festem Satzbau aus den angezeigten Themen */
export function buildSummary(topics: FragenKreislaufTopic[]): string {
  if (topics.length === 0) return 'In den letzten 30 Tagen gab es keine offenen Fragen an den Chatbot, zu denen eine neue Seite fehlt.';
  const sentences: string[] = [];
  const open = topics
    .filter((topic) => topic.stage === 'erkannt' && topic.potential !== 'kurz')
    .sort((a, b) => topicScore(b) - topicScore(a));
  if (open.length === 1) {
    sentences.push('Zu einem Thema fragen Besucher im Chat und suchen bei Google, ohne dass Ihre Website es gut beantwortet.');
    sentences.push(`Eine Seite zu ${quote(open[0].title)} lohnt sich.`);
  } else if (open.length > 1) {
    sentences.push(`Zu ${open.length} Themen fragen Besucher im Chat und suchen bei Google, ohne dass Ihre Website sie gut beantwortet.`);
    sentences.push(`Am meisten bringt eine Seite zu ${quote(open[0].title)}.`);
  } else if (topics.some((topic) => topic.stage === 'erkannt')) {
    sentences.push('Die offenen Fragen aus dem Chat werden bei Google kaum gesucht oder Ihre Website beantwortet sie schon. Kurze Antworten für den Chatbot reichen.');
  }
  const effects = topics.filter((topic) => topic.effect);
  const chatWin = effects
    .map((topic) => {
      const row = topic.effect?.rows[0];
      const before = row ? Number(row.before.replace(/\D/g, '')) : 0;
      const after = row ? Number(row.after.replace(/\D/g, '')) : 0;
      return { topic, before, after };
    })
    .filter((entry) => entry.before > 0 && entry.after < entry.before)
    .sort((a, b) => (b.before - b.after) / b.before - (a.before - a.after) / a.before)[0];
  if (chatWin) {
    const pct = Math.round(((chatWin.before - chatWin.after) / chatWin.before) * 100);
    sentences.push(`Die Seite zu ${quote(chatWin.topic.title)} wirkt: Die Frage kommt im Chat um ${pct} % seltener.`);
  }
  const waiting = topics.filter((topic) => topic.draft).length;
  if (waiting > 0) {
    sentences.push(waiting === 1 ? 'Ein Entwurf wartet auf Ihre Freigabe.' : `${waiting} Entwürfe warten auf Ihre Freigabe.`);
  }
  if (sentences.length === 0) sentences.push('Alle Themen sind beauftragt oder online; die Wirkung misst DataPeak automatisch.');
  return sentences.join(' ');
}

export interface StoredTopicView {
  id: string;
  title: string;
  keyword: string | null;
  suggestedUrl: string | null;
  chatQuote: string | null;
  chatQuestions: string[];
  chatCount: number;
  queries: GscQueryRow[];
  storedStage: FragenKreislaufStoredStage;
  handedOverAt: string | null;
  landingpage: { id: number; url: string; title: string; status: string; updatedAt: string } | null;
  pageUrl: string | null;
  publishedAt: string | null;
  effect: FragenKreislaufEffect | null;
}

/** Gespeichertes Thema → Anzeigeform des Widgets; null für ausgeblendete Themen */
export function toTopic(row: StoredTopicView): FragenKreislaufTopic | null {
  const stage = deriveStage({
    storedStage: row.storedStage,
    handedOverAt: row.handedOverAt,
    landingpageId: row.landingpage?.id ?? null,
    publishedAt: row.publishedAt,
    hasEffect: Boolean(row.effect),
  });
  if (!stage) return null;
  const summary = summarizeQueries(row.queries);
  const assessment = assessTopic(summary);
  const pageUrl = row.pageUrl ?? row.landingpage?.url ?? null;
  const draft =
    stage === 'beauftragt' && row.landingpage && row.landingpage.status === 'In Prüfung'
      ? { title: row.landingpage.title, since: row.landingpage.updatedAt.slice(0, 10) }
      : undefined;
  let page = assessment.page;
  if (stage !== 'erkannt') {
    page = pageUrl
      ? { label: pathOf(pageUrl), state: 'neu' }
      : { label: draft ? 'Entwurf liegt zur Freigabe bereit' : 'Ihre Betreuung schreibt die Seite', state: 'neu' };
  }
  const topic: FragenKreislaufTopic = {
    id: row.id,
    title: row.title,
    chatQuote: row.chatQuote ?? row.title,
    chatCount: row.chatCount,
    page,
    potential: assessment.potential,
    stage,
    landingpageId: row.landingpage?.id ?? null,
  };
  if (assessment.kurzReason) topic.kurzReason = assessment.kurzReason;
  if (summary.impressions > 0 && summary.topQuery && summary.position !== null) {
    topic.google = { query: summary.topQuery, impressions: summary.impressions, position: summary.position };
  }
  if (stage === 'erkannt' && assessment.potential !== 'kurz') {
    topic.brief = {
      keyword: row.keyword ?? summary.topQuery ?? row.title,
      url: row.suggestedUrl ?? '',
      chatQuestions: row.chatQuestions.slice(0, 5),
      queries: [...new Set(row.queries.map((query) => query.query))].slice(0, 5),
    };
  }
  if (stage === 'beauftragt' && row.handedOverAt) topic.handedOverAt = row.handedOverAt.slice(0, 10);
  if (draft) topic.draft = draft;
  if (stage === 'online' && row.publishedAt) {
    topic.online = { since: row.publishedAt.slice(0, 10), firstResultsAt: firstResultsAt(row.publishedAt) };
  }
  if (row.effect) topic.effect = row.effect;
  return topic;
}

const STAGE_ORDER: Record<FragenKreislaufStage, number> = { erkannt: 0, beauftragt: 1, online: 2, wirkung: 3 };

/** Reihenfolge im Widget: Stufe, dann Rangfolge */
export function sortTopics(topics: FragenKreislaufTopic[]): FragenKreislaufTopic[] {
  return [...topics].sort((a, b) => {
    const stage = STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage];
    if (stage !== 0) return stage;
    const kurz = Number(a.potential === 'kurz') - Number(b.potential === 'kurz');
    if (kurz !== 0) return kurz;
    return topicScore(b) - topicScore(a);
  });
}
