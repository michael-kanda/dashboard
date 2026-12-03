// Charlotte im Dashboard-Snapshot: Zahlen für den Berichtszeitraum holen, Fragetexte getrennt ablegen.
// Freigabe entzogen → Fragetexte sofort löschen. Charlotte nicht erreichbar → letzten Stand für denselben
// Bot behalten (wie bei Google Ads), sonst ein leerer Eintrag mit Status, damit der Snapshot zur
// eingetragenen Bot-ID passt und nicht bei jedem Aufruf neu angestoßen wird.
import { sql } from '@vercel/postgres';
import { fetchCharlotteSummary } from './client';
import { deleteCharlotteQuestions, writeCharlotteQuestions } from './repository';
import { emptyCharlotteData, type CharlotteDashboardData } from './types';

export async function loadCharlotteForSnapshot({
  projectId, tenantId, dateRange, from, to,
}: {
  projectId: string;
  tenantId: string;
  dateRange: string;
  from: string;
  to: string;
}): Promise<{ data: CharlotteDashboardData; error?: string }> {
  const now = new Date().toISOString();
  const result = await fetchCharlotteSummary({ tenantId, projectId, from, to });
  if (result.kind === 'ok') {
    await writeCharlotteQuestions(projectId, tenantId, result.questions)
      .catch((error) => console.warn('[Charlotte] Fragen nicht gespeichert:', error));
    return { data: result.dashboard };
  }
  if (result.kind === 'not_linked') {
    await deleteCharlotteQuestions(projectId).catch((error) => console.warn('[Charlotte] Fragen nicht gelöscht:', error));
    return { data: emptyCharlotteData('not_linked', tenantId, now) };
  }
  const error = result.kind === 'not_configured'
    ? 'Charlotte-Anbindung nicht eingerichtet (CHARLOTTE_API_TOKEN fehlt)'
    : result.message;
  const { rows } = await sql`
    SELECT data->'charlotte' AS charlotte FROM google_data_cache
    WHERE user_id = ${projectId}::uuid AND date_range = ${dateRange} LIMIT 1
  `.catch(() => ({ rows: [] as Array<{ charlotte?: unknown }> }));
  const previous = rows[0]?.charlotte as CharlotteDashboardData | undefined;
  if (previous?.status === 'available' && previous.tenantId === tenantId) return { data: previous, error };
  return { data: emptyCharlotteData('unavailable', tenantId, now), error };
}
