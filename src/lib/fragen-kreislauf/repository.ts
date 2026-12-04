// src/lib/fragen-kreislauf/repository.ts
// Datenbank-Zugriffe des Fragen-Kreislaufs (Migration 022). Fehlt die Migration, wirft
// FragenKreislaufMigrationError; der Dienst zeigt dann einen Hinweis statt eines Fehlers.
import { sql } from '@vercel/postgres';
import type { FragenKreislaufEffect, FragenKreislaufLandingpageOption, FragenKreislaufStoredStage } from './types';
import { CHAT_TEXT_RETENTION_DAYS, type GscQueryRow, type StoredTopicView } from './logic';

export const FRAGEN_KREISLAUF_MIGRATION_HINT =
  'Der Fragen-Kreislauf ist noch nicht eingerichtet: Bitte zuerst "npm run db:migrate" ausführen (Migration 022).';

export class FragenKreislaufMigrationError extends Error {
  constructor() {
    super(FRAGEN_KREISLAUF_MIGRATION_HINT);
  }
}

const isMissingTableError = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === '42P01';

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
      SELECT t.*, lp.id AS lp_id, lp.url AS lp_url, lp.haupt_keyword AS lp_keyword, lp.status AS lp_status, lp.updated_at AS lp_updated_at
      FROM fragen_kreislauf_topics t
      LEFT JOIN landingpages lp ON lp.id = t.landingpage_id AND lp.user_id = t.project_id
      WHERE t.project_id = ${projectId}::uuid
      ORDER BY t.created_at
    `;
    return rows.map((row) => ({
      id: String(row.id),
      title: String(row.title),
      keyword: row.keyword ? String(row.keyword) : null,
      suggestedUrl: row.suggested_url ? String(row.suggested_url) : null,
      chatQuote: row.chat_quote ? String(row.chat_quote) : null,
      chatQuestions: asArray<string>(row.chat_questions).filter((text) => typeof text === 'string'),
      chatCount: Number(row.chat_count) || 0,
      queries: asArray<GscQueryRow>(row.queries),
      storedStage: String(row.stage) as FragenKreislaufStoredStage,
      handedOverAt: iso(row.handed_over_at),
      landingpage: row.lp_id
        ? {
            id: Number(row.lp_id),
            url: String(row.lp_url),
            title: row.lp_keyword ? String(row.lp_keyword) : String(row.lp_url),
            status: String(row.lp_status ?? ''),
            updatedAt: iso(row.lp_updated_at) ?? new Date().toISOString(),
          }
        : null,
      pageUrl: row.page_url ? String(row.page_url) : null,
      publishedAt: isoDate(row.published_at),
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
  suggestedUrl: string | null;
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
        // Titel und Vorschlag nur ändern, solange das Thema noch nicht beauftragt ist
        await sql`
          UPDATE fragen_kreislauf_topics SET
            title = CASE WHEN stage = 'erkannt' THEN ${topic.title} ELSE title END,
            keyword = CASE WHEN stage = 'erkannt' THEN ${topic.keyword} ELSE keyword END,
            suggested_url = CASE WHEN stage = 'erkannt' THEN ${topic.suggestedUrl} ELSE suggested_url END,
            chat_quote = ${topic.chatQuote}, chat_questions = ${questions}::jsonb, chat_count = ${topic.chatCount},
            queries = ${queries}::jsonb, last_seen_at = NOW(), updated_at = NOW()
          WHERE id = ${topic.existingTopicId}::uuid AND project_id = ${projectId}::uuid
        `;
        seen.push(topic.existingTopicId);
      } else {
        const { rows } = await sql`
          INSERT INTO fragen_kreislauf_topics
            (project_id, title, keyword, suggested_url, chat_quote, chat_questions, chat_count, queries)
          VALUES (${projectId}::uuid, ${topic.title}, ${topic.keyword}, ${topic.suggestedUrl}, ${topic.chatQuote},
            ${questions}::jsonb, ${topic.chatCount}, ${queries}::jsonb)
          RETURNING id
        `;
        seen.push(String(rows[0].id));
      }
    }
    const seenList = `{${seen.join(',')}}`;
    // Nicht mehr gefragte, noch nicht beauftragte Themen entfallen
    await sql`
      DELETE FROM fragen_kreislauf_topics
      WHERE project_id = ${projectId}::uuid AND stage = 'erkannt'
        AND handed_over_at IS NULL AND landingpage_id IS NULL AND NOT (id = ANY(${seenList}::uuid[]))
    `;
    // Beauftragte und veröffentlichte Themen behalten; nicht mehr gefragt heißt 0 offene Fragen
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
    await sql`DELETE FROM fragen_kreislauf_topics WHERE project_id = ${projectId}::uuid AND stage = 'erkannt' AND handed_over_at IS NULL`;
  } catch (error) {
    if (!isMissingTableError(error)) throw error;
  }
}

/** Freigegebene Landingpages gelten ab dem Tag der Freigabe als online (Admins können das Datum korrigieren). */
export async function syncPublishedFromLandingpages(projectId: string): Promise<void> {
  await guard(async () => {
    await sql`
      UPDATE fragen_kreislauf_topics t SET
        published_at = CURRENT_DATE, page_url = COALESCE(t.page_url, lp.url),
        baseline = jsonb_build_object('chatCount', t.chat_count),
        stage = CASE WHEN t.stage = 'erledigt' THEN t.stage ELSE 'online' END, updated_at = NOW()
      FROM landingpages lp
      WHERE t.project_id = ${projectId}::uuid AND lp.id = t.landingpage_id AND lp.user_id = t.project_id
        AND lp.status = 'Freigegeben' AND t.published_at IS NULL
    `;
  });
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

export async function listLandingpageOptions(projectId: string): Promise<FragenKreislaufLandingpageOption[]> {
  const { rows } = await sql`
    SELECT id, url, haupt_keyword, status FROM landingpages
    WHERE user_id = ${projectId}::uuid ORDER BY updated_at DESC NULLS LAST LIMIT 200
  `;
  return rows.map((row) => ({
    id: Number(row.id),
    url: String(row.url),
    title: row.haupt_keyword ? String(row.haupt_keyword) : String(row.url),
    status: String(row.status ?? ''),
  }));
}

// ── Aktionen aus dem Widget ───────────────────────────────────────────────

export async function markHandedOver(projectId: string, topicId: string, userId: string | null): Promise<boolean> {
  return guard(async () => {
    const { rowCount } = await sql`
      UPDATE fragen_kreislauf_topics SET stage = 'beauftragt', handed_over_at = NOW(), handed_over_by = ${userId}::uuid, updated_at = NOW()
      WHERE id = ${topicId}::uuid AND project_id = ${projectId}::uuid AND stage = 'erkannt'
    `;
    return (rowCount ?? 0) > 0;
  });
}

export async function setDismissed(projectId: string, topicId: string, dismissed: boolean): Promise<boolean> {
  return guard(async () => {
    const { rowCount } = dismissed
      ? await sql`
          UPDATE fragen_kreislauf_topics SET stage = 'erledigt', updated_at = NOW()
          WHERE id = ${topicId}::uuid AND project_id = ${projectId}::uuid
        `
      : await sql`
          UPDATE fragen_kreislauf_topics SET updated_at = NOW(), stage = CASE
            WHEN effect IS NOT NULL THEN 'wirkung' WHEN published_at IS NOT NULL THEN 'online'
            WHEN handed_over_at IS NOT NULL OR landingpage_id IS NOT NULL THEN 'beauftragt' ELSE 'erkannt' END
          WHERE id = ${topicId}::uuid AND project_id = ${projectId}::uuid AND stage = 'erledigt'
        `;
    return (rowCount ?? 0) > 0;
  });
}

export async function linkLandingpage(projectId: string, topicId: string, landingpageId: number | null): Promise<boolean> {
  return guard(async () => {
    if (landingpageId !== null) {
      const { rows } = await sql`SELECT 1 FROM landingpages WHERE id = ${landingpageId} AND user_id = ${projectId}::uuid`;
      if (rows.length === 0) return false;
    }
    const { rowCount } = await sql`
      UPDATE fragen_kreislauf_topics SET landingpage_id = ${landingpageId}, updated_at = NOW(),
        stage = CASE WHEN stage = 'erkannt' AND ${landingpageId}::int IS NOT NULL THEN 'beauftragt' ELSE stage END
      WHERE id = ${topicId}::uuid AND project_id = ${projectId}::uuid AND stage <> 'erledigt'
    `;
    return (rowCount ?? 0) > 0;
  });
}

/** Veröffentlichungsdatum setzen oder zurücknehmen; ein neues Datum verwirft eine alte Wirkung. */
export async function setPublished(projectId: string, topicId: string, publishedAt: string | null): Promise<boolean> {
  return guard(async () => {
    const { rowCount } = publishedAt
      ? await sql`
          UPDATE fragen_kreislauf_topics SET published_at = ${publishedAt}::date,
            baseline = COALESCE(baseline, jsonb_build_object('chatCount', chat_count)), effect = NULL,
            stage = 'online', updated_at = NOW()
          WHERE id = ${topicId}::uuid AND project_id = ${projectId}::uuid AND stage <> 'erledigt'
        `
      : await sql`
          UPDATE fragen_kreislauf_topics SET published_at = NULL, effect = NULL, baseline = NULL, updated_at = NOW(),
            stage = CASE WHEN handed_over_at IS NOT NULL OR landingpage_id IS NOT NULL THEN 'beauftragt' ELSE 'erkannt' END
          WHERE id = ${topicId}::uuid AND project_id = ${projectId}::uuid AND stage <> 'erledigt'
        `;
    return (rowCount ?? 0) > 0;
  });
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
