// src/lib/fragen-kreislauf/notify.ts
// E-Mail an die Betreuung, wenn ein Thema aus dem Fragen-Kreislauf übergeben wird.
import { recipientsFor } from '@/lib/alerts/service';
import { sendBrevoMail } from '@/lib/brevo-mail';
import { reportBaseUrl } from '@/lib/monthly-report/service';
import { logger } from '@/lib/logger';
import type { FragenKreislaufTopic } from './types';

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function buildHandoverMail(input: { domain: string; projectUrl: string; topic: FragenKreislaufTopic; handedOverBy: string }) {
  const { topic } = input;
  const lines: [string, string][] = [
    ['Thema', topic.title],
    ['Im Chat ohne Antwort', `${topic.chatCount}× in 30 Tagen`],
  ];
  if (topic.google) lines.push(['Google', `${topic.google.impressions.toLocaleString('de-AT')} Einblendungen, Pos. ${topic.google.position.toLocaleString('de-AT')}`]);
  if (topic.brief?.keyword) lines.push(['Haupt-Keyword', topic.brief.keyword]);
  if (topic.brief?.url) lines.push(['Seite (Vorschlag)', topic.brief.url]);
  const questions = topic.brief?.chatQuestions ?? [];
  const queries = topic.brief?.queries ?? [];
  const subject = `Neues Thema für ${input.domain}: ${topic.title}`;
  const text = [
    `${input.handedOverBy} hat im Dashboard ein Thema an Sie übergeben.`,
    '',
    ...lines.map(([label, value]) => `${label}: ${value}`),
    questions.length ? `\nFragen aus dem Chat:\n${questions.map((q) => `- ${q}`).join('\n')}` : '',
    queries.length ? `\nSuchanfragen bei Google:\n${queries.map((q) => `- ${q}`).join('\n')}` : '',
    '',
    `Dashboard: ${input.projectUrl}`,
    'Wenn der Entwurf fertig ist, legen Sie ihn in der Landingpage-Freigabe an und ordnen ihn im Widget „Offene Fragen“ dem Thema zu.',
  ].join('\n');
  const list = (title: string, items: string[]) =>
    items.length
      ? `<p style="margin:16px 0 4px;font-weight:600">${title}</p><ul style="margin:0;padding-left:18px">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
      : '';
  const html = `<div style="font-family:-apple-system,Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.5;color:#1d1d1f">
  <p style="margin:0 0 12px">${escapeHtml(input.handedOverBy)} hat im Dashboard von <strong>${escapeHtml(input.domain)}</strong> ein Thema an Sie übergeben.</p>
  <table style="border-collapse:collapse">${lines
    .map(([label, value]) => `<tr><td style="padding:2px 12px 2px 0;color:#6e6e73">${escapeHtml(label)}</td><td style="padding:2px 0">${escapeHtml(value)}</td></tr>`)
    .join('')}</table>
  ${list('Fragen aus dem Chat', questions)}
  ${list('Suchanfragen bei Google', queries)}
  <p style="margin:20px 0 8px"><a href="${escapeHtml(input.projectUrl)}" style="color:#0b57d0">Im Dashboard öffnen</a></p>
  <p style="margin:0;color:#6e6e73;font-size:12px">Wenn der Entwurf fertig ist, legen Sie ihn in der Landingpage-Freigabe an und ordnen ihn im Widget „Offene Fragen“ dem Thema zu.</p>
</div>`;
  return { subject, text, html };
}

/** Benachrichtigt die Betreuer; Fehler beim Versand brechen die Übergabe nicht ab. */
export async function notifyHandover(input: { projectId: string; domain: string; topic: FragenKreislaufTopic; handedOverBy: string }) {
  try {
    const recipients = await recipientsFor(input.projectId);
    const mail = buildHandoverMail({ ...input, projectUrl: `${reportBaseUrl()}/projekt/${input.projectId}#section-fragen-kreislauf` });
    await Promise.all(recipients.map((email) => sendBrevoMail(email, mail)));
    return recipients.length;
  } catch (error) {
    logger.warn('[Fragen-Kreislauf] Benachrichtigung der Betreuung fehlgeschlagen', error);
    return 0;
  }
}
