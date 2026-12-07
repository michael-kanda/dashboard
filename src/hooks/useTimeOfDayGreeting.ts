// src/hooks/useTimeOfDayGreeting.ts
'use client';

import { useSyncExternalStore } from 'react';
import { greetingForTime } from '@/lib/greeting';

// Einmal pro Minute neu prüfen, damit ein offener Tab zur Mittagszeit auf „Mahlzeit“ wechselt.
function subscribe(onChange: () => void) {
  const timer = window.setInterval(onChange, 60_000);
  return () => window.clearInterval(timer);
}

const getSnapshot = () => greetingForTime(new Date());
// Auf dem Server ist die Ortszeit des Nutzers unbekannt; der Gruß erscheint erst im Browser.
const getServerSnapshot = () => null;

/** Gruß nach Ortszeit des Browsers, auf dem Server `null`. */
export function useTimeOfDayGreeting(): string | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
