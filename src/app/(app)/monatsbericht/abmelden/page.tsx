// src/app/(app)/monatsbericht/abmelden/page.tsx
// Abmeldeseite des Monatsberichts, (k=ads) des Google Ads Berichts und (k=tech) des Technik-Wächters. Bestätigung per Button
// (POST), damit Link-Scanner in Mailprogrammen niemanden versehentlich abmelden.
import type { Metadata } from 'next';
import { sql } from '@vercel/postgres';
import AuthShell, { authButtonClasses } from '@/app/(app)/(auth)/login/AuthShell';
import { parseOptOutKind, verifyOptOut, type OptOutKind } from '@/lib/monthly-report/token';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Bericht abbestellen', robots: { index: false, follow: false } };

const TEXT: Record<OptOutKind, { title: string; done: string; explain: string; button: string; again: string }> = {
  monthly: {
    title: 'Monatsbericht abbestellen',
    done: 'Sie erhalten für dieses Projekt keine Monatsberichte mehr.',
    explain: 'Sie erhalten dann keine monatliche E-Mail mit den Kennzahlen mehr. Ihr Zugang zu DataPeak bleibt unverändert.',
    button: 'Keine Monatsberichte mehr erhalten',
    again: 'Bitte nutzen Sie den Link aus einer aktuellen Monatsbericht-E-Mail.',
  },
  ads: {
    title: 'Google Ads Bericht abbestellen',
    done: 'Sie erhalten für dieses Projekt keinen Google Ads Bericht mehr. Den Monatsbericht erhalten Sie weiter, falls Sie ihn bekommen.',
    explain: 'Sie erhalten dann keine monatliche E-Mail zu Google Ads mehr. Der Monatsbericht und Ihr Zugang zu DataPeak bleiben unverändert.',
    button: 'Keinen Google Ads Bericht mehr erhalten',
    again: 'Bitte nutzen Sie den Link aus einer aktuellen E-Mail mit dem Google Ads Bericht.',
  },
  tech: {
    title: 'Technik-Wächter abbestellen',
    done: 'Sie erhalten für dieses Projekt keine E-Mails des Technik-Wächters mehr. Im Dashboard sehen Sie den Stand weiterhin.',
    explain: 'Sie erhalten dann keine E-Mail mehr, wenn Ihre Website nicht erreichbar ist oder Google sie nicht lesen kann. Im Dashboard sehen Sie den Stand weiterhin.',
    button: 'Keine E-Mails des Technik-Wächters mehr',
    again: 'Bitte nutzen Sie den Link aus einer aktuellen E-Mail des Technik-Wächters.',
  },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function projectDomain(projectId: string): Promise<string | null> {
  try {
    const { rows } = await sql`SELECT domain FROM users WHERE id = ${projectId}::uuid`;
    return rows[0]?.domain ?? null;
  } catch {
    return null;
  }
}

export default async function MonthlyReportOptOutPage(props: {
  searchParams: Promise<{ p?: string; r?: string; s?: string; k?: string; fertig?: string }>;
}) {
  const { p = '', r = '', s = '', k, fertig } = await props.searchParams;
  const kind = parseOptOutKind(k);
  const text = TEXT[kind];

  if (fertig === '1') {
    return (
      <AuthShell title="Abgemeldet" subtitle={text.done}>
        <p className="text-center text-14 text-muted">
          {kind === 'tech'
            ? 'Möchten Sie die E-Mails wieder erhalten, schalten Sie sie nach der Anmeldung unter „Benachrichtigungen“ wieder ein.'
            : 'Möchten Sie die Berichte wieder erhalten, schreiben Sie Ihrer Betreuung bei DataPeak.'}
        </p>
      </AuthShell>
    );
  }

  const valid = UUID.test(p) && verifyOptOut(p, r, s, undefined, kind);
  if (!valid) {
    return (
      <AuthShell title="Link ungültig" subtitle="Dieser Abmeldelink ist nicht vollständig oder wurde verändert.">
        <p className="text-center text-14 text-muted">{text.again}</p>
      </AuthShell>
    );
  }

  const domain = await projectDomain(p);
  const action = `/api/monatsbericht/abmelden?${new URLSearchParams({ p, r, s, ...(kind !== 'monthly' ? { k: kind } : {}) }).toString()}`;
  return (
    <AuthShell title={text.title} subtitle={domain ? `Für ${domain}` : 'Für dieses Projekt'}>
      <form method="post" action={action} className="space-y-3">
        <input type="hidden" name="from" value="seite" />
        <p className="text-center text-14 text-muted">{text.explain}</p>
        <button type="submit" className={authButtonClasses}>{text.button}</button>
      </form>
    </AuthShell>
  );
}
