// src/lib/project-goals-store.ts
// Datenbankzugriffe für Ziele pro Projekt (Migration 019).
import { sql } from '@vercel/postgres';
import type { ProjectDashboardData } from '@/lib/dashboard-shared';
import { computeGoal, isGoalMetric, type GoalMetric, type GoalView, type StoredGoal } from '@/lib/project-goals';

/** Aktueller 30-Tage-Wert einer Kennzahl aus dem Snapshot, sonst null. */
export function currentGoalValue(data: ProjectDashboardData | null | undefined, metric: GoalMetric): number | null {
  const value = data?.kpis?.[metric]?.value;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export async function listStoredGoals(projectId: string): Promise<StoredGoal[]> {
  try {
    const { rows } = await sql<{ id: string; metric: string; baseline_value: string; target_value: string; due_date: string; created_at: string }>`
      SELECT id::text, metric, baseline_value::text, target_value::text,
             to_char(due_date, 'YYYY-MM-DD') AS due_date, created_at
      FROM project_goals WHERE project_id = ${projectId}::uuid
      ORDER BY due_date, id
    `;
    return rows.filter((row) => isGoalMetric(row.metric)).map((row) => ({
      id: Number(row.id),
      metric: row.metric as GoalMetric,
      baselineValue: Number(row.baseline_value),
      targetValue: Number(row.target_value),
      dueDate: row.due_date,
      createdAt: new Date(row.created_at).toISOString(),
    }));
  } catch (error) {
    console.warn('[Ziele] Laden fehlgeschlagen:', error instanceof Error ? error.message : error);
    return [];
  }
}

/** Ziele mit Fortschritt, gemessen am 30-Tage-Snapshot. */
export async function listGoalViews(projectId: string, snapshot30d: ProjectDashboardData | null | undefined): Promise<GoalView[]> {
  const goals = await listStoredGoals(projectId);
  return goals.map((goal) => computeGoal(goal, currentGoalValue(snapshot30d, goal.metric)));
}

export async function createGoal(projectId: string, goal: Omit<StoredGoal, 'id' | 'createdAt'>, createdBy: string | null) {
  const { rows } = await sql<{ id: string; created_at: string }>`
    INSERT INTO project_goals (project_id, metric, baseline_value, target_value, due_date, created_by)
    VALUES (${projectId}::uuid, ${goal.metric}, ${goal.baselineValue}, ${goal.targetValue}, ${goal.dueDate}::date, ${createdBy}::uuid)
    RETURNING id::text, created_at
  `;
  return { ...goal, id: Number(rows[0].id), createdAt: new Date(rows[0].created_at).toISOString() };
}

export async function deleteGoal(projectId: string, goalId: number) {
  const result = await sql`DELETE FROM project_goals WHERE id = ${goalId} AND project_id = ${projectId}::uuid`;
  return (result.rowCount ?? 0) > 0;
}
