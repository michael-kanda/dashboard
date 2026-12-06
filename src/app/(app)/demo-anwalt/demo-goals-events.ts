// src/app/(app)/demo-anwalt/demo-goals-events.ts
// Beispiel-Markierungen und -Ziele für die öffentliche Demo (nur zum Ansehen).
import { computeGoal } from '@/lib/project-goals';
import type { ProjectEvent } from '@/lib/project-events';
import { DEMO_START } from './demo-extras';

const DAY = 24 * 60 * 60 * 1000;
const demoDay = (index: number) => new Date(DEMO_START + index * DAY).toISOString().slice(0, 10);

export const demoEvents: ProjectEvent[] = [
  { id: 1, date: demoDay(8), label: 'Relaunch Startseite', canDelete: false },
  { id: 2, date: demoDay(21), label: 'Ads-Kampagne Familienrecht', canDelete: false },
];

// Gemessen am Ende des Demo-Zeitraums; Startwerte wie beim Festlegen vor drei Monaten
const measuredAt = new Date(DEMO_START + 29 * DAY);
export const demoGoals = [
  computeGoal({ id: 1, metric: 'clicks', baselineValue: 1480, targetValue: 2000, dueDate: '2026-09-30', createdAt: '2026-02-01T00:00:00.000Z' }, 1848, measuredAt),
  computeGoal({ id: 2, metric: 'conversions', baselineValue: 150, targetValue: 180, dueDate: '2026-06-30', createdAt: '2026-02-01T00:00:00.000Z' }, 184, measuredAt),
];
