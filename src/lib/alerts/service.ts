// src/lib/alerts/service.ts
// Wöchentliche Warnungen an die Betreuer (montags, Cron /api/cron/weekly-alerts):
// Einbruch bei Klicks oder Besuchern, weniger indexierte Seiten, hängende Synchronisierung.
// Pro Projekt, Art und Woche höchstens eine Warnung (project_alerts); je Betreuer eine E-Mail.
import { sql } from '@vercel/postgres';
import { getProjectIndexingStatus } from '@/lib/indexing-status';
import { sendBrevoMail } from '@/lib/brevo-mail';
import { reportBaseUrl } from '@/lib/monthly-report/service';
import { logger } from '@/lib/logger';
import {
  detectIndexDrop,
  detectSyncStuck,
  detectTrafficDrop,
  isoWeek,
  previousIsoWeek,
  type SeriesPoint,
} from './detect';
import { buildAlertDigest, type ProjectAlert } from './digest';

interface ProjectRow {
  id: string;
  domain: string | null;
  email: string;
  has_gsc: boolean;
  has_analytics: boolean;
  has_sitemap: boolean;
}

async function loadSnapshot(projectId: string) {
  const { rows } = await sql<{ clicks: SeriesPoint[] | null; users: SeriesPoint[] | null; last_fetched: string | null }>`
    SELECT data->'charts'->'clicks' AS clicks, data->'charts'->'totalUsers' AS users, last_fetched
    FROM google_data_cache WHERE user_id = ${projectId}::uuid AND date_range = '30d'
  `;
  return rows[0] ?? null;
}

/** Merkt sich die Zahl indexierter Seiten dieser Woche und liefert die der Vorwoche. */
async function indexSnapshot(projectId: string, week: string, prevWeek: string, indexed: number) {
  const { rows } = await sql<{ indexed: string | null }>`
    SELECT details->>'indexed' AS indexed FROM project_alerts
    WHERE project_id = ${projectId}::uuid AND kind = 'index_snapshot' AND week = ${prevWeek}
  `;
  await sql`
    INSERT INTO project_alerts (project_id, kind, week, details)
    VALUES (${projectId}::uuid, 'index_snapshot', ${week}, ${JSON.stringify({ indexed })}::jsonb)
    ON CONFLICT (project_id, kind, week) DO UPDATE SET details = EXCLUDED.details
  `;
  const previous = rows[0]?.indexed;
  return previous == null ? null : Number(previous);
}

/** Speichert die Warnung; false, wenn sie diese Woche schon verschickt wurde. */
async function claimAlert(projectId: string, kind: ProjectAlert['kind'], week: string, details: unknown) {
  const result = await sql`
    INSERT INTO project_alerts (project_id, kind, week, details)
    VALUES (${projectId}::uuid, ${kind}, ${week}, ${JSON.stringify(details)}::jsonb)
    ON CONFLICT DO NOTHING RETURNING project_id
  `;
  return (result.rowCount ?? 0) > 0;
}

async function detectForProject(project: ProjectRow, week: string, prevWeek: string, now: Date): Promise<ProjectAlert[]> {
  const found: ProjectAlert[] = [];
  const snapshot = await loadSnapshot(project.id);

  if (snapshot) {
    if (project.has_gsc) {
      const drop = detectTrafficDrop('clicks', snapshot.clicks ?? undefined);
      if (drop) found.push({ kind: 'traffic_drop', drop });
    }
    if (project.has_analytics) {
      const drop = detectTrafficDrop('totalUsers', snapshot.users ?? undefined);
      if (drop) found.push({ kind: 'traffic_drop', drop });
    }
    const stuck = detectSyncStuck(snapshot.last_fetched ? new Date(snapshot.last_fetched) : null, now);
    if (stuck) found.push({ kind: 'sync_stuck', hours: stuck.hours });
  }

  if (project.has_gsc && project.has_sitemap) {
    const status = await getProjectIndexingStatus(project.id);
    // Nur mit weitgehend geprüfter Sitemap vergleichen, sonst schwankt die Zahl durch die Prüfung selbst
    if (status.configured && (status.isVerificationComplete || status.verificationCoverage >= 0.8)) {
      const previous = await indexSnapshot(project.id, week, prevWeek, status.indexedUrls);
      const drop = detectIndexDrop(previous, status.indexedUrls);
      if (drop) found.push({ kind: 'index_drop', drop });
    }
  }

  // Zwei Einbrüche (Klicks und Besucher) teilen sich eine Warnart pro Woche
  const fresh: ProjectAlert[] = [];
  const traffic = found.filter((alert) => alert.kind === 'traffic_drop');
  if (traffic.length && await claimAlert(project.id, 'traffic_drop', week, traffic.map((alert) => alert.drop))) fresh.push(...traffic);
  for (const alert of found.filter((item) => item.kind !== 'traffic_drop')) {
    if (await claimAlert(project.id, alert.kind, week, alert)) fresh.push(alert);
  }
  return fresh;
}

