// /api/projects/[id]/fragen-kreislauf – Widget „Was Ihre Kunden wissen wollen“ (Charlotte-Fragen × Search Console)
// GET: Themen mit Empfehlung und Stand; ein fälliger Abgleich läuft nach der Antwort im Hintergrund weiter.
// POST: „Habe ich umgesetzt“ und zurücknehmen, „Nicht relevant“ und wieder anzeigen, an die Betreuung übergeben
// (nur wenn dem Projekt eine Betreuung zugewiesen ist).
// Nur mit Sitzung (keine Gastlinks): Die Themen enthalten Fragetexte von Website-Besuchern.
// Ablauf und Löschregeln: src/lib/fragen-kreislauf/service.ts und repository.ts
import { NextRequest, NextResponse, after } from 'next/server';
import { auth } from '@/lib/auth';
import { canAccessProject } from '@/lib/project-access';
import { logger } from '@/lib/logger';
import { getFragenKreislauf } from '@/lib/fragen-kreislauf/service';
import { toTopic, todayInVienna } from '@/lib/fragen-kreislauf/logic';
import {
  FragenKreislaufMigrationError,
  assignedCaretakerEmails,
  loadSiteUrl,
  loadTopics,
  markHandedOver,
  reopenTopic,
  setDismissed,
  setImplemented,
} from '@/lib/fragen-kreislauf/repository';
import { notifyHandover } from '@/lib/fragen-kreislauf/notify';
import type { FragenKreislaufAction } from '@/lib/fragen-kreislauf/types';

export const dynamic = 'force-dynamic';
// Erster Abgleich läuft in der Anfrage (Search Console + Gemini); unter der Sperre von 5 Minuten bleiben
export const maxDuration = 240;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const noStore = { 'Cache-Control': 'no-store' };

async function authorize(context: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await context.params;
  const session = await auth();
  if (!session?.user?.id) return { error: NextResponse.json({ message: 'Nicht autorisiert' }, { status: 401 }) };
  if (!UUID.test(projectId) || !(await canAccessProject(session.user, projectId))) {
    return { error: NextResponse.json({ message: 'Zugriff verweigert' }, { status: 403 }) };
  }
  const isAdmin = session.user.role === 'ADMIN' || session.user.role === 'SUPERADMIN';
  return { session, projectId, isAdmin };
}

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const result = await authorize(context);
  if ('error' in result) return result.error;
  try {
    const { response, refresh } = await getFragenKreislauf(result.projectId, { isAdmin: result.isAdmin });
    if (refresh) {
      after(() => refresh().catch((error) => logger.warn('[Fragen-Kreislauf] Hintergrundlauf fehlgeschlagen', error)));
    }
    return NextResponse.json(response, { headers: noStore });
  } catch (error) {
    logger.error('[Fragen-Kreislauf] Laden fehlgeschlagen', error);
    return NextResponse.json({ status: 'unavailable', message: 'Die offenen Fragen konnten nicht geladen werden.' }, { status: 500, headers: noStore });
  }
}

function parseAction(body: unknown): FragenKreislaufAction | null {
  if (!body || typeof body !== 'object') return null;
  const input = body as Record<string, unknown>;
  const topicId = typeof input.topicId === 'string' && UUID.test(input.topicId) ? input.topicId : null;
  if (!topicId) return null;
  switch (input.action) {
    case 'implemented':
    case 'reopen':
    case 'dismiss':
    case 'restore':
    case 'handover':
      return { action: input.action, topicId };
    default:
      return null;
  }
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const result = await authorize(context);
  if ('error' in result) return result.error;
  const { session, projectId, isAdmin } = result;
  if (session.user.is_demo) return NextResponse.json({ message: 'In der Demo nicht möglich.' }, { status: 403 });

  const action = parseAction(await request.json().catch(() => null));
  if (!action) return NextResponse.json({ message: 'Ungültige Anfrage' }, { status: 400 });

  try {
    let changed = false;
    let notified: number | undefined;
    switch (action.action) {
      case 'handover': {
        if ((await assignedCaretakerEmails(projectId)).length === 0) {
          return NextResponse.json({ message: 'Für dieses Projekt ist keine Betreuung eingetragen.' }, { status: 409 });
        }
        changed = await markHandedOver(projectId, action.topicId, session.user.id);
        if (changed) {
          const [topics, site] = await Promise.all([loadTopics(projectId), loadSiteUrl(projectId)]);
          const stored = topics.find((topic) => topic.id === action.topicId);
          const topic = stored ? toTopic(stored) : null;
          if (topic) {
            notified = await notifyHandover({
              projectId,
              domain: site.domain ?? 'Ihre Website',
              topic,
              handedOverBy: session.user.name || session.user.email || 'Ein Nutzer',
            });
          }
        }
        break;
      }
      case 'implemented':
        changed = await setImplemented(projectId, action.topicId, todayInVienna());
        break;
      case 'reopen':
        changed = await reopenTopic(projectId, action.topicId);
        break;
      case 'dismiss':
      case 'restore':
        changed = await setDismissed(projectId, action.topicId, action.action === 'dismiss');
        break;
    }
    if (!changed) return NextResponse.json({ message: 'Das Thema hat sich gerade geändert. Bitte die Seite neu laden.' }, { status: 409 });
    return NextResponse.json({ ok: true, ...(notified !== undefined ? { notified } : {}) }, { headers: noStore });
  } catch (error) {
    if (error instanceof FragenKreislaufMigrationError) {
      return NextResponse.json({ message: isAdmin ? error.message : 'Gerade nicht möglich.' }, { status: 503 });
    }
    logger.error('[Fragen-Kreislauf] Aktion fehlgeschlagen', error);
    return NextResponse.json({ message: 'Die Änderung konnte nicht gespeichert werden.' }, { status: 500 });
  }
}
