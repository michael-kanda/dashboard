// src/lib/fragen-kreislauf/analysis-parse.ts
// Prüft die Antwort der KI beim Themen-Abgleich, ohne Netz (testbar).
// Die KI liefert nur Titel, Keyword, Pfadvorschlag und Indizes; alle Zahlen rechnet DataPeak selbst.

export interface RawAnalysisTopic {
  existingTopicId?: string | null;
  title?: string;
  keyword?: string | null;
  suggestedPath?: string | null;
  chatGroupIndices?: number[];
  queryIndices?: number[];
}

export interface ParsedAnalysisTopic {
  existingTopicId: string | null;
  title: string;
  keyword: string | null;
  suggestedPath: string | null;
  chatGroupIndices: number[];
  queryIndices: number[];
}

const MAX_TEXT = 80;
export const MAX_TOPICS = 15;

function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
  return text || null;
}

/** Pfadvorschlag vereinheitlichen: /abschnitt/seite/; ohne brauchbaren Pfad null */
export function normalizeSuggestedPath(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let path = value.trim().toLowerCase();
  path = path.replace(/^https?:\/\/[^/]+/, '');
  path = path.replace(/[?#].*$/, '');
  path = path.replace(/[^a-z0-9äöüß/-]/g, '-').replace(/-+/g, '-').replace(/\/+/g, '/');
  path = path.split('/').map((part) => part.replace(/^-|-$/g, '')).filter(Boolean).join('/');
  if (!path) return null;
  return `/${path}/`.slice(0, 120);
}

function pickIndices(values: unknown, size: number, used: Set<number>): number[] {
  if (!Array.isArray(values)) return [];
  const picked: number[] = [];
  for (const value of values) {
    if (!Number.isInteger(value) || value < 0 || value >= size || used.has(value)) continue;
    used.add(value);
    picked.push(value);
  }
  return picked;
}

export function parseAnalysis(
  raw: { topics?: RawAnalysisTopic[] } | null | undefined,
  context: { chatGroupCount: number; queryCount: number; existingTopicIds: string[] },
): ParsedAnalysisTopic[] {
  const known = new Set(context.existingTopicIds);
  const usedTopicIds = new Set<string>();
  const usedGroups = new Set<number>();
  const usedQueries = new Set<number>();
  const result: ParsedAnalysisTopic[] = [];
  for (const topic of raw?.topics ?? []) {
    if (result.length >= MAX_TOPICS) break;
    const title = cleanText(topic.title);
    if (!title) continue;
    const chatGroupIndices = pickIndices(topic.chatGroupIndices, context.chatGroupCount, usedGroups);
    if (chatGroupIndices.length === 0) continue;
    const queryIndices = pickIndices(topic.queryIndices, context.queryCount, usedQueries);
    let existingTopicId: string | null = null;
    if (typeof topic.existingTopicId === 'string' && known.has(topic.existingTopicId) && !usedTopicIds.has(topic.existingTopicId)) {
      existingTopicId = topic.existingTopicId;
      usedTopicIds.add(existingTopicId);
    }
    result.push({
      existingTopicId,
      title,
      keyword: cleanText(topic.keyword),
      suggestedPath: normalizeSuggestedPath(topic.suggestedPath),
      chatGroupIndices,
      queryIndices,
    });
  }
  return result;
}