/** Zugewiesene Betreuer eines Projekts, ohne Zuweisung die Superadmins */
export async function recipientsFor(projectId: string): Promise<string[]> {
  const { rows } = await sql<{ email: string }>`
    SELECT DISTINCT u.email FROM project_assignments pa
    JOIN users u ON u.id = pa.user_id
    WHERE pa.project_id = ${projectId}::uuid AND u.role IN ('ADMIN', 'SUPERADMIN') AND u.email IS NOT NULL
  `;
  if (rows.length > 0) return rows.map((row) => row.email.trim().toLowerCase());
  // Ohne zugewiesene Betreuer gehen Warnungen an die Superadmins
  const { rows: superadmins } = await sql<{ email: string }>`SELECT email FROM users WHERE role = 'SUPERADMIN' AND email IS NOT NULL`;
  return superadmins.map((row) => row.email.trim().toLowerCase());
}

export async function runWeeklyAlerts({ now = new Date(), deadlineAt = Date.now() + 240_000 } = {}) {
  const week = isoWeek(now);
  const prevWeek = previousIsoWeek(now);
  const { rows: projects } = await sql<ProjectRow>`
    SELECT id::text, domain, email,
      (gsc_site_url IS NOT NULL AND gsc_site_url <> '') AS has_gsc,
      ((ga4_property_id IS NOT NULL AND ga4_property_id <> '') OR (vercel_project_id IS NOT NULL AND vercel_project_id <> '')) AS has_analytics,
      (sitemap_url IS NOT NULL AND sitemap_url <> '') AS has_sitemap
    FROM users
    WHERE role = 'BENUTZER' AND COALESCE(is_demo, FALSE) = FALSE
    ORDER BY domain NULLS LAST
  `;

  const byRecipient = new Map<string, Array<{ projectId: string; domain: string; alerts: ProjectAlert[] }>>();
  let checked = 0;
  let withAlerts = 0;
  for (const project of projects) {
    if (Date.now() > deadlineAt) break;
    checked += 1;
    try {
      const alerts = await detectForProject(project, week, prevWeek, now);
      if (alerts.length === 0) continue;
      withAlerts += 1;
      const entry = { projectId: project.id, domain: project.domain || project.email, alerts };
      for (const email of await recipientsFor(project.id)) {
        byRecipient.set(email, [...(byRecipient.get(email) ?? []), entry]);
      }
    } catch (error) {
      console.error(`[Warnungen] Projekt ${project.id} fehlgeschlagen:`, error);
    }
  }

  let sent = 0;
  const baseUrl = reportBaseUrl();
  for (const [email, entries] of byRecipient) {
    try {
      await sendBrevoMail(email, buildAlertDigest(entries, week, baseUrl));
      sent += 1;
    } catch (error) {
      console.error('[Warnungen] Versand fehlgeschlagen:', error instanceof Error ? error.message : error);
    }
  }
  const summary = { week, projects: projects.length, checked, withAlerts, mails: sent };
  logger.info('[Warnungen] Lauf beendet', summary);
  return summary;
}
