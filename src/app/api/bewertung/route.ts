// src/app/api/bewertung/route.ts
// Sternebewertung aus dem Footer von www.datapeak.at entgegennehmen.
import { NextResponse } from 'next/server';
import { readClientIp } from '@/lib/login-throttle';
import { hashRatingVoter, parseRating, submitRating } from '@/lib/site-rating';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  // Nur Abgaben von der eigenen Seite annehmen
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  if (!origin || !host || new URL(origin).host !== host) {
    return NextResponse.json({ error: 'Nicht erlaubt.' }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const rating = parseRating(body?.rating);
  if (rating === null) {
    return NextResponse.json({ error: 'Bitte 1 bis 5 Sterne wählen.' }, { status: 400 });
  }

  const voterHash = hashRatingVoter(readClientIp(request));
  if (!voterHash) {
    return NextResponse.json({ error: 'Bewertung gerade nicht möglich.' }, { status: 400 });
  }

  const result = await submitRating(voterHash, rating);
  if (!result.ok) {
    const status = result.reason === 'limit' ? 429 : 503;
    return NextResponse.json({ error: 'Bewertung gerade nicht möglich. Bitte später noch einmal.' }, { status });
  }
  return NextResponse.json({ summary: result.summary });
}
