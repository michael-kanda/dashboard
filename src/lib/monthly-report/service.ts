// src/lib/monthly-report/service.ts
// Versand des Monatsberichts: Kennzahlen aus dem 30-Tage-Snapshot, kurze Erklärung von DataMax,
// je Empfänger eine eigene E-Mail (eigener Abmeldelink). Der Cron läuft am 1. stündlich; jeder
// Monat wird pro Projekt nur einmal versendet (monthly_report_runs). Empfänger sind Login-Adresse,
// Betreuer und die im Admin-Bereich eingetragenen weiteren Adressen. „Jetzt senden“ verschickt
// denselben Bericht sofort, ohne den Monatsversand zu ersetzen.
import { generateText } from 'ai';
import { sql } from '@vercel/postgres';
import { google, getAiModels } from '@/lib/ai-config';
import { loadProjectPageData } from '@/lib/project-page-data';
import { APP_ORIGIN } from '@/lib/site-hosts';
import { logger } from '@/lib/logger';
import { sendBrevoMail } from '@/lib/brevo-mail';
import type { ProjectDashboardData } from '@/lib/dashboard-shared';
import { listGoalViews } from '@/lib/project-goals-store';
import type { GoalStatus } from '@/lib/project-goals';
import {
  buildReportEmail,
  buildReportMetrics,
  metricsForPrompt,
  reportPeriod,
  reportWindowLabel,
  sentNowLabel,
  type ReportGoal,
} from './content';
import { hashRecipient, normalizeEmail, optOutUrl } from './token';
import { effectiveRecipients, storedRecipients } from './recipients';
import { deliverToRecipients, RUN_IN_PROGRESS_NOTE, RUN_RETRY_AFTER_MINUTES } from './delivery';

const SUMMARY_TIMEOUT_MS = 20_000;
const GOAL_STATUS_LABEL: Record<GoalStatus, string> = {
  reached: 'erreicht', on_track: 'im Plan', behind: 'hinter Plan', missed: 'nicht erreicht', no_data: 'keine Daten',
};

const SUMMARY_INSTRUCTIONS = `Du bist DataMax, der KI-Assistent von DataPeak. Schreibe für die Inhaberin oder den Inhaber
der Website eine kurze Einordnung des Monats in 3 bis 4 Sätzen auf Deutsch, in der Sie-Form, ohne Fachjargon.
Nenne, was gut lief, und worauf man achten sollte; gibt es vereinbarte Ziele, ordne kurz ein, wie es um sie steht.
Einblendungen in Googles KI-Antworten (AI Overviews, AI Mode) zeigen Sichtbarkeit, keine Besuche; verwechsle sie nicht
mit den Besuchen über KI-Assistenten wie ChatGPT. Nutze nur die angegebenen Zahlen, erfinde nichts und
nenne keine Ursachen als Tatsache. Keine Aufzählung, keine Überschrift, kein Markdown.`;

/** Basis-URL für Links: Produktion app.datapeak.at, Previews ihre eigene Adresse. */
export function reportBaseUrl(): string {
  if (process.env.VERCEL_ENV === 'production') return APP_ORIGIN;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return process.env.NODE_ENV === 'production' ? APP_ORIGIN : 'http://localhost:3000';
}

