// src/lib/tech-watch/notify.ts
// Technik-Wächter: E-Mails verschicken (Problem, Erinnerung, Entwarnung) und Abmeldungen speichern.
// Wer was bekommt, steht in recipients.ts; die Texte in digest.ts.
import { sql } from '@vercel/postgres';
import { sendBrevoMail } from '@/lib/brevo-mail';
import { reportBaseUrl, sendMail } from '@/lib/monthly-report/service';
import { optOutUrl } from '@/lib/monthly-report/token';
import { deliverToRecipients } from '@/lib/monthly-report/delivery';
import { buildTechDigestEmail, type DigestNotice } from './digest.ts';
import { selectTechRecipients } from './recipients.ts';

interface RecipientRow {
  email: string | null;
  enabled: boolean | null;
  recipients: unknown;
  staff: string[] | null;
}

async function optedOut(projectId: string): Promise<Set<string>> {
  const { rows } = await sql<{ email_hash: string }>`
    SELECT email_hash FROM tech_alert_optouts WHERE project_id = ${projectId}::uuid
  `;
  return new Set(rows.map((row) => row.email_hash));
}

/** Empfänger eines Projekts: Kunde (falls eingeschaltet, ohne Abgemeldete) und zugewiesene Betreuer. */
export async function techAlertRecipients(projectId: string) {
  const { rows } = await sql<RecipientRow>`
    SELECT u.email, u.tech_alert_enabled AS enabled, u.tech_alert_recipients AS recipients,
      ARRAY(
        SELECT a.email FROM project_assignments pa JOIN users a ON a.id = pa.user_id
        WHERE pa.project_id = u.id AND a.role IN ('ADMIN', 'SUPERADMIN')
      ) AS staff
    FROM users u WHERE u.id = ${projectId}::uuid AND u.role = 'BENUTZER'
  `;
  const row = rows[0];
  if (!row) return { customer: [], staff: [] };
  return selectTechRecipients({
    enabled: row.enabled === true,
    stored: row.recipients,
    projectEmail: row.email,
    staffEmails: (row.staff ?? []).filter((email): email is string => typeof email === 'string'),
    optedOut: await optedOut(projectId),
  });
}

/**
 * Verschickt die fälligen Meldungen eines Projekts, je Empfänger eine eigene E-Mail.
 * true, wenn mindestens eine Mail zugestellt wurde (sonst bleibt die Meldung fällig, state.ts).
 */
export async function sendTechNotices(
  project: { id: string; domain: string },
  notices: DigestNotice[],
  { isTest = false, onlyTo }: { isTest?: boolean; onlyTo?: string } = {},
): Promise<boolean> {
  const { customer, staff } = onlyTo ? { customer: [], staff: [onlyTo] } : await techAlertRecipients(project.id);
  if (customer.length === 0 && staff.length === 0) return false;
  const baseUrl = reportBaseUrl();
  const dashboardUrl = new URL(`/projekt/${project.id}#section-technik`, baseUrl).toString();

  const toCustomer = await deliverToRecipients(customer, async (email) => {
    const unsubscribeUrl = optOutUrl(baseUrl, project.id, email, undefined, 'tech');
    const mail = buildTechDigestEmail({ domain: project.domain, notices, dashboardUrl, unsubscribeUrl, audience: 'customer', isTest });
    await sendMail(email, mail, unsubscribeUrl);
  });
  const toStaff = await deliverToRecipients(staff, async (email) => {
    await sendBrevoMail(email, buildTechDigestEmail({ domain: project.domain, notices, dashboardUrl, audience: 'staff', isTest }));
  });
  const errors = [...toCustomer.errors, ...toStaff.errors];
  if (errors.length > 0) console.warn(`[Technik-Wächter] ${errors.length} E-Mail(s) für ${project.domain} nicht zugestellt:`, errors[0]);
  return toCustomer.sent + toStaff.sent > 0;
}

/** Abmeldung einer Adresse (HMAC) nur von den E-Mails des Technik-Wächters. */
export async function recordTechOptOut(projectId: string, recipientHash: string) {
  await sql`
    INSERT INTO tech_alert_optouts (project_id, email_hash) VALUES (${projectId}::uuid, ${recipientHash})
    ON CONFLICT DO NOTHING
  `;
}

/** Der Kunde trägt Adressen selbst (wieder) ein: Das gilt als Zustimmung, frühere Abmeldungen fallen weg. */
export async function clearTechOptOuts(projectId: string, hashes: string[]) {
  const list = hashes.filter((hash) => /^[0-9a-f]{64}$/.test(hash));
  if (list.length === 0) return;
  await sql`
    DELETE FROM tech_alert_optouts
    WHERE project_id = ${projectId}::uuid AND email_hash = ANY(${`{${list.join(',')}}`}::text[])
  `;
}
