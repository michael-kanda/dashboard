// Angaben, mit denen der Browser den Namen eines Passkeys im Passwort-Manager angleicht
// (PublicKeyCredential.signalCurrentUserDetails). Nach einer Adressänderung zeigt die
// Passwörter-App sonst weiter die alte Adresse an. Ohne Passkeys gibt es nichts anzugleichen.

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { relyingPartyFor, userHandleFor } from '@/lib/passkeys/relying-party';
import { PasskeysUnavailableError, passkeyOwner } from '@/lib/passkeys/repository';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ message: 'Nicht angemeldet' }, { status: 401 });

  const rp = relyingPartyFor(request.headers.get('host'));
  if (!rp) return NextResponse.json({ details: null });

  try {
    const owner = await passkeyOwner(userId);
    if (!owner || owner.passkeyCount === 0) return NextResponse.json({ details: null });
    return NextResponse.json({
      details: { rpId: rp.rpID, userId: userHandleFor(userId), name: owner.email, displayName: owner.email },
    });
  } catch (error) {
    if (error instanceof PasskeysUnavailableError) return NextResponse.json({ details: null });
    throw error;
  }
}
