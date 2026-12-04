// src/lib/fragen-kreislauf/analysis-parse.ts
// Prüft die Antwort der KI beim Themen-Abgleich, ohne Netz (testbar).
// Die KI liefert Titel, Keyword, Einordnung (Angebot oder Information), einen Satz Empfehlung und Indizes;
// alle Zahlen rechnet DataPeak selbst. Eine Empfehlung mit Ziffern wird verworfen (keine erfundenen Zahlen).
import type { FragenKreislaufAskKind } from './types';

export interface RawAnalysisTopic {
  existingTopicId?: string | null;
  title?: string;
  keyword?: string | null;
  kind?: string | null;
  advice?: string | null;
  chatGroupIndices?: number[];
  queryIndices?: number[];
}

export interface ParsedAnalysisTopic {
  existingTopicId: string | null;
  title: string;
  keyword: string | null;
  kind: FragenKreislaufAskKind;
  advice: string | null;
  chatGroupIndices: number[];
  queryIndices: number[];
}

const MAX_TEXT = 80;
const MAX_ADVICE = 240;
export const MAX_TOPICS = 15;

function cleanText(value: unknown, max = MAX_TEXT): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/g, ' ').trim().slice(0, max);
  return text || null;
}

/** Ein bis zwei Sätze ohne Ziffern; sonst null (das Widget nimmt dann einen festen Satz) */
export function cleanAdvice(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/g, ' ').trim();
  if (!text || text.length > MAX_ADVICE || /\d/.test(text)) return null;
  return /[.!?]$/.test(text) ? text : `${text}.`;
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
      kind: topic.kind === 'angebot' ? 'angebot' : 'info',
      advice: cleanAdvice(topic.advice),
      chatGroupIndices,
      queryIndices,
    });
  }
  return result;
}
