// src/app/api/projects/[id]/goals/route.ts
// Ziele pro Projekt anlegen (POST) und löschen (DELETE ?goalId=). Nur Admins mit Zugriff.
// Startwert ist der aktuelle 30-Tage-Wert der Kennzahl.
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { canAccessProject } from '@/lib/project-access';
import { loadProjectPageData } from '@/lib/project-page-data';
import { computeGoal, isGoalMetric, targetFromPercent } from '@/lib/project-goals';
import { createGoal, currentGoalValue, deleteGoal } from '@/lib/project-goals-store';

export const dynamic = 'force-dynamic';

async function authorize(context: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const role = session?.user?.role;
  if (!session?.user?.id || (role !== 'ADMIN' && role !== 'SUPERADMIN')) {
    return { error: NextResponse.json({ message: 'Ziele legen nur Admins fest.' }, { status: 403 }) };
  }
  const { id: projectId } = await context.params;
  if (!(await canAccessProject(session.user, projectId))) {
    return { error: NextResponse.json({ message: 'Keine Berechtigung für dieses Projekt.' }, { status: 403 }) };
  }
  return { userId: session.user.id, projectId };
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const result = await authorize(context);
  if ('error' in result) return result.error;
  const body = await request.json().catch(() => null);
  const metric = body?.metric;
  const percent = Number(body?.percent);
  const dueDate = typeof body?.dueDate === 'string' ? body.dueDate : '';
  if (!isGoalMetric(metric)) return NextResponse.json({ message: 'Bitte eine Kennzahl wählen.' }, { status: 400 });
  if (!Number.isFinite(percent) || percent <= 0 || percent > 1000) {
    return NextResponse.json({ message: 'Bitte eine Steigerung zwischen 1 und 1000 % angeben.' }, { status: 400 });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || Date.parse(`${dueDate}T23:59:59Z`) <= Date.now()) {
    return NextResponse.json({ message: 'Das Zieldatum muss in der Zukunft liegen.' }, { status: 400 });
  }
  try {
    const data = await loadProjectPageData(result.projectId, '30d');
    const baseline = currentGoalValue(data?.dashboardData, metric);
    if (baseline === null || baseline <= 0) {
      return NextResponse.json({ message: 'Für diese Kennzahl gibt es noch keinen 30-Tage-Wert als Startpunkt.' }, { status: 422 });
    }
    const goal = await createGoal(result.projectId, {
      metric,
      baselineValue: baseline,
      targetValue: targetFromPercent(baseline, percent),
      dueDate,
    }, result.userId);
    return NextResponse.json({ goal: computeGoal(goal, baseline) });
  } catch (error) {
    console.error('[Ziele] Anlegen fehlgeschlagen:', error);
    return NextResponse.json({ message: 'Ziel konnte nicht gespeichert werden.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const result = await authorize(context);
  if ('error' in result) return result.error;
  const goalId = Number(request.nextUrl.searchParams.get('goalId'));
  if (!Number.isInteger(goalId) || goalId <= 0) return NextResponse.json({ message: 'goalId fehlt' }, { status: 400 });
  try {
    return (await deleteGoal(result.projectId, goalId))
      ? NextResponse.json({ deleted: true })
      : NextResponse.json({ message: 'Ziel nicht gefunden.' }, { status: 404 });
  } catch (error) {
    console.error('[Ziele] Löschen fehlgeschlagen:', error);
    return NextResponse.json({ message: 'Löschen fehlgeschlagen' }, { status: 500 });
  }
}
