// /api/projects/[id]/fragen-kreislauf – Widget „Offene Fragen“ (Charlotte-Fragen × Search Console)
// GET: Themen mit Stand; ein fälliger Abgleich läuft nach der Antwort im Hintergrund weiter.
// POST: Thema übergeben, erledigt/wieder offen, Landingpage zuordnen und Veröffentlichung setzen (Admins).
// Nur mit Sitzung (keine Gastlinks): Die Themen enthalten Fragetexte von Website-Besuchern.
// Ablauf und Löschregeln: src/lib/fragen-kreislauf/service.ts und repository.ts
import { NextRequest, NextResponse, after } from 'next/server';
import { auth } from '@/lib/auth';
import { canAccessProject } from '@/lib/project-access';
import { logger } from '@/lib/logger';
import { getFragenKreislauf } from '@/lib/fragen-kreislauf/service';
import { toTopic } from '@/lib/fragen-kreislauf/logic';
import {
  FragenKreislaufMigrationError,
  linkLandingpage,
  loadSiteUrl,
  loadTopics,
  markHandedOver,
  setDismissed,
  setPublished,
} from '@/lib/fragen-kreislauf/repository';
import { notifyHandover } from '@/lib/fragen-kreislauf/notify';
import type { FragenKreislaufAction } from '@/lib/fragen-kreislauf/types';

export const dynamic = 'force-dynamic';
// Erster Abgleich läuft in der Anfrage (Search Console + Gemini); unter der Sperre von 5 Minuten bleiben
export const maxDuration = 240;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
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
    case 'handover':
    case 'dismiss':
    case 'restore':
      return { action: input.action, topicId };
    case 'link': {
      const id = input.landingpageId;
      if (id === null) return { action: 'link', topicId, landingpageId: null };
      return Number.isInteger(id) && (id as number) > 0 ? { action: 'link', topicId, landingpageId: id as number } : null;
    }
    case 'publish': {
      const date = input.publishedAt;
      if (date === null) return { action: 'publish', topicId, publishedAt: null };
      return typeof date === 'string' && DATE.test(date) && !Number.isNaN(Date.parse(date)) ? { action: 'publish', topicId, publishedAt: date } : null;
    }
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
  if ((action.action === 'link' || action.action === 'publish') && !isAdmin) {
    return NextResponse.json({ message: 'Nur für Admins' }, { status: 403 });
  }

  try {
    let changed = false;
    let notified: number | undefined;
    switch (action.action) {
      case 'handover': {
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
      case 'dismiss':
      case 'restore':
        changed = await setDismissed(projectId, action.topicId, action.action === 'dismiss');
        break;
      case 'link':
        changed = await linkLandingpage(projectId, action.topicId, action.landingpageId);
        break;
      case 'publish':
        changed = await setPublished(projectId, action.topicId, action.publishedAt);
        break;
    }
    if (!changed) return NextResponse.json({ message: 'Thema nicht gefunden oder Stand passt nicht.' }, { status: 409 });
    return NextResponse.json({ ok: true, ...(notified !== undefined ? { notified } : {}) }, { headers: noStore });
  } catch (error) {
    if (error instanceof FragenKreislaufMigrationError) {
      return NextResponse.json({ message: isAdmin ? error.message : 'Gerade nicht möglich.' }, { status: 503 });
    }
    logger.error('[Fragen-Kreislauf] Aktion fehlgeschlagen', error);
    return NextResponse.json({ message: 'Die Änderung konnte nicht gespeichert werden.' }, { status: 500 });
  }
}
