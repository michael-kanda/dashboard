// src/lib/tech-watch/service.ts
// Technik-Wächter: täglicher Lauf (Cron /api/cron/tech-watch) und „Jetzt prüfen“.
//
// Der Cron läuft um 07:00, 07:30, 08:00 und 08:30 Uhr Wiener Zeit (vercel.json, Winterzeit). Jeder Lauf
// prüft zuerst Projekte mit einem Verdacht vom vorigen Lauf (zweiter Versuch), dann die Projekte, die
// heute noch nicht dran waren. Was das Zeitbudget nicht schafft, übernimmt der nächste Lauf.
// E-Mails verschickt sendNotices; ohne ihn bleiben fällige E-Mails offen (state.ts, afterNotice).
import { logger } from '@/lib/logger';
import { TECH_CHECK_KEYS, type TechCheckKey } from './checks.ts';
import { evaluateProject, homepageLoaded, type ProjectProbes } from './evaluate.ts';
import { fetchHomepage, fetchRobots, fetchTopPages, probeSiteCertificates, siteOrigin } from './probe.ts';
import {
  claimManualCheck,
  listProjectsDueToday,
  listProjectsWithSuspicion,
  loadProjectChecks,
  loadTechWatchProject,
  loadTrackingSeries,
  markDailyRun,
  saveProjectCheck,
  type TechWatchProject,
} from './repository.ts';
import { afterNotice, applyResult, pendingNotice, type StoredCheck, type TechNotice } from './state.ts';
import { loadTopPageUrls } from './top-pages.ts';

/** daily: erster Lauf des Tages · retry: zweiter Versuch bei Verdacht · manual: „Jetzt prüfen“ (nie E-Mails) */
export type TechWatchMode = 'daily' | 'retry' | 'manual';

export interface ProjectNotice { key: TechCheckKey; notice: TechNotice; state: StoredCheck }

/** Verschickt die fälligen E-Mails eines Projekts; true, wenn mindestens ein Empfänger sie bekam. */
export type NoticeSender = (project: TechWatchProject, notices: ProjectNotice[]) => Promise<boolean>;

const DEFAULT_CONCURRENCY = 5;
/** Ein Projekt dauert im schlimmsten Fall gut 2 Minuten (alle Abrufe bis zum Zeitlimit). */
const PROJECT_RESERVE_MS = 90_000;

/** Alle Abrufe für ein Projekt. Wirft nicht; jeder Fehlschlag steckt im jeweiligen Ergebnis. */
export async function collectProbes(project: TechWatchProject, now = new Date()): Promise<ProjectProbes> {
  const homepage = await fetchHomepage(project.domain);
  const robotsBase = homepage.finalUrl.startsWith('http') ? homepage.finalUrl : `${siteOrigin(project.domain) ?? ''}/`;
  const [certificates, robots, tracking, topPages] = await Promise.all([
    probeSiteCertificates(project.domain, homepage.finalUrl),
    fetchRobots(robotsBase),
    loadTrackingSeries(project.id).catch((error) => {
      console.warn(`[Technik-Wächter] Datenstand von ${project.domain} nicht geladen:`, error instanceof Error ? error.message : error);
      return null;
    }),
    (async (): Promise<ProjectProbes['topPages']> => {
      if (!project.gscSiteUrl) return 'no_gsc';
      if (!homepageLoaded(homepage)) return 'site_down';
      const urls = await loadTopPageUrls(project.gscSiteUrl, project.domain, now);
      if (!urls) return 'gsc_error';
      return fetchTopPages(urls);
    })(),
  ]);
  return { homepage, certificates, robots, tracking, topPages };
}

export interface ProjectCheckOutcome {
  projectId: string;
  domain: string;
  mode: TechWatchMode;
  states: Map<TechCheckKey, StoredCheck>;
  notices: Array<{ key: TechCheckKey; notice: TechNotice }>;
  delivered: boolean;
}

