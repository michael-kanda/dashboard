import type {
  GenAiDisplacementData,
  GenAiDisplacementItem,
  GenAiDisplacementKind,
  GoogleGenAiBreakdownItem,
} from '../dashboard-shared';

// KI-Verdrängungs-Check: reine Rechenlogik ohne Netz, damit sie sich testen lässt.
// Die normalen Zahlen der Search Console (scope overall) enthalten AI Overviews und
// AI Mode schon. „Klassisch“ heißt hier deshalb immer: Gesamt minus KI-Antworten.

/** Schwellen, ab denen eine Seite genug Daten für eine Aussage hat. */
export const DISPLACEMENT_THRESHOLDS = {
  /** Mindestens so viele normale Einblendungen in beiden Zeiträumen. */
  minClassicImpressions: 100,
  /** Mindestens so viele KI-Einblendungen im aktuellen Zeitraum. */
  minGenAiImpressions: 30,
  /** KI-Einblendungen mindestens um diesen Faktor gestiegen. */
  minGenAiGrowth: 1.5,
  /** Normale Klickrate höchstens dieser Anteil vom Vorzeitraum (also um 20 % gefallen). */
  maxCtrRatio: 0.8,
  /** Normale Einblendungen mindestens dieser Anteil vom Vorzeitraum, sonst wird schlicht weniger gesucht. */
  minDemandRatio: 0.7,
  /** Position darf sich um höchstens so viele Plätze verschlechtern, sonst ist es ein Ranking-Thema. */
  maxPositionLoss: 1,
  /** Für „KI bringt Besucher“: mindestens so viele KI-Klicks und so viele mehr als vorher. */
  minGenAiClicks: 5,
  minGenAiClickGain: 3,
} as const;

/** Google liefert pro Abfrage höchstens so viele Seiten; fehlt eine Seite in einer vollen Liste, ist ihr Wert unbekannt. */
export const GENAI_PAGE_ROW_LIMIT = 100;

export interface PageTotals {
  clicks: number;
  impressions: number;
  position: number;
}

const KIND_ORDER: Record<GenAiDisplacementKind, number> = {
  ai_displacement: 0,
  ranking_drop: 1,
  ai_gain: 2,
};

function grewEnough(now: number, previous: number): boolean {
  if (now < DISPLACEMENT_THRESHOLDS.minGenAiImpressions) return false;
  return previous <= 0 || now >= previous * DISPLACEMENT_THRESHOLDS.minGenAiGrowth;
}

function lookupPrevious(
  previous: Map<string, GoogleGenAiBreakdownItem>,
  previousListFull: boolean,
  page: string,
): GoogleGenAiBreakdownItem | null {
  const hit = previous.get(page);
  if (hit) return hit;
  // In einer vollen Liste kann die Seite knapp herausgefallen sein: Wert unbekannt.
  return previousListFull ? null : { key: page, impressions: 0, clicks: 0 };
}

/**
 * Seiten, für die sich die normalen Zahlen abzurufen lohnen: KI-Einblendungen
 * deutlich gestiegen. Spart Abfragen bei Google.
 */
export function selectDisplacementCandidates(
  currentPages: readonly GoogleGenAiBreakdownItem[],
  previousPages: readonly GoogleGenAiBreakdownItem[],
): string[] {
  const previous = new Map(previousPages.map((item) => [item.key, item]));
  const previousListFull = previousPages.length >= GENAI_PAGE_ROW_LIMIT;
  return currentPages
    .filter((item) => {
      const before = lookupPrevious(previous, previousListFull, item.key);
      return before !== null && grewEnough(item.impressions, before.impressions);
    })
    .map((item) => item.key);
}

function classify(item: Omit<GenAiDisplacementItem, 'kind' | 'tip'>): GenAiDisplacementKind | null {
  const t = DISPLACEMENT_THRESHOLDS;
  if (item.classicImpressions < t.minClassicImpressions || item.classicImpressionsPrevious < t.minClassicImpressions) {
    return null;
  }
  if (!grewEnough(item.genAiImpressions, item.genAiImpressionsPrevious)) return null;

  const demandHeld = item.classicImpressions >= item.classicImpressionsPrevious * t.minDemandRatio;
  const ctrFell = item.classicCtrPrevious > 0 && item.classicCtr <= item.classicCtrPrevious * t.maxCtrRatio;
  // Position: kleinere Zahl ist besser. 0 heißt „keine Angabe“.
  const hasPosition = item.position > 0 && item.positionPrevious > 0;
  const positionLoss = hasPosition ? item.position - item.positionPrevious : 0;

  if (demandHeld && ctrFell && hasPosition) {
    return positionLoss <= t.maxPositionLoss ? 'ai_displacement' : 'ranking_drop';
  }

  const clickGain = item.genAiClicks - item.genAiClicksPrevious;
  if (
    item.genAiClicks >= t.minGenAiClicks
    && clickGain >= t.minGenAiClickGain
    && (item.genAiClicksPrevious <= 0 || item.genAiClicks >= item.genAiClicksPrevious * t.minGenAiGrowth)
  ) {
    return 'ai_gain';
  }
  return null;
}

