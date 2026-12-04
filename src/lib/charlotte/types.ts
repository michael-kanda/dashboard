// Charlotte (fragcharlotte.at): Typen und reine Hilfsfunktionen, ohne Datenbank und Netz.
// Die Antwort von Charlotte wird hier geprüft und in die Form gebracht, die DataPeak speichert.

/** Bot-ID von Charlotte: a-z, 0-9, Bindestrich, höchstens 40 Zeichen (wie TENANT_ID_PATTERN in Charlotte). */
export const CHARLOTTE_TENANT_ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

/** Fragetexte gelten so lange; danach holt DataPeak sie neu. */
export const CHARLOTTE_QUESTIONS_TTL_HOURS = 12;
/** Ist Charlotte nicht erreichbar, bleiben gespeicherte Fragen höchstens so lange sichtbar. */
export const CHARLOTTE_QUESTIONS_MAX_AGE_HOURS = 48;
export const CHARLOTTE_MAX_GROUPS = 50;

export function normalizeCharlotteTenantId(value: unknown): string | null {
  const id = String(value ?? '').trim().toLowerCase();
  return CHARLOTTE_TENANT_ID_PATTERN.test(id) ? id : null;
}

export interface CharlotteDailyPoint {
  date: string;
  messages: number;
  answered: number;
  noContext: number;
}

export interface CharlotteTotals {
  messages: number;
  answered: number;
  noContext: number;
  conversations: number;
  helpful: number;
  unhelpful: number;
  /** Anteil beantworteter Sachfragen in Prozent (answered / (answered + noContext)); null ohne Sachfragen */
  answeredRate: number | null;
}

/** Teil des Dashboard-Snapshots (nur Zahlen, keine Inhalte). */
export interface CharlotteDashboardData {
  /** available: Daten da · not_linked: Charlotte verweigert (Freigabe fehlt) · unavailable: nicht erreichbar/eingerichtet */
  status: 'available' | 'not_linked' | 'unavailable';
  tenantId: string;
  botName?: string;
  /** Name des Assistenten, wie er auf der Website heißt (z. B. „AGC KI“); fehlt bei älteren Snapshots */
  assistantName?: string;
  feedbackEnabled?: boolean;
  totals: CharlotteTotals;
  daily: CharlotteDailyPoint[];
  fetchedAt: string;
  /** Nur Demo-Daten: Beispielfragen direkt im Snapshot (echte Fragetexte nie). */
  demoQuestions?: CharlotteQuestions;
  /** Nur Demo-Daten: Fragen-Kreislauf (Chat-Fragen × Search Console → neue Seite → Wirkung). */
  demoFragenKreislauf?: FragenKreislaufData;
}

/** Stand eines Themas im Fragen-Kreislauf */
export type FragenKreislaufStage = 'erkannt' | 'beauftragt' | 'online' | 'wirkung';

export interface FragenKreislaufTopic {
  id: string;
  title: string;
  /** Häufigste Formulierung im Chat, wörtlich */
  chatQuote: string;
  /** So oft in den letzten 30 Tagen ohne Antwort gefragt */
  chatCount: number;
  google?: { query: string; impressions: number; position: number };
  page: { label: string; state: 'keine' | 'teilweise' | 'neu' | 'unnoetig' };
  potential: 'hoch' | 'mittel' | 'kurz';
  stage: FragenKreislaufStage;
  /** Vorschlag für die neue Seite (nur bei Stufe „erkannt“ mit Suchvolumen) */
  brief?: { keyword: string; url: string; chatQuestions: string[]; queries: string[] };
  /** Stufe „beauftragt“: Titel des Entwurfs und seit wann er auf die Freigabe wartet */
  draft?: { title: string; since: string };
  /** Stufe „online“: Veröffentlichung, Indexierung und ab wann es erste Werte gibt */
  online?: { since: string; indexedSince?: string; firstResultsAt: string };
  /** Stufe „wirkung“: je 30 Tage vor und nach der Veröffentlichung */
  effect?: {
    since: string;
    rows: { label: string; before: string; after: string; change: string }[];
    /** Veränderung der übrigen Seiten im selben Zeitraum, in Prozent */
    siteTrendPercent: number;
  };
}

export interface FragenKreislaufData {
  days: number;
  /** Einordnung in Klartext (im Echtbetrieb von DataMax) */
  summary: string;
  topics: FragenKreislaufTopic[];
}

export interface CharlotteQuestionGroup {
  text: string;
  count: number;
  lastAt: string | null;
  pages: string[];
}

export interface CharlotteQuestionList {
  total: number;
  groups: CharlotteQuestionGroup[];
}

/** Fragetexte (maskiert, letzte 30 Tage); eigene Tabelle charlotte_questions_cache, nie im Snapshot. */
export interface CharlotteQuestions {
  days: number;
  unanswered: CharlotteQuestionList;
  unhelpful: CharlotteQuestionList;
}

