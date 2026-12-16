// src/lib/tech-watch/digest.ts
// Technik-Wächter: E-Mail zu neuen Problemen, Erinnerungen und Entwarnungen eines Projekts.
// Texte wie im Widget (view.ts). Ohne Datenbank und ohne @/-Importe, damit die Tests es direkt prüfen.
import type { TechCheckKey } from './checks.ts';
import type { StoredCheck, TechNotice } from './state.ts';
import { describeTechCheck } from './view.ts';

export interface DigestNotice { key: TechCheckKey; notice: TechNotice; state: StoredCheck }

export interface TechDigestInput {
  domain: string;
  notices: DigestNotice[];
  dashboardUrl: string;
  /** Kunde: Abmeldelink; Betreuer bekommen die Mail immer und keinen Link */
  unsubscribeUrl?: string;
  /** Hinweis im Fuß, warum diese Adresse die Mail bekommt */
  audience: 'customer' | 'staff';
  isTest?: boolean;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function subjectFor(domain: string, notices: DigestNotice[]): string {
  const problems = notices.filter((item) => item.notice === 'problem').length;
  const reminders = notices.filter((item) => item.notice === 'reminder').length;
  if (problems > 1) return `Technik-Wächter: ${problems} Probleme bei ${domain}`;
  if (problems === 1) return `Technik-Wächter: Problem bei ${domain}`;
  if (reminders > 0) return `Erinnerung: Problem bei ${domain} besteht weiter`;
  return `Entwarnung: ${domain} ist wieder in Ordnung`;
}

interface Block { heading: string; color: string; entries: Array<{ headline: string; text?: string; urls?: string[] }> }

function blocksFor(notices: DigestNotice[]): Block[] {
  const entry = ({ key, state }: DigestNotice) => {
    const described = describeTechCheck(key, state);
    return {
      headline: described.headline,
      text: described.text,
      urls: described.urls?.map((item) => `${item.url} (${item.label})`),
    };
  };
  const pick = (notice: TechNotice) => notices.filter((item) => item.notice === notice);
  const blocks: Block[] = [];
  if (pick('problem').length) blocks.push({ heading: 'Neues Problem', color: '#C4242B', entries: pick('problem').map(entry) });
  if (pick('reminder').length) blocks.push({ heading: 'Besteht seit einer Woche', color: '#B25000', entries: pick('reminder').map(entry) });
  if (pick('resolved').length) {
    blocks.push({
      heading: 'Wieder in Ordnung',
      color: '#1E7B34',
      entries: pick('resolved').map(({ key, state }) => ({ headline: describeTechCheck(key, state).headline })),
    });
  }
  return blocks;
}

export function buildTechDigestEmail(input: TechDigestInput): { subject: string; html: string; text: string } {
  const subject = `${input.isTest ? '[Test] ' : ''}${subjectFor(input.domain, input.notices)}`;
  const blocks = blocksFor(input.notices);
  const onlyResolved = input.notices.every((item) => item.notice === 'resolved');
  const intro = onlyResolved
    ? 'Gute Nachricht: Was wir zuletzt gemeldet haben, funktioniert wieder.'
    : 'Bei der täglichen Prüfung Ihrer Website ist etwas aufgefallen. Hier steht, was es bedeutet und was zu tun ist.';
  const footer = input.audience === 'staff'
    ? `Sie erhalten diese E-Mail als Betreuung von ${input.domain}.`
    : `Sie erhalten diese E-Mail, weil für ${input.domain} die Benachrichtigung des Technik-Wächters eingeschaltet ist.`;

  const textLines = [
    subject,
    '',
    intro,
    '',
    ...blocks.flatMap((block) => [
      `${block.heading}:`,
      ...block.entries.flatMap((entry) => [
        `- ${entry.headline}`,
        ...(entry.text ? [`  ${entry.text}`] : []),
        ...(entry.urls ?? []).map((url) => `  ${url}`),
      ]),
      '',
    ]),
    `Technik-Wächter im Dashboard (nach Anmeldung): ${input.dashboardUrl}`,
    '',
    footer,
    ...(input.unsubscribeUrl ? [`Keine Benachrichtigungen mehr erhalten: ${input.unsubscribeUrl}`] : []),
  ];

  const blockHtml = blocks.map((block) => `
        <p style="margin:24px 0 8px;font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:${block.color}">${escapeHtml(block.heading)}</p>
        ${block.entries.map((entry) => `<div style="margin:0 0 10px;padding:12px 14px;background:#f5f5f7;border-radius:10px">
          <p style="margin:0;font-size:15px;line-height:1.5;color:#1d1d1f"><strong>${escapeHtml(entry.headline)}</strong></p>
          ${entry.text ? `<p style="margin:4px 0 0;font-size:14px;line-height:1.5;color:#3a3a3c">${escapeHtml(entry.text)}</p>` : ''}
          ${(entry.urls ?? []).map((url) => `<p style="margin:4px 0 0;font-size:13px;color:#6e6e73;word-break:break-all">${escapeHtml(url)}</p>`).join('')}
        </div>`).join('')}`).join('');

  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;background:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f7;padding:24px 12px"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:14px;padding:28px">
      <tr><td>
        <p style="margin:0;font-size:13px;font-weight:600;color:#0066CC">DataPeak · Technik-Wächter</p>
        <h1 style="margin:6px 0 4px;font-size:22px;line-height:1.25;color:#1d1d1f">${escapeHtml(subjectFor(input.domain, input.notices))}</h1>
        <p style="margin:0;font-size:14px;line-height:1.55;color:#6e6e73">${escapeHtml(intro)}</p>
        ${blockHtml}
        <p style="margin:24px 0 0"><a href="${escapeHtml(input.dashboardUrl)}" style="display:inline-block;background:#0066CC;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:11px 18px;border-radius:10px">Im Dashboard ansehen</a></p>
        <p style="margin:8px 0 0;font-size:12px;color:#8e8e93">Das Dashboard öffnet sich nach der Anmeldung in DataPeak. Dort können Sie auch sofort neu prüfen.</p>
      </td></tr>
    </table>
    <p style="max-width:560px;margin:16px auto 0;font-size:11px;line-height:1.5;color:#8e8e93">${escapeHtml(footer)}${input.unsubscribeUrl ? ` <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#8e8e93">Keine Benachrichtigungen mehr erhalten</a>` : ''}</p>
  </td></tr></table>
</body></html>`;

  return { subject, html, text: textLines.join('\n') };
}
