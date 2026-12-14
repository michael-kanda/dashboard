// src/lib/google-ads-report/service.ts
// Versand des Google Ads Berichts: Kennzahlen aus dem 30-Tage-Snapshot (wie im Bereich Google Ads
// Performance), Vergleichswerte der Vorperiode aus derselben Quelle (GA4 oder Google-Ads-Sheet),
// kurze Einordnung von DataMax, je Empfänger eine eigene E-Mail mit eigenem Abmeldelink.
// Eigene Mail neben dem Monatsbericht; Empfänger nur aus der Liste im Admin-Bereich.
// Der Cron läuft am 1. stündlich; jeder Monat geht pro Projekt nur einmal raus (google_ads_report_runs).
import { sql } from '@vercel/postgres';
import { loadProjectPageData } from '@/lib/project-page-data';
import { logger } from '@/lib/logger';
import type { GoogleAdsData, ProjectDashboardData } from '@/lib/dashboard-shared';
import { getGoogleAdsFromSheet, getGoogleAdsReport } from '@/lib/google/ads';
import { parseGa4PropertyId } from '@/lib/ga4-property-id';
import { reportBaseUrl, sendMail, writeSummary } from '@/lib/monthly-report/service';
import { reportPeriod, reportWindowLabel, sentNowLabel } from '@/lib/monthly-report/content';
import { hashRecipient, normalizeEmail, optOutUrl } from '@/lib/monthly-report/token';
import { storedRecipients } from '@/lib/monthly-report/recipients';
import { conversionGoalEventNames } from '@/lib/conversion-goals';
import { loadConversionSetup } from '@/lib/conversion-goals-repository';
import { deliverToRecipients, RUN_IN_PROGRESS_NOTE, RUN_RETRY_AFTER_MINUTES } from '@/lib/monthly-report/delivery';
import {
  adsPromptData,
  buildAdsReportContent,
  buildAdsReportEmail,
  hasAdsActivity,
  previousWindow,
} from './content';

const PREVIOUS_TIMEOUT_MS = 25_000;

const SUMMARY_INSTRUCTIONS = `Du bist DataMax, der KI-Assistent von DataPeak. Schreibe für die Inhaberin oder den Inhaber
der Website eine kurze Einordnung der Google-Ads-Zahlen in 3 bis 4 Sätzen auf Deutsch, in der Sie-Form, ohne Fachjargon.
Sage, was die Anzeigen gebracht haben und was sie gekostet haben, nenne die Kampagne mit dem größten Anteil und
höchstens eine Auffälligkeit, die einen Blick lohnt (zum Beispiel Kosten ohne Conversion). Nutze nur die angegebenen
Zahlen, erfinde nichts, nenne keine Ursachen als Tatsache und gib keine Empfehlung zu Budgets oder Geboten.
Keine Aufzählung, keine Überschrift, kein Markdown.`;

interface ProjectRow {
  id: string;
  email: string;
  domain: string | null;
  ga4_property_id: string | null;
  google_ads_sheet_id: string | null;
  settings_show_google_ads: boolean | null;
}

interface PreparedAdsReport {
  domain: string;
  data: ProjectDashboardData;
  ads: GoogleAdsData;
  recipients: string[];
  project: ProjectRow;
}

/** Empfänger aus dem Admin-Bereich; fehlt die Spalte (Migration 028), gibt es keine. */
async function adsRecipients(projectId: string): Promise<string[]> {
  try {
    const { rows } = await sql<{ recipients: unknown }>`
      SELECT google_ads_report_recipients AS recipients FROM users WHERE id = ${projectId}::uuid
    `;
    return storedRecipients(rows[0]?.recipients);
  } catch (error) {
    console.warn('[Google Ads Bericht] Empfänger nicht lesbar (ignoriert):', error instanceof Error ? error.message : error);
    return [];
  }
}

async function optedOut(projectId: string): Promise<Set<string>> {
  const { rows } = await sql<{ email_hash: string }>`
    SELECT email_hash FROM google_ads_report_optouts WHERE project_id = ${projectId}::uuid
  `;
  return new Set(rows.map((row) => row.email_hash));
}

type Prepared = { ok: true; report: PreparedAdsReport } | { ok: false; message: string };

async function prepare(projectId: string): Promise<Prepared> {
  const loaded = await loadProjectPageData(projectId, '30d');
  if (!loaded?.dashboardData) return { ok: false, message: 'Für dieses Projekt liegt noch kein 30-Tage-Snapshot vor.' };
  const project = loaded.projectUser as unknown as ProjectRow;
  if (!project.settings_show_google_ads) return { ok: false, message: 'Google Ads ist für dieses Projekt im Dashboard ausgeblendet.' };
  const ads = loaded.dashboardData.googleAdsData;
  if (!hasAdsActivity(ads)) return { ok: false, message: 'Im Berichtszeitraum gibt es keine Google-Ads-Daten.' };
  return {
    ok: true,
    report: {
      domain: project.domain || normalizeEmail(project.email),
      data: loaded.dashboardData,
      ads,
      recipients: await adsRecipients(projectId),
      project,
    },
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`Zeitüberschreitung nach ${ms} ms`)), ms)),
  ]);
}

