// src/app/api/ai-traffic-detail-v2/route.ts
// API Route für erweiterte KI-Traffic Analyse mit Intent & Journey
//
// UMBAU (Quota-Härtung):
//  1. Persistenter Cooldown in Postgres statt In-Memory-Map (funktioniert über
//     mehrere Vercel-Lambda-Instanzen hinweg).
//  2. Postgres-Result-Cache (Default 30 Min). Eliminiert den Großteil der
//     GA4-Calls und ist die nachhaltigste Quota-Entlastung.
//  3. Stale-While-Cooldown: Ist die Quota gesperrt, werden vorhandene (auch
//     ältere) Cache-Daten ausgeliefert statt eines Fehlers.
//
//  Voraussetzung: Migration db/migrations/ga4_cache_cooldown.sql ausführen.
//
//  UMBAU (Timeout-Härtung):
//  4. Transiente Fehler (GA4-Timeout/Abort, Netzwerkabbrüche) werden erkannt
//     und wie ein "weicher" Ausfall behandelt: Stale-Cache ausliefern statt
//     500er. Ohne Cache -> 503 mit klarer Meldung (KEIN Cooldown, da kein
//     Quota-Problem vorliegt).
//
//  UMBAU (Stale-While-Revalidate):
//  5. Existiert IRGENDEIN Cache-Eintrag (egal wie alt), wird er SOFORT
//     ausgeliefert und die Aktualisierung läuft nach der Response im
//     Hintergrund (waitUntil). Nur der allererste Aufruf pro Property/
//     Zeitraum lädt synchron — bei großen Properties dauert ein einzelner
//     GA4-Report 30–50 s, das ist synchron nicht zumutbar.

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { canAccessProject } from '@/lib/project-access';
import { guestCanReadProject } from '@/lib/share-link-access';
import { sql } from '@vercel/postgres';
import { getAiTrafficExtendedWithComparison } from '@/lib/ai-traffic-extended-v2';
import {
  releaseGa4RequestLock,
  tryAcquireGa4RequestLock,
} from '@/lib/ga4-request-lock';
import { logger } from '@/lib/logger';
import { errorFields } from '@/lib/errors';

type VercelRequestContext = { get?: () => { waitUntil?: unknown } | undefined };

// Hintergrund-Tasks nach der Response am Leben halten (SWR-Refresh), OHNE
// Paket-Abhängigkeit: derselbe Mechanismus, den @vercel/functions intern
// nutzt. Fehlt der Context (lokal/Tests), läuft der Task fire-and-forget.
function vercelWaitUntil(task: Promise<unknown>): void {
  try {
    const ctx = (globalThis as { [key: symbol]: VercelRequestContext | undefined })[Symbol.for('@vercel/request-context')]?.get?.();
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(task);
    }
  } catch {
    // Best-Effort: Task läuft als fire-and-forget weiter.
  }
}

// 120 s: greift nur noch beim synchronen Erstaufruf ohne Cache und für den
// Hintergrund-Refresh (waitUntil zählt zur Function-Laufzeit). Muss größer
// sein als TOTAL_GA4_BUDGET_MS (100 s) in der V2-Lib.
export const maxDuration = 120;

const QUOTA_COOLDOWN_MS = 55 * 60 * 1000;
const TRANSIENT_RETRY_AFTER_MS = 5 * 60 * 1000;
// GA4-Daten aktualisieren sich nur periodisch — ein paar Minuten Cache sind
// fachlich unkritisch und sparen massiv GA4-Calls.
const CACHE_TTL_MS = 30 * 60 * 1000;

// In-Memory-Dedup nur als Best-Effort-Optimierung INNERHALB einer warmen
// Instanz. Der eigentliche instanzübergreifende Schutz läuft über DB-Cooldown
// und DB-Cache.
const inFlightRequests = new Map<string, Promise<unknown>>();

function getQuotaMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  const cause = errorFields(error).cause?.message;
  return cause || message;
}

function isGa4QuotaError(error: unknown) {
  const err = errorFields(error);
  const status = err.status || err.code || err.response?.status;
  const message = getQuotaMessage(error).toLowerCase();
  return status === 429 || message.includes('quota') || message.includes('resource_exhausted');
}

