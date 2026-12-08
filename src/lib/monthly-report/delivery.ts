// src/lib/monthly-report/delivery.ts
// Versand an die Empfänger eines Berichts (Monatsbericht und Google Ads Bericht). Ohne Datenbank
// und ohne @/-Importe, damit die Tests die Regeln direkt prüfen können.
//
// Ablauf im Monatslauf: Der Lauf beansprucht den Monat zuerst als „failed“ mit 0 Empfängern und
// dem Vermerk RUN_IN_PROGRESS_NOTE. Nach jeder zugestellten Mail zählt er recipient_count hoch und
// setzt „sent“. Bricht der Lauf ab, bevor eine Mail rausging (Zeitlimit, Fehler), bleibt „failed“
// mit 0 stehen und der nächste stündliche Lauf versucht es nach RUN_RETRY_AFTER_MINUTES erneut.
// Ging schon mindestens eine Mail raus, wird nicht wiederholt: lieber unvollständig als doppelt.

/** Ab dann gilt ein beanspruchter Lauf ohne zugestellte Mail als abgebrochen (Funktionslimit 5 Minuten). */
export const RUN_RETRY_AFTER_MINUTES = 10;

/** Vermerk, solange der Versand läuft; der Abschluss überschreibt ihn. Bleibt er stehen, brach der Lauf ab. */
export const RUN_IN_PROGRESS_NOTE = 'Versand begonnen, nicht abgeschlossen';

export interface RunRecord {
  status: string;
  recipient_count: number | null;
  created_at: Date | string;
}

/** Darf ein Monatslauf diesen Eintrag erneut übernehmen? Gleiche Regel wie in den SQL-Abfragen der Läufe. */
export function isRetryableRun(run: RunRecord | null | undefined, now: Date = new Date()): boolean {
  if (!run) return true;
  if (run.status !== 'failed' || (run.recipient_count ?? 0) > 0) return false;
  return new Date(run.created_at).getTime() < now.getTime() - RUN_RETRY_AFTER_MINUTES * 60_000;
}

/**
 * Schickt an jeden Empfänger einzeln. onDelivered läuft nach jeder zugestellten Mail (Zähler im
 * Versandprotokoll); scheitert er, wird nur gewarnt, der Versand geht weiter.
 */
export async function deliverToRecipients(
  recipients: string[],
  send: (email: string) => Promise<void>,
  onDelivered?: () => Promise<void>,
): Promise<{ sent: number; errors: string[] }> {
  let sent = 0;
  const errors: string[] = [];
  for (const email of recipients) {
    try {
      await send(email);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
      continue;
    }
    sent += 1;
    if (onDelivered) {
      try {
        await onDelivered();
      } catch (error) {
        console.warn('[Berichtsversand] Zähler nicht gespeichert:', error instanceof Error ? error.message : error);
      }
    }
  }
  return { sent, errors };
}