/** Kurze Einordnung durch DataMax; auch für den Google Ads Bericht (eigene Anweisungen). */
export async function writeSummary(prompt: string, instructions = SUMMARY_INSTRUCTIONS, label = 'Monatsbericht'): Promise<string | null> {
  const { primary, fallback } = await getAiModels();
  for (const model of primary === fallback ? [primary] : [primary, fallback]) {
    try {
      const { text } = await generateText({
        model: google(model),
        instructions,
        prompt,
        temperature: 0.4,
        maxOutputTokens: 400,
        abortSignal: AbortSignal.timeout(SUMMARY_TIMEOUT_MS),
      });
      const cleaned = text.replace(/[*#_`]/g, '').trim();
      if (cleaned) return cleaned;
    } catch (error) {
      console.warn(`[${label}] KI-Zusammenfassung mit ${model} fehlgeschlagen:`, error instanceof Error ? error.message : error);
    }
  }
  return null;
}

export async function sendMail(to: string, mail: { subject: string; html: string; text: string }, unsubscribeUrl: string): Promise<void> {
  // Abmelden mit einem Klick im Mailprogramm (RFC 8058)
  await sendBrevoMail(to, { ...mail, headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } });
}

interface PreparedReport {
  domain: string;
  data: ProjectDashboardData;
  recipients: string[];
  projectEmail: string;
}

interface RecipientSettings { custom: boolean; stored: string[] }

/**
 * Gespeicherte Empfängerliste. custom = FALSE (oder Migration 029 fehlt): noch nie angepasst, dann
 * gelten Login-Adresse und Betreuer zusätzlich. Fehlt auch Migration 027, gibt es nur die festen.
 */
async function recipientSettings(projectId: string): Promise<RecipientSettings> {
  try {
    const { rows } = await sql<{ recipients: unknown; custom: boolean | null }>`
      SELECT monthly_report_recipients AS recipients, monthly_report_recipients_custom AS custom
      FROM users WHERE id = ${projectId}::uuid
    `;
    return { custom: rows[0]?.custom === true, stored: storedRecipients(rows[0]?.recipients) };
  } catch {
    try {
      const { rows } = await sql<{ recipients: unknown }>`
        SELECT monthly_report_recipients AS recipients FROM users WHERE id = ${projectId}::uuid
      `;
      return { custom: false, stored: storedRecipients(rows[0]?.recipients) };
    } catch (error) {
      console.warn('[Monatsbericht] Empfängerliste nicht lesbar (ignoriert):', error instanceof Error ? error.message : error);
      return { custom: false, stored: [] };
    }
  }
}

async function prepare(projectId: string): Promise<PreparedReport | null> {
  const loaded = await loadProjectPageData(projectId, '30d');
  if (!loaded?.dashboardData) return null;
  const { projectUser } = loaded;
  const projectEmail = normalizeEmail(projectUser.email);
  const assignedAdmins = (projectUser as { assigned_admins?: string | null }).assigned_admins;
  const { custom, stored } = await recipientSettings(projectId);
  const recipients = effectiveRecipients(custom, stored, projectEmail, assignedAdmins);
  return { domain: projectUser.domain || projectEmail, data: loaded.dashboardData, recipients, projectEmail };
}

async function optedOut(projectId: string): Promise<Set<string>> {
  const { rows } = await sql<{ email_hash: string }>`
    SELECT email_hash FROM monthly_report_optouts WHERE project_id = ${projectId}::uuid
  `;
  return new Set(rows.map((row) => row.email_hash));
}

async function composeAndSend(
  projectId: string,
  report: PreparedReport,
  recipients: string[],
  periodLabel: string,
  isTest = false,
  onDelivered?: () => Promise<void>,
) {
  const metrics = buildReportMetrics(report.data);
  const windowLabel = reportWindowLabel(report.data);
  const goals: ReportGoal[] = (await listGoalViews(projectId, report.data))
    .filter((goal) => goal.status !== 'no_data')
    .map((goal) => ({ label: goal.label, progress: goal.progress, statusLabel: GOAL_STATUS_LABEL[goal.status] }));
  const summary = metrics.length > 0 ? await writeSummary(metricsForPrompt(report.domain, windowLabel, metrics, goals)) : null;
  const baseUrl = reportBaseUrl();
  const reportUrl = new URL(`/projekt/${projectId}?range=30d`, baseUrl).toString();
  return deliverToRecipients(recipients, async (email) => {
    const unsubscribeUrl = optOutUrl(baseUrl, projectId, email);
    const mail = buildReportEmail({ domain: report.domain, periodLabel, windowLabel, metrics, summary, reportUrl, unsubscribeUrl, isTest, goals });
    await sendMail(email, mail, unsubscribeUrl);
  }, onDelivered);
}

/** Testbericht nur an die angegebene Adresse (Admin), ohne Eintrag im Versandprotokoll. */
export async function sendTestReport(projectId: string, toEmail: string, now = new Date()) {
  const report = await prepare(projectId);
  if (!report) return { ok: false as const, message: 'Für dieses Projekt liegt noch kein 30-Tage-Snapshot vor.' };
  const { sent, errors } = await composeAndSend(projectId, report, [normalizeEmail(toEmail)], reportPeriod(now).label, true);
  return sent > 0 ? { ok: true as const } : { ok: false as const, message: errors[0] ?? 'Versand fehlgeschlagen' };
}

/**
 * „Jetzt senden“ aus dem Admin-Bereich: derselbe Bericht wie am 1., sofort an alle Empfänger,
 * die sich nicht abgemeldet haben. Zählt nicht als Monatsversand.
 */
export async function sendReportNow(projectId: string, now = new Date()) {
  const report = await prepare(projectId);
  if (!report) return { ok: false as const, message: 'Für dieses Projekt liegt noch kein 30-Tage-Snapshot vor.' };
  if (report.recipients.length === 0) return { ok: false as const, message: 'Es sind keine Empfänger eingetragen.' };
  const blocked = await optedOut(projectId);
  const recipients = report.recipients.filter((email) => !blocked.has(hashRecipient(email)));
  if (recipients.length === 0) return { ok: false as const, message: 'Alle Empfänger haben sich abgemeldet.' };
  const { sent, errors } = await composeAndSend(projectId, report, recipients, sentNowLabel(now));
  if (sent === 0) return { ok: false as const, message: errors[0] ?? 'Versand fehlgeschlagen' };
  return { ok: true as const, sent, failed: errors.length };
}

/**
 * Empfänger für die Anzeige im Admin-Bereich, mit Kennzeichnung, wer sich abgemeldet hat. custom:
 * FALSE heißt, die Liste wurde nie angepasst und ist mit Login-Adresse und Betreuern vorausgefüllt.
 */
export async function recipientOverview(projectId: string) {
  const { rows } = await sql<{ email: string; assigned_admins: string | null }>`
    SELECT u.email, (
      SELECT string_agg(a.email, ', ') FROM project_assignments pa JOIN users a ON pa.user_id = a.id WHERE pa.project_id = u.id
    ) AS assigned_admins
    FROM users u WHERE u.id = ${projectId}::uuid
  `;
  if (rows.length === 0) return null;
  const { custom, stored } = await recipientSettings(projectId);
  const blocked = await optedOut(projectId);
  const recipients = effectiveRecipients(custom, stored, normalizeEmail(rows[0].email), rows[0].assigned_admins);
  return {
    recipients,
    custom,
    optedOut: recipients.filter((email) => blocked.has(hashRecipient(email))),
  };
}

/**
 * Monatslauf. finalAttempt: letzter Lauf des Tages; dann wird auch mit älterem Snapshot
 * versendet bzw. „keine Daten“ vermerkt, statt auf den nächsten Lauf zu warten.
 */
export async function runMonthlyReports({ now = new Date(), finalAttempt = false, deadlineAt = Date.now() + 240_000 } = {}) {
  const period = reportPeriod(now);
  const { rows: projects } = await sql<{ id: string }>`
    SELECT u.id::text AS id
    FROM users u
    WHERE u.monthly_report_enabled = TRUE
      AND u.role = 'BENUTZER'
      AND COALESCE(u.is_demo, FALSE) = FALSE
      AND NOT EXISTS (
        SELECT 1 FROM monthly_report_runs r WHERE r.project_id = u.id AND r.period = ${period.key}
          -- abgebrochen, bevor eine Mail rausging: erneut fällig (gleiche Regel wie isRetryableRun)
          AND NOT (r.status = 'failed' AND r.recipient_count = 0
                   AND r.created_at < NOW() - ${RUN_RETRY_AFTER_MINUTES}::int * INTERVAL '1 minute')
      )
    ORDER BY u.domain NULLS LAST
  `;

  const summary = { period: period.key, due: projects.length, sent: 0, waiting: 0, noData: 0, failed: 0 };
  for (const { id } of projects) {
    if (Date.now() > deadlineAt) break;
    try {
      const report = await prepare(id);
      const snapshotEnd = report?.data.reportingPeriod?.to?.slice(0, 10);
      const fresh = Boolean(snapshotEnd && snapshotEnd >= period.lastDay);
      if (!report || (!fresh && !finalAttempt)) {
        if (finalAttempt) {
          await sql`INSERT INTO monthly_report_runs (project_id, period, status) VALUES (${id}::uuid, ${period.key}, 'no_data') ON CONFLICT DO NOTHING`;
          summary.noData += 1;
        } else {
          summary.waiting += 1;
        }
        continue;
      }

      // Erst den Monat beanspruchen, dann senden: Ein paralleler Lauf versendet so nicht doppelt.
      // Der Anspruch steht als „failed“ ohne Empfänger; bricht der Lauf ab, bevor eine Mail
      // rausging, übernimmt ihn ein späterer Lauf (Regeln in ./delivery.ts).
      const claim = await sql`
        INSERT INTO monthly_report_runs (project_id, period, status, error)
        VALUES (${id}::uuid, ${period.key}, 'failed', ${RUN_IN_PROGRESS_NOTE})
        ON CONFLICT (project_id, period) DO UPDATE SET created_at = NOW(), error = EXCLUDED.error
          WHERE monthly_report_runs.status = 'failed' AND monthly_report_runs.recipient_count = 0
            AND monthly_report_runs.created_at < NOW() - ${RUN_RETRY_AFTER_MINUTES}::int * INTERVAL '1 minute'
        RETURNING project_id
      `;
      if (claim.rowCount === 0) continue;

      const blocked = await optedOut(id);
      const recipients = report.recipients.filter((email) => !blocked.has(hashRecipient(email)));
      if (recipients.length === 0) {
        await sql`UPDATE monthly_report_runs SET status = 'no_recipients' WHERE project_id = ${id}::uuid AND period = ${period.key}`;
        continue;
      }

      // Jede zugestellte Mail sofort zählen: Bricht der Lauf mittendrin ab, steht „gesendet“ mit der
      // richtigen Zahl da und niemand bekommt den Bericht doppelt.
      const { sent, errors } = await composeAndSend(id, report, recipients, period.label, false, async () => {
        await sql`
          UPDATE monthly_report_runs SET status = 'sent', recipient_count = recipient_count + 1
          WHERE project_id = ${id}::uuid AND period = ${period.key}
        `;
      });
      const status = sent > 0 ? 'sent' : 'failed';
      await sql`
        UPDATE monthly_report_runs
        SET status = ${status}, recipient_count = ${sent}, error = ${errors.length ? errors.join(' | ').slice(0, 500) : null}
        WHERE project_id = ${id}::uuid AND period = ${period.key}
      `;
      if (status === 'sent') summary.sent += 1; else summary.failed += 1;
    } catch (error) {
      summary.failed += 1;
      console.error(`[Monatsbericht] Projekt ${id} fehlgeschlagen:`, error);
    }
  }
  logger.info('[Monatsbericht] Lauf beendet', summary);
  return summary;
}

/** Abmeldung eines Empfängers (HMAC der Adresse) für ein Projekt. */
export async function recordOptOut(projectId: string, recipientHash: string) {
  await sql`
    INSERT INTO monthly_report_optouts (project_id, email_hash) VALUES (${projectId}::uuid, ${recipientHash})
    ON CONFLICT DO NOTHING
  `;
}
