import { generateText } from 'ai';
import { getAiModels, google } from '@/lib/ai-config';
import type { GenAiDisplacementItem, LandingPageQueries } from '@/lib/dashboard-shared';
import { DISPLACEMENT_FALLBACK_TIPS } from '@/lib/google/genai-displacement';

// DataMax formuliert pro Seite einen kurzen Tipp. Ein Aufruf für alle Seiten,
// beim Datenabgleich, damit die Tipps mit dem Dashboard zwischengespeichert werden.

const TIP_TIMEOUT_MS = 20_000;
/** Mehr Seiten zeigt der Abschnitt auch aufgeklappt kaum; schützt vor langen Prompts. */
const MAX_TIPS = 20;
const MAX_TIP_LENGTH = 280;

const INSTRUCTIONS = `Du bist DataMax, der Assistent im SEO-Dashboard DataPeak. Deine Leser sind Inhaber kleiner Unternehmen ohne SEO-Wissen.
Du bekommst Seiten einer Website mit einer Einstufung aus Search-Console-Zahlen:
- ai_displacement: Google zeigt die Seite öfter in seinen KI-Antworten, aus den normalen Ergebnissen wird seltener geklickt, die Platzierung ist gleich geblieben.
- ranking_drop: ähnlich, aber die Seite ist in Google nach unten gerutscht.
- ai_gain: Google zeigt die Seite öfter in KI-Antworten, und von dort kommen mehr Besucher.
Schreib für jede Seite genau einen Tipp, was der Inhaber an genau dieser Seite tun kann. Nutze den Pfad und die Suchbegriffe, um zu erraten, worum es auf der Seite geht, und nenn etwas Konkretes zu diesem Thema.
Worauf der Tipp zielt, hängt von der Einstufung ab:
- ai_displacement: Die Grundantwort liefert Googles KI schon. Mehr oder bessere Erklärungen helfen hier nicht. Der Tipp nennt etwas, das eine kurze KI-Antwort nicht ersetzen kann und für das sich ein Klick lohnt: eine Checkliste oder Vorlage zum Mitnehmen, einen Rechner, ein echtes Beispiel aus der eigenen Praxis, konkrete Kosten oder Fristen, eine persönliche Einschätzung des Einzelfalls oder einen direkten Kontakt.
- ranking_drop: Der Tipp nennt, was die Seite wieder aktueller oder vollständiger macht, etwa veraltete Angaben erneuern oder offene Fragen der Suchenden beantworten.
- ai_gain: Besucher kommen bereits aus der KI-Antwort. Der Tipp nennt, wie sie auf der Seite schnell den nächsten Schritt machen, etwa anrufen, einen Termin buchen oder eine Anfrage senden.
Schlecht, weil zu allgemein: „Ergänzen Sie aktuelle Tipps, damit Suchende bei Ihnen die besten Antworten finden.“
Gut für ai_displacement: „Bieten Sie eine Checkliste an, was nach einem Wildunfall für die Versicherung zu tun ist, und Ihre Telefonnummer für eine schnelle Ersteinschätzung.“
Regeln: Sie-Form, ein Satz, höchstens 30 Wörter, Alltagssprache, keine Fachbegriffe wie CTR, SERP, Snippet oder Ranking. Keine Versprechen, keine Zahlen erfinden, keine Ursache als Tatsache darstellen. Wiederhole nicht bei jeder Seite denselben Vorschlag.
Antworte nur mit JSON in dieser Form: [{"page": "<URL wie geliefert>", "tip": "<Tipp>"}]`;

function pathOf(page: string): string {
  try {
    const path = new URL(page).pathname;
    return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
  } catch {
    return page;
  }
}

function buildPrompt(items: GenAiDisplacementItem[], queries: LandingPageQueries, domain?: string | null): string {
  const pages = items.map((item) => ({
    page: item.page,
    kind: item.kind,
    searchTerms: (queries[pathOf(item.page)] ?? []).slice(0, 5).map((entry) => entry.query),
  }));
  return `${domain ? `Website: ${domain}\n` : ''}Seiten:\n${JSON.stringify(pages, null, 2)}`;
}

export function parseTips(text: string): Map<string, string> {
  const tips = new Map<string, string>();
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start < 0 || end <= start) return tips;
  try {
    const parsed: unknown = JSON.parse(text.slice(start, end + 1));
    if (!Array.isArray(parsed)) return tips;
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue;
      const { page, tip } = entry as { page?: unknown; tip?: unknown };
      if (typeof page !== 'string' || typeof tip !== 'string') continue;
      const cleaned = tip.replace(/[*#_`]/g, '').replace(/\s+/g, ' ').trim();
      if (cleaned) tips.set(page, cleaned.slice(0, MAX_TIP_LENGTH));
    }
  } catch {
    // Ungültiges JSON: feste Texte nutzen.
  }
  return tips;
}

/** Hängt an jede Seite einen Tipp: von DataMax, sonst den festen Text der Einstufung. */
export async function addDisplacementTips(
  items: GenAiDisplacementItem[],
  queries: LandingPageQueries,
  domain?: string | null,
): Promise<GenAiDisplacementItem[]> {
  if (items.length === 0) return items;
  const forAi = items.slice(0, MAX_TIPS);
  let tips = new Map<string, string>();

  if (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    const { primary, fallback } = await getAiModels();
    for (const model of primary === fallback ? [primary] : [primary, fallback]) {
      try {
        const { text } = await generateText({
          model: google(model),
          instructions: INSTRUCTIONS,
          prompt: buildPrompt(forAi, queries, domain),
          temperature: 0.4,
          maxOutputTokens: 1500,
          abortSignal: AbortSignal.timeout(TIP_TIMEOUT_MS),
        });
        tips = parseTips(text);
        if (tips.size > 0) break;
      } catch (error) {
        console.warn(`[KI-Verdrängung] Tipps mit ${model} fehlgeschlagen:`, error instanceof Error ? error.message : error);
      }
    }
  }

  return items.map((item) => ({ ...item, tip: tips.get(item.page) ?? DISPLACEMENT_FALLBACK_TIPS[item.kind] }));
}
