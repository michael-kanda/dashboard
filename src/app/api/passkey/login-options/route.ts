// Optionen für die Anmeldung mit Passkey (ohne Anmeldung erreichbar).
// Liegt bewusst nicht unter /api/auth: dort antwortet NextAuth.

import { NextRequest, NextResponse } from 'next/server';
import { relyingPartyFor } from '@/lib/passkeys/relying-party';
import { PasskeysUnavailableError, TooManyChallengesError } from '@/lib/passkeys/repository';
import { createLoginOptions } from '@/lib/passkeys/webauthn';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const rp = relyingPartyFor(request.headers.get('host'));
  if (!rp) return NextResponse.json({ message: 'Passkeys gehen nur im Dashboard.' }, { status: 400 });
  try {
    return NextResponse.json(await createLoginOptions(rp), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof PasskeysUnavailableError) {
      return NextResponse.json({ message: 'Die Anmeldung mit Passkey ist noch nicht freigeschaltet.' }, { status: 503 });
    }
    if (error instanceof TooManyChallengesError) {
      return NextResponse.json({ message: error.message }, { status: 429 });
    }
    throw error;
  }
}
