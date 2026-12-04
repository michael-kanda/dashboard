// src/lib/fragen-kreislauf/repository.ts
// Datenbank-Zugriffe des Fragen-Kreislaufs (Migrationen 022 und 023). Fehlt eine Migration, wirft
// FragenKreislaufMigrationError; der Dienst zeigt dann einen Hinweis statt eines Fehlers.
import { sql } from '@vercel/postgres';
import type { FragenKreislaufAskKind, FragenKreislaufEffect, FragenKreislaufStoredStage } from './types';
import { CHAT_TEXT_RETENTION_DAYS, type GscQueryRow, type StoredTopicView } from './logic';

export const FRAGEN_KREISLAUF_MIGRATION_HINT =
  'Der Fragen-Kreislauf ist noch nicht eingerichtet: Bitte zuerst "npm run db:migrate" ausführen (Migrationen 022 und 023).';

export class FragenKreislaufMigrationError extends Error {
  constructor() {
    super(FRAGEN_KREISLAUF_MIGRATION_HINT);
  }
}

// 42P01: Tabelle fehlt (022), 42703: Spalte fehlt (023)
const isMissingTableError = (error: unknown) =>
  typeof error === 'object' && error !== null && ['42P01', '42703'].includes(String((error as { code?: unknown }).code));

async function guard<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (isMissingTableError(error)) throw new FragenKreislaufMigrationError();
    throw error;
  }
}

/** Ausgeblendete Themen bleiben so lange erhalten, damit der Abgleich sie wiedererkennt */
const DISMISSED_RETENTION_DAYS = 90;

export interface StoredTopic extends StoredTopicView {
  baselineChatCount: number | null;
  lastSeenAt: string;
}

