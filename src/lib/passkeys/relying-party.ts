// Für welche Adresse gilt ein Passkey? Ohne Node-Abhängigkeiten, damit Tests und
// API-Routen dieselbe Regel nutzen.

import { isMarketingHost, normalizeHost } from '../site-hosts.ts';

/** Name, den Browser und Passwort-Manager beim Passkey anzeigen. */
export const RP_NAME = 'DataPeak';

export interface RelyingParty {
  /** Hostname ohne Port, z. B. app.datapeak.at. Ein Passkey gilt nur für genau diesen Host. */
  rpID: string;
  /** Erwartete Herkunft der Antwort, z. B. https://app.datapeak.at oder http://localhost:3000 */
  origin: string;
}

/**
 * Leitet Relying Party und Herkunft aus dem Host der Anfrage ab. Lokal (localhost) gilt http,
 * sonst https. Auf der Landingpage-Domain gibt es keine Anmeldung, daher null.
 */
export function relyingPartyFor(rawHost: string | null | undefined): RelyingParty | null {
  const host = (rawHost ?? '').trim().toLowerCase();
  const rpID = normalizeHost(host);
  if (!rpID || isMarketingHost(host)) return null;
  if (!/^[a-z0-9.-]+$/.test(rpID)) return null;
  const isLocal = rpID === 'localhost' || rpID.endsWith('.localhost');
  return { rpID, origin: `${isLocal ? 'http' : 'https'}://${host}` };
}

/** Kurzer Gerätename für die Liste im Konto, aus dem User-Agent beim Einrichten. */
export function deviceNameFromUserAgent(userAgent: string | null | undefined): string {
  const ua = userAgent ?? '';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Android/i.test(ua)) return 'Android-Gerät';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac';
  if (/Windows/i.test(ua)) return 'Windows-PC';
  if (/CrOS/i.test(ua)) return 'Chromebook';
  if (/Linux/i.test(ua)) return 'Linux-PC';
  return 'Passkey';
}
