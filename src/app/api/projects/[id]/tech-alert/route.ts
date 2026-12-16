// src/app/api/projects/[id]/tech-alert/route.ts
// E-Mail-Benachrichtigung des Technik-Wächters: Stand lesen (GET), ein-/ausschalten und Empfänger
// speichern (PATCH), Test-E-Mail an die eigene Adresse (POST, nur Admins). Kunde (eigenes Projekt)
// und Admins mit Zugriff. Betreuer bekommen die E-Mail immer, unabhängig von diesem Schalter.
import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@vercel/postgres';
import { auth } from '@/lib/auth';
import { canAccessProject } from '@/lib/project-access';
import { MAX_EXTRA_RECIPIENTS, parseRecipientList, storedRecipients } from '@/lib/monthly-report/recipients';
import { hashRecipient, normalizeEmail } from '@/lib/monthly-report/token';
import { clearTechOptOuts, sendTechNotices } from '@/lib/tech-watch/notify';
import { loadProjectChecks } from '@/lib/tech-watch/repository';
import type { DigestNotice } from '@/lib/tech-watch/digest';

export const dynamic = 'force-dynamic';

async function authorize(context: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return { error: NextResponse.json({ message: 'Bitte melden Sie sich an.' }, { status: 401 }) };
  const { id: projectId } = await context.params;
  if (!(await canAccessProject(session.user, projectId))) {
    return { error: NextResponse.json({ message: 'Keine Berechtigung für dieses Projekt.' }, { status: 403 }) };
  }
  const role = session.user.role;
  return { session, projectId, isAdmin: role === 'ADMIN' || role === 'SUPERADMIN' };
}

interface SettingsRow {
  email: string | null;
  domain: string | null;
  enabled: boolean | null;
  recipients: unknown;
  staff_count: number | string;
}

async function loadSettings(projectId: string) {
  const { rows } = await sql<SettingsRow>`
    SELECT u.email, u.domain, u.tech_alert_enabled AS enabled, u.tech_alert_recipients AS recipients,
      (SELECT COUNT(*) FROM project_assignments pa JOIN users a ON a.id = pa.user_id
        WHERE pa.project_id = u.id AND a.role IN ('ADMIN', 'SUPERADMIN')) AS staff_count
    FROM users u WHERE u.id = ${projectId}::uuid AND u.role = 'BENUTZER'
  `;
  return rows[0] ?? null;
}

async function status(projectId: string) {
  const row = await loadSettings(projectId);
  if (!row) return null;
  const recipients = storedRecipients(row.recipients);
  const { rows: optRows } = await sql<{ email_hash: string }>`SELECT email_hash FROM tech_alert_optouts WHERE project_id = ${projectId}::uuid`;
  const blocked = new Set(optRows.map((item) => item.email_hash));
  const loginEmail = row.email ? normalizeEmail(row.email) : null;
  const effective = recipients.length > 0 ? recipients : loginEmail ? [loginEmail] : [];
  return {
    enabled: row.enabled === true,
    hasDomain: Boolean(row.domain?.trim()),
    recipients,
    loginEmail,
    optedOut: effective.filter((email) => blocked.has(hashRecipient(email))),
    hasStaff: Number(row.staff_count) > 0,
  };
}

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const result = await authorize(context);
  if ('error' in result) return result.error;
  try {
    const body = await status(result.projectId);
    return body ? NextResponse.json(body) : NextResponse.json({ message: 'Projekt nicht gefunden.' }, { status: 404 });
  } catch (error) {
    console.error('[Technik-Wächter] Einstellungen lesen fehlgeschlagen:', error);
    return NextResponse.json({ message: 'Einstellungen nicht lesbar.' }, { status: 500 });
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
      return NextResponse.json({ message: `Höchstens ${MAX_EXTRA_RECIPIENTS} Adressen.` }, { status: 400 });
    }
    recipients = valid;
  }

  try {
    const { rowCount } = await sql`
      UPDATE users SET
        tech_alert_recipients = COALESCE(${recipients ? JSON.stringify(recipients) : null}::jsonb, tech_alert_recipients),
        tech_alert_enabled = COALESCE(${hasEnabled ? body.enabled : null}::boolean, tech_alert_enabled),
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ${result.projectId}::uuid AND role = 'BENUTZER'
    `;
    if (rowCount === 0) return NextResponse.json({ message: 'Projekt nicht gefunden.' }, { status: 404 });
    // Trägt der Kunde selbst ein oder schaltet ein, gilt das als Zustimmung: frühere Abmeldungen
    // dieser Adressen fallen weg. Admins heben eine Abmeldung nicht auf.
    const current = await status(result.projectId);
    if (!result.isAdmin && current && current.enabled && current.optedOut.length > 0) {
      await clearTechOptOuts(result.projectId, current.optedOut.map((email) => hashRecipient(email)));
      return NextResponse.json(await status(result.projectId));
    }
    return NextResponse.json(current);
  } catch (error) {
    console.error('[Technik-Wächter] Einstellungen speichern fehlgeschlagen:', error);
    return NextResponse.json({ message: 'Speichern fehlgeschlagen.' }, { status: 500 });
  }
}

/** Test-E-Mail an die eigene Adresse: aktuelle Probleme, sonst ein Beispiel. Nur Admins. */
export async function POST(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const result = await authorize(context);
  if ('error' in result) return result.error;
  if (!result.isAdmin) return NextResponse.json({ message: 'Zugriff verweigert' }, { status: 403 });
  const email = result.session.user.email;
  if (!email) return NextResponse.json({ message: 'Ihr Konto hat keine E-Mail-Adresse.' }, { status: 400 });
  try {
    const row = await loadSettings(result.projectId);
    if (!row?.domain?.trim()) return NextResponse.json({ message: 'Für dieses Projekt ist keine Website-Adresse eingetragen.' }, { status: 422 });
    const checks = await loadProjectChecks(result.projectId);
    let notices: DigestNotice[] = [...checks]
      .filter(([, state]) => state.status === 'problem')
      .map(([key, state]) => ({ key, notice: 'problem' as const, state }));
    if (notices.length === 0) {
      const now = new Date();
      notices = [{
        key: 'reachable',
        notice: 'problem',
        state: { status: 'problem', reason: 'timeout', details: {}, statusSince: now, checkedAt: now, notifiedAt: null, notifyCount: 0 },
      }];
    }
    const sent = await sendTechNotices({ id: result.projectId, domain: row.domain.trim() }, notices, { isTest: true, onlyTo: normalizeEmail(email) });
    return sent
      ? NextResponse.json({ message: 'Test-E-Mail an Ihre Adresse gesendet.' })
      : NextResponse.json({ message: 'Versand fehlgeschlagen.' }, { status: 502 });
  } catch (error) {
    console.error('[Technik-Wächter] Test-E-Mail fehlgeschlagen:', error);
    return NextResponse.json({ message: 'Versand fehlgeschlagen.' }, { status: 500 });
  }
}
