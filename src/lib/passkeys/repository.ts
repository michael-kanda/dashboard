// Datenbankzugriff für Passkeys. Ohne Migration 024 gilt die Funktion als nicht
// verfügbar: Anmeldung mit Passwort und Code funktioniert dann wie bisher.

import { sql } from '@vercel/postgres';

export interface PasskeyListItem {
  id: string;
  name: string;
  /** true = synchronisiert (z. B. iCloud-Schlüsselbund, Google-Passwortmanager) */
  synced: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface StoredPasskey {
  id: string;
  userId: string;
  email: string;
  publicKey: Uint8Array<ArrayBuffer>;
  counter: number;
  transports: string[] | undefined;
}

/** Wie lange eine Challenge zwischen Optionen und Antwort gültig ist. */
const CHALLENGE_MINUTES = 5;

/** Höchstzahl Passkeys pro Konto. */
export const MAX_PASSKEYS_PER_USER = 10;

/** Postgres: Tabelle fehlt (Migration 024 nicht ausgeführt). */
export function isMissingTableError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === '42P01';
}

export class PasskeysUnavailableError extends Error {
  constructor() {
    super('Passkeys sind auf diesem System noch nicht eingerichtet (Migration 024 fehlt).');
  }
}

async function guard<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (isMissingTableError(error)) throw new PasskeysUnavailableError();
    throw error;
  }
}

function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const buffer = Buffer.from(value, 'base64url');
  const bytes = new Uint8Array(new ArrayBuffer(buffer.length));
  bytes.set(buffer);
  return bytes;
}

export async function listPasskeys(userId: string): Promise<PasskeyListItem[]> {
  return guard(async () => {
    const { rows } = await sql<{ id: string; name: string; device_type: string | null; backed_up: boolean; created_at: Date; last_used_at: Date | null }>`
      SELECT id, name, device_type, backed_up, created_at, last_used_at
      FROM user_passkeys WHERE user_id = ${userId}::uuid
      ORDER BY created_at ASC
    `;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      synced: row.device_type === 'multiDevice' || row.backed_up,
      createdAt: new Date(row.created_at).toISOString(),
      lastUsedAt: row.last_used_at ? new Date(row.last_used_at).toISOString() : null,
    }));
  });
}

/**
 * Aktuelle Adresse und Zahl der Passkeys eines Kontos, frisch aus der Datenbank.
 * Die Sitzung behält die Adresse vom Login; nach einer Änderung wäre sie veraltet.
 */
export async function passkeyOwner(userId: string): Promise<{ email: string; passkeyCount: number } | null> {
  return guard(async () => {
    const { rows } = await sql<{ email: string; passkey_count: string | number }>`
      SELECT u.email, COUNT(p.id) AS passkey_count
      FROM users u LEFT JOIN user_passkeys p ON p.user_id = u.id
      WHERE u.id = ${userId}::uuid
      GROUP BY u.email
    `;
    const row = rows[0];
    return row ? { email: row.email, passkeyCount: Number(row.passkey_count) } : null;
  });
}

/** Credential-IDs des Kontos, damit dasselbe Gerät nicht doppelt eingerichtet wird. */
export async function listCredentialIds(userId: string): Promise<{ id: string; transports?: string[] }[]> {
  return guard(async () => {
    const { rows } = await sql<{ id: string; transports: string[] | null }>`
      SELECT id, transports FROM user_passkeys WHERE user_id = ${userId}::uuid
    `;
    return rows.map((row) => ({ id: row.id, transports: row.transports ?? undefined }));
  });
}

export async function savePasskey(input: {
  userId: string;
  id: string;
  publicKey: Uint8Array;
  counter: number;
  transports?: string[];
  deviceType: string;
  backedUp: boolean;
  name: string;
}): Promise<void> {
  await guard(async () => {
    await sql`
      INSERT INTO user_passkeys (id, user_id, public_key, counter, transports, device_type, backed_up, name)
      VALUES (
        ${input.id}, ${input.userId}::uuid, ${toBase64Url(input.publicKey)}, ${input.counter},
        ${(input.transports ?? null) as unknown as string}, ${input.deviceType}, ${input.backedUp}, ${input.name.slice(0, 60)}
      )
    `;
  });
}

