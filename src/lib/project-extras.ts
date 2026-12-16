// src/lib/project-extras.ts
// Markierungen, Ziele und Technik-Wächter für das Projekt-Dashboard (Projektseite und Gastansicht).
// Ziele messen immer am 30-Tage-Snapshot, unabhängig vom gewählten Zeitraum.
import type { User } from '@/lib/schemas';
import type { ProjectDashboardData } from '@/lib/dashboard-shared';
import { getOrFetchGoogleData } from '@/lib/google-data-loader';
import { listProjectEvents, type ProjectEvent } from '@/lib/project-events';
import { listGoalViews } from '@/lib/project-goals-store';
import type { GoalView } from '@/lib/project-goals';
import { loadTechWatchView } from '@/lib/tech-watch/load-view';
import type { TechWatchView } from '@/lib/tech-watch/view';

export interface ProjectExtras {
  events: ProjectEvent[];
  goals: GoalView[];
  /** Technik-Wächter; null, wenn die Ergebnisse nicht geladen werden konnten */
  techWatch: TechWatchView | null;
}

export async function loadProjectExtras(
  projectUser: User & { id: string },
  dateRange: string,
  dashboardData: ProjectDashboardData | null,
  viewer: { id: string; isStaff: boolean } | null,
): Promise<ProjectExtras> {
  const snapshot30d = dateRange === '30d'
    ? dashboardData
    : await getOrFetchGoogleData(projectUser, '30d', false, { enqueueIfMissing: false }).catch(() => null);
  const [events, goals, techWatch] = await Promise.all([
    listProjectEvents(projectUser.id, viewer),
    listGoalViews(projectUser.id, snapshot30d),
    loadTechWatchView(projectUser.id),
  ]);
  return { events, goals, techWatch };
}
