// src/lib/tech-watch/load-view.ts
// Technik-Wächter: Widget-Ansicht eines Projekts aus der Datenbank. Fehler (z. B. Tabelle fehlt)
// blenden das Widget aus, statt das Dashboard zu stören.
import { sql } from '@vercel/postgres';
import { loadProjectChecks } from './repository.ts';
import { buildTechWatchView, type TechWatchView } from './view.ts';

export async function loadTechWatchView(projectId: string): Promise<TechWatchView | null> {
  try {
    const { rows } = await sql<{ domain: string | null; alerts: boolean | null }>`
      SELECT domain, tech_alert_enabled AS alerts FROM users WHERE id = ${projectId}::uuid LIMIT 1
    `;
    const domain = rows[0]?.domain ?? null;
    const checks = domain?.trim() ? await loadProjectChecks(projectId) : new Map();
    return { ...buildTechWatchView({ domain, checks, now: new Date() }), alertsEnabled: rows[0]?.alerts === true };
  } catch (error) {
    console.warn('[Technik-Wächter] Ansicht nicht geladen:', error instanceof Error ? error.message : error);
    return null;
  }
}
