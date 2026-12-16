// src/app/api/monatsbericht/abmelden/route.ts
// Abmelden vom Monatsbericht, (k=ads) vom Google Ads Bericht oder (k=tech) vom Technik-Wächter: aus dem Formular der Abmeldeseite
// oder per Ein-Klick-Abmeldung im Mailprogramm (List-Unsubscribe-Post). Nur mit gültiger Signatur
// aus der E-Mail; die Abmeldung gilt nur für den Bericht, aus dem der Link stammt.
import { NextRequest, NextResponse } from 'next/server';
import { recordOptOut } from '@/lib/monthly-report/service';
import { recordAdsOptOut } from '@/lib/google-ads-report/service';
import { recordTechOptOut } from '@/lib/tech-watch/notify';
import { parseOptOutKind, verifyOptOut } from '@/lib/monthly-report/token';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const projectId = params.get('p') ?? '';
  const recipientHash = params.get('r') ?? '';
  const signature = params.get('s') ?? '';
  const kind = parseOptOutKind(params.get('k'));
  if (!UUID.test(projectId) || !verifyOptOut(projectId, recipientHash, signature, undefined, kind)) {
    return NextResponse.json({ message: 'Der Abmeldelink ist ungültig.' }, { status: 400 });
  }
  try {
    if (kind === 'ads') await recordAdsOptOut(projectId, recipientHash);
    else if (kind === 'tech') await recordTechOptOut(projectId, recipientHash);
    else await recordOptOut(projectId, recipientHash);
  } catch (error) {
    console.error('[Monatsbericht] Abmeldung fehlgeschlagen:', error);
    return NextResponse.json({ message: 'Abmeldung fehlgeschlagen. Bitte später erneut versuchen.' }, { status: 500 });
  }
  // Formular der Abmeldeseite: zurück mit Bestätigung; Mailprogramme werten nur den Status aus.
  if (request.headers.get('content-type')?.includes('application/x-www-form-urlencoded')
    && (await request.formData().catch(() => null))?.get('from') === 'seite') {
    const done = new URL('/monatsbericht/abmelden', request.nextUrl);
    done.searchParams.set('fertig', '1');
    if (kind !== 'monthly') done.searchParams.set('k', kind);
    return NextResponse.redirect(done, 303);
  }
  return NextResponse.json({ message: 'Abgemeldet.' });
}
