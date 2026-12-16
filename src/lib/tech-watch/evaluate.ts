// src/lib/tech-watch/evaluate.ts
// Technik-Wächter: alle Abrufe eines Projekts zu den sechs Prüfergebnissen zusammenführen.
// Ohne Datenbank, ohne Abrufe und ohne @/-Importe, damit die Tests es direkt prüfen können.
import {
  classifyNoindex,
  classifyReachable,
  classifyRobots,
  classifySiteSsl,
  classifyTopPages,
  classifyTracking,
  type HttpProbe,
  type SeriesPoint,
  type SslProbe,
  type TechCheckKey,
  type TechCheckResult,
} from './checks.ts';
import { needsConfirmation, type StoredCheck } from './state.ts';

/** Alles, was die Abrufe für ein Projekt geliefert haben (service.ts sammelt es ein). */
export interface ProjectProbes {
  homepage: HttpProbe;
  certificates: Array<{ host: string; primary: boolean; probe: SslProbe }>;
  robots: HttpProbe;
  /**
   * Ergebnisse der Top-Seiten, oder warum es keine gibt: keine Search Console im Projekt, die Search
   * Console hat nicht geantwortet, oder die Startseite war nicht erreichbar (dann wird nicht abgerufen).
   */
  topPages: Array<{ url: string; probe: HttpProbe }> | 'no_gsc' | 'gsc_error' | 'site_down';
  tracking: { users: SeriesPoint[]; clicks: SeriesPoint[] } | null;
}

/** Ist die Startseite so weit da, dass sich weitere Seiten abzurufen lohnen? */
export function homepageLoaded(homepage: HttpProbe): boolean {
  return homepage.kind === 'response' && homepage.status >= 200 && homepage.status < 300;
}

export function evaluateProject(
  probes: ProjectProbes,
  project: { hasGa4: boolean },
  previous: Map<TechCheckKey, StoredCheck>,
  now: Date,
): Map<TechCheckKey, TechCheckResult> {
  const confirmed = (key: TechCheckKey) => !needsConfirmation(previous.get(key) ?? null);
  const results = new Map<TechCheckKey, TechCheckResult>();

  results.set('reachable', classifyReachable(probes.homepage, confirmed('reachable')));
  results.set('ssl', classifySiteSsl(probes.certificates, now));
  results.set('robots', classifyRobots(probes.robots));
  results.set('noindex', classifyNoindex(probes.homepage));

  if (Array.isArray(probes.topPages)) {
    results.set('top_pages', classifyTopPages(probes.topPages, confirmed('top_pages')));
  } else {
    results.set('top_pages', { status: 'nicht_pruefbar', reason: probes.topPages });
  }

  results.set('tracking', classifyTracking({
    hasGa4: project.hasGa4,
    users: probes.tracking?.users,
    clicks: probes.tracking?.clicks,
    homepageHtml: probes.homepage.kind === 'response' ? probes.homepage.body : undefined,
  }));
  return results;
}