/** Summen der Vorperiode aus derselben Quelle wie der Snapshot; ohne sie steht „kein Vergleich“. */
async function previousTotals(report: PreparedAdsReport): Promise<GoogleAdsData['totals'] | null> {
  const from = report.ads.reportStartDate ?? report.data.reportingPeriod?.from;
  const to = report.ads.reportEndDate ?? report.data.reportingPeriod?.to;
  const window = from && to ? previousWindow(from, to) : null;
  if (!window) return null;
  try {
    if (report.ads.source === 'sheet') {
      const sheetId = report.project.google_ads_sheet_id?.trim();
      if (!sheetId) return null;
      return (await withTimeout(getGoogleAdsFromSheet(sheetId, window.startDate, window.endDate), PREVIOUS_TIMEOUT_MS)).totals;
    }
    const property = parseGa4PropertyId(report.project.ga4_property_id);
    if (!property.ok || !property.value) return null;
    // Wie im Dashboard: nur die festgelegten Abschlüsse, damit der Vergleich zur selben Zählung passt.
    const goalEvents = conversionGoalEventNames(await loadConversionSetup(report.project.id));
    return (await withTimeout(getGoogleAdsReport(property.value, window.startDate, window.endDate, { goalEvents }), PREVIOUS_TIMEOUT_MS)).totals;
  } catch (error) {
    console.warn('[Google Ads Bericht] Vorperiode nicht ladbar (ohne Vergleich):', error instanceof Error ? error.message : error);
    return null;
  }
}

async function composeAndSend(
  projectId: string,
  report: PreparedAdsReport,
  recipients: string[],
  periodLabel: string,
  isTest = false,
  onDelivered?: () => Promise<void>,
) {
  const content = buildAdsReportContent(report.ads, await previousTotals(report));
  const windowLabel = reportWindowLabel(report.data);
  const summary = await writeSummary(adsPromptData(report.domain, windowLabel, content), SUMMARY_INSTRUCTIONS, 'Google Ads Bericht');
  const baseUrl = reportBaseUrl();
  const reportUrl = new URL(`/projekt/${projectId}?range=30d#section-google-ads`, baseUrl).toString();
  return deliverToRecipients(recipients, async (email) => {
    const unsubscribeUrl = optOutUrl(baseUrl, projectId, email, undefined, 'ads');
    const mail = buildAdsReportEmail({ domain: report.domain, periodLabel, windowLabel, content, summary, reportUrl, unsubscribeUrl, isTest });
    await sendMail(email, mail, unsubscribeUrl);
  }, onDelivered);
}

/** Testbericht nur an die angegebene Adresse (Admin), ohne Eintrag im Versandprotokoll. */
export async function sendTestAdsReport(projectId: string, toEmail: string, now = new Date()) {
  const prepared = await prepare(projectId);
  if (!prepared.ok) return { ok: false as const, message: prepared.message };
  const { sent, errors } = await composeAndSend(projectId, prepared.report, [normalizeEmail(toEmail)], reportPeriod(now).label, true);
  return sent > 0 ? { ok: true as const } : { ok: false as const, message: errors[0] ?? 'Versand fehlgeschlagen' };
}

/** „Jetzt an alle senden“: derselbe Bericht wie am 1., sofort. Zählt nicht als Monatsversand. */
export async function sendAdsReportNow(projectId: string, now = new Date()) {
  const prepared = await prepare(projectId);
  if (!prepared.ok) return { ok: false as const, message: prepared.message };
  const blocked = await optedOut(projectId);
  const recipients = prepared.report.recipients.filter((email) => !blocked.has(hashRecipient(email)));
  if (recipients.length === 0) {
    return { ok: false as const, message: prepared.report.recipients.length ? 'Alle Empfänger haben sich abgemeldet.' : 'Es sind noch keine Empfänger eingetragen.' };
  }
  const { sent, errors } = await composeAndSend(projectId, prepared.report, recipients, sentNowLabel(now));
  if (sent === 0) return { ok: false as const, message: errors[0] ?? 'Versand fehlgeschlagen' };
  return { ok: true as const, sent, failed: errors.length };
}

/** Empfänger für die Anzeige im Admin-Bereich, mit Kennzeichnung, wer sich abgemeldet hat. */
export async function adsRecipientOverview(projectId: string) {
  const recipients = await adsRecipients(projectId);
  let blocked = new Set<string>();
  try {
    blocked = await optedOut(projectId);
  } catch {
    // Migration 028 fehlt noch: keine Abmeldungen bekannt
  }
  return { recipients, optedOut: recipients.filter((email) => blocked.has(hashRecipient(email))) };
}