/**
 * Transiente Fehler: GA4-Client-Timeout (gaxios bricht per AbortSignal ab,
 * Meldung "The operation was aborted."), Netzwerkabbrüche etc.
 * Diese Fälle sind KEIN Quota-Problem -> kein Cooldown setzen, aber wie bei
 * Quota Stale-Cache bevorzugen, statt einen 500er an den Client zu geben.
 *
 * Hinweis: Das eigentliche 20s-Timeout kommt aus dem GA4-Client in
 * lib/ai-traffic-extended-v2 (gaxios `timeout: 20000`). Dort ggf. auf
 * 40-45s erhöhen und/oder die Teil-Reports sequenziell statt parallel
 * feuern — maxDuration oben ist darauf abgestimmt.
 */
function isTransientGa4Error(error: unknown) {
  const message = getQuotaMessage(error).toLowerCase();
  const err = errorFields(error);
  const type =
    err.type ||
    err.error?.type ||
    err.cause?.type;
  return (
    type === 'aborted' ||
    err.name === 'AbortError' ||
    message.includes('aborted') ||
    message.includes('timeout') ||
    message.includes('etimedout') ||
    message.includes('econnreset') ||
    message.includes('socket hang up') ||
    message.includes('fetch failed')
  );
}

// ---------------------------------------------------------------------------
// Persistenter Cooldown (Postgres)
// ---------------------------------------------------------------------------

/** Liefert den Cooldown-Endzeitpunkt (ms epoch) oder 0, wenn keiner aktiv ist. */
async function getCooldownUntil(propertyId: string): Promise<number> {
  try {
    const { rows } = await sql`
      SELECT cooldown_until FROM ga4_quota_cooldown WHERE property_id = ${propertyId}
    `;
    if (rows.length === 0) return 0;
    return new Date(rows[0].cooldown_until).getTime();
  } catch (err) {
    // Cache-/Cooldown-Infrastruktur darf den Hauptpfad nie blockieren.
    console.warn('[AI Traffic V2] Cooldown-Lookup fehlgeschlagen:', err);
    return 0;
  }
}

async function setCooldown(propertyId: string): Promise<number> {
  const until = Date.now() + QUOTA_COOLDOWN_MS;
  try {
    await sql`
      INSERT INTO ga4_quota_cooldown (property_id, cooldown_until)
      VALUES (${propertyId}, ${new Date(until).toISOString()})
      ON CONFLICT (property_id)
      DO UPDATE SET cooldown_until = EXCLUDED.cooldown_until
    `;
  } catch (err) {
    console.warn('[AI Traffic V2] Cooldown-Schreiben fehlgeschlagen:', err);
  }
  return until;
}

// ---------------------------------------------------------------------------
// Result-Cache (Postgres)
// ---------------------------------------------------------------------------

interface CacheHit {
  payload: unknown;
  ageMs: number;
}

async function readCache(cacheKey: string): Promise<CacheHit | null> {
  try {
    const { rows } = await sql`
      SELECT payload, created_at FROM ga4_ai_traffic_cache WHERE cache_key = ${cacheKey}
    `;
    if (rows.length === 0) return null;
    return {
      payload: rows[0].payload,
      ageMs: Date.now() - new Date(rows[0].created_at).getTime(),
    };
  } catch (err) {
    console.warn('[AI Traffic V2] Cache-Lookup fehlgeschlagen:', err);
    return null;
  }
}

async function writeCache(cacheKey: string, payload: unknown): Promise<void> {
  try {
    await sql`
      INSERT INTO ga4_ai_traffic_cache (cache_key, payload, created_at)
      VALUES (${cacheKey}, ${JSON.stringify(payload)}::jsonb, now())
      ON CONFLICT (cache_key)
      DO UPDATE SET payload = EXCLUDED.payload, created_at = EXCLUDED.created_at
    `;
  } catch (err) {
    console.warn('[AI Traffic V2] Cache-Schreiben fehlgeschlagen:', err);
  }
}

function quotaLimitedResponse(cooldownUntil: number, message: string) {
  const retryAfterMs = Math.max(0, cooldownUntil - Date.now());
  return NextResponse.json({
    success: false,
    data: null,
    quotaLimited: true,
    retryAfterMs,
    error: message,
  });
}

function transientGa4Response(message: string) {
  return NextResponse.json({
    success: false,
    data: null,
    transient: true,
    retryAfterMs: TRANSIENT_RETRY_AFTER_MS,
    error: message,
  });
}

