// src/lib/fragen-kreislauf/analyze.ts
// KI-Abgleich: offene Chat-Fragen zu Themen bündeln und passende Suchanfragen zuordnen.
// Die KI bekommt nur maskierte Fragetexte, Suchanfragen (ohne Personenbezug) und bestehende Thementitel;
// sie liefert Titel, Keyword, Einordnung (Angebot oder Information), einen Satz Empfehlung und Indizes.
// Welche der vier Empfehlungen das Widget zeigt und alle Zahlen rechnet DataPeak selbst (logic.ts).
import { generateObject } from 'ai';
import { z } from 'zod';
import { getAiModels, google } from '@/lib/ai-config';
import { logger } from '@/lib/logger';
import type { CharlotteQuestionGroup } from '@/lib/charlotte/types';
import { MAX_TOPICS, parseAnalysis, type ParsedAnalysisTopic } from './analysis-parse';
import type { GscQueryRow } from './logic';

/** So viele Suchanfragen bekommt die KI höchstens (nach Einblendungen) */
export const MAX_PROMPT_QUERIES = 400;

const AnalysisSchema = z.object({
  topics: z
    .array(
      z.object({
        existingTopicId: z.string().nullable().describe('ID eines bestehenden Themas, wenn es dasselbe Thema ist, sonst null'),
        title: z.string().describe('Kurzer Thementitel auf Deutsch, 2–7 Wörter, ohne Anführungszeichen'),
        keyword: z.string().nullable().describe('Haupt-Keyword für eine Seite zu diesem Thema, klein geschrieben, sonst null'),
        kind: z
          .enum(['angebot', 'info'])
          .describe('angebot: fragt nach einer Leistung, Zeit, Region, Sprache o. Ä., die der Betrieb vielleicht nicht anbietet; info: Information, die auf die Website gehört'),
        advice: z.string().describe('Ein bis zwei kurze Sätze in Sie-Form, was der Betrieb tun kann. Ohne Zahlen, ohne Fachbegriffe.'),
        chatGroupIndices: z.array(z.number().int()).describe('Indizes der Chat-Fragen, die zu diesem Thema gehören'),
        queryIndices: z.array(z.number().int()).describe('Indizes der Suchanfragen mit derselben Suchabsicht'),
      }),
    )
    .max(MAX_TOPICS),
});

const INSTRUCTIONS = `Du ordnest Fragen, die Besucher einem Website-Chatbot gestellt haben und die er nicht oder nicht hilfreich beantworten konnte, zu Themen und gleichst sie mit Google-Suchanfragen derselben Website ab.

Regeln:
- Bilde höchstens ${MAX_TOPICS} Themen. Jede Chat-Frage gehört zu höchstens einem Thema.
- Lass Smalltalk, Tests, Beschwerden ohne Sachfrage und unverständliche Eingaben weg.
- Fasse Fragen mit derselben Absicht zusammen, auch wenn sie anders formuliert sind.
- Gehört ein Thema zu einem bestehenden Thema aus der Liste, gib dessen ID als existingTopicId an und behalte den Titel möglichst bei.
- Ordne nur Suchanfragen zu, die eindeutig dieselbe Frage oder dasselbe Anliegen betreffen. Lieber keine als eine unpassende Suchanfrage.
- Organisatorisches wie Öffnungszeiten, Parken oder Termine ist ein eigenes Thema, auch ohne passende Suchanfrage.
- kind = "angebot", wenn Kunden nach etwas fragen, das der Betrieb möglicherweise gar nicht anbietet: Öffnungszeiten am Wochenende, eine Region, eine Sprache, eine Leistung, ein Produkt, eine Zahlungsart. Sonst "info".
- advice: ein bis zwei kurze Sätze für einen Inhaber ohne Marketing-Kenntnisse, in Sie-Form. Bei "angebot": anregen zu prüfen, ob sich das anbieten lässt, und es dann auf der Website zu sagen. Bei "info": sagen, welche Antwort auf der Website fehlt und wo sie hinpasst (z. B. Leistungsseite, Kontaktseite, Preise).
- Im advice keine Zahlen, keine Fachbegriffe (kein SEO, Keyword, Landingpage, Ranking) und keine Behauptungen darüber, was heute auf der Website steht.
- Titel, Keyword und advice auf Deutsch.
- Verwende genau die Indizes aus den Listen. Erfinde keine Zahlen.`;

export interface AnalysisInput {
  domain: string | null;
  chatGroups: CharlotteQuestionGroup[];
  queries: GscQueryRow[];
  existingTopics: { id: string; title: string; keyword: string | null }[];
}

function pathOf(url: string) {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

function buildPrompt(input: AnalysisInput) {
  const chat = input.chatGroups.map((group, index) => `${index}: "${group.text}" (${group.count}×)`).join('\n');
  const queries = input.queries
    .map((row, index) => `${index}: "${row.query}" → ${pathOf(row.page)} (Einblendungen ${row.impressions}, Pos. ${Math.round(row.position)})`)
    .join('\n');
  const existing = input.existingTopics.length
    ? input.existingTopics.map((topic) => `${topic.id}: ${topic.title}${topic.keyword ? ` (${topic.keyword})` : ''}`).join('\n')
    : '(keine)';
  return [
    `Website: ${input.domain ?? '(unbekannt)'}`,
    '',
    'Bestehende Themen:',
    existing,
    '',
    'Chat-Fragen ohne Antwort (letzte 30 Tage):',
    chat,
    '',
    'Google-Suchanfragen (letzte 28 Tage):',
    queries || '(keine)',
  ].join('\n');
}

/** Themen aus der KI; wirft bei Ausfall beider Modelle */
export async function analyzeTopics(input: AnalysisInput): Promise<ParsedAnalysisTopic[]> {
  const queries = input.queries.slice(0, MAX_PROMPT_QUERIES);
  const prompt = buildPrompt({ ...input, queries });
  const models = await getAiModels();
  let lastError: unknown;
  for (const modelId of [models.primary, models.fallback]) {
    try {
      const result = await generateObject({
        model: google(modelId),
        schema: AnalysisSchema,
        instructions: INSTRUCTIONS,
        prompt,
        temperature: 0.1,
      });
      return parseAnalysis(result.object, {
        chatGroupCount: input.chatGroups.length,
        queryCount: queries.length,
        existingTopicIds: input.existingTopics.map((topic) => topic.id),
      });
    } catch (error) {
      lastError = error;
      logger.warn(`[Fragen-Kreislauf] Abgleich mit ${modelId} fehlgeschlagen`, error);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('KI-Abgleich fehlgeschlagen');
}
