// src/lib/google-ads-report/content.ts
// Inhalt des Google Ads Berichts per E-Mail: Kennzahlen mit Vergleich zur Vorperiode, die
// stärksten Kampagnen, die häufigsten Suchanfragen, Betreff, HTML und Text. Eigene Mail neben
// dem Monatsbericht. Ohne Datenbank und ohne @/-Importe, damit die Tests die Ausgabe prüfen können.
import type { GoogleAdsData } from '../dashboard-shared';
import { aggregateGoogleAdsRows, buildGa4GoogleAdsLevelRows } from '../google-ads-table.ts';
import { formatChange } from '../monthly-report/content.ts';

export const SHOWN_CAMPAIGNS = 5;
export const SHOWN_QUERIES = 5;
/** Unter so vielen Conversions sind Kosten pro Conversion zu zufällig für eine Bewertung. */
export const FEW_CONVERSIONS = 5;

type Direction = 'up' | 'down' | 'neutral';

export interface AdsReportMetric {
  label: string;
  value: string;
  /** Veränderung zur Vorperiode in Prozent, null wenn nicht berechenbar. */
  change: number | null;
  /** Welche Richtung gut ist: mehr Klicks ja, höhere Kosten pro Klick nein, Kosten neutral. */
  better: Direction;
  /** Große Kachel oben (Kosten, Klicks, Conversions) oder kleine Zeile darunter. */
  primary: boolean;
}

export interface AdsReportCampaign {
  label: string;
  cost: string;
  clicks: string;
  conversions: string;
  costPerConversion: string;
}

export interface AdsReportQuery {
  query: string;
  clicks: number;
}

export interface AdsReportContent {
  source: 'ga4' | 'sheet';
  metrics: AdsReportMetric[];
  campaigns: AdsReportCampaign[];
  /** Weitere Kampagnen, die nicht in der Tabelle stehen. */
  moreCampaigns: number;
  queries: AdsReportQuery[];
  /** Conversions im Zeitraum, für die Regel „bei wenigen keine Bewertung“. */
  conversions: number;
}

const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const euroCents = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });

const formatConversions = (value: number) => (Number.isInteger(value) ? number.format(value) : decimal.format(value));
const formatEuro = (value: number) => (Math.abs(value) < 100 ? euroCents.format(value) : euro.format(value));