export type CharlotteQuestionsResponse =
  | { status: 'available'; questions: CharlotteQuestions; fetchedAt: string }
  | { status: 'not_configured' | 'not_linked' | 'unavailable'; message?: string };

const num = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function normalizeGroups(value: unknown): CharlotteQuestionList {
  const raw = isRecord(value) ? value : {};
  const groups = (Array.isArray(raw.groups) ? raw.groups : [])
    .filter(isRecord)
    .map((group) => ({
      text: String(group.text ?? '').slice(0, 500).trim(),
      count: num(group.count),
      lastAt: typeof group.lastAt === 'string' ? group.lastAt : null,
      pages: (Array.isArray(group.pages) ? group.pages : [])
        .filter((page): page is string => typeof page === 'string' && page.startsWith('/'))
        .slice(0, 3)
        .map((page) => page.slice(0, 200)),
    }))
    .filter((group) => group.text && group.count > 0)
    .slice(0, CHARLOTTE_MAX_GROUPS);
  return { total: num(raw.total), groups };
}

/** Antwort von GET /api/external/datapeak → Snapshot-Teil und Fragetexte. Wirft bei unbrauchbarer Antwort. */
export function parseCharlotteSummary(
  body: unknown,
  tenantId: string,
  fetchedAt: string,
): { dashboard: CharlotteDashboardData; questions: CharlotteQuestions } {
  if (!isRecord(body) || !Array.isArray(body.daily)) throw new Error('Charlotte: unerwartete Antwort');
  const daily = body.daily
    .filter(isRecord)
    .filter((row) => typeof row.date === 'string' && DATE.test(row.date))
    .map((row) => ({
      date: String(row.date),
      messages: num(row.messages),
      answered: num(row.answered),
      noContext: num(row.no_context),
      conversations: num(row.conversation),
      helpful: num(row.answer_helpful),
      unhelpful: num(row.answer_unhelpful),
    }));
  const sum = (key: keyof (typeof daily)[number]) => daily.reduce((total, row) => total + Number(row[key]), 0);
  const answered = sum('answered');
  const noContext = sum('noContext');
  const questions = isRecord(body.questions) ? body.questions : {};
  return {
    dashboard: {
      status: 'available',
      tenantId,
      botName: typeof body.name === 'string' ? body.name.slice(0, 120) : undefined,
      assistantName: typeof body.assistantName === 'string' && body.assistantName.trim() ? body.assistantName.trim().slice(0, 60) : undefined,
      feedbackEnabled: body.feedback !== false,
      totals: {
        messages: sum('messages'),
        answered,
        noContext,
        conversations: sum('conversations'),
        helpful: sum('helpful'),
        unhelpful: sum('unhelpful'),
        answeredRate: answered + noContext > 0 ? Math.round((answered / (answered + noContext)) * 1000) / 10 : null,
      },
      daily: daily.map(({ date, messages, answered: a, noContext: n }) => ({ date, messages, answered: a, noContext: n })),
      fetchedAt,
    },
    questions: {
      days: num(questions.days) || 30,
      unanswered: normalizeGroups(questions.unanswered),
      unhelpful: normalizeGroups(questions.unhelpful),
    },
  };
}

/** Snapshot-Teil ohne Zahlen: Freigabe fehlt (not_linked) oder Charlotte nicht erreichbar (unavailable). */
export function emptyCharlotteData(
  status: 'not_linked' | 'unavailable',
  tenantId: string,
  fetchedAt: string,
): CharlotteDashboardData {
  return {
    status,
    tenantId,
    totals: { messages: 0, answered: 0, noContext: 0, conversations: 0, helpful: 0, unhelpful: 0, answeredRate: null },
    daily: [],
    fetchedAt,
  };
}

/** Darf ein gespeicherter Fragen-Eintrag noch gezeigt werden? fresh: ohne neuen Abruf; usable: als Ersatz bei Ausfall. */
export function questionsCacheState(fetchedAt: string | Date | null | undefined, now = Date.now()) {
  const time = fetchedAt ? new Date(fetchedAt).getTime() : NaN;
  if (!Number.isFinite(time)) return { fresh: false, usable: false };
  const ageHours = (now - time) / 3_600_000;
  return { fresh: ageHours < CHARLOTTE_QUESTIONS_TTL_HOURS, usable: ageHours < CHARLOTTE_QUESTIONS_MAX_AGE_HOURS };
}

/** Anzeigename des Chatbots: eigener Assistentenname, sonst „Charlotte“. */
export function charlotteAssistantName(data: Pick<CharlotteDashboardData, 'assistantName'> | undefined): string {
  return data?.assistantName?.trim() || 'Charlotte';
}
