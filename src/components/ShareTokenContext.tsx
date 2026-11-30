'use client';
// src/components/ShareTokenContext.tsx
// Gastansicht: stellt den Gastlink-Token bereit, damit Widgets, die Daten im Browser nachladen,
// ihn als Header mitschicken können. Außerhalb der Gastansicht ist der Wert null.
import { createContext, useContext } from 'react';
import { SHARE_TOKEN_HEADER } from '@/lib/share-link-header';

const ShareTokenContext = createContext<string | null>(null);

export function ShareTokenProvider({ token, children }: { token: string; children: React.ReactNode }) {
  return <ShareTokenContext.Provider value={token}>{children}</ShareTokenContext.Provider>;
}

export function useShareToken(): string | null {
  return useContext(ShareTokenContext);
}

/** Header für fetch: in der Gastansicht mit Token, sonst leer. */
export function shareTokenHeaders(token: string | null): Record<string, string> {
  return token ? { [SHARE_TOKEN_HEADER]: token } : {};
}
