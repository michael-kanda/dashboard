// src/app/api/cron/tech-watch/route.ts
// Technik-Wächter: tägliche Prüfung der Kunden-Websites, 06:00–07:30 UTC alle 30 Minuten (vercel.json).
// Der erste Lauf prüft alle Projekte, die weiteren prüfen Verdachtsfälle erneut und übernehmen, was
// das Zeitbudget nicht geschafft hat. E-Mails gehen nur raus, wenn TECH_WATCH_SEND_EMAILS=true gesetzt
// ist; ohne den Schalter bleiben fällige Meldungen offen und gehen raus, sobald er eingeschaltet wird.
import { NextRequest, NextResponse } from 'next/server';
import { sendTechNotices } from '@/lib/tech-watch/notify';
import { runTechWatch } from '@/lib/tech-watch/service';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ message: 'CRON_SECRET nicht konfiguriert' }, { status: 500 });
  if (request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
  }
  try {
    const emails = process.env.TECH_WATCH_SEND_EMAILS === 'true';
    const { summary } = await runTechWatch({
      deadlineAt: Date.now() + 240_000,
      sendNotices: emails ? (project, notices) => sendTechNotices(project, notices) : undefined,
    });
    return NextResponse.json({ ...summary, emails });
  } catch (error) {
    console.error('[Technik-Wächter] Cron fehlgeschlagen:', error);
    return NextResponse.json({ message: 'Fehler beim Technik-Wächter' }, { status: 500 });
  }
}
