// src/app/api/projects/[id]/google-ads-report/route.ts
// Google Ads Bericht eines Projekts: Status und Empfänger lesen (GET), ein-/ausschalten und
// Empfänger speichern (PATCH), Testbericht an die eigene Adresse oder den Bericht sofort an alle
// Empfänger senden (POST, mode „test“ oder „now“). Nur Admins mit Zugriff auf das Projekt.
import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@vercel/postgres';
import { auth } from '@/lib/auth';
import { canAccessProject } from '@/lib/project-access';
import { adsRecipientOverview, sendAdsReportNow, sendTestAdsReport } from '@/lib/google-ads-report/service';
import { MAX_EXTRA_RECIPIENTS, parseRecipientList } from '@/lib/monthly-report/recipients';

/** Abstand zwischen zwei Sofortversänden, damit ein Doppelklick nicht doppelt verschickt. */
const SEND_NOW_PAUSE_MINUTES = 5;
const MIGRATION_HINT = 'Ist Migration 028 ausgeführt?';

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

async function status(projectId: string) {
  const { rows } = await sql`
    SELECT google_ads_report_enabled AS enabled, google_ads_report_sent_now_at AS sent_now_at,
      google_ads_report_sent_now_count AS sent_now_count
    FROM users WHERE id = ${projectId}::uuid
  `;
  if (rows.length === 0) return null;
  const { rows: runs } = await sql`
    SELECT period, status, recipient_count FROM google_ads_report_runs
    WHERE project_id = ${projectId}::uuid ORDER BY period DESC LIMIT 3
  `;
  return {
    enabled: rows[0].enabled === true,
    runs,
    recipients: await adsRecipientOverview(projectId),
    sentNow: rows[0].sent_now_at ? { at: new Date(rows[0].sent_now_at).toISOString(), count: rows[0].sent_now_count ?? null } : null,
  };
}

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const result = await authorize(context);
  if ('error' in result) return result.error;
  try {
    const body = await status(result.projectId);
    return body ? NextResponse.json(body) : NextResponse.json({ message: 'Projekt nicht gefunden.' }, { status: 404 });
  } catch (error) {
    console.error('[Google Ads Bericht] Status lesen fehlgeschlagen:', error);
    return NextResponse.json({ message: `Status nicht lesbar. ${MIGRATION_HINT}` }, { status: 500 });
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
    const { rowCount } = await sql`
      UPDATE users SET
        google_ads_report_recipients = COALESCE(${recipients ? JSON.stringify(recipients) : null}::jsonb, google_ads_report_recipients),
        google_ads_report_enabled = COALESCE(${hasEnabled ? body.enabled : null}::boolean, google_ads_report_enabled),
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ${result.projectId}::uuid AND role = 'BENUTZER'
    `;
    if (rowCount === 0) return NextResponse.json({ message: 'Projekt nicht gefunden.' }, { status: 404 });
    return NextResponse.json(await status(result.projectId));
  } catch (error) {
    console.error('[Google Ads Bericht] Speichern fehlgeschlagen:', error);
    return NextResponse.json({ message: `Speichern fehlgeschlagen. ${MIGRATION_HINT}` }, { status: 500 });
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
    const sent = await sendTestAdsReport(result.projectId, email);
    return sent.ok
      ? NextResponse.json({ message: 'Testbericht an Ihre Adresse gesendet.' })
      : NextResponse.json({ message: sent.message }, { status: 422 });
  } catch (error) {
    console.error('[Google Ads Bericht] Testversand fehlgeschlagen:', error);
    return NextResponse.json({ message: 'Testversand fehlgeschlagen' }, { status: 500 });
  }
}

/** Bericht sofort an alle Empfänger. Erst den Zeitpunkt beanspruchen, dann senden: kein Doppelversand. */
async function sendNow(projectId: string) {
  try {
    const claim = await sql`
      UPDATE users SET google_ads_report_sent_now_at = NOW(), google_ads_report_sent_now_count = NULL
      WHERE id = ${projectId}::uuid AND role = 'BENUTZER'
        AND (google_ads_report_sent_now_at IS NULL OR google_ads_report_sent_now_at < NOW() - make_interval(mins => ${SEND_NOW_PAUSE_MINUTES}))
      RETURNING id
    `;
    if (claim.rowCount === 0) {
      return NextResponse.json({ message: `Der Bericht wurde gerade erst gesendet. Bitte warten Sie ${SEND_NOW_PAUSE_MINUTES} Minuten.` }, { status: 429 });
    }
    const sent = await sendAdsReportNow(projectId);
    if (!sent.ok) {
      await sql`UPDATE users SET google_ads_report_sent_now_at = NULL WHERE id = ${projectId}::uuid`;
      return NextResponse.json({ message: sent.message }, { status: 422 });
    }
    await sql`UPDATE users SET google_ads_report_sent_now_count = ${sent.sent} WHERE id = ${projectId}::uuid`;
    const failed = sent.failed > 0 ? `, ${sent.failed} fehlgeschlagen` : '';
    return NextResponse.json({
      message: `Bericht an ${sent.sent} Empfänger gesendet${failed}.`,
      sentNow: { at: new Date().toISOString(), count: sent.sent },
    });
  } catch (error) {
    console.error('[Google Ads Bericht] Sofortversand fehlgeschlagen:', error);
    return NextResponse.json({ message: `Versand fehlgeschlagen. ${MIGRATION_HINT}` }, { status: 500 });
  }
}
