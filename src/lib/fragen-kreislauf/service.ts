// src/lib/fragen-kreislauf/service.ts
// Ablauf des Fragen-Kreislaufs für ein Projekt:
// 1. Offene Charlotte-Fragen laden (nur angemeldete Nutzer, nie Gastlinks).
// 2. Höchstens einmal am Tag – und nur, wenn sich die Fragen geändert haben (sonst wöchentlich) –
//    Fragen mit Suchanfragen der Search Console abgleichen (KI) und das Ergebnis speichern.
// 3. 30 Tage nach „Habe ich umgesetzt“ den Vorher-nachher-Vergleich rechnen (Chat-Fragen, Google-Besucher).
// Der erste Abgleich läuft sofort, spätere im Hintergrund (refresh), damit das Widget nicht wartet.
import crypto from 'node:crypto';
import { getCharlotteQuestions } from '@/lib/charlotte/questions-service';
import type { CharlotteQuestionGroup, CharlotteQuestions } from '@/lib/charlotte/types';
import { logger } from '@/lib/logger';
import { getErrorMessage } from '@/lib/errors';
import { analyzeTopics } from './analyze';
import { fetchQueryRows, fetchQueryTotals, fetchSiteTotals } from './gsc';
import {
  addDays,
  buildEffect,
  buildSummary,
  effectWindows,
  isEffectDue,
  sortTopics,
  toTopic,
  type GscQueryRow,
} from './logic';
import {
  FragenKreislaufMigrationError,
  applyRetention,
  assignedCaretakerEmails,
  finishRun,
  loadRun,
  loadSiteUrl,
  loadTopics,
  saveAnalysis,
  saveEffect,
  tryStartRun,
  type StoredTopic,
  type TopicWrite,
} from './repository';
import type { FragenKreislaufResponse } from './types';

const MIN_HOURS_BETWEEN_RUNS = 24;
const MAX_DAYS_WITHOUT_RUN = 7;
const MAX_CHAT_GROUPS = 50;
const MAX_QUERIES_PER_TOPIC = 8;
const MAX_EFFECTS_PER_CALL = 3;

export interface FragenKreislaufResult {
  response: FragenKreislaufResponse;
  /** Im Hintergrund auszuführen (Abgleich, Wirkung); fehlt, wenn nichts zu tun ist */
  refresh?: () => Promise<void>;
}

/** Ohne Antwort und nicht hilfreich zusammen, gleiche Texte addiert */
export function collectChatGroups(questions: CharlotteQuestions): CharlotteQuestionGroup[] {
  const merged = new Map<string, CharlotteQuestionGroup>();
  for (const group of [...questions.unanswered.groups, ...questions.unhelpful.groups]) {
    const key = group.text.trim().toLowerCase();
    const existing = merged.get(key);
    if (existing) existing.count += group.count;
    else merged.set(key, { ...group, pages: [...group.pages] });
  }
  return [...merged.values()].sort((a, b) => b.count - a.count).slice(0, MAX_CHAT_GROUPS);
}

function hashGroups(groups: CharlotteQuestionGroup[]): string {
  const text = groups.map((group) => `${group.text}|${group.count}`).sort().join('\n');
  return crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
}

function needsAnalysis(run: { inputHash: string | null; analyzedAt: string | null; running: boolean } | null, hash: string, now: number) {
  if (run?.running) return false;
  if (!run?.analyzedAt) return true;
  const ageHours = (now - Date.parse(run.analyzedAt)) / 3_600_000;
  if (ageHours < MIN_HOURS_BETWEEN_RUNS) return false;
  return run.inputHash !== hash || ageHours >= MAX_DAYS_WITHOUT_RUN * 24;
}

async function runAnalysis(projectId: string, groups: CharlotteQuestionGroup[], hash: string): Promise<void> {
  if (!(await tryStartRun(projectId))) return;
  try {
    if (groups.length === 0) {
      await saveAnalysis(projectId, []);
      await finishRun(projectId, hash, null);
      return;
    }
    const { siteUrl, domain } = await loadSiteUrl(projectId);
    let queries: GscQueryRow[] = [];
    if (siteUrl) {
      const today = new Date().toISOString().slice(0, 10);
      try {
        queries = await fetchQueryRows(siteUrl, addDays(today, -29), addDays(today, -2));
      } catch (error) {
        // Ohne Suchdaten trotzdem bündeln; die Empfehlung fällt dann auf „Website ergänzen“ oder „Angebot prüfen“
        logger.warn(`[Fragen-Kreislauf] Search Console für ${projectId} nicht abrufbar`, error);
      }
    }
    const stored = await loadTopics(projectId);
    const parsed = await analyzeTopics({
      domain,
      chatGroups: groups,
      queries,
      existingTopics: stored.map((topic) => ({ id: topic.id, title: topic.title, keyword: topic.keyword })),
    });
    const writes: TopicWrite[] = parsed.map((topic) => {
      const chat = topic.chatGroupIndices.map((index) => groups[index]).sort((a, b) => b.count - a.count);
      return {
        existingTopicId: topic.existingTopicId,
        title: topic.title,
        keyword: topic.keyword,
        askKind: topic.kind,
        advice: topic.advice,
        chatQuote: chat[0].text,
        chatQuestions: chat.slice(0, 5).map((group) => group.text),
        chatCount: chat.reduce((sum, group) => sum + group.count, 0),
        queries: topic.queryIndices
          .map((index) => queries[index])
          .sort((a, b) => b.impressions - a.impressions)
          .slice(0, MAX_QUERIES_PER_TOPIC),
      };
    });
    await saveAnalysis(projectId, writes);
    await finishRun(projectId, hash, null);
  } catch (error) {
    logger.warn(`[Fragen-Kreislauf] Abgleich für ${projectId} fehlgeschlagen`, error);
    await finishRun(projectId, null, getErrorMessage(error)).catch(() => undefined);
  }
}