export async function deletePasskey(userId: string, id: string): Promise<boolean> {
  return guard(async () => {
    const { rowCount } = await sql`
      DELETE FROM user_passkeys WHERE id = ${id} AND user_id = ${userId}::uuid
    `;
    return Boolean(rowCount);
  });
}

/** Alle Passkeys eines Kontos entfernen (Zurücksetzen der Anmeldung durch einen Superadmin). */
export async function clearPasskeys(userId: string): Promise<number> {
  try {
    const { rowCount } = await sql`DELETE FROM user_passkeys WHERE user_id = ${userId}::uuid`;
    return rowCount ?? 0;
  } catch (error) {
    if (isMissingTableError(error)) return 0;
    throw error;
  }
}

export async function findPasskey(id: string): Promise<StoredPasskey | null> {
  return guard(async () => {
    const { rows } = await sql<{ id: string; user_id: string; email: string; public_key: string; counter: string | number; transports: string[] | null }>`
      SELECT p.id, p.user_id::text AS user_id, u.email, p.public_key, p.counter, p.transports
      FROM user_passkeys p JOIN users u ON u.id = p.user_id
      WHERE p.id = ${id}
    `;
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      userId: row.user_id,
      email: row.email,
      publicKey: fromBase64Url(row.public_key),
      counter: Number(row.counter),
      transports: row.transports ?? undefined,
    };
  });
}

export async function markPasskeyUsed(id: string, counter: number): Promise<void> {
  await guard(async () => {
    await sql`UPDATE user_passkeys SET counter = ${counter}, last_used_at = NOW() WHERE id = ${id}`;
  });
}

/**
 * Obergrenze offener Challenges je Zweck. Gilt nur noch fürs Einrichten (nur angemeldet);
 * Login-Challenges werden ohne Datenbank ausgegeben (./login-challenge.ts).
 */
const MAX_OPEN_CHALLENGES = 500;

export class TooManyChallengesError extends Error {
  constructor() {
    super('Gerade sind zu viele Anmeldungen offen. Bitte in ein paar Minuten erneut versuchen.');
  }
}

/** Merkt sich eine Challenge für wenige Minuten und räumt abgelaufene auf. */
export async function storeChallenge(challenge: string, purpose: 'register' | 'login', userId: string | null): Promise<void> {
  await guard(async () => {
    await sql`DELETE FROM webauthn_challenges WHERE expires_at < NOW()`;
    const { rowCount } = await sql`
      INSERT INTO webauthn_challenges (challenge, purpose, user_id, expires_at)
      SELECT ${challenge}, ${purpose}, ${userId}::uuid, NOW() + make_interval(mins => ${CHALLENGE_MINUTES})
      WHERE (SELECT COUNT(*) FROM webauthn_challenges WHERE purpose = ${purpose}) < ${MAX_OPEN_CHALLENGES}
    `;
    if (!rowCount) throw new TooManyChallengesError();
  });
}

/**
 * Verbraucht eine Challenge: gültig nur einmal, nur für den Zweck (und beim Einrichten
 * nur für das Konto), für den sie ausgegeben wurde.
 */
export async function consumeChallenge(challenge: string, purpose: 'register' | 'login', userId: string | null): Promise<boolean> {
  return guard(async () => {
    const { rowCount } = await sql`
      DELETE FROM webauthn_challenges
      WHERE challenge = ${challenge}
        AND purpose = ${purpose}
        AND expires_at > NOW()
        AND user_id IS NOT DISTINCT FROM ${userId}::uuid
    `;
    return Boolean(rowCount);
  });
}

/**
 * Vermerkt eine Login-Challenge nach gelungener Prüfung als benutzt. false heißt: Sie wurde schon
 * einmal verwendet (wiederholte Antwort), die Anmeldung gilt nicht. Einträge entstehen nur nach
 * einer gültigen Passkey-Signatur, ohne Anmeldung lässt sich die Tabelle so nicht füllen.
 */
export async function markLoginChallengeUsed(challenge: string, expiresAt: Date): Promise<boolean> {
  return guard(async () => {
    await sql`DELETE FROM webauthn_challenges WHERE expires_at < NOW()`;
    const { rowCount } = await sql`
      INSERT INTO webauthn_challenges (challenge, purpose, user_id, expires_at)
      VALUES (${challenge}, 'login', NULL, ${expiresAt.toISOString()})
      ON CONFLICT (challenge) DO NOTHING
    `;
    return Boolean(rowCount);
  });
}
