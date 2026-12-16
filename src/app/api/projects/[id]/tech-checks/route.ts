// src/app/api/projects/[id]/tech-checks/route.ts
// Technik-Wächter: „Jetzt prüfen“ für ein Projekt (POST). Kunde und Admins mit Zugriff, höchstens
// einmal in 15 Minuten, ohne E-Mails. Das Widget bekommt die Ergebnisse sonst mit der Seite (project-extras).
import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { canAccessProject } from '@/lib/project-access';
import { loadTechWatchView } from '@/lib/tech-watch/load-view';
import { runManualCheck } from '@/lib/tech-watch/service';

export const dynamic = 'force-dynamic';
// Startseite, Zertifikate, robots.txt und bis zu 10 Seiten, jeweils mit Zeitlimit
export const maxDuration = 120;

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ message: 'Bitte melden Sie sich an.' }, { status: 401 });
  const { id: projectId } = await context.params;
  if (!(await canAccessProject(session.user, projectId))) {
    return NextResponse.json({ message: 'Keine Berechtigung für dieses Projekt.' }, { status: 403 });
  }
  try {
    const result = await runManualCheck(projectId);
    if (result.status === 'not_found') {
      return NextResponse.json({ message: 'Für dieses Projekt ist keine Website-Adresse eingetragen.' }, { status: 404 });
    }
    if (result.status === 'cooldown') {
      return NextResponse.json({ message: 'Die letzte Prüfung ist erst ein paar Minuten her. Bitte versuchen Sie es später noch einmal.' }, { status: 429 });
    }
    return NextResponse.json({ view: await loadTechWatchView(projectId) });
  } catch (error) {
    console.error('[Technik-Wächter] Jetzt prüfen fehlgeschlagen:', error);
    return NextResponse.json({ message: 'Die Prüfung hat nicht geklappt. Bitte versuchen Sie es später noch einmal.' }, { status: 500 });
  }
}