export async function GET(request: NextRequest) {
  try {
    // Parameter
    const { searchParams } = new URL(request.url);
    const projectId = searchParams.get('projectId');
    const dateRange = searchParams.get('dateRange') || '30d';

    // Auth: angemeldet oder Gastlink für genau dieses Projekt (nur lesen)
    const session = await auth();
    const isGuest = !session?.user?.email && await guestCanReadProject(request, projectId);
    if (!session?.user?.email && !isGuest) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // User & Projekt laden
    let ga4PropertyId: string | null = null;

    if (projectId && !isGuest && session?.user && !(await canAccessProject(session.user, projectId))) {
      return NextResponse.json({ error: 'Zugriff verweigert' }, { status: 403 });
    }

    if (projectId) {
      // KORREKTUR: Projekte sind technisch User-Einträge in der 'users'-Tabelle.
      // Wir fragen daher die 'users'-Tabelle ab, nicht 'projects'.
      const { rows: projectRows } = await sql`
        SELECT ga4_property_id FROM users WHERE id = ${projectId}::uuid
      `;
      if (projectRows.length > 0) {
        ga4PropertyId = projectRows[0].ga4_property_id;
      }
    } else if (session?.user?.email) {
      // User-basiert (Fallback auf den aktuell eingeloggten User)
      const { rows: userRows } = await sql`
        SELECT ga4_property_id FROM users WHERE email = ${session.user.email}
      `;
      if (userRows.length > 0) {
        ga4PropertyId = userRows[0].ga4_property_id;
      }
    }

    if (!ga4PropertyId) {
      console.warn(`[AI Traffic V2] No GA4 Property ID found. ProjectId: ${projectId}, User: ${session?.user?.id ?? 'Gast'}`);
      return NextResponse.json({
        data: null,
        error: 'Keine GA4 Property ID gefunden'
      });
    }

    // Datumsberechnung
    // end = gestern (GA4-Daten für heute sind noch unvollständig)
    const end = new Date();
    end.setDate(end.getDate() - 1);

    let days = 30;
    switch (dateRange) {
      case '30d': days = 30; break;
      case '3m': days = 90; break;
      case '6m': days = 180; break;
      case '12m': days = 365; break;
      case '18m': days = 548; break;
      case '24m': days = 730; break;
    }

    // WICHTIG: start IMMER von end ableiten (nicht von "heute").
    // Sonst entsteht am Monatsersten ein invertierter Range, weil
    // .getDate() nur den Tag-im-Monat liefert und über Monatsgrenzen kippt.
    const start = new Date(end);
    start.setDate(start.getDate() - days);

    // Vorperiode für Vergleich (lückenlos direkt vor dem aktuellen Zeitraum)
    const prevEnd = new Date(start);
    prevEnd.setDate(prevEnd.getDate() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setDate(prevStart.getDate() - days);

    const currentStartStr = start.toISOString().split('T')[0];
    const currentEndStr = end.toISOString().split('T')[0];
    const prevStartStr = prevStart.toISOString().split('T')[0];
    const prevEndStr = prevEnd.toISOString().split('T')[0];

    const cacheKey = `${ga4PropertyId}:${currentStartStr}:${currentEndStr}:${prevStartStr}:${prevEndStr}`;
    const lockKey = `ga4-ai-detail:${ga4PropertyId}`;

    // 1) Frischer Cache? -> sofort ausliefern, kein GA4-Call.
    const cached = await readCache(cacheKey);
    if (cached && cached.ageMs < CACHE_TTL_MS) {
      return NextResponse.json({
        success: true,
        data: cached.payload,
        cached: true,
        meta: {
          dateRange,
          cacheAgeMs: cached.ageMs,
          currentPeriod: { start: currentStartStr, end: currentEndStr },
          previousPeriod: { start: prevStartStr, end: prevEndStr }
        }
      });
    }

    // 2) Cooldown-Status holen (für SWR-Entscheidung und Schritt 2b).
    const cooldownUntil = await getCooldownUntil(ga4PropertyId);
    const cooldownActive = cooldownUntil > Date.now();

    // 2a) STALE-WHILE-REVALIDATE: Es gibt einen Cache-Eintrag (älter als TTL,
    //     egal wie alt) -> SOFORT ausliefern. Aktualisierung läuft nach der
    //     Response im Hintergrund (waitUntil), sofern keine Quota-Sperre
    //     aktiv ist. Der Nutzer wartet damit nie auf GA4, sobald einmal
    //     Daten existieren — bei großen Properties dauert ein Report 30–50 s.
    if (cached) {
      if (!cooldownActive && !inFlightRequests.has(lockKey)) {
        const refreshTask = (async () => {
          const lock = await tryAcquireGa4RequestLock(lockKey);
          if (!lock) {
            logger.debug(`[AI Traffic V2] Hintergrund-Refresh übersprungen, bereits aktiv: ${lockKey}`);
            inFlightRequests.delete(lockKey);
            return;
          }

          try {
            logger.debug(`[AI Traffic V2] Hintergrund-Refresh startet für ${ga4PropertyId}`);
            const fresh = await getAiTrafficExtendedWithComparison(
              ga4PropertyId,
              currentStartStr,
              currentEndStr,
              prevStartStr,
              prevEndStr
            );
            await writeCache(cacheKey, fresh);
            logger.debug(`[AI Traffic V2] Hintergrund-Refresh OK für ${ga4PropertyId}`);
          } catch (error) {
            if (isGa4QuotaError(error)) {
              await setCooldown(ga4PropertyId);
              console.warn('[AI Traffic V2] Quota-Cooldown im Hintergrund-Refresh aktiviert:', getQuotaMessage(error));
            } else {
              console.warn('[AI Traffic V2] Hintergrund-Refresh fehlgeschlagen:', getQuotaMessage(error));
            }
          } finally {
            await releaseGa4RequestLock(lock);
            inFlightRequests.delete(lockKey);
          }
        })();
        inFlightRequests.set(lockKey, refreshTask);
        vercelWaitUntil(refreshTask);
      }
      return NextResponse.json({
        success: true,
        data: cached.payload,
        cached: true,
        stale: true,
        revalidating: !cooldownActive,
        meta: {
          dateRange,
          cacheAgeMs: cached.ageMs,
          ...(cooldownActive ? { retryAfterMs: Math.max(0, cooldownUntil - Date.now()) } : {}),
          currentPeriod: { start: currentStartStr, end: currentEndStr },
          previousPeriod: { start: prevStartStr, end: prevEndStr }
        }
      });
    }

    // 2b) Kein Cache UND Quota im Cooldown -> klare quotaLimited-Antwort.
    if (cooldownActive) {
      return quotaLimitedResponse(
        cooldownUntil,
        'GA4-Quota ist vorübergehend erschöpft. Die KI-Traffic-Detaildaten werden später automatisch wieder geladen.'
      );
    }

    logger.debug(`[AI Traffic V2] Loading data for ${ga4PropertyId}`);

    // 3) ERSTAUFRUF ohne Cache: synchron laden (mit In-Flight-Dedup innerhalb
    //    der Instanz). Kann bei großen Properties lange dauern — passiert pro
    //    Property/Zeitraum aber nur ein einziges Mal, danach greift SWR.
    const existingRequest = inFlightRequests.get(lockKey);
    const lock = existingRequest ? null : await tryAcquireGa4RequestLock(lockKey);

    if (!existingRequest && !lock) {
      return transientGa4Response('GA4-Daten werden bereits aktualisiert. Bitte gleich erneut öffnen.');
    }

    const requestPromise = existingRequest || getAiTrafficExtendedWithComparison(
      ga4PropertyId,
      currentStartStr,
      currentEndStr,
      prevStartStr,
      prevEndStr
    );
    inFlightRequests.set(lockKey, requestPromise);

    let data;
    try {
      data = await requestPromise;
    } catch (error) {
      // Hinweis: Ab hier gibt es definitiv KEINEN Cache-Eintrag — sonst wäre
      // oben der SWR-Pfad gegriffen und hätte bereits geantwortet.
      if (isGa4QuotaError(error)) {
        const message = getQuotaMessage(error);
        const until = await setCooldown(ga4PropertyId);
        console.warn('[AI Traffic V2 API] GA4 quota cooldown aktiviert:', message);
        return quotaLimitedResponse(until, message);
      }
      // Transienter Fehler (z.B. GA4-Timeout "The operation was aborted."):
      // kein Cooldown — beim nächsten Aufruf darf sofort neu versucht werden.
      if (isTransientGa4Error(error)) {
        console.warn('[AI Traffic V2 API] Transienter GA4-Fehler (Timeout/Abort):', getQuotaMessage(error));
        return transientGa4Response('GA4 hat nicht rechtzeitig geantwortet. Die KI-Traffic-Trends werden gleich erneut versucht.');
      }
      throw error;
    } finally {
      if (!existingRequest) {
        inFlightRequests.delete(lockKey);
        await releaseGa4RequestLock(lock);
      }
    }

    // 4) Erfolgreich -> Cache aktualisieren.
    await writeCache(cacheKey, data);

    return NextResponse.json({
      success: true,
      data,
      cached: false,
      meta: {
        dateRange,
        currentPeriod: { start: currentStartStr, end: currentEndStr },
        previousPeriod: { start: prevStartStr, end: prevEndStr }
      }
    });

  } catch (error) {
    console.error('[AI Traffic V2 API] Error:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
