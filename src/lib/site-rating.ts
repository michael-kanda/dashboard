// src/lib/site-rating.ts
// Sternebewertung von www.datapeak.at: speichern, zusammenfassen, für Seite und JSON-LD bereitstellen.
// Pro Besucher zählt eine Stimme (HMAC der IP-Adresse, nicht umkehrbar); eine neue Stimme ersetzt die alte.
// Nach 90 Tagen wird der Hash durch eine Zufalls-ID ersetzt, damit kein Personenbezug bleibt.
import { createHmac } from 'node:crypto';
import { revalidateTag, unstable_cache } from 'next/cache';
import { sql } from '@vercel/postgres';
import { logger } from '@/lib/logger';

export const SITE_RATING_TAG = 'site-rating';
/** Obergrenze neuer Stimmen pro Tag für alle Besucher zusammen (Schutz vor Massenabgaben). */
const MAX_NEW_PER_DAY = 200;

export interface RatingSummary {
  /** Durchschnitt, auf eine Nachkommastelle gerundet */
  average: number;
  count: number;
}

export function hashRatingVoter(ip: string | null): string | null {
  if (!ip) return null;
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || 'datapeak';
  return createHmac('sha256', secret).update(`site-rating:${ip}`).digest('hex');
}

export function parseRating(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5 ? value : null;
}

async function readSummaryOrThrow(): Promise<RatingSummary | null> {
  const { rows } = await sql<{ average: string | null; count: number }>`
    SELECT ROUND(AVG(rating)::numeric, 1)::text AS average, COUNT(*)::int AS count FROM site_ratings
  `;
  const count = Number(rows[0]?.count ?? 0);
  if (!count || rows[0]?.average == null) return null;
  return { average: Number(rows[0].average), count };
}

const cachedSummary = unstable_cache(readSummaryOrThrow, ['site-rating-summary'], {
  tags: [SITE_RATING_TAG],
  revalidate: 3600,
});

/** Zusammenfassung für Footer und strukturierte Daten; null, solange niemand bewertet hat oder die Tabelle fehlt. */
export async function getRatingSummary(): Promise<RatingSummary | null> {
  try {
    return await cachedSummary();
  } catch (error) {
    logger.warn('[Bewertung] Zusammenfassung nicht lesbar', error);
    return null;
  }
}

export type SubmitResult = { ok: true; summary: RatingSummary | null } | { ok: false; reason: 'limit' | 'error' };

/** Speichert oder ersetzt die Stimme eines Besuchers. */
export async function submitRating(voterHash: string, rating: number): Promise<SubmitResult> {
  try {
    const { rows: existing } = await sql<{ new_today: number; mine: number }>`
      SELECT
        COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '1 day')::int AS new_today,
        COUNT(*) FILTER (WHERE voter_hash = ${voterHash})::int AS mine
      FROM site_ratings
    `;
    if (!existing[0]?.mine && Number(existing[0]?.new_today ?? 0) >= MAX_NEW_PER_DAY) {
      return { ok: false, reason: 'limit' };
    }

    await sql`
      INSERT INTO site_ratings (voter_hash, rating)
      VALUES (${voterHash}, ${rating})
      ON CONFLICT (voter_hash) DO UPDATE SET rating = EXCLUDED.rating, updated_at = NOW()
    `;
    // Personenbezug nach 90 Tagen entfernen: Hash durch Zufalls-ID ersetzen, die Sterne bleiben.
    await sql`
      UPDATE site_ratings SET voter_hash = 'anon:' || gen_random_uuid()::text
      WHERE voter_hash NOT LIKE 'anon:%' AND updated_at < NOW() - INTERVAL '90 days'
    `.catch((error) => logger.warn('[Bewertung] Anonymisieren fehlgeschlagen', error));

    revalidateTag(SITE_RATING_TAG, { expire: 0 });
    return { ok: true, summary: await readSummaryOrThrow() };
  } catch (error) {
    logger.warn('[Bewertung] Speichern fehlgeschlagen', error);
    return { ok: false, reason: 'error' };
  }
}
