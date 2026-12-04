// src/lib/charlotte/questions-service.ts
// Fragen an den Charlotte-Chatbot ohne Antwort (maskiert, 30 Tage) für ein Projekt laden.
// Zwischenspeicher charlotte_questions_cache: bis 12 h ohne neuen Abruf; ist Charlotte nicht erreichbar,
// höchstens 48 h alter Stand. Verweigert Charlotte die Freigabe, werden alle gespeicherten Fragetexte
// sofort gelöscht (auch die im Fragen-Kreislauf).
// Nur für angemeldete Nutzer des Projekts aufrufen, nie für Gastlinks.
import { fetchCharlotteSummary } from './client';
import { deleteCharlotteQuestions, loadCharlotteTenantId, readCharlotteQuestions, writeCharlotteQuestions } from './repository';
import { questionsCacheState, type CharlotteQuestionsResponse } from './types';
import { deleteChatTexts } from '@/lib/fragen-kreislauf/repository';

export async function getCharlotteQuestions(projectId: string): Promise<CharlotteQuestionsResponse> {
  const tenantId = await loadCharlotteTenantId(projectId);
  if (!tenantId) return { status: 'not_configured' };

  const cached = await readCharlotteQuestions(projectId, tenantId);
  const state = questionsCacheState(cached?.fetchedAt);
  if (cached && state.fresh) return { status: 'available', questions: cached.questions, fetchedAt: cached.fetchedAt };

  // Nur die Fragen werden gebraucht; der Zeitraum für die Zähler ist hier egal (heute, UTC wie bei Charlotte).
  const today = new Date().toISOString().slice(0, 10);
  const result = await fetchCharlotteSummary({ tenantId, projectId, from: today, to: today });
  if (result.kind === 'ok') {
    await writeCharlotteQuestions(projectId, tenantId, result.questions);
    return { status: 'available', questions: result.questions, fetchedAt: result.dashboard.fetchedAt };
  }
  if (result.kind === 'not_linked') {
    await deleteCharlotteQuestions(projectId);
    await deleteChatTexts(projectId);
    return { status: 'not_linked' };
  }
  if (cached && state.usable) return { status: 'available', questions: cached.questions, fetchedAt: cached.fetchedAt };
  return {
    status: 'unavailable',
    message: result.kind === 'not_configured' ? 'Die Charlotte-Anbindung ist noch nicht eingerichtet.' : 'Charlotte ist gerade nicht erreichbar.',
  };
}
