// src/hooks/useAiTrafficExtended.ts
'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import type { AiTrafficExtendedData } from '@/lib/ai-traffic-extended-v2';
import { shareTokenHeaders, useShareToken } from '@/components/ShareTokenContext';

/**
 * Geteilter Hook für KI-Traffic Detail-Daten.
 * - Module-Level-Cache pro (projectId, dateRange) verhindert Doppel-Fetch,
 *   wenn AiTrafficCard und AiTrafficModelTrendChart parallel geladen sind.
 * - Pending-Promises werden geteilt: zweiter Aufruf bekommt das laufende Promise.
 */

interface CacheEntry {
  data?: AiTrafficExtendedData | null;
  promise?: Promise<FetchExtendedResult>;
  error?: string;
  timestamp: number;
  retryAfterMs?: number;
}

const cache = new Map<string, CacheEntry>();

/**
 * Feste Daten statt API-Abruf, z. B. für die öffentliche Demo ohne Projekt.
 * Ist ein Wert gesetzt, fragt der Hook keine Daten vom Server ab.
 */
export const AiTrafficExtendedDemoContext = createContext<AiTrafficExtendedData | null>(null);
const CACHE_TTL_MS = 60_000; // 1 min — selber Visit, gleicher Filter → kein Refetch
const QUOTA_CACHE_TTL_MS = 55 * 60 * 1000;
const TRANSIENT_CACHE_TTL_MS = 5 * 60 * 1000;

interface FetchExtendedResult {
  data: AiTrafficExtendedData | null | undefined;
  retryAfterMs?: number;
}

function isAbortError(error: unknown) {
  if (error instanceof DOMException && error.name === 'AbortError') return true;
  if (error instanceof Error) {
    return error.name === 'AbortError' || error.message.toLowerCase().includes('aborted');
  }
  return false;
}

function cacheKey(projectId: string | undefined, dateRange: string): string {
  return `${projectId ?? 'default'}::${dateRange}`;
}

async function fetchExtended(projectId: string | undefined, dateRange: string, shareToken: string | null): Promise<FetchExtendedResult> {
  const params = new URLSearchParams({ dateRange });
  if (projectId) params.set('projectId', projectId);
  // In der Gastansicht (ohne Sitzung) weist der Gastlink-Token den Lesezugriff nach
  const response = await fetch(`/api/ai-traffic-detail-v2?${params.toString()}`, { headers: shareTokenHeaders(shareToken) });

  const contentType = response.headers.get('content-type');
  if (!contentType || !contentType.includes('application/json')) {
    throw new Error(`Server lieferte kein JSON (Status: ${response.status})`);
  }
  const result = await response.json();
  if (result?.quotaLimited) {
    return { data: null, retryAfterMs: result.retryAfterMs ?? QUOTA_CACHE_TTL_MS };
  }
  if (result?.transient) {
    return { data: null, retryAfterMs: result.retryAfterMs ?? TRANSIENT_CACHE_TTL_MS };
  }
  if (!response.ok) throw new Error(result.error || `HTTP ${response.status}`);
  return { data: result.data || undefined };
}

interface ResolvedExtended {
  data: AiTrafficExtendedData | undefined;
  error: string | undefined;
}

/**
 * Daten aus dem Cache, aus einem laufenden Abruf oder frisch vom Server (ohne React-State).
 * null: Abruf abgebrochen, Ergebnis verwerfen.
 */
async function resolveExtended(projectId: string, dateRange: string, shareToken: string | null): Promise<ResolvedExtended | null> {
  const key = cacheKey(projectId, dateRange);
  const cached = cache.get(key);
  const now = Date.now();

  // Frischer Cache → sofort liefern, kein Fetch
  if (cached?.data !== undefined && now - cached.timestamp < CACHE_TTL_MS) {
    return { data: cached.data || undefined, error: undefined };
  }
  // Kontingent erschöpft oder vorübergehend nicht verfügbar → bis zum Ablauf nicht erneut fragen
  if (cached?.retryAfterMs && now - cached.timestamp < Math.max(cached.retryAfterMs, QUOTA_CACHE_TTL_MS)) {
    return { data: undefined, error: undefined };
  }
  // Laufender Fetch → an Promise hängen
  if (cached?.promise) {
    try {
      const result = await cached.promise;
      return { data: result.data || undefined, error: undefined };
    } catch (err) {
      if (isAbortError(err)) return null;
      return { data: undefined, error: err instanceof Error ? err.message : 'Unbekannter Fehler' };
    }
  }

  // Frischer Fetch
  const promise = fetchExtended(projectId, dateRange, shareToken);
  cache.set(key, { promise, timestamp: now });
  try {
    const result = await promise;
    const cacheEntry: CacheEntry = { timestamp: Date.now() };
    if (result.data !== undefined) cacheEntry.data = result.data;
    if (result.data === null) cacheEntry.retryAfterMs = result.retryAfterMs ?? TRANSIENT_CACHE_TTL_MS;
    cache.set(key, cacheEntry);
    return { data: result.data || undefined, error: undefined };
  } catch (err) {
    if (isAbortError(err)) {
      cache.delete(key);
      return null;
    }
    const msg = err instanceof Error ? err.message : 'Unbekannter Fehler';
    cache.set(key, { error: msg, timestamp: Date.now() });
    return { data: undefined, error: msg };
  }
}

export function useAiTrafficExtended(projectId: string | undefined, dateRange: string) {
  const demoData = useContext(AiTrafficExtendedDemoContext);
  const shareToken = useShareToken();
  const key = projectId ? cacheKey(projectId, dateRange) : null;
  // Ergebnis mit dem Schlüssel, für den es geladen wurde; „lädt“ heißt: passt noch nicht zum aktuellen.
  const [loaded, setLoaded] = useState<(ResolvedExtended & { key: string }) | null>(null);

  useEffect(() => {
    if (demoData || !projectId || !key) return;
    let active = true;
    void resolveExtended(projectId, dateRange, shareToken).then((result) => {
      if (active && result) setLoaded({ key, ...result });
    });
    return () => { active = false; };
  }, [demoData, projectId, dateRange, key, shareToken]);

  if (demoData) return { data: demoData, isLoading: false, error: undefined };
  if (!key) return { data: undefined, isLoading: false, error: undefined };
  const current = loaded?.key === key ? loaded : null;
  // Während ein neuer Zeitraum lädt, bleiben die bisherigen Daten sichtbar (wie zuvor)
  return { data: current ? current.data : loaded?.data, isLoading: !current, error: current?.error };
}
