// src/app/api/cron/weekly-alerts/route.ts
// Wöchentliche Warnungen an die Betreuer, montags 07:30 UTC (vercel.json).
import { NextRequest, NextResponse } from 'next/server';
import { runWeeklyAlerts } from '@/lib/alerts/service';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ message: 'CRON_SECRET nicht konfiguriert' }, { status: 500 });
  if (request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
  }
  try {
    return NextResponse.json(await runWeeklyAlerts());
  } catch (error) {
    console.error('[Warnungen] Cron fehlgeschlagen:', error);
    return NextResponse.json({ message: 'Fehler bei den Warnungen' }, { status: 500 });
  }
}