function change(current: number | null, previous: number | null | undefined): number | null {
  if (current === null || previous === null || previous === undefined || !Number.isFinite(previous) || previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

const perConversion = (cost: number, conversions: number) => (conversions > 0 ? cost / conversions : null);
const perClick = (cost: number, clicks: number) => (clicks > 0 ? cost / clicks : null);

/** Zeitraum vor dem Berichtszeitraum, gleich lang und direkt davor (wie im Dashboard). */
export function previousWindow(from: string, to: string): { startDate: string; endDate: string } | null {
  const start = Date.parse(`${from.slice(0, 10)}T00:00:00Z`);
  const end = Date.parse(`${to.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  const day = 86_400_000;
  const length = Math.round((end - start) / day) + 1;
  const previousEnd = start - day;
  const previousStart = previousEnd - (length - 1) * day;
  const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
  return { startDate: iso(previousStart), endDate: iso(previousEnd) };
}

/** Gibt es im Zeitraum überhaupt Anzeigen-Daten? */
export function hasAdsActivity(data: GoogleAdsData | undefined): data is GoogleAdsData {
  return Boolean(data?.totals && (data.totals.cost > 0 || data.totals.clicks > 0));
}

/**
 * Kennzahlen und Tabellen wie im Bereich Google Ads Performance. previous: Summen der Vorperiode
 * aus derselben Quelle; fehlt sie, steht bei jeder Zahl „kein Vergleich“.
 */
export function buildAdsReportContent(data: GoogleAdsData, previous?: GoogleAdsData['totals'] | null): AdsReportContent {
  const isSheet = data.source === 'sheet';
  const { totals } = data;
  const prev = previous ?? null;

  const cpc = perClick(totals.cost, totals.clicks);
  const cpa = perConversion(totals.cost, totals.conversions);
  const metrics: AdsReportMetric[] = [
    { label: 'Kosten', value: formatEuro(totals.cost), change: change(totals.cost, prev?.cost), better: 'neutral', primary: true },
    { label: 'Klicks', value: number.format(totals.clicks), change: change(totals.clicks, prev?.clicks), better: 'up', primary: true },
    { label: 'Conversions', value: formatConversions(totals.conversions), change: change(totals.conversions, prev?.conversions), better: 'up', primary: true },
    {
      label: 'Ø Kosten pro Klick', value: cpc === null ? '–' : euroCents.format(cpc),
      change: change(cpc, prev ? perClick(prev.cost, prev.clicks) : null), better: 'down', primary: false,
    },
    {
      label: 'Kosten pro Conversion', value: cpa === null ? '–' : formatEuro(cpa),
      change: change(cpa, prev ? perConversion(prev.cost, prev.conversions) : null), better: 'down', primary: false,
    },
  ];
  if (isSheet && (totals.impressions ?? 0) > 0) {
    metrics.push({ label: 'Impressionen', value: number.format(totals.impressions ?? 0), change: change(totals.impressions ?? 0, prev?.impressions), better: 'neutral', primary: false });
  } else if (!isSheet && totals.sessions > 0) {
    metrics.push({ label: 'Besuche aus Anzeigen', value: number.format(totals.sessions), change: change(totals.sessions, prev?.sessions), better: 'up', primary: false });
  }
  // ROAS gibt es nur, wenn GA4 Umsatz kennt, also bei Onlineshops.
  if (totals.roas > 0) {
    metrics.push({ label: 'Umsatz je Euro Werbung (ROAS)', value: `${decimal.format(totals.roas)} €`, change: change(totals.roas, prev?.roas), better: 'up', primary: false });
  }

  const campaignRows = (isSheet
    ? aggregateGoogleAdsRows(data.campaignRows || data.rows, 'campaign')
    : buildGa4GoogleAdsLevelRows(data, 'campaign'))
    .filter((row) => !row.isRemainder && row.label !== '(not set)' && (row.cost > 0 || row.clicks > 0))
    .sort((a, b) => b.cost - a.cost || b.clicks - a.clicks);
  const campaigns = campaignRows.slice(0, SHOWN_CAMPAIGNS).map((row) => {
    const rowCpa = perConversion(row.cost, row.conversions);
    return {
      label: row.label,
      cost: formatEuro(row.cost),
      clicks: number.format(row.clicks),
      conversions: formatConversions(row.conversions),
      costPerConversion: rowCpa === null ? '–' : formatEuro(rowCpa),
    };
  });

  const queries = aggregateGoogleAdsRows(isSheet ? data.searchQueryRows || data.rows : data.rows, 'searchQuery')
    .filter((row) => row.clicks > 0 && row.label !== '(not set)' && row.label !== '(other)')
    .sort((a, b) => b.clicks - a.clicks)
    .slice(0, SHOWN_QUERIES)
    .map((row) => ({ query: row.label, clicks: row.clicks }));

  return {
    source: isSheet ? 'sheet' : 'ga4',
    metrics,
    campaigns,
    moreCampaigns: Math.max(0, campaignRows.length - SHOWN_CAMPAIGNS),
    queries,
    conversions: totals.conversions,
  };
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function changeColor(metric: AdsReportMetric): string {
  if (metric.change === null || Math.abs(metric.change) < 0.05 || metric.better === 'neutral') return '#6e6e73';
  const good = metric.better === 'up' ? metric.change > 0 : metric.change < 0;
  return good ? '#1a7f37' : '#c62828';
}

/** Hinweis zur Quelle, gleichlautend in HTML und Text. */
export function adsSourceNote(source: 'ga4' | 'sheet'): string {
  return source === 'sheet'
    ? 'Die Zahlen sind dieselben wie im Bereich Google Ads Performance im Dashboard. Conversions laut Google Ads; Google Analytics zählt oft weniger. Bei Suchanfragen lässt Google seltene Begriffe aus Datenschutzgründen weg.'
    : 'Die Zahlen sind dieselben wie im Bereich Google Ads Performance im Dashboard. Quelle ist Google Analytics: Conversions sind dort gezählte Abschlüsse nach einem Anzeigen-Klick, Google Ads selbst zählt oft etwas anders. Bei Suchanfragen lässt Google seltene Begriffe aus Datenschutzgründen weg.';
}

export interface AdsReportEmailInput {
  domain: string;
  periodLabel: string;
  windowLabel: string;
  content: AdsReportContent;
  summary: string | null;
  reportUrl: string;
  unsubscribeUrl: string;
  isTest?: boolean;
}

export function buildAdsReportEmail(input: AdsReportEmailInput): { subject: string; html: string; text: string } {
  const { content } = input;
  const subject = `${input.isTest ? '[Test] ' : ''}DataPeak Google Ads Bericht ${input.periodLabel} · ${input.domain}`;
  const primary = content.metrics.filter((m) => m.primary);
  const secondary = content.metrics.filter((m) => !m.primary);
  const note = adsSourceNote(content.source);

  const textLines = [
    `Google Ads Bericht ${input.periodLabel} für ${input.domain}`,
    `Zeitraum: ${input.windowLabel}, Vergleich mit dem gleich langen Zeitraum davor`,
    '',
    ...content.metrics.map((m) => `${m.label}: ${m.value} (${formatChange(m.change)})`),
    '',
    ...(input.summary ? ['Kurz eingeordnet von DataMax:', input.summary, ''] : []),
    ...(content.campaigns.length ? [
      'Kampagnen (Kosten · Klicks · Conversions · Kosten pro Conversion):',
      ...content.campaigns.map((c) => `- ${c.label}: ${c.cost} · ${c.clicks} · ${c.conversions} · ${c.costPerConversion}`),
      ...(content.moreCampaigns > 0 ? [`- und ${content.moreCampaigns} weitere`] : []),
      '',
    ] : []),
    ...(content.queries.length ? ['Häufigste Suchanfragen:', ...content.queries.map((q) => `- „${q.query}“: ${number.format(q.clicks)} Klicks`), ''] : []),
    note,
    '',
    `Google Ads im Dashboard (nach Anmeldung): ${input.reportUrl}`,
    '',
    `Keinen Google Ads Bericht mehr erhalten: ${input.unsubscribeUrl}`,
  ];

  const tile = (m: AdsReportMetric) => `<td width="33%" style="padding:4px" valign="top">
      <div style="background:#f5f5f7;border-radius:10px;padding:10px 12px">
        <div style="font-size:12px;color:#6e6e73">${escapeHtml(m.label)}</div>
        <div style="font-size:20px;font-weight:600;color:#1d1d1f;white-space:nowrap">${escapeHtml(m.value)}</div>
        <div style="font-size:12px;color:${changeColor(m)}">${escapeHtml(formatChange(m.change))}</div>
      </div></td>`;

  const secondaryRows = secondary.map((m) => `<tr>
      <td style="padding:8px 0;border-bottom:1px solid #e5e5ea;font-size:14px;color:#3a3a3c">${escapeHtml(m.label)}</td>
      <td style="padding:8px 0;border-bottom:1px solid #e5e5ea;font-size:15px;font-weight:600;color:#1d1d1f;text-align:right;white-space:nowrap">${escapeHtml(m.value)}</td>
      <td style="padding:8px 0 8px 12px;border-bottom:1px solid #e5e5ea;font-size:13px;color:${changeColor(m)};text-align:right;white-space:nowrap">${escapeHtml(formatChange(m.change))}</td>
    </tr>`).join('');

  const heading = (label: string) => `<p style="margin:24px 0 8px;font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#0066CC">${label}</p>`;
  const th = (label: string, align = 'right') => `<td style="padding:4px 0 4px 8px;font-size:11px;color:#8e8e93;text-align:${align}">${label}</td>`;
  const td = (value: string, align = 'right') => `<td style="padding:7px 0 7px 8px;border-top:1px solid #e5e5ea;font-size:13px;color:#1d1d1f;text-align:${align};white-space:nowrap">${escapeHtml(value)}</td>`;

  const campaignBlock = content.campaigns.length
    ? `${heading('Kampagnen')}
       <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
         <tr><td style="padding:4px 0;font-size:11px;color:#8e8e93">Kampagne</td>${th('Kosten')}${th('Klicks')}${th('Conv.')}${th('pro Conv.')}</tr>
         ${content.campaigns.map((c) => `<tr><td style="padding:7px 0;border-top:1px solid #e5e5ea;font-size:13px;color:#1d1d1f">${escapeHtml(c.label)}</td>${td(c.cost)}${td(c.clicks)}${td(c.conversions)}${td(c.costPerConversion)}</tr>`).join('')}
       </table>
       ${content.moreCampaigns > 0 ? `<p style="margin:6px 0 0;font-size:12px;color:#8e8e93">und ${content.moreCampaigns} weitere im Dashboard</p>` : ''}`
    : '';

  const queryBlock = content.queries.length
    ? `${heading('Häufigste Suchanfragen')}
       <p style="margin:0;font-size:14px;line-height:1.7;color:#3a3a3c">${content.queries.map((q, index) => `„${escapeHtml(q.query)}“ ${number.format(q.clicks)}${index === 0 ? ' Klicks' : ''}`).join(' · ')}</p>`
    : '';

  const summaryBlock = input.summary
    ? `${heading('Kurz eingeordnet von DataMax')}
       <p style="margin:0;font-size:14px;line-height:1.55;color:#3a3a3c">${escapeHtml(input.summary).replace(/\n+/g, '<br>')}</p>`
    : '';

  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;background:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f7;padding:24px 12px"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:14px;padding:28px">
      <tr><td>
        <p style="margin:0;font-size:13px;font-weight:600;color:#0066CC">DataPeak · Google Ads</p>
        <h1 style="margin:6px 0 4px;font-size:22px;line-height:1.25;color:#1d1d1f">Google Ads Bericht ${escapeHtml(input.periodLabel)}</h1>
        <p style="margin:0 0 16px;font-size:14px;color:#6e6e73">${escapeHtml(input.domain)} · ${escapeHtml(input.windowLabel)}, verglichen mit dem gleich langen Zeitraum davor</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 -4px"><tr>${primary.map(tile).join('')}</tr></table>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px">${secondaryRows}</table>
        ${summaryBlock}
        ${campaignBlock}
        ${queryBlock}
        <p style="margin:24px 0 0;padding:10px 12px;background:#f5f5f7;border-radius:10px;font-size:12px;line-height:1.55;color:#6e6e73">${escapeHtml(note)}</p>
        <p style="margin:24px 0 0"><a href="${escapeHtml(input.reportUrl)}" style="display:inline-block;background:#0066CC;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:11px 18px;border-radius:10px">Google Ads im Dashboard öffnen</a></p>
        <p style="margin:8px 0 0;font-size:12px;color:#8e8e93">Das Dashboard öffnet sich nach der Anmeldung in DataPeak.</p>
      </td></tr>
    </table>
    <p style="max-width:560px;margin:16px auto 0;font-size:11px;line-height:1.5;color:#8e8e93">Sie erhalten diese E-Mail, weil für ${escapeHtml(input.domain)} der Google Ads Bericht eingeschaltet ist. <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#8e8e93">Keinen Google Ads Bericht mehr erhalten</a> (der Monatsbericht bleibt davon unberührt)</p>
  </td></tr></table>
</body></html>`;

  return { subject, html, text: textLines.join('\n') };
}

/** Zahlen für die kurze Einordnung durch DataMax (keine Personendaten). */
export function adsPromptData(domain: string, windowLabel: string, content: AdsReportContent): string {
  return [
    `Website: ${domain}`,
    `Zeitraum: ${windowLabel}, verglichen mit dem gleich langen Zeitraum davor`,
    `Quelle: ${content.source === 'sheet' ? 'Google Ads' : 'Google Analytics'}`,
    ...content.metrics.map((m) => `- ${m.label}: ${m.value} (${formatChange(m.change)})`),
    ...(content.campaigns.length ? ['Kampagnen (Kosten, Klicks, Conversions, Kosten pro Conversion):', ...content.campaigns.map((c) => `- ${c.label}: ${c.cost}, ${c.clicks}, ${c.conversions}, ${c.costPerConversion}`)] : []),
    ...(content.queries.length ? [`Häufigste Suchanfragen: ${content.queries.map((q) => `${q.query} (${q.clicks})`).join(', ')}`] : []),
    ...(content.conversions < FEW_CONVERSIONS
      ? [`Hinweis: Nur ${formatConversions(content.conversions)} Conversions. Bewerte die Kosten pro Conversion nicht und ziehe daraus keine Schlüsse, sage stattdessen, dass die Menge für eine Aussage noch zu klein ist.`]
      : []),
  ].join('\n');
}
