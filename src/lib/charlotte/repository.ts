// Datenbank-Zugriffe für Charlotte: Bot-ID am Projekt und Zwischenspeicher der Fragetexte (Migration 021).
// Vor der Migration verhalten sich die Lesezugriffe so, als wäre kein Bot eingetragen.
import { sql } from '@vercel/postgres';
import { isMissingColumnError } from '@/lib/vercel-analytics/settings';
import { normalizeCharlotteTenantId, type CharlotteQuestions } from './types';

export const CHARLOTTE_MIGRATION_HINT =
  'Charlotte ist noch nicht eingerichtet: Bitte zuerst "npm run db:migrate" ausführen (Migration 021).';

const isMissingTableError = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === '42P01';

export async function loadCharlotteTenantId(projectId: string): Promise<string | null> {
  const { rows } = await sql`
    SELECT to_jsonb(u)->>'charlotte_tenant_id' AS charlotte_tenant_id
    FROM users u WHERE u.id = ${projectId}::uuid
  `;
  return normalizeCharlotteTenantId(rows[0]?.charlotte_tenant_id);
}

/**
 * Speichert die Bot-ID (null entfernt sie). Bei einer Änderung werden gespeicherte Fragetexte
 * sofort gelöscht, damit nach Entfernen oder Wechsel des Bots nichts Altes mehr erscheint.
 */
export async function saveCharlotteTenantId(
  projectId: string,
  value: unknown,
): Promise<{ ok: true; tenantId: string | null } | { ok: false; message: string }> {
  const raw = String(value ?? '').trim();
  const tenantId = normalizeCharlotteTenantId(raw);
  if (raw && !tenantId) {
    return { ok: false, message: 'Charlotte-Bot-ID ungültig (nur a–z, 0–9 und Bindestrich, höchstens 40 Zeichen).' };
  }
  try {
    const before = await loadCharlotteTenantId(projectId);
    await sql`UPDATE users SET charlotte_tenant_id = ${tenantId} WHERE id = ${projectId}::uuid`;
    if (before !== tenantId) await deleteCharlotteQuestions(projectId);
    return { ok: true, tenantId };
  } catch (error) {
    if (!isMissingColumnError(error)) throw error;
    return tenantId ? { ok: false, message: CHARLOTTE_MIGRATION_HINT } : { ok: true, tenantId: null };
  }
}

export async function readCharlotteQuestions(projectId: string, tenantId: string) {
  try {
    const { rows } = await sql`
      SELECT data, fetched_at FROM charlotte_questions_cache
      WHERE project_id = ${projectId}::uuid AND tenant_id = ${tenantId}
      LIMIT 1
    `;
    if (!rows[0]) return null;
    return { questions: rows[0].data as CharlotteQuestions, fetchedAt: new Date(String(rows[0].fetched_at)).toISOString() };
  } catch (error) {
    if (isMissingTableError(error)) return null;
    throw error;
  }
}

export async function writeCharlotteQuestions(projectId: string, tenantId: string, questions: CharlotteQuestions) {
  try {
    await sql`
      INSERT INTO charlotte_questions_cache (project_id, tenant_id, data, fetched_at)
      VALUES (${projectId}::uuid, ${tenantId}, ${JSON.stringify(questions)}::jsonb, NOW())
      ON CONFLICT (project_id) DO UPDATE
      SET tenant_id = EXCLUDED.tenant_id, data = EXCLUDED.data, fetched_at = NOW()
    `;
  } catch (error) {
    if (!isMissingTableError(error)) throw error;
  }
}

export async function deleteCharlotteQuestions(projectId: string) {
  try {
    await sql`DELETE FROM charlotte_questions_cache WHERE project_id = ${projectId}::uuid`;
  } catch (error) {
    if (!isMissingTableError(error)) throw error;
  }
}