function iso(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function isoDate(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    // DATE-Spalten kommen als lokale Mitternacht; Kalendertag ohne Zeitzonenversatz
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(value).slice(0, 10);
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export async function loadTopics(projectId: string): Promise<StoredTopic[]> {
  return guard(async () => {
    const { rows } = await sql`
      SELECT id, title, keyword, chat_quote, chat_questions, chat_count, queries, ask_kind, advice, stage,
        handed_over_at, published_at, baseline, effect, last_seen_at
      FROM fragen_kreislauf_topics
      WHERE project_id = ${projectId}::uuid
      ORDER BY created_at
    `;
    return rows.map((row) => ({
      id: String(row.id),
      title: String(row.title),
      keyword: row.keyword ? String(row.keyword) : null,
      chatQuote: row.chat_quote ? String(row.chat_quote) : null,
      chatQuestions: asArray<string>(row.chat_questions).filter((text) => typeof text === 'string'),
      chatCount: Number(row.chat_count) || 0,
      queries: asArray<GscQueryRow>(row.queries),
      askKind: row.ask_kind === 'angebot' || row.ask_kind === 'info' ? (row.ask_kind as FragenKreislaufAskKind) : null,
      advice: row.advice ? String(row.advice) : null,
      storedStage: String(row.stage) as FragenKreislaufStoredStage,
      handedOverAt: iso(row.handed_over_at),
      implementedAt: isoDate(row.published_at),
      effect: (row.effect as FragenKreislaufEffect | null) ?? null,
      baselineChatCount: row.baseline && typeof row.baseline === 'object' ? Number((row.baseline as { chatCount?: unknown }).chatCount ?? 0) : null,
      lastSeenAt: iso(row.last_seen_at) ?? new Date().toISOString(),
    }));
  });
}

export interface TopicWrite {
  existingTopicId: string | null;
  title: string;
  keyword: string | null;
  askKind: FragenKreislaufAskKind;
  advice: string | null;
  chatQuote: string;
  chatQuestions: string[];
  chatCount: number;
  queries: GscQueryRow[];
}

/** Ergebnis eines Abgleichs speichern: gefundene Themen aktualisieren oder anlegen, verschwundene aufräumen. */
export async function saveAnalysis(projectId: string, topics: TopicWrite[]): Promise<void> {
  await guard(async () => {
    const seen: string[] = [];
    for (const topic of topics) {
      const queries = JSON.stringify(topic.queries);
      const questions = JSON.stringify(topic.chatQuestions);
      if (topic.existingTopicId) {
        // Titel und Empfehlung nur ändern, solange das Thema offen ist (nach „Habe ich umgesetzt“ bleibt, was der Kunde umgesetzt hat)
        await sql`
          UPDATE fragen_kreislauf_topics SET
            title = CASE WHEN published_at IS NULL THEN ${topic.title} ELSE title END,
            keyword = CASE WHEN published_at IS NULL THEN ${topic.keyword} ELSE keyword END,
            ask_kind = CASE WHEN published_at IS NULL THEN ${topic.askKind} ELSE ask_kind END,
            advice = CASE WHEN published_at IS NULL THEN ${topic.advice} ELSE advice END,
            chat_quote = ${topic.chatQuote}, chat_questions = ${questions}::jsonb, chat_count = ${topic.chatCount},
            queries = ${queries}::jsonb, last_seen_at = NOW(), updated_at = NOW()
          WHERE id = ${topic.existingTopicId}::uuid AND project_id = ${projectId}::uuid
        `;
        seen.push(topic.existingTopicId);
      } else {
        const { rows } = await sql`
          INSERT INTO fragen_kreislauf_topics
            (project_id, title, keyword, ask_kind, advice, chat_quote, chat_questions, chat_count, queries)
          VALUES (${projectId}::uuid, ${topic.title}, ${topic.keyword}, ${topic.askKind}, ${topic.advice}, ${topic.chatQuote},
            ${questions}::jsonb, ${topic.chatCount}, ${queries}::jsonb)
          RETURNING id
        `;
        seen.push(String(rows[0].id));
      }
    }
    const seenList = `{${seen.join(',')}}`;
    // Nicht mehr gefragte offene Themen entfallen (übergebene bleiben, die Betreuung arbeitet vielleicht daran)
    await sql`
      DELETE FROM fragen_kreislauf_topics
      WHERE project_id = ${projectId}::uuid AND stage IN ('erkannt', 'beauftragt') AND published_at IS NULL
        AND handed_over_at IS NULL AND NOT (id = ANY(${seenList}::uuid[]))
    `;
    // Übergebene, umgesetzte und ausgeblendete Themen behalten; nicht mehr gefragt heißt 0 offene Fragen
    await sql`
      UPDATE fragen_kreislauf_topics SET chat_count = 0, updated_at = NOW()
      WHERE project_id = ${projectId}::uuid AND NOT (id = ANY(${seenList}::uuid[])) AND chat_count <> 0
    `;
    await applyRetention(projectId);
  });
}

/** Fragetexte nach 30 Tagen ohne neue Frage leeren; ausgeblendete Themen nach 90 Tagen löschen. */
export async function applyRetention(projectId: string): Promise<void> {
  await guard(async () => {
    await sql`
      UPDATE fragen_kreislauf_topics SET chat_quote = NULL, chat_questions = '[]'::jsonb
      WHERE project_id = ${projectId}::uuid AND chat_quote IS NOT NULL
        AND last_seen_at < NOW() - make_interval(days => ${CHAT_TEXT_RETENTION_DAYS})
    `;
    await sql`
      DELETE FROM fragen_kreislauf_topics
      WHERE project_id = ${projectId}::uuid AND stage = 'erledigt' AND published_at IS NULL
        AND last_seen_at < NOW() - make_interval(days => ${DISMISSED_RETENTION_DAYS})
    `;
  });
}

/** Charlotte-Freigabe entfernt: alle Besucherfragen sofort löschen */
export async function deleteChatTexts(projectId: string): Promise<void> {
  try {
    await sql`
      UPDATE fragen_kreislauf_topics SET chat_quote = NULL, chat_questions = '[]'::jsonb
      WHERE project_id = ${projectId}::uuid
    `;
    await sql`
      DELETE FROM fragen_kreislauf_topics
      WHERE project_id = ${projectId}::uuid AND stage IN ('erkannt', 'beauftragt') AND published_at IS NULL AND handed_over_at IS NULL
    `;
  } catch (error) {
    if (!isMissingTableError(error)) throw error;
  }
}

export async function saveEffect(projectId: string, topicId: string, effect: FragenKreislaufEffect): Promise<void> {
  await guard(async () => {
    await sql`
      UPDATE fragen_kreislauf_topics SET effect = ${JSON.stringify(effect)}::jsonb,
        stage = CASE WHEN stage = 'erledigt' THEN stage ELSE 'wirkung' END, updated_at = NOW()
      WHERE id = ${topicId}::uuid AND project_id = ${projectId}::uuid
    `;
  });
}

// ── Aktionen aus dem Widget ───────────────────────────────────────────────

/** Übergabe an die Betreuung merken (nur offene Themen; der Stand bleibt offen) */
export async function markHandedOver(projectId: string, topicId: string, userId: string | null): Promise<boolean> {
  return guard(async () => {
    const { rowCount } = await sql`
      UPDATE fragen_kreislauf_topics SET handed_over_at = NOW(), handed_over_by = ${userId}::uuid, updated_at = NOW()
      WHERE id = ${topicId}::uuid AND project_id = ${projectId}::uuid AND stage IN ('erkannt', 'beauftragt')
        AND published_at IS NULL AND handed_over_at IS NULL
    `;
    return (rowCount ?? 0) > 0;
  });
}

/** „Habe ich umgesetzt“: Messung beginnt an diesem Tag, mit der aktuellen Zahl offener Chat-Fragen als Ausgangswert */
export async function setImplemented(projectId: string, topicId: string, day: string): Promise<boolean> {
  return guard(async () => {
    const { rowCount } = await sql`
      UPDATE fragen_kreislauf_topics SET published_at = ${day}::date, baseline = jsonb_build_object('chatCount', chat_count),
        effect = NULL, stage = 'online', updated_at = NOW()
      WHERE id = ${topicId}::uuid AND project_id = ${projectId}::uuid AND stage IN ('erkannt', 'beauftragt') AND published_at IS NULL
    `;
    return (rowCount ?? 0) > 0;
  });
}

/** „Zurücknehmen“: Thema wieder offen, Messung verworfen */
export async function reopenTopic(projectId: string, topicId: string): Promise<boolean> {
  return guard(async () => {
    const { rowCount } = await sql`
      UPDATE fragen_kreislauf_topics SET published_at = NULL, baseline = NULL, effect = NULL, stage = 'erkannt', updated_at = NOW()
      WHERE id = ${topicId}::uuid AND project_id = ${projectId}::uuid AND stage IN ('online', 'wirkung')
    `;
    return (rowCount ?? 0) > 0;
  });
}

export async function setDismissed(projectId: string, topicId: string, dismissed: boolean): Promise<boolean> {
  return guard(async () => {
    const { rowCount } = dismissed
      ? await sql`
          UPDATE fragen_kreislauf_topics SET stage = 'erledigt', updated_at = NOW()
          WHERE id = ${topicId}::uuid AND project_id = ${projectId}::uuid AND stage <> 'erledigt'
        `
      : await sql`
          UPDATE fragen_kreislauf_topics SET updated_at = NOW(), stage = CASE
            WHEN effect IS NOT NULL THEN 'wirkung' WHEN published_at IS NOT NULL THEN 'online' ELSE 'erkannt' END
          WHERE id = ${topicId}::uuid AND project_id = ${projectId}::uuid AND stage = 'erledigt'
        `;
    return (rowCount ?? 0) > 0;
  });
}

/** E-Mail-Adressen der Betreuung, die diesem Projekt zugewiesen ist (ohne Rückfall auf die Superadmins) */
export async function assignedCaretakerEmails(projectId: string): Promise<string[]> {
  const { rows } = await sql<{ email: string }>`
    SELECT DISTINCT u.email FROM project_assignments pa
    JOIN users u ON u.id = pa.user_id
    WHERE pa.project_id = ${projectId}::uuid AND u.role IN ('ADMIN', 'SUPERADMIN') AND u.email IS NOT NULL
  `;
  return rows.map((row) => row.email.trim().toLowerCase());
}

// ── Läufe ─────────────────────────────────────────────────────────────────

export async function loadRun(projectId: string): Promise<{ inputHash: string | null; analyzedAt: string | null; running: boolean } | null> {
  return guard(async () => {
    const { rows } = await sql`
      SELECT input_hash, analyzed_at, (running_since IS NOT NULL AND running_since > NOW() - INTERVAL '5 minutes') AS running
      FROM fragen_kreislauf_runs WHERE project_id = ${projectId}::uuid
    `;
    if (!rows[0]) return null;
    return { inputHash: rows[0].input_hash ? String(rows[0].input_hash) : null, analyzedAt: iso(rows[0].analyzed_at), running: Boolean(rows[0].running) };
  });
}

/** Lauf belegen; false, wenn gerade ein anderer läuft */
export async function tryStartRun(projectId: string): Promise<boolean> {
  return guard(async () => {
    const { rows } = await sql`
      INSERT INTO fragen_kreislauf_runs (project_id, running_since) VALUES (${projectId}::uuid, NOW())
      ON CONFLICT (project_id) DO UPDATE SET running_since = NOW()
      WHERE fragen_kreislauf_runs.running_since IS NULL OR fragen_kreislauf_runs.running_since < NOW() - INTERVAL '5 minutes'
      RETURNING project_id
    `;
    return rows.length > 0;
  });
}

export async function finishRun(projectId: string, inputHash: string | null, error: string | null): Promise<void> {
  await guard(async () => {
    if (error) {
      await sql`UPDATE fragen_kreislauf_runs SET running_since = NULL, last_error = ${error.slice(0, 500)} WHERE project_id = ${projectId}::uuid`;
    } else {
      await sql`
        UPDATE fragen_kreislauf_runs SET running_since = NULL, last_error = NULL, input_hash = ${inputHash}, analyzed_at = NOW()
        WHERE project_id = ${projectId}::uuid
      `;
    }
  });
}

export async function loadSiteUrl(projectId: string): Promise<{ siteUrl: string | null; domain: string | null }> {
  const { rows } = await sql`SELECT gsc_site_url, domain FROM users WHERE id = ${projectId}::uuid`;
  return { siteUrl: rows[0]?.gsc_site_url ? String(rows[0].gsc_site_url) : null, domain: rows[0]?.domain ? String(rows[0].domain) : null };
}
