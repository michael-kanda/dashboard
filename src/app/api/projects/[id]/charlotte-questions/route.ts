// GET /api/projects/[id]/charlotte-questions – Fragen an den Charlotte-Chatbot ohne Antwort (maskiert, 30 Tage)
// Nur mit Sitzung (keine Gastlinks): Die Fragetexte stammen von Website-Besuchern.
// Zwischenspeicher charlotte_questions_cache: bis 12 h ohne neuen Abruf; ist Charlotte nicht erreichbar,
// höchstens 48 h alter Stand. Verweigert Charlotte die Freigabe, wird der Stand sofort gelöscht.
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { canAccessProject } from '@/lib/project-access';
import { fetchCharlotteSummary } from '@/lib/charlotte/client';
import {
  deleteCharlotteQuestions, loadCharlotteTenantId, readCharlotteQuestions, writeCharlotteQuestions,
} from '@/lib/charlotte/repository';
import { questionsCacheState, type CharlotteQuestionsResponse } from '@/lib/charlotte/types';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply = (body: CharlotteQuestionsResponse, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ message: 'Nicht autorisiert' }, { status: 401 });
  if (!UUID.test(id) || !(await canAccessProject(session.user, id))) {
    return NextResponse.json({ message: 'Zugriff verweigert' }, { status: 403 });
  }

  const tenantId = await loadCharlotteTenantId(id);
  if (!tenantId) return reply({ status: 'not_configured' });

  const cached = await readCharlotteQuestions(id, tenantId);
  const state = questionsCacheState(cached?.fetchedAt);
  if (cached && state.fresh) return reply({ status: 'available', questions: cached.questions, fetchedAt: cached.fetchedAt });

  // Nur die Fragen werden gebraucht; der Zeitraum für die Zähler ist hier egal (heute, UTC wie bei Charlotte).
  const today = new Date().toISOString().slice(0, 10);
  const result = await fetchCharlotteSummary({ tenantId, projectId: id, from: today, to: today });
  if (result.kind === 'ok') {
    await writeCharlotteQuestions(id, tenantId, result.questions);
    return reply({ status: 'available', questions: result.questions, fetchedAt: result.dashboard.fetchedAt });
  }
  if (result.kind === 'not_linked') {
    await deleteCharlotteQuestions(id);
    return reply({ status: 'not_linked' });
  }
  if (cached && state.usable) return reply({ status: 'available', questions: cached.questions, fetchedAt: cached.fetchedAt });
  return reply({
    status: 'unavailable',
    message: result.kind === 'not_configured' ? 'Die Charlotte-Anbindung ist noch nicht eingerichtet.' : 'Charlotte ist gerade nicht erreichbar.',
  });
}
