'use client';

import { useSyncExternalStore } from 'react';
import { browserSupportsWebAuthn } from '@simplewebauthn/browser';

const subscribe = () => () => {};

/** Kann dieser Browser Passkeys? Auf dem Server und beim ersten Rendern: false. */
export function usePasskeySupport(): boolean {
  return useSyncExternalStore(subscribe, browserSupportsWebAuthn, () => false);
}
