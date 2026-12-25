// src/lib/conversion-goals-chat.ts
// „Abschlüsse & Anfragen“ als Text für DataMax (aus conversion-goals.ts ausgelagert).
import { channelLabel, isPaidChannel } from './channel-labels.ts';
import {
  contactItemLabel,
  contactKindsLabel,
  conversionChange,
  entrySearchTerms,
  type ConversionGoalsData,
  type ConversionPeriodCounts,
} from './conversion-goals.ts';

/**
 * „Abschlüsse & Anfragen“ als Text für DataMax: Summe, je Art mit Einstiegsseiten und deren
 * Suchbegriffen, Umsatz, Herkunft und getrennt die Klicks auf Telefon oder E-Mail.
 * Vergleich wie im Dashboard: Vorperiode oder Vorjahr (nur wenn das Vorjahr vorliegt).
 */
export function conversionGoalsChatContext(
  data: ConversionGoalsData,
  options: {
    yearOverYear?: boolean;
    previousYearAvailable?: boolean;
    searchTermsByPath?: Record<string, { query: string; clicks: number; impressions: number }[]>;
  } = {},
): string {
  const number = new Intl.NumberFormat('de-AT');
  const name = options.yearOverYear ? 'Vorjahr' : 'Vorperiode';
  const comparedTo = options.yearOverYear ? 'zum Vorjahr' : 'zur Vorperiode';
  const previousOf = (counts: ConversionPeriodCounts) => (options.yearOverYear
    ? (options.previousYearAvailable ? counts.previousYear : undefined)
    : counts.previous);
  const compare = (counts: ConversionPeriodCounts, format: (value: number) => string = (value) => number.format(Math.round(value))) => {
    const previous = previousOf(counts);
    const change = conversionChange(counts.current, previous);
    if (change === null) return `${format(counts.current)} (kein Vergleich ${comparedTo})`;
    return `${format(counts.current)} (${change > 0 ? '+' : ''}${change.toFixed(1)}% ${comparedTo}; ${name}: ${format(previous ?? 0)})`;
  };
  const pageLabel = (path: string) => (path === '/' ? 'Startseite' : path);

  const lines = ['=== ABSCHLUESSE & ANFRAGEN ===', `Gesamt: ${compare(data.total)}`];
  if (data.excludesGoogleAds) {
    lines.push('Ohne Abschluesse ueber Google-Anzeigen; die stehen im Bereich Google Ads.');
  }
  lines.push('Je Art:');
  for (const goal of data.goals) {
    let line = `- ${goal.label}: ${compare(goal)}`;
    if (goal.pages?.length) {
      line += `; meist ueber ${goal.pages.map((page) => `${pageLabel(page.path)} (${page.count})`).join(', ')}`;
      const terms = entrySearchTerms(goal.pages, options.searchTermsByPath, 3);
      if (terms.length) line += `; Suchbegriffe dieser Seiten: ${terms.map((term) => `"${term}"`).join(', ')}`;
    }
    if (goal.items?.length) {
      line += `; meistgekaufte Artikel: ${goal.items.map((item) => `${item.name} (${number.format(item.count)} Stueck)`).join(', ')}`;
    }
    lines.push(line);
  }
  if (data.revenue) {
    const currency = new Intl.NumberFormat('de-AT', { style: 'currency', currency: data.revenue.currency || 'EUR', maximumFractionDigits: 0 });
    const average = data.revenue.purchases > 0 ? `, Ø pro Bestellung ${currency.format(data.revenue.current / data.revenue.purchases)}` : '';
    lines.push(`Umsatz laut GA4: ${compare(data.revenue, (value) => currency.format(value))}, ${number.format(data.revenue.purchases)} Bestellungen${average}`);
  }
  if (data.channels.length) {
    const shown = data.channels.slice(0, 5);
    lines.push(`Herkunft der Abschluesse: ${shown.map((channel) => `${channelLabel(channel.name, data.excludesGoogleAds)} ${number.format(channel.value)}`).join(', ')}`);
    if (shown.some((channel) => isPaidChannel(channel.name))) {
      lines.push('Anzeigen nur, soweit GA4 sie sieht (Besucher mit Zustimmung im Cookie-Banner); was Anzeigen gebracht haben, steht in den Daten von Google Ads.');
    }
  }
  if (data.contacts && data.contacts.current > 0) {
    const breakdown = data.contacts.items.filter((item) => item.current > 0).map((item) => `${contactItemLabel(item.label)} ${number.format(item.current)}`).join(', ');
    lines.push(`Klicks auf ${contactKindsLabel(data.contacts.items)} (getrennt, nicht in der Summe): ${compare(data.contacts)}${breakdown ? `; ${breakdown}` : ''}`);
  }
  lines.push('HINWEIS: Die Suchbegriffe gehoeren zur Einstiegsseite, nicht zur einzelnen Anfrage; Google gibt Suchbegriffe einzelner Besucher nicht weiter. '
    + 'Klicks auf Telefon oder E-Mail zeigen die Absicht, nicht ob der Anruf oder die Mail erfolgt ist. Alle Werte nur bei Zustimmung im Cookie-Banner'
    + (data.revenue ? '; der Umsatz in GA4 zieht Stornos und Retouren nicht ab, massgeblich bleibt das Shop-System.' : '.'));
  return lines.join('\n');
}
