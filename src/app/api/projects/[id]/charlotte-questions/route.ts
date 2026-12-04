// GET /api/projects/[id]/charlotte-questions – Fragen an den Charlotte-Chatbot ohne Antwort (maskiert, 30 Tage)
// Nur mit Sitzung (keine Gastlinks): Die Fragetexte stammen von Website-Besuchern.
// Zwischenspeicher und Löschregeln: src/lib/charlotte/questions-service.ts
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { canAccessProject } from '@/lib/project-access';
import { getCharlotteQuestions } from '@/lib/charlotte/questions-service';
import type { CharlotteQuestionsResponse } from '@/lib/charlotte/types';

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

  const result = await getCharlotteQuestions(id);
  return reply(result);
}