/** Wie viele normale Klicks die gesunkene Klickrate ungefähr kostet; für die Reihenfolge. */
function lostClassicClicks(item: GenAiDisplacementItem): number {
  return item.classicImpressions * Math.max(0, item.classicCtrPrevious - item.classicCtr);
}

function sortScore(item: GenAiDisplacementItem): number {
  return item.kind === 'ai_gain' ? item.genAiClicks - item.genAiClicksPrevious : lostClassicClicks(item);
}

/**
 * Vergleicht pro Seite die Nennungen in KI-Antworten mit den normalen Suchergebnissen.
 * `overall*` sind die Gesamtzahlen der Search Console (inklusive KI-Antworten).
 */
export function buildGenAiDisplacement(input: {
  genAiPages: readonly GoogleGenAiBreakdownItem[];
  genAiPagesPrevious: readonly GoogleGenAiBreakdownItem[];
  overall: ReadonlyMap<string, PageTotals>;
  overallPrevious: ReadonlyMap<string, PageTotals>;
}): GenAiDisplacementData {
  const previous = new Map(input.genAiPagesPrevious.map((item) => [item.key, item]));
  const previousListFull = input.genAiPagesPrevious.length >= GENAI_PAGE_ROW_LIMIT;
  const items: GenAiDisplacementItem[] = [];
  let checkedPages = 0;

  for (const current of input.genAiPages) {
    const before = lookupPrevious(previous, previousListFull, current.key);
    const total = input.overall.get(current.key);
    const totalBefore = input.overallPrevious.get(current.key);
    if (!before || !total || !totalBefore) continue;

    const genAiClicks = current.clicks ?? 0;
    const genAiClicksPrevious = before.clicks ?? 0;
    const classicImpressions = Math.max(0, total.impressions - current.impressions);
    const classicImpressionsPrevious = Math.max(0, totalBefore.impressions - before.impressions);
    const classicClicks = Math.max(0, total.clicks - genAiClicks);
    const classicClicksPrevious = Math.max(0, totalBefore.clicks - genAiClicksPrevious);

    const base = {
      page: current.key,
      genAiImpressions: current.impressions,
      genAiImpressionsPrevious: before.impressions,
      genAiClicks,
      genAiClicksPrevious,
      classicImpressions,
      classicImpressionsPrevious,
      classicCtr: classicImpressions > 0 ? classicClicks / classicImpressions : 0,
      classicCtrPrevious: classicImpressionsPrevious > 0 ? classicClicksPrevious / classicImpressionsPrevious : 0,
      position: total.position,
      positionPrevious: totalBefore.position,
    };
    if (classicImpressions >= DISPLACEMENT_THRESHOLDS.minClassicImpressions
      && classicImpressionsPrevious >= DISPLACEMENT_THRESHOLDS.minClassicImpressions) {
      checkedPages += 1;
    }

    const kind = classify(base);
    if (kind) items.push({ ...base, kind });
  }

  items.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || sortScore(b) - sortScore(a));
  return { items, checkedPages };
}

/** Fester Text, falls DataMax keinen eigenen Tipp liefern konnte. */
export const DISPLACEMENT_FALLBACK_TIPS: Record<GenAiDisplacementKind, string> = {
  ai_displacement: 'Bieten Sie auf der Seite etwas, das eine kurze KI-Antwort nicht ersetzt, etwa ein Beispiel aus Ihrer Praxis, eine Checkliste oder einen direkten Kontakt.',
  ranking_drop: 'Prüfen Sie, ob die Seite noch aktuell ist und die Fragen Ihrer Besucher vollständig beantwortet.',
  ai_gain: 'Sorgen Sie dafür, dass Besucher von dieser Seite aus leicht Kontakt aufnehmen können.',
};

/** Zeilen für KI-Prompts (DataMax-Chat, Monatsbericht); leer, wenn es nichts zu sagen gibt. */
export function displacementPromptLines(data: GenAiDisplacementData | null | undefined, limit = 5): string[] {
  if (!data?.items.length) return [];
  const percent = (value: number) => `${(value * 100).toFixed(1).replace('.', ',')} %`;
  const label: Record<GenAiDisplacementKind, string> = {
    ai_displacement: 'vermutlich KI-Verdrängung',
    ranking_drop: 'eher Platzierung gesunken',
    ai_gain: 'KI bringt mehr Besucher',
  };
  return data.items.slice(0, limit).map((item) => {
    const parts = [
      `KI-Einblendungen ${item.genAiImpressionsPrevious} → ${item.genAiImpressions}`,
      item.kind === 'ai_gain'
        ? `KI-Klicks ${item.genAiClicksPrevious} → ${item.genAiClicks}`
        : `normale Klickrate ${percent(item.classicCtrPrevious)} → ${percent(item.classicCtr)}`,
      `Position ${item.positionPrevious.toFixed(1).replace('.', ',')} → ${item.position.toFixed(1).replace('.', ',')}`,
    ];
    return `${item.page}: ${label[item.kind]} (${parts.join(', ')})`;
  });
}
