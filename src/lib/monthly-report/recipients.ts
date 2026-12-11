// src/lib/monthly-report/recipients.ts
// Empfänger des Monatsberichts: Eingabe aus dem Admin-Bereich (getrennt durch Komma, Strichpunkt,
// Leerzeichen oder Zeilenumbruch) prüfen und als saubere Liste speichern. Solange die Liste nie
// angepasst wurde, gelten Login-Adresse, Betreuer und die früher eingetragenen weiteren Adressen.
import { normalizeEmail } from './token.ts';

/** Höchstzahl gespeicherter Empfänger (Monatsbericht und Google Ads Bericht). */
export const MAX_EXTRA_RECIPIENTS = 10;

// Bewusst einfach: etwas@etwas.tld, ohne Leerzeichen. Ob die Adresse existiert, zeigt erst der Versand.
const EMAIL_PATTERN = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[a-z]{2,}$/i;

export function isValidEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value.trim());
}

/** Zerlegt Text oder Liste in gültige (kleingeschrieben, ohne Doppelte) und ungültige Einträge. */
export function parseRecipientList(input: unknown): { valid: string[]; invalid: string[] } {
  const parts = Array.isArray(input)
    ? input.filter((item): item is string => typeof item === 'string')
    : typeof input === 'string' ? input.split(/[\s,;]+/) : [];
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const part of parts.map((item) => item.trim()).filter(Boolean)) {
    if (!isValidEmail(part)) invalid.push(part);
    else if (!valid.includes(normalizeEmail(part))) valid.push(normalizeEmail(part));
  }
  return { valid, invalid };
}

/** Gespeicherte Liste (JSONB) lesen; alles, was keine gültige Adresse ist, fällt weg. */
export function storedRecipients(value: unknown): string[] {
  return parseRecipientList(Array.isArray(value) ? value : []).valid.slice(0, MAX_EXTRA_RECIPIENTS);
}

/** Alle Empfänger eines Projekts: Login-Adresse, Betreuer, weitere Adressen, ohne Doppelte. */
export function allRecipients(projectEmail: string, assignedAdmins: string | null | undefined, extra: string[]): string[] {
  const admins = String(assignedAdmins ?? '').split(',').map((email) => email.trim()).filter(Boolean);
  return Array.from(new Set([projectEmail, ...admins, ...extra].map(normalizeEmail).filter(Boolean)));
}

/**
 * Empfänger, an die der Monatsbericht geht. custom: Liste wurde im Admin-Bereich gespeichert und gilt
 * genau so (auch leer). Sonst wie bisher: Login-Adresse, Betreuer und weitere Adressen.
 */
export function effectiveRecipients(
  custom: boolean,
  stored: string[],
  projectEmail: string,
  assignedAdmins: string | null | undefined,
): string[] {
  return custom ? stored : allRecipients(projectEmail, assignedAdmins, stored);
}