async function computeDueEffects(projectId: string, topics: StoredTopic[]): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const due = topics
    .filter((topic) => topic.implementedAt && !topic.effect && topic.storedStage !== 'erledigt' && isEffectDue(topic.implementedAt, today))
    .slice(0, MAX_EFFECTS_PER_CALL);
  if (due.length === 0) return;
  const { siteUrl } = await loadSiteUrl(projectId);
  for (const topic of due) {
    if (!topic.implementedAt) continue;
    try {
      const windows = effectWindows(topic.implementedAt);
      const queries = [...new Set(topic.queries.map((row) => row.query))];
      // Ohne Search Console oder passende Suchanfragen zählt nur der Chat
      const google =
        siteUrl && queries.length > 0
          ? await Promise.all([
              fetchQueryTotals(siteUrl, queries, windows.before.from, windows.before.to),
              fetchQueryTotals(siteUrl, queries, windows.after.from, windows.after.to),
            ]).then(([before, after]) => ({ before: before.clicks, after: after.clicks }))
          : null;
      // Gesamttrend der Website ist nur Einordnung; fehlt er, wird die Wirkung trotzdem gespeichert
      const site =
        siteUrl && google
          ? await Promise.all([
              fetchSiteTotals(siteUrl, windows.before.from, windows.before.to),
              fetchSiteTotals(siteUrl, windows.after.from, windows.after.to),
            ])
              .then(([before, after]) => ({ beforeClicks: before.clicks, afterClicks: after.clicks }))
              .catch(() => null)
          : null;
      const effect = buildEffect({
        implementedAt: topic.implementedAt,
        chatBefore: topic.baselineChatCount ?? topic.chatCount,
        chatAfter: topic.chatCount,
        google,
        site,
      });
      await saveEffect(projectId, topic.id, effect);
    } catch (error) {
      logger.warn(`[Fragen-Kreislauf] Wirkung für Thema ${topic.id} nicht berechenbar`, error);
    }
  }
}

async function buildResponse(projectId: string, options: { refreshing: boolean }): Promise<FragenKreislaufResponse> {
  const [stored, run, caretakers] = await Promise.all([loadTopics(projectId), loadRun(projectId), assignedCaretakerEmails(projectId)]);
  const topics = sortTopics(stored.map(toTopic));
  return {
    status: 'available',
    data: { days: 30, summary: buildSummary(topics), topics, canHandOver: caretakers.length > 0 },
    analyzedAt: run?.analyzedAt ?? null,
    refreshing: options.refreshing || Boolean(run?.running),
  };
}

export async function getFragenKreislauf(projectId: string, options: { isAdmin: boolean }): Promise<FragenKreislaufResult> {
  try {
    const questions = await getCharlotteQuestions(projectId);
    if (questions.status === 'not_configured' || questions.status === 'not_linked') {
      return { response: { status: 'unavailable', message: 'Für dieses Projekt ist kein Chatbot freigegeben.' } };
    }

    const [run, stored] = await Promise.all([loadRun(projectId), loadTopics(projectId)]);
    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);
    // Ist Charlotte gerade nicht erreichbar, bleibt der gespeicherte Stand stehen (kein neuer Abgleich)
    const groups = questions.status === 'available' ? collectChatGroups(questions.questions) : null;
    const hash = groups ? hashGroups(groups) : null;
    const pending = groups && hash && needsAnalysis(run, hash, now) ? { groups, hash } : null;
    const effectsDue = stored.some(
      (topic) => topic.implementedAt && !topic.effect && topic.storedStage !== 'erledigt' && isEffectDue(topic.implementedAt, today),
    );

    // Erster Abgleich: sofort, damit das Widget nicht leer bleibt
    if (pending && !run?.analyzedAt) {
      await runAnalysis(projectId, pending.groups, pending.hash);
      return { response: await buildResponse(projectId, { refreshing: false }) };
    }

    const refresh =
      pending || effectsDue
        ? async () => {
            if (pending) await runAnalysis(projectId, pending.groups, pending.hash);
            await computeDueEffects(projectId, await loadTopics(projectId));
            await applyRetention(projectId);
          }
        : undefined;
    return { response: await buildResponse(projectId, { refreshing: Boolean(pending) }), refresh };
  } catch (error) {
    if (error instanceof FragenKreislaufMigrationError) {
      return { response: { status: 'unavailable', message: options.isAdmin ? error.message : 'Diese Auswertung ist gerade nicht verfügbar.' } };
    }
    throw error;
  }
}
