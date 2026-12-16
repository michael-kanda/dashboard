// src/lib/tech-watch/repository.ts
// Technik-Wächter: Prüfergebnisse und Laufzeiten in der Datenbank (Migration 030_technik_waechter.sql).
import { sql } from '@vercel/postgres';
import { TECH_CHECK_KEYS, TECH_CHECK_STATUSES, type SeriesPoint, type TechCheckKey, type TechCheckStatus } from './checks.ts';
import type { StoredCheck } from './state.ts';

/** Abstand, bevor ein Verdacht erneut geprüft wird (Läufe alle 30 Minuten). */
export const RETRY_AFTER_MINUTES = 25;
/** Sperre für „Jetzt prüfen“ pro Projekt. */
export const MANUAL_CHECK_COOLDOWN_MINUTES = 15;

export interface TechWatchProject {
  id: string;
  domain: string;
  gscSiteUrl: string | null;
  hasGa4: boolean;
}

interface ProjectRow {
  id: string;
  domain: string;
  gsc_site_url: string | null;
  has_ga4: boolean;
}

function toProject(row: ProjectRow): TechWatchProject {
  return {
    id: row.id,
    domain: row.domain,
    gscSiteUrl: row.gsc_site_url?.trim() ? row.gsc_site_url.trim() : null,
    hasGa4: row.has_ga4,
  };
}

interface CheckRow {
  check_key: string;
  status: string;
  reason: string;
  details: Record<string, unknown> | null;
  status_since: string | Date;
  checked_at: string | Date;
  notified_at: string | Date | null;
  notify_count: number | string;
}

const isKey = (value: string): value is TechCheckKey => (TECH_CHECK_KEYS as readonly string[]).includes(value);
const isStatus = (value: string): value is TechCheckStatus => (TECH_CHECK_STATUSES as readonly string[]).includes(value);

/** Gespeicherte Ergebnisse eines Projekts; unbekannte Schlüssel oder Status fallen weg. */
export async function loadProjectChecks(projectId: string): Promise<Map<TechCheckKey, StoredCheck>> {
  const { rows } = await sql<CheckRow>`
    SELECT check_key, status, reason, details, status_since, checked_at, notified_at, notify_count
    FROM project_tech_checks WHERE project_id = ${projectId}::uuid
  `;
  const result = new Map<TechCheckKey, StoredCheck>();
  for (const row of rows) {
    if (!isKey(row.check_key) || !isStatus(row.status)) continue;
    result.set(row.check_key, {
      status: row.status,
      reason: row.reason,
      details: row.details ?? {},
      statusSince: new Date(row.status_since),
      checkedAt: new Date(row.checked_at),
      notifiedAt: row.notified_at ? new Date(row.notified_at) : null,
      notifyCount: Number(row.notify_count) || 0,
    });
  }
  return result;
}

export async function saveProjectCheck(projectId: string, key: TechCheckKey, state: StoredCheck): Promise<void> {
  await sql`
    INSERT INTO project_tech_checks (
      project_id, check_key, status, reason, details, status_since, checked_at, notified_at, notify_count
    ) VALUES (
      ${projectId}::uuid, ${key}, ${state.status}, ${state.reason}, ${JSON.stringify(state.details)}::jsonb,
      ${state.statusSince.toISOString()}, ${state.checkedAt.toISOString()},
      ${state.notifiedAt ? state.notifiedAt.toISOString() : null}, ${state.notifyCount}
    )
    ON CONFLICT (project_id, check_key) DO UPDATE SET
      status = EXCLUDED.status,
      reason = EXCLUDED.reason,
      details = EXCLUDED.details,
      status_since = EXCLUDED.status_since,
      checked_at = EXCLUDED.checked_at,
      notified_at = EXCLUDED.notified_at,
      notify_count = EXCLUDED.notify_count
  `;
}

/**
 * Projekte, die heute (Wiener Zeit) noch keinen täglichen Lauf hatten: Kundenprojekte ohne Demo,
 * mit eingetragener Domain.
 */
