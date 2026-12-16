// src/lib/tech-watch/state.ts
// Technik-Wächter: Statuswechsel und E-Mail-Anlässe pro Prüfung. Ohne Datenbank und ohne @/-Importe,
// damit die Tests die Regeln direkt prüfen können; gespeichert wird in repository.ts.
//
// Ablauf pro Prüfung und Lauf:
//   1. needsConfirmation(): Muss ein Fehlschlag heute erst bestätigt werden?
//   2. applyResult(): neuen Status übernehmen, die E-Mail-Felder bleiben unverändert
//   3. pendingNotice(): Ist eine E-Mail fällig (nur im täglichen Lauf, nie bei „Jetzt prüfen“)?
//   4. afterNotice(): E-Mail-Felder nach dem Versand fortschreiben
import type { TechCheckResult, TechCheckStatus } from './checks.ts';

export interface StoredCheck {
  status: TechCheckStatus;
  reason: string;
  details: Record<string, unknown>;
  statusSince: Date;
  checkedAt: Date;
  notifiedAt: Date | null;
  /** 0 = zum aktuellen Problem keine E-Mail, 1 = Problem gemeldet, 2 = auch erinnert */
  notifyCount: number;
}

export type TechNotice = 'problem' | 'reminder' | 'resolved';

export const REMINDER_AFTER_DAYS = 7;
const DAY_MS = 86_400_000;

/**
 * Ein Fehlschlag wird erst nach einem zweiten Versuch zum Problem. Steht schon ein Verdacht da, ist
 * dieser Versuch der zweite. Bestand das Problem schon, braucht es keine Bestätigung: Sonst gäbe der
 * erste Versuch jeden Morgen einen neuen „Verdacht“.
 */
export function needsConfirmation(previous: Pick<StoredCheck, 'status'> | null): boolean {
  return previous?.status !== 'problem' && previous?.status !== 'verdacht';
}

/**
 * Übernimmt das neue Ergebnis. status_since bleibt, solange der Status gleich bleibt. Aus einem
 * bestehenden Problem wird kein Verdacht (falls der Aufrufer nicht bestätigt hat).
 * notifiedAt und notifyCount bleiben unverändert; die fortzuschreiben ist Sache von afterNotice.
 */
export function applyResult(previous: StoredCheck | null, result: TechCheckResult, now: Date): StoredCheck {
  const status: TechCheckStatus = result.status === 'verdacht' && previous?.status === 'problem' ? 'problem' : result.status;
  return {
    status,
    reason: result.reason,
    details: result.details ?? {},
    statusSince: previous && previous.status === status ? previous.statusSince : now,
    checkedAt: now,
    notifiedAt: previous?.notifiedAt ?? null,
    notifyCount: previous?.notifyCount ?? 0,
  };
}

/**
 * Welche E-Mail ist fällig?
 * - problem: Status ist „problem“ und dazu ging noch keine E-Mail. Schaltet ein Kunde die E-Mail erst
 *   ein, während ein Problem besteht, erfährt er es so beim nächsten täglichen Lauf.
 * - reminder: Das Problem besteht 7 Tage nach der ersten E-Mail noch; nur eine Erinnerung.
 * - resolved: Nach einer Problem-Mail ist wieder alles in Ordnung (ok oder nur ein Hinweis).
 *   Ein Verdacht, eine Sperre oder „nicht prüfbar“ ist keine Entwarnung; die E-Mail-Felder bleiben.
 */
export function pendingNotice(state: StoredCheck, now: Date): TechNotice | null {
  if (state.status === 'problem') {
    if (state.notifyCount === 0) return 'problem';
    if (state.notifyCount === 1 && state.notifiedAt && now.getTime() - state.notifiedAt.getTime() >= REMINDER_AFTER_DAYS * DAY_MS) {
      return 'reminder';
    }
    return null;
  }
  if ((state.status === 'ok' || state.status === 'hinweis') && state.notifyCount > 0) return 'resolved';
  return null;
}

/**
 * E-Mail-Felder nach einem Anlass fortschreiben. delivered = false heißt: Es gab keinen Empfänger.
 * Dann bleiben Problem und Erinnerung offen (sie gehen raus, sobald es Empfänger gibt); eine
 * Entwarnung ohne Empfänger setzt trotzdem zurück, sonst bliebe sie für immer offen.
 */
export function afterNotice(state: StoredCheck, notice: TechNotice, now: Date, delivered: boolean): StoredCheck {
  if (notice === 'resolved') return { ...state, notifiedAt: null, notifyCount: 0 };
  if (!delivered) return state;
  if (notice === 'problem') return { ...state, notifiedAt: now, notifyCount: 1 };
  return { ...state, notifiedAt: now, notifyCount: 2 };
}
