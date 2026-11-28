// src/lib/alerts/digest.ts
// E-Mail mit den Warnungen der Woche für einen Betreuer (alle seine Projekte in einer E-Mail).
// Ohne Datenbank und ohne @/-Importe, damit die Tests die Ausgabe direkt prüfen können.
import type { IndexDrop, TrafficDrop } from './detect';

export type ProjectAlert =
  | { kind: 'traffic_drop'; drop: TrafficDrop }
  | { kind: 'index_drop'; drop: IndexDrop }
  | { kind: 'sync_stuck'; hours: number };

const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const percent = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });

const METRIC_LABEL: Record<TrafficDrop['metric'], string> = { clicks: 'Klicks aus der Google-Suche', totalUsers: 'Besucher' };

export function describeAlert(alert: ProjectAlert): string {
  switch (alert.kind) {
    case 'traffic_drop':
      return `${METRIC_LABEL[alert.drop.metric]}: ${number.format(alert.drop.recent)} in den 7 Tagen ${alert.drop.windowLabel}, `
        + `sonst ${number.format(alert.drop.baselineWeekly)} pro Woche (${percent.format(alert.drop.change)} %).`;
    case 'index_drop':
      return `Indexierte Seiten: ${number.format(alert.drop.current)} statt ${number.format(alert.drop.previous)} in der Vorwoche (${percent.format(alert.drop.change)} %).`;
    case 'sync_stuck': {
      const days = Math.floor(alert.hours / 24);
      return `Die Google-Daten wurden seit ${days} Tagen nicht aktualisiert. Bitte Verbindung und Zugriffsrechte prüfen.`;
    }
  }
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function buildAlertDigest(
  entries: Array<{ projectId: string; domain: string; alerts: ProjectAlert[] }>,
  week: string,
  baseUrl: string,
): { subject: string; html: string; text: string } {
  const count = entries.reduce((total, entry) => total + entry.alerts.length, 0);
  const weekLabel = `KW ${Number(week.split('-W')[1])}`;
  const subject = `DataPeak: ${count === 1 ? '1 Warnung' : `${count} Warnungen`} in ${weekLabel}`;
  const link = (projectId: string) => new URL(`/projekt/${projectId}?range=30d`, baseUrl).toString();

  const text = [
    `Warnungen für Ihre Projekte, ${weekLabel}`,
    '',
    ...entries.flatMap((entry) => [
      entry.domain,
      ...entry.alerts.map((alert) => `- ${describeAlert(alert)}`),
      `  Dashboard: ${link(entry.projectId)}`,
      '',
    ]),
    'Diese E-Mail geht nur an die Betreuer des Projekts, nicht an den Kunden.',
    'Geprüft wird montags: die letzten 7 vollständigen Tage gegen den Schnitt der Wochen davor (ab −30 %), indexierte Seiten gegen die Vorwoche und das Alter der Daten.',
  ].join('\n');

  const blocks = entries.map((entry) => `
    <tr><td style="padding:16px 0;border-bottom:1px solid #e5e5ea">
      <p style="margin:0 0 6px;font-size:16px;font-weight:600;color:#1d1d1f">${escapeHtml(entry.domain)}</p>
      <ul style="margin:0 0 8px;padding-left:18px;font-size:14px;line-height:1.5;color:#3a3a3c">
        ${entry.alerts.map((alert) => `<li>${escapeHtml(describeAlert(alert))}</li>`).join('')}
      </ul>
      <a href="${escapeHtml(link(entry.projectId))}" style="font-size:14px;color:#0066CC;text-decoration:none">Dashboard öffnen →</a>
    </td></tr>`).join('');

  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;background:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f7;padding:24px 12px"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:14px;padding:28px">
      <tr><td>
        <p style="margin:0;font-size:13px;font-weight:600;color:#0066CC">DataPeak · nur für Betreuer</p>
        <h1 style="margin:6px 0 4px;font-size:22px;line-height:1.25;color:#1d1d1f">${count === 1 ? '1 Warnung' : `${count} Warnungen`} in ${weekLabel}</h1>
        <p style="margin:0 0 4px;font-size:14px;color:#6e6e73">Diese E-Mail geht nicht an den Kunden.</p>
      </td></tr>
      ${blocks}
      <tr><td><p style="margin:16px 0 0;font-size:12px;line-height:1.5;color:#8e8e93">Geprüft wird montags: die letzten 7 vollständigen Tage gegen den Schnitt der Wochen davor (ab −30 %, die jüngsten 3 Tage fehlen, weil Google sie noch nachträgt), indexierte Seiten gegen die Vorwoche und das Alter der Daten.</p></td></tr>
    </table>
  </td></tr></table>
</body></html>`;

  return { subject, html, text };
}
