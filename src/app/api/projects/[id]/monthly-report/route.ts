// src/app/api/projects/[id]/monthly-report/route.ts
// Monatsbericht eines Projekts: Status und Empfänger lesen (GET), ein-/ausschalten und die
// Empfängerliste speichern (PATCH), Testbericht an die eigene Adresse oder den Bericht sofort an alle
// Empfänger senden (POST, mode „test“ oder „now“). Nur Admins mit Zugriff auf das Projekt.
import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@vercel/postgres';
import { auth } from '@/lib/auth';
import { canAccessProject } from '@/lib/project-access';
import { recipientOverview, sendReportNow, sendTestReport } from '@/lib/monthly-report/service';
import { MAX_EXTRA_RECIPIENTS, parseRecipientList } from '@/lib/monthly-report/recipients';

/** Abstand zwischen zwei Sofortversänden, damit ein Doppelklick nicht doppelt verschickt. */
const SEND_NOW_PAUSE_MINUTES = 5;

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function authorize(context: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const role = session?.user?.role;
  if (!session?.user || (role !== 'ADMIN' && role !== 'SUPERADMIN')) {
    return { error: NextResponse.json({ message: 'Zugriff verweigert' }, { status: 403 }) };
  }
  const { id: projectId } = await context.params;
  if (!(await canAccessProject(session.user, projectId))) {
    return { error: NextResponse.json({ message: 'Keine Berechtigung für dieses Projekt.' }, { status: 403 }) };
  }
  return { session, projectId };
}

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const result = await authorize(context);
  if ('error' in result) return result.error;
  try {
    const { rows } = await sql`SELECT monthly_report_enabled FROM users WHERE id = ${result.projectId}::uuid`;
    if (rows.length === 0) return NextResponse.json({ message: 'Projekt nicht gefunden.' }, { status: 404 });
    const { rows: runs } = await sql`
      SELECT period, status, recipient_count, created_at FROM monthly_report_runs
      WHERE project_id = ${result.projectId}::uuid ORDER BY period DESC LIMIT 3
    `;
    const recipients = await recipientOverview(result.projectId);
    let sentNow: { at: string; count: number | null } | null = null;
    try {
      const { rows: last } = await sql`
        SELECT monthly_report_sent_now_at AS at, monthly_report_sent_now_count AS count FROM users WHERE id = ${result.projectId}::uuid
      `;
      if (last[0]?.at) sentNow = { at: new Date(last[0].at).toISOString(), count: last[0].count ?? null };
    } catch {
      // Migration 027 fehlt noch: kein Protokoll für den Sofortversand
    }
    return NextResponse.json({ enabled: rows[0].monthly_report_enabled === true, runs, recipients, sentNow });
  } catch (error) {
    console.error('[Monatsbericht] Status lesen fehlgeschlagen:', error);
    return NextResponse.json({ message: 'Status nicht lesbar. Ist Migration 018 ausgeführt?' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const result = await authorize(context);
  if ('error' in result) return result.error;
  const body = await request.json().catch(() => null);
  const hasEnabled = typeof body?.enabled === 'boolean';
  const hasRecipients = body?.recipients !== undefined;
  if (!hasEnabled && !hasRecipients) return NextResponse.json({ message: 'enabled oder recipients fehlt' }, { status: 400 });

  let recipients: string[] | null = null;
  if (hasRecipients) {
    const { valid, invalid } = parseRecipientList(body.recipients);
    if (invalid.length > 0) {
      return NextResponse.json({ message: `Keine gültige E-Mail-Adresse: ${invalid.slice(0, 3).join(', ')}` }, { status: 400 });
    }
    if (valid.length > MAX_EXTRA_RECIPIENTS) {
      return NextResponse.json({ message: `Höchstens ${MAX_EXTRA_RECIPIENTS} Empfänger.` }, { status: 400 });
    }
    recipients = valid;
  }

  try {
    if (recipients) {
      const { rowCount } = await sql`
        UPDATE users
        SET monthly_report_recipients = ${JSON.stringify(recipients)}::jsonb, monthly_report_recipients_custom = TRUE,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ${result.projectId}::uuid AND role = 'BENUTZER'
      `;
      if (rowCount === 0) return NextResponse.json({ message: 'Projekt nicht gefunden.' }, { status: 404 });
    }
    if (hasEnabled) {
      const { rowCount } = await sql`
        UPDATE users SET monthly_report_enabled = ${body.enabled}, updated_at = CURRENT_TIMESTAMP
        WHERE id = ${result.projectId}::uuid AND role = 'BENUTZER'
      `;
      if (rowCount === 0) return NextResponse.json({ message: 'Projekt nicht gefunden.' }, { status: 404 });
    }
    const { rows } = await sql`SELECT monthly_report_enabled FROM users WHERE id = ${result.projectId}::uuid`;
    return NextResponse.json({ enabled: rows[0]?.monthly_report_enabled === true, recipients: await recipientOverview(result.projectId) });
  } catch (error) {
    console.error('[Monatsbericht] Speichern fehlgeschlagen:', error);
    return NextResponse.json({ message: hasRecipients ? 'Speichern fehlgeschlagen. Ist Migration 029 ausgeführt?' : 'Speichern fehlgeschlagen' }, { status: 500 });
  }
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const result = await authorize(context);
  if ('error' in result) return result.error;
  const body = await request.json().catch(() => null);
  if (body?.mode === 'now') return sendNow(result.projectId);

  const email = result.session.user.email;
  if (!email) return NextResponse.json({ message: 'Ihr Konto hat keine E-Mail-Adresse.' }, { status: 400 });
  try {
    const sent = await sendTestReport(result.projectId, email);
    return sent.ok
      ? NextResponse.json({ message: 'Testbericht an Ihre Adresse gesendet.' })
      : NextResponse.json({ message: sent.message }, { status: 422 });
  } catch (error) {
    console.error('[Monatsbericht] Testversand fehlgeschlagen:', error);
    return NextResponse.json({ message: 'Testversand fehlgeschlagen' }, { status: 500 });
  }
}

/** Bericht sofort an alle Empfänger. Erst den Zeitpunkt beanspruchen, dann senden: kein Doppelversand. */
async function sendNow(projectId: string) {
  try {
    const claim = await sql`
      UPDATE users SET monthly_report_sent_now_at = NOW(), monthly_report_sent_now_count = NULL
      WHERE id = ${projectId}::uuid AND role = 'BENUTZER'
        AND (monthly_report_sent_now_at IS NULL OR monthly_report_sent_now_at < NOW() - make_interval(mins => ${SEND_NOW_PAUSE_MINUTES}))
      RETURNING id
    `;
    if (claim.rowCount === 0) {
      return NextResponse.json({ message: `Der Bericht wurde gerade erst gesendet. Bitte warten Sie ${SEND_NOW_PAUSE_MINUTES} Minuten.` }, { status: 429 });
    }
    const sent = await sendReportNow(projectId);
    if (!sent.ok) {
      await sql`UPDATE users SET monthly_report_sent_now_at = NULL WHERE id = ${projectId}::uuid`;
      return NextResponse.json({ message: sent.message }, { status: 422 });
    }
    await sql`UPDATE users SET monthly_report_sent_now_count = ${sent.sent} WHERE id = ${projectId}::uuid`;
    const failed = sent.failed > 0 ? `, ${sent.failed} fehlgeschlagen` : '';
    return NextResponse.json({
      message: `Bericht an ${sent.sent} Empfänger gesendet${failed}.`,
      sentNow: { at: new Date().toISOString(), count: sent.sent },
    });
  } catch (error) {
    console.error('[Monatsbericht] Sofortversand fehlgeschlagen:', error);
    return NextResponse.json({ message: 'Versand fehlgeschlagen. Ist Migration 027 ausgeführt?' }, { status: 500 });
  }
}