/** Prüft ein Projekt, speichert die Ergebnisse und verschickt im täglichen Lauf fällige E-Mails. */
export async function checkProject(
  project: TechWatchProject,
  mode: TechWatchMode,
  { now = new Date(), sendNotices }: { now?: Date; sendNotices?: NoticeSender } = {},
): Promise<ProjectCheckOutcome> {
  const previous = await loadProjectChecks(project.id);
  const probes = await collectProbes(project, now);
  const results = evaluateProject(probes, project, previous, now);

  const states = new Map<TechCheckKey, StoredCheck>();
  for (const key of TECH_CHECK_KEYS) {
    const result = results.get(key);
    if (result) states.set(key, applyResult(previous.get(key) ?? null, result, now));
  }

  const notices: ProjectNotice[] = [];
  if (mode !== 'manual') {
    for (const [key, state] of states) {
      const notice = pendingNotice(state, now);
      if (notice) notices.push({ key, notice, state });
    }
  }

  let delivered = false;
  if (notices.length > 0 && sendNotices) {
    try {
      delivered = await sendNotices(project, notices);
    } catch (error) {
      console.error(`[Technik-Wächter] E-Mail für ${project.domain} fehlgeschlagen:`, error instanceof Error ? error.message : error);
    }
  }
  for (const { key, notice, state } of notices) states.set(key, afterNotice(state, notice, now, delivered));

  for (const [key, state] of states) await saveProjectCheck(project.id, key, state);
  if (mode === 'daily') await markDailyRun(project.id, now);

  return {
    projectId: project.id,
    domain: project.domain,
    mode,
    states,
    notices: notices.map(({ key, notice }) => ({ key, notice })),
    delivered,
  };
}

export interface TechWatchRunOptions {
  /** Nach diesem Zeitpunkt startet kein neues Projekt mehr (laufende werden fertig). */
  deadlineAt?: number;
  sendNotices?: NoticeSender;
  concurrency?: number;
}

/** Ein Cron-Lauf: zuerst zweite Versuche, dann die heute noch offenen Projekte. */
export async function runTechWatch({
  deadlineAt = Date.now() + 240_000,
  sendNotices,
  concurrency = DEFAULT_CONCURRENCY,
}: TechWatchRunOptions = {}) {
  const [retries, due] = await Promise.all([listProjectsWithSuspicion(), listProjectsDueToday()]);
  // Ist ein Projekt in beiden Listen, reicht der tägliche Lauf: Er bestätigt den Verdacht mit.
  const dueIds = new Set(due.map((project) => project.id));
  const queue: Array<{ project: TechWatchProject; mode: TechWatchMode }> = [
    ...retries.filter((project) => !dueIds.has(project.id)).map((project) => ({ project, mode: 'retry' as const })),
    ...due.map((project) => ({ project, mode: 'daily' as const })),
  ];

  const outcomes: ProjectCheckOutcome[] = [];
  let failed = 0;
  let cursor = 0;
  const startBefore = deadlineAt - PROJECT_RESERVE_MS;
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (cursor < queue.length && Date.now() < startBefore) {
      const item = queue[cursor];
      cursor += 1;
      try {
        outcomes.push(await checkProject(item.project, item.mode, { now: new Date(), sendNotices }));
      } catch (error) {
        failed += 1;
        console.error(`[Technik-Wächter] Projekt ${item.project.domain} fehlgeschlagen:`, error instanceof Error ? error.message : error);
      }
    }
  }));

  const count = (status: string) => outcomes.filter((outcome) => [...outcome.states.values()].some((state) => state.status === status)).length;
  const summary = {
    queued: queue.length,
    retries: queue.filter((item) => item.mode === 'retry').length,
    checked: outcomes.length,
    failed,
    leftForNextRun: queue.length - cursor,
    withProblem: count('problem'),
    withSuspicion: count('verdacht'),
    notices: outcomes.reduce((total, outcome) => total + outcome.notices.length, 0),
    delivered: outcomes.filter((outcome) => outcome.delivered).length,
  };
  logger.info('[Technik-Wächter] Lauf beendet', summary);
  return { summary, outcomes };
}

export type ManualCheckResult =
  | { status: 'checked'; outcome: ProjectCheckOutcome }
  | { status: 'cooldown' }
  | { status: 'not_found' };

/** „Jetzt prüfen“: höchstens einmal in 15 Minuten pro Projekt, ohne E-Mails. */
export async function runManualCheck(projectId: string): Promise<ManualCheckResult> {
  const project = await loadTechWatchProject(projectId);
  if (!project) return { status: 'not_found' };
  if (!await claimManualCheck(projectId)) return { status: 'cooldown' };
  return { status: 'checked', outcome: await checkProject(project, 'manual') };
}