/**
 * Monatslauf. finalAttempt: letzter Lauf des Tages; dann wird auch mit älterem Snapshot
 * versendet bzw. „keine Daten“ vermerkt, statt auf den nächsten Lauf zu warten.
 */
export async function runGoogleAdsReports({ now = new Date(), finalAttempt = false, deadlineAt = Date.now() + 240_000 } = {}) {
  const period = reportPeriod(now);
  const { rows: projects } = await sql<{ id: string }>`
    SELECT u.id::text AS id
    FROM users u
    WHERE u.google_ads_report_enabled = TRUE
      AND u.settings_show_google_ads = TRUE
      AND u.role = 'BENUTZER'
      AND COALESCE(u.is_demo, FALSE) = FALSE
      AND jsonb_array_length(COALESCE(u.google_ads_report_recipients, '[]'::jsonb)) > 0
      AND NOT EXISTS (
        SELECT 1 FROM google_ads_report_runs r WHERE r.project_id = u.id AND r.period = ${period.key}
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
      const prepared = await prepare(id);
      const snapshotEnd = prepared.ok ? prepared.report.data.reportingPeriod?.to?.slice(0, 10) : undefined;
      const fresh = Boolean(snapshotEnd && snapshotEnd >= period.lastDay);
      if (!prepared.ok || (!fresh && !finalAttempt)) {
        if (finalAttempt) {
          await sql`INSERT INTO google_ads_report_runs (project_id, period, status, error) VALUES (${id}::uuid, ${period.key}, 'no_data', ${prepared.ok ? null : prepared.message}) ON CONFLICT DO NOTHING`;
          summary.noData += 1;
        } else {
          summary.waiting += 1;
        }
        continue;
      }
      const report = prepared.report;

      // Erst den Monat beanspruchen, dann senden: Ein paralleler Lauf versendet so nicht doppelt.
      // Der Anspruch steht als „failed“ ohne Empfänger; bricht der Lauf ab, bevor eine Mail
      // rausging, übernimmt ihn ein späterer Lauf (Regeln in @/lib/monthly-report/delivery.ts).
      const claim = await sql`
        INSERT INTO google_ads_report_runs (project_id, period, status, error)
        VALUES (${id}::uuid, ${period.key}, 'failed', ${RUN_IN_PROGRESS_NOTE})
        ON CONFLICT (project_id, period) DO UPDATE SET created_at = NOW(), error = EXCLUDED.error
          WHERE google_ads_report_runs.status = 'failed' AND google_ads_report_runs.recipient_count = 0
            AND google_ads_report_runs.created_at < NOW() - ${RUN_RETRY_AFTER_MINUTES}::int * INTERVAL '1 minute'
        RETURNING project_id
      `;
      if (claim.rowCount === 0) continue;

      const blocked = await optedOut(id);
      const recipients = report.recipients.filter((email) => !blocked.has(hashRecipient(email)));
      if (recipients.length === 0) {
        await sql`UPDATE google_ads_report_runs SET status = 'no_recipients' WHERE project_id = ${id}::uuid AND period = ${period.key}`;
        continue;
      }

      // Jede zugestellte Mail sofort zählen: Bricht der Lauf mittendrin ab, steht „gesendet“ mit der
      // richtigen Zahl da und niemand bekommt den Bericht doppelt.
      const { sent, errors } = await composeAndSend(id, report, recipients, period.label, false, async () => {
        await sql`
          UPDATE google_ads_report_runs SET status = 'sent', recipient_count = recipient_count + 1
          WHERE project_id = ${id}::uuid AND period = ${period.key}
        `;
      });
      const status = sent > 0 ? 'sent' : 'failed';
      await sql`
        UPDATE google_ads_report_runs
        SET status = ${status}, recipient_count = ${sent}, error = ${errors.length ? errors.join(' | ').slice(0, 500) : null}
        WHERE project_id = ${id}::uuid AND period = ${period.key}
      `;
      if (status === 'sent') summary.sent += 1; else summary.failed += 1;
    } catch (error) {
      summary.failed += 1;
      console.error(`[Google Ads Bericht] Projekt ${id} fehlgeschlagen:`, error);
    }
  }
  logger.info('[Google Ads Bericht] Lauf beendet', summary);
  return summary;
}

/** Abmeldung eines Empfängers (HMAC der Adresse) nur vom Google Ads Bericht. */
export async function recordAdsOptOut(projectId: string, recipientHash: string) {
  await sql`
    INSERT INTO google_ads_report_optouts (project_id, email_hash) VALUES (${projectId}::uuid, ${recipientHash})
    ON CONFLICT DO NOTHING
  `;
}
