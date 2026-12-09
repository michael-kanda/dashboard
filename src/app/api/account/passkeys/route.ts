// Passkeys des eigenen Kontos: Liste, Einrichten (Optionen holen, Antwort prüfen), Entfernen.

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { logger } from '@/lib/logger';
import { relyingPartyFor } from '@/lib/passkeys/relying-party';
import { PasskeysUnavailableError, TooManyChallengesError, deletePasskey, listPasskeys, passkeyOwner } from '@/lib/passkeys/repository';
import { createRegistrationOptions, finishRegistration } from '@/lib/passkeys/webauthn';

export const dynamic = 'force-dynamic';

async function currentAccount() {
  const session = await auth();
  const user = session?.user;
  if (!user?.id || !user.email) return null;
  return { id: user.id, email: user.email, isDemo: Boolean(user.is_demo), setupRequired: Boolean(user.two_factor_setup_required) };
}

function unavailable() {
  return NextResponse.json({ available: false, passkeys: [], message: new PasskeysUnavailableError().message }, { status: 503 });
}

export async function GET() {
  const account = await currentAccount();
  if (!account) return NextResponse.json({ message: 'Nicht angemeldet' }, { status: 401 });
  try {
    return NextResponse.json({ available: true, passkeys: await listPasskeys(account.id), allowed: !account.isDemo });
  } catch (error) {
    // Kein Fehler für die Seite: sie zeigt dann „noch nicht freigeschaltet“.
    if (error instanceof PasskeysUnavailableError) return NextResponse.json({ available: false, passkeys: [], allowed: false });
    throw error;
  }
}

export async function POST(request: NextRequest) {
  const account = await currentAccount();
  if (!account) return NextResponse.json({ message: 'Nicht angemeldet' }, { status: 401 });
  if (account.isDemo) {
    return NextResponse.json({ message: 'Im Demo-Zugang lassen sich keine Passkeys einrichten.' }, { status: 403 });
  }
  if (account.setupRequired) {
    return NextResponse.json({ message: 'Bitte zuerst die Zwei-Faktor-Anmeldung einrichten.' }, { status: 403 });
  }
  const rp = relyingPartyFor(request.headers.get('host'));
  if (!rp) return NextResponse.json({ message: 'Passkeys gehen nur im Dashboard.' }, { status: 400 });

  const body = await request.json().catch(() => ({}));
  const action = typeof body?.action === 'string' ? body.action : '';

  try {
    if (action === 'options') {
      // Adresse aus der Datenbank: die Sitzung kennt nur die vom Login, auch nach einer Änderung.
      const email = (await passkeyOwner(account.id))?.email ?? account.email;
      const options = await createRegistrationOptions({ id: account.id, email }, rp);
      if ('error' in options) return NextResponse.json({ message: options.error }, { status: 409 });
      return NextResponse.json(options);
    }

    if (action === 'verify') {
      if (!body?.response || typeof body.response !== 'object') {
        return NextResponse.json({ message: 'Antwort des Geräts fehlt.' }, { status: 400 });
      }
      const result = await finishRegistration(account.id, body.response, rp, request.headers.get('user-agent'));
      if ('error' in result) return NextResponse.json({ message: result.error }, { status: 400 });
      logger.info('[Passkey] Eingerichtet für Benutzer', account.id);
      return NextResponse.json({ ok: true, name: result.name });
    }
  } catch (error) {
    if (error instanceof PasskeysUnavailableError) return unavailable();
    if (error instanceof TooManyChallengesError) return NextResponse.json({ message: error.message }, { status: 429 });
    throw error;
  }

  return NextResponse.json({ message: 'Unbekannte Aktion' }, { status: 400 });
}

export async function DELETE(request: NextRequest) {
  const account = await currentAccount();
  if (!account) return NextResponse.json({ message: 'Nicht angemeldet' }, { status: 401 });
  const id = request.nextUrl.searchParams.get('id') ?? '';
  if (!id) return NextResponse.json({ message: 'Passkey fehlt.' }, { status: 400 });
  try {
    const removed = await deletePasskey(account.id, id);
    if (!removed) return NextResponse.json({ message: 'Passkey nicht gefunden.' }, { status: 404 });
    logger.info('[Passkey] Entfernt für Benutzer', account.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof PasskeysUnavailableError) return unavailable();
    throw error;
  }
}
