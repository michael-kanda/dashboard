// src/lib/monthly-report/token.ts
// Abmeldelink des Monatsberichts. Die E-Mail-Adresse steht nicht im Link (sonst landet sie in
// Server-Logs), sondern nur ihr HMAC; eine Signatur mit AUTH_SECRET verhindert, dass jemand
// fremde Empfänger abmeldet. Gespeichert wird ebenfalls nur der HMAC (monthly_report_optouts).
// Der Google Ads Bericht nutzt denselben Link mit k=ads und eigener Signatur: Ein Link aus dem
// einen Bericht meldet nie vom anderen ab (google_ads_report_optouts). Ebenso die Benachrichtigung
// des Technik-Wächters mit k=tech (tech_alert_optouts).
import { createHmac, timingSafeEqual } from 'node:crypto';

function secret(): string {
  return process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || 'datapeak';
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function hashRecipient(email: string, key = secret()): string {
  return createHmac('sha256', key).update(`monthly-report-recipient:${normalizeEmail(email)}`).digest('hex');
}

/** Welche E-Mail: Monatsbericht, Google Ads Bericht oder Technik-Wächter. */
export type OptOutKind = 'monthly' | 'ads' | 'tech';

export function parseOptOutKind(value: string | null | undefined): OptOutKind {
  return value === 'ads' || value === 'tech' ? value : 'monthly';
}

export function signOptOut(projectId: string, recipientHash: string, key = secret(), kind: OptOutKind = 'monthly'): string {
  const prefix = kind === 'ads' ? 'google-ads-report-optout' : kind === 'tech' ? 'tech-alert-optout' : 'monthly-report-optout';
  return createHmac('sha256', key).update(`${prefix}:${projectId}:${recipientHash}`).digest('base64url');
}

export function verifyOptOut(projectId: string, recipientHash: string, signature: string, key = secret(), kind: OptOutKind = 'monthly'): boolean {
  if (!/^[0-9a-f]{64}$/.test(recipientHash)) return false;
  const expected = Buffer.from(signOptOut(projectId, recipientHash, key, kind));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Link zur Abmeldeseite: Projekt, HMAC der Adresse, Signatur und außer beim Monatsbericht k=ads bzw. k=tech. */
export function optOutUrl(baseUrl: string, projectId: string, email: string, key = secret(), kind: OptOutKind = 'monthly'): string {
  const recipientHash = hashRecipient(email, key);
  const url = new URL('/monatsbericht/abmelden', baseUrl);
  url.searchParams.set('p', projectId);
  url.searchParams.set('r', recipientHash);
  url.searchParams.set('s', signOptOut(projectId, recipientHash, key, kind));
  if (kind !== 'monthly') url.searchParams.set('k', kind);
  return url.toString();
}
