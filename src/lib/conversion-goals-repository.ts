// Datenbank-Zugriffe für „Abschlüsse & Anfragen“ (Spalte users.conversion_setup, Migration 026).
// Vor der Migration verhalten sich die Lesezugriffe so, als wäre nichts eingerichtet.
import { sql } from '@vercel/postgres';
import { isMissingColumnError } from '@/lib/vercel-analytics/settings';
import { normalizeConversionSetup, type ConversionSetup } from '@/lib/conversion-goals';

export const CONVERSION_SETUP_MIGRATION_HINT =
  'Abschlüsse & Anfragen sind noch nicht eingerichtet: Bitte zuerst "npm run db:migrate" ausführen (Migration 026).';

export async function loadConversionSetup(projectId: string): Promise<ConversionSetup | null> {
  const { rows } = await sql`
    SELECT to_jsonb(u)->'conversion_setup' AS conversion_setup
    FROM users u WHERE u.id = ${projectId}::uuid
  `;
  return normalizeConversionSetup(rows[0]?.conversion_setup);
}

/** Speichert die Zuordnung; null oder leer entfernt sie. */
export async function saveConversionSetup(
  projectId: string,
  value: unknown,
): Promise<{ ok: true; setup: ConversionSetup | null } | { ok: false; message: string }> {
  const setup = normalizeConversionSetup(value);
  try {
    await sql`UPDATE users SET conversion_setup = ${setup ? JSON.stringify(setup) : null}::jsonb WHERE id = ${projectId}::uuid`;
    return { ok: true, setup };
  } catch (error) {
    if (!isMissingColumnError(error)) throw error;
    return setup ? { ok: false, message: CONVERSION_SETUP_MIGRATION_HINT } : { ok: true, setup: null };
  }
}
