// src/lib/project-events.ts
// Markierungen im Verlaufsdiagramm (Migration 019, Tabelle project_events).
// Admins und Kunden des Projekts legen sie an; löschen dürfen Ersteller und Admins.
import { sql } from '@vercel/postgres';

export interface ProjectEvent {
  id: number;
  /** 'YYYY-MM-DD' */
  date: string;
  label: string;
  /** Darf die ansehende Person die Markierung löschen (Admins alle, Kunden eigene)? */
  canDelete: boolean;
}

export const EVENT_LABEL_MAX = 80;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function parseEventInput(body: unknown): { date: string; label: string } | { error: string } {
  const input = body as { date?: unknown; label?: unknown } | null;
  const date = typeof input?.date === 'string' ? input.date.trim() : '';
  const label = typeof input?.label === 'string' ? input.label.trim().replace(/\s+/g, ' ') : '';
  if (!DATE_PATTERN.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return { error: 'Bitte ein gültiges Datum angeben.' };
  if (!label) return { error: 'Bitte eine Bezeichnung angeben.' };
  if (label.length > EVENT_LABEL_MAX) return { error: `Höchstens ${EVENT_LABEL_MAX} Zeichen.` };
  return { date, label };
}

/**
 * Markierungen eines Projekts; bei fehlender Tabelle (Migration 019) eine leere Liste.
 * viewer: wer ansieht (ohne = Gastansicht, nichts löschbar).
 */
export async function listProjectEvents(
  projectId: string,
  viewer?: { id: string; isStaff: boolean } | null,
): Promise<ProjectEvent[]> {
  try {
    const { rows } = await sql<{ id: string; event_date: string; label: string; created_by: string | null }>`
      SELECT id::text, to_char(event_date, 'YYYY-MM-DD') AS event_date, label, created_by::text
      FROM project_events WHERE project_id = ${projectId}::uuid
      ORDER BY event_date, id
    `;
    return rows.map((row) => ({
      id: Number(row.id),
      date: row.event_date,
      label: row.label,
      canDelete: Boolean(viewer && (viewer.isStaff || row.created_by === viewer.id)),
    }));
  } catch (error) {
    console.warn('[Markierungen] Laden fehlgeschlagen:', error instanceof Error ? error.message : error);
    return [];
  }
}

export async function createProjectEvent(projectId: string, input: { date: string; label: string }, createdBy: string | null) {
  const { rows } = await sql<{ id: string }>`
    INSERT INTO project_events (project_id, event_date, label, created_by)
    VALUES (${projectId}::uuid, ${input.date}::date, ${input.label}, ${createdBy}::uuid)
    RETURNING id::text
  `;
  return { id: Number(rows[0].id), ...input, canDelete: true };
}

/** Löscht eine Markierung; Kunden nur eigene, Admins alle des Projekts. */
export async function deleteProjectEvent(projectId: string, eventId: number, user: { id: string; isStaff: boolean }) {
  const result = user.isStaff
    ? await sql`DELETE FROM project_events WHERE id = ${eventId} AND project_id = ${projectId}::uuid`
    : await sql`DELETE FROM project_events WHERE id = ${eventId} AND project_id = ${projectId}::uuid AND created_by = ${user.id}::uuid`;
  return (result.rowCount ?? 0) > 0;
}
