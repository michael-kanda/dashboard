// src/components/PasskeyNameSync.tsx
// Gleicht einmal pro Browser-Sitzung den Namen der Passkeys im Passwort-Manager an die
// aktuelle Adresse des Kontos an. Ändert sich die Adresse, zeigt die Passwörter-App
// sonst beim Anmelden weiter die alte. Browser ohne diese Funktion überspringen das.
'use client';

import { useEffect } from 'react';
import { useSession } from 'next-auth/react';

interface UserDetails {
  rpId: string;
  userId: string;
  name: string;
  displayName: string;
}

type SignalCurrentUserDetails = (details: UserDetails) => Promise<void>;

function signalFunction(): SignalCurrentUserDetails | null {
  if (typeof window === 'undefined' || typeof window.PublicKeyCredential === 'undefined') return null;
  const signal = (window.PublicKeyCredential as unknown as { signalCurrentUserDetails?: SignalCurrentUserDetails })
    .signalCurrentUserDetails;
  return typeof signal === 'function' ? signal.bind(window.PublicKeyCredential) : null;
}

export default function PasskeyNameSync() {
  const { data: session, status } = useSession();
  const userId = session?.user?.id;

  useEffect(() => {
    if (status !== 'authenticated' || !userId) return;
    const signal = signalFunction();
    if (!signal) return;

    const storageKey = `dp-passkey-name-synced:${userId}`;
    try {
      if (sessionStorage.getItem(storageKey)) return;
    } catch {
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const response = await fetch('/api/account/passkeys/details', { cache: 'no-store' });
        if (!response.ok || cancelled) return;
        const { details } = (await response.json()) as { details: UserDetails | null };
        if (details) await signal(details);
        sessionStorage.setItem(storageKey, '1');
      } catch {
        // Nur Kosmetik im Passwort-Manager: beim nächsten Seitenaufruf noch einmal versuchen.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status, userId]);

  return null;
}
