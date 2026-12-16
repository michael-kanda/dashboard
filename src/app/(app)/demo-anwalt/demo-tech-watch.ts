// src/app/(app)/demo-anwalt/demo-tech-watch.ts
// Technik-Wächter für die öffentliche Demo: alles in Ordnung, nur das Zertifikat läuft bald ab.
import type { TechCheckKey, TechCheckStatus } from '@/lib/tech-watch/checks';
import type { StoredCheck } from '@/lib/tech-watch/state';
import { buildTechWatchView } from '@/lib/tech-watch/view';
import { DEMO_START } from './demo-extras';

const DAY = 24 * 60 * 60 * 1000;
// Morgendliche Prüfung am letzten Tag des Demo-Zeitraums, 07:02 Uhr Wiener Sommerzeit
const checkedAt = new Date(DEMO_START + 29 * DAY + 5 * 60 * 60 * 1000 + 2 * 60 * 1000);
const validTo = new Date(checkedAt.getTime() + 18 * DAY).toISOString().slice(0, 10);

const check = (status: TechCheckStatus, reason: string, details: Record<string, unknown> = {}): StoredCheck => ({
  status, reason, details, statusSince: checkedAt, checkedAt, notifiedAt: null, notifyCount: 0,
});

const checks = new Map<TechCheckKey, StoredCheck>([
  ['reachable', check('ok', 'ok', { httpStatus: 200 })],
  ['ssl', check('hinweis', 'expiring', { validTo, daysLeft: 18 })],
  ['robots', check('ok', 'ok')],
  ['noindex', check('ok', 'ok')],
  ['top_pages', check('ok', 'ok', { checked: 10, broken: [] })],
  ['tracking', check('ok', 'ok')],
]);

export const demoTechWatch = buildTechWatchView({ domain: 'kanzlei-demo.at', checks, now: checkedAt });
