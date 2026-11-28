// src/app/api/projects/[id]/events/route.ts
// Markierungen im Verlauf anlegen (POST) und löschen (DELETE ?eventId=).
// Admins mit Zugriff und der Kunde selbst; nicht in der Demo.
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { canAccessProject } from '@/lib/project-access';
import { createProjectEvent, deleteProjectEvent, parseEventInput } from '@/lib/project-events';

export const dynamic = 'force-dynamic';

async function authorize(context: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const { id: projectId } = await context.params;
  if (!session?.user?.id) return { error: NextResponse.json({ message: 'Bitte anmelden' }, { status: 401 }) };
  if (session.user.is_demo) return { error: NextResponse.json({ message: 'In der Demo nicht möglich.' }, { status: 403 }) };
  if (!(await canAccessProject(session.user, projectId))) {
    return { error: NextResponse.json({ message: 'Keine Berechtigung für dieses Projekt.' }, { status: 403 }) };
  }
  const isStaff = session.user.role === 'ADMIN' || session.user.role === 'SUPERADMIN';
  return { userId: session.user.id, isStaff, projectId };
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const result = await authorize(context);
  if ('error' in result) return result.error;
  const input = parseEventInput(await request.json().catch(() => null));
  if ('error' in input) return NextResponse.json({ message: input.error }, { status: 400 });
  try {
    const event = await createProjectEvent(result.projectId, input, result.userId);
    return NextResponse.json({ event });
  } catch (error) {
    console.error('[Markierungen] Anlegen fehlgeschlagen:', error);
    return NextResponse.json({ message: 'Markierung konnte nicht gespeichert werden.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const result = await authorize(context);
  if ('error' in result) return result.error;
  const eventId = Number(request.nextUrl.searchParams.get('eventId'));
  if (!Number.isInteger(eventId) || eventId <= 0) return NextResponse.json({ message: 'eventId fehlt' }, { status: 400 });
  try {
    const deleted = await deleteProjectEvent(result.projectId, eventId, { id: result.userId, isStaff: result.isStaff });
    return deleted
      ? NextResponse.json({ deleted: true })
      : NextResponse.json({ message: 'Nur eigene Markierungen lassen sich löschen.' }, { status: 403 });
  } catch (error) {
    console.error('[Markierungen] Löschen fehlgeschlagen:', error);
    return NextResponse.json({ message: 'Löschen fehlgeschlagen' }, { status: 500 });
  }
}
