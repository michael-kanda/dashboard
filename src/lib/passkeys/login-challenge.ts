// Challenges für die Anmeldung mit Passkey, ohne Datenbank ausgegeben.
// Die Login-Optionen sind ohne Anmeldung abrufbar. Früher lag jede ausgegebene Challenge in
// webauthn_challenges, mit höchstens 500 offenen gleichzeitig: Wer die Optionen oft genug abrief,
// sperrte damit die Passkey-Anmeldung für alle. Jetzt trägt die Challenge ihr Ablaufdatum selbst
// und ist mit AUTH_SECRET signiert; gespeichert wird sie erst nach einer gelungenen Anmeldung,
// damit sie kein zweites Mal gilt (siehe markLoginChallengeUsed).
// Ohne @/-Importe, damit die Tests die Regeln direkt prüfen können.

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** Wie lange eine Login-Challenge gilt (wie bisher 5 Minuten). */
export const LOGIN_CHALLENGE_MS = 5 * 60 * 1000;

const NONCE_BYTES = 16;
const EXPIRY_BYTES = 8;
const MAC_BYTES = 32;
const TOTAL_BYTES = NONCE_BYTES + EXPIRY_BYTES + MAC_BYTES;
const LABEL = 'datapeak-passkey-login-challenge:v1';

function mac(secret: string, payload: Uint8Array): Buffer {
  return createHmac('sha256', secret).update(LABEL).update(payload).digest();
}

/** Zufall, Ablaufzeit und Signatur in einem Stück; wird als Challenge an den Browser gegeben. */
export function createLoginChallenge(secret: string, now: number = Date.now()): Uint8Array<ArrayBuffer> {
  if (!secret) throw new Error('AUTH_SECRET fehlt: keine Passkey-Anmeldung möglich.');
  const bytes = new Uint8Array(new ArrayBuffer(TOTAL_BYTES));
  bytes.set(randomBytes(NONCE_BYTES), 0);
  new DataView(bytes.buffer).setBigUint64(NONCE_BYTES, BigInt(now + LOGIN_CHALLENGE_MS));
  bytes.set(mac(secret, bytes.subarray(0, NONCE_BYTES + EXPIRY_BYTES)), NONCE_BYTES + EXPIRY_BYTES);
  return bytes;
}

/**
 * Prüft eine Challenge aus der Antwort des Geräts (base64url, wie der Browser sie zurückgibt):
 * von uns signiert und noch nicht abgelaufen. Ob sie schon benutzt wurde, prüft die Datenbank.
 */
export function checkLoginChallenge(
  challenge: string,
  secret: string,
  now: number = Date.now(),
): { ok: true; expiresAt: Date } | { ok: false } {
  if (!secret || typeof challenge !== 'string' || !/^[A-Za-z0-9_-]+$/.test(challenge)) return { ok: false };
  const bytes = Buffer.from(challenge, 'base64url');
  if (bytes.length !== TOTAL_BYTES) return { ok: false };
  const signed = bytes.subarray(0, NONCE_BYTES + EXPIRY_BYTES);
  const expected = mac(secret, signed);
  if (!timingSafeEqual(expected, bytes.subarray(NONCE_BYTES + EXPIRY_BYTES))) return { ok: false };
  const expiresAt = Number(bytes.readBigUInt64BE(NONCE_BYTES));
  // Abgelaufen, oder länger gültig als wir je ausgeben (dann stimmt etwas nicht)
  if (expiresAt <= now || expiresAt > now + LOGIN_CHALLENGE_MS) return { ok: false };
  return { ok: true, expiresAt: new Date(expiresAt) };
}
