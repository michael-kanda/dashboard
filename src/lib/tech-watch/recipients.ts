// src/lib/tech-watch/recipients.ts
// Technik-Wächter: wer die E-Mail bekommt. Betreuer immer (ohne Abmeldelink), der Kunde nur, wenn
// die Benachrichtigung eingeschaltet ist: an die eingetragenen Adressen, sonst an die Login-Adresse.
// Ohne Datenbank und ohne @/-Importe, damit die Tests es direkt prüfen.
import { hashRecipient, normalizeEmail } from '../monthly-report/token.ts';
import { isValidEmail, storedRecipients } from '../monthly-report/recipients.ts';

export interface TechRecipientInput {
  enabled: boolean;
  /** tech_alert_recipients (JSONB) */
  stored: unknown;
  projectEmail: string | null | undefined;
  staffEmails: string[];
  /** HMACs abgemeldeter Adressen (tech_alert_optouts) */
  optedOut: Set<string>;
}

export function selectTechRecipients(input: TechRecipientInput, key?: string): { customer: string[]; staff: string[] } {
  const staff = Array.from(new Set(input.staffEmails.map(normalizeEmail).filter(isValidEmail)));
  if (!input.enabled) return { customer: [], staff };
  const stored = storedRecipients(input.stored);
  const login = input.projectEmail && isValidEmail(input.projectEmail) ? [normalizeEmail(input.projectEmail)] : [];
  const customer = (stored.length > 0 ? stored : login)
    // Betreuer bekommen ihre eigene Fassung, nicht zweimal
    .filter((email) => !staff.includes(email))
    .filter((email) => !input.optedOut.has(hashRecipient(email, key)));
  return { customer, staff };
}