export async function listProjectsDueToday(limit = 500): Promise<TechWatchProject[]> {
  const { rows } = await sql<ProjectRow>`
    SELECT id::text, TRIM(domain) AS domain, gsc_site_url,
      (ga4_property_id IS NOT NULL AND ga4_property_id <> '') AS has_ga4
    FROM users
    WHERE role = 'BENUTZER' AND COALESCE(is_demo, FALSE) = FALSE
      AND domain IS NOT NULL AND TRIM(domain) <> ''
      AND (tech_watch_daily_at IS NULL
        OR tech_watch_daily_at < (date_trunc('day', NOW() AT TIME ZONE 'Europe/Vienna') AT TIME ZONE 'Europe/Vienna'))
    ORDER BY tech_watch_daily_at NULLS FIRST, domain
    LIMIT ${limit}
  `;
  return rows.map(toProject);
}

/** Projekte mit einem Verdacht, der vor mindestens RETRY_AFTER_MINUTES geprüft wurde. */
export async function listProjectsWithSuspicion(limit = 500): Promise<TechWatchProject[]> {
  const { rows } = await sql<ProjectRow>`
    SELECT DISTINCT u.id::text, TRIM(u.domain) AS domain, u.gsc_site_url,
      (u.ga4_property_id IS NOT NULL AND u.ga4_property_id <> '') AS has_ga4
    FROM project_tech_checks c
    JOIN users u ON u.id = c.project_id
    WHERE c.status = 'verdacht'
      AND c.checked_at < NOW() - make_interval(mins => ${RETRY_AFTER_MINUTES})
      AND u.role = 'BENUTZER' AND COALESCE(u.is_demo, FALSE) = FALSE
      AND u.domain IS NOT NULL AND TRIM(u.domain) <> ''
    LIMIT ${limit}
  `;
  return rows.map(toProject);
}

/** Ein einzelnes Projekt, z. B. für „Jetzt prüfen“. null, wenn es kein prüfbares Kundenprojekt ist. */
export async function loadTechWatchProject(projectId: string): Promise<TechWatchProject | null> {
  const { rows } = await sql<ProjectRow>`
    SELECT id::text, TRIM(domain) AS domain, gsc_site_url,
      (ga4_property_id IS NOT NULL AND ga4_property_id <> '') AS has_ga4
    FROM users
    WHERE id = ${projectId}::uuid AND role = 'BENUTZER'
      AND domain IS NOT NULL AND TRIM(domain) <> ''
  `;
  return rows[0] ? toProject(rows[0]) : null;
}

export async function markDailyRun(projectId: string, now: Date): Promise<void> {
  await sql`UPDATE users SET tech_watch_daily_at = ${now.toISOString()} WHERE id = ${projectId}::uuid`;
}

/**
 * „Jetzt prüfen“ reservieren: true, wenn die letzte manuelle Prüfung länger als 15 Minuten her ist.
 * Atomar, damit zwei gleichzeitige Klicks nur eine Prüfung auslösen.
 */
export async function claimManualCheck(projectId: string): Promise<boolean> {
  const result = await sql`
    UPDATE users SET tech_check_requested_at = NOW()
    WHERE id = ${projectId}::uuid
      AND (tech_check_requested_at IS NULL
        OR tech_check_requested_at < NOW() - make_interval(mins => ${MANUAL_CHECK_COOLDOWN_MINUTES}))
    RETURNING id
  `;
  return (result.rowCount ?? 0) > 0;
}

/** Tagesreihen für die Prüfung der Besucherzählung aus dem 30-Tage-Datenstand des Dashboards. */
export async function loadTrackingSeries(projectId: string): Promise<{ users: SeriesPoint[]; clicks: SeriesPoint[] } | null> {
  const { rows } = await sql<{ users: SeriesPoint[] | null; clicks: SeriesPoint[] | null }>`
    SELECT data->'charts'->'totalUsers' AS users, data->'charts'->'clicks' AS clicks
    FROM google_data_cache WHERE user_id = ${projectId}::uuid AND date_range = '30d'
  `;
  const row = rows[0];
  if (!row) return null;
  const clean = (series: SeriesPoint[] | null) => (Array.isArray(series) ? series : [])
    .filter((point) => typeof point?.date === 'number' && typeof point?.value === 'number');
  return { users: clean(row.users), clicks: clean(row.clicks) };
}
