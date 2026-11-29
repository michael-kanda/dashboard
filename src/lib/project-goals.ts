// src/lib/project-goals.ts
// Ziele pro Projekt (Migration 019, Tabelle project_goals): Fortschritt und Beschriftung.
// Ohne Datenbank und ohne @/-Importe, damit die Tests die Regeln direkt prüfen können.
// Vergleich: 30-Tage-Wert beim Anlegen (Start) → aktueller 30-Tage-Wert → Zielwert.

export const GOAL_METRICS = ['clicks', 'impressions', 'totalUsers', 'conversions'] as const;
export type GoalMetric = (typeof GOAL_METRICS)[number];

export const GOAL_METRIC_LABELS: Record<GoalMetric, string> = {
  clicks: 'Klicks',
  impressions: 'Impressionen',
  totalUsers: 'Besucher',
  conversions: 'Conversions',
};

export interface StoredGoal {
  id: number;
  metric: GoalMetric;
  baselineValue: number;
  targetValue: number;
  /** 'YYYY-MM-DD' */
  dueDate: string;
  /** ISO-Zeitpunkt */
  createdAt: string;
}

export type GoalStatus = 'reached' | 'on_track' | 'behind' | 'missed' | 'no_data';

export interface GoalView extends StoredGoal {
  currentValue: number | null;
  /** 0 bis 1, Anteil des Wegs vom Start zum Ziel */
  progress: number;
  status: GoalStatus;
  label: string;
}

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const percentFormat = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });

export function isGoalMetric(value: unknown): value is GoalMetric {
  return typeof value === 'string' && (GOAL_METRICS as readonly string[]).includes(value);
}

/** „+15 % Klicks bis Juni 2026“ bzw. bei Start 0 „120 Conversions bis Juni 2026“. */
export function goalLabel(goal: Pick<StoredGoal, 'metric' | 'baselineValue' | 'targetValue' | 'dueDate'>): string {
  const [year, month] = goal.dueDate.split('-').map(Number);
  const due = `${MONTHS[(month || 1) - 1]} ${year}`;
  const metric = GOAL_METRIC_LABELS[goal.metric];
  if (goal.baselineValue > 0) {
    const percent = ((goal.targetValue - goal.baselineValue) / goal.baselineValue) * 100;
    // Geschütztes Leerzeichen vor %, damit „+15 %“ nie umbricht
    return `${percent >= 0 ? '+' : '−'}${percentFormat.format(Math.abs(percent))}\u00a0% ${metric} bis ${due}`;
  }
  return `${percentFormat.format(goal.targetValue)} ${metric} bis ${due}`;
}

export function computeGoal(goal: StoredGoal, currentValue: number | null, now = new Date()): GoalView {
  const label = goalLabel(goal);
  if (currentValue === null || !Number.isFinite(currentValue)) {
    return { ...goal, currentValue: null, progress: 0, status: 'no_data', label };
  }
  const span = goal.targetValue - goal.baselineValue;
  const raw = span === 0 ? 1 : (currentValue - goal.baselineValue) / span;
  const progress = Math.min(1, Math.max(0, raw));
  const reached = span >= 0 ? currentValue >= goal.targetValue : currentValue <= goal.targetValue;

  const start = Date.parse(goal.createdAt);
  const end = Date.parse(`${goal.dueDate}T23:59:59Z`);
  const elapsed = end > start ? Math.min(1, Math.max(0, (now.getTime() - start) / (end - start))) : 1;

  let status: GoalStatus;
  if (reached) status = 'reached';
  else if (now.getTime() > end) status = 'missed';
  // 10 Prozentpunkte Spielraum, damit normale Schwankungen nicht sofort „hinter Plan“ zeigen
  else status = progress + 0.1 >= elapsed ? 'on_track' : 'behind';

  return { ...goal, currentValue, progress, status, label };
}

/** Zielwert aus Startwert und Prozent (z. B. 15 → +15 %). */
export function targetFromPercent(baseline: number, percent: number): number {
  return Math.round(baseline * (1 + percent / 100));
}
