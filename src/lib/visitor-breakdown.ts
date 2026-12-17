// Aufteilung der Besucher in den Kennzahl-Kacheln: neue Besucher nach dem Kanal, über den sie zum
// ersten Mal kamen, und alle Besucher nach Gerät. Beides aus GA4 mit dem gleich langen Zeitraum davor.
import { channelLabel } from './channel-labels.ts';

/** Schlüssel für alles jenseits der größten Einträge */
export const OTHER_KEY = '__other';

export interface BreakdownItem {
  /** GA4-Wert (z. B. „Organic Search“, „mobile“) oder OTHER_KEY */
  key: string;
  current: number;
  /** Gleich langer Zeitraum davor; fehlt, wenn es keinen Vergleich gibt */
  previous?: number;
}

export interface VisitorBreakdownData {
  /** Neue Besucher nach dem Kanal ihres ersten Besuchs (firstUserDefaultChannelGroup), Google-Anzeigen zusammengefasst */
  newUsersByChannel?: BreakdownItem[];
  /** Besucher nach Gerät; wer mit zwei Geräten kommt, zählt bei beiden */
  usersByDevice?: BreakdownItem[];
}

/** Eine GA4-Zeile: Wert der Dimension, Zeitraum („current“/„previous“) und Zahl */
export interface BreakdownRow {
  key: string;
  range: string;
  value: number;
}

/**
 * Fasst GA4-Zeilen zusammen: die `shown` größten Einträge des aktuellen Zeitraums einzeln,
 * der Rest als „Sonstige“. Ohne Vorperiode-Zeilen bleibt previous leer. `mergeKey` legt
 * vorher Werte zusammen, etwa alle Kanäle der Google-Anzeigen.
 */
export function groupBreakdown(rows: BreakdownRow[], shown = 3, mergeKey: (key: string) => string = (key) => key): BreakdownItem[] {
  const current = new Map<string, number>();
  const previous = new Map<string, number>();
  let hasPrevious = false;
  for (const row of rows) {
    const key = mergeKey(row.key.trim() || '(not set)');
    if (!Number.isFinite(row.value) || row.value <= 0) continue;
    const target = row.range === 'previous' ? previous : current;
    if (row.range === 'previous') hasPrevious = true;
    target.set(key, (target.get(key) ?? 0) + row.value);
  }
  const sorted = [...current.entries()].sort((a, b) => b[1] - a[1]);
  // Lohnt sich „Sonstige“ nur für einen einzigen Eintrag nicht, wird er direkt gezeigt.
  const top = sorted.length === shown + 1 ? sorted : sorted.slice(0, shown);
  const topKeys = new Set(top.map(([key]) => key));
  const items: BreakdownItem[] = top.map(([key, value]) => ({
    key,
    current: value,
    ...(hasPrevious ? { previous: previous.get(key) ?? 0 } : {}),
  }));
  const restCurrent = sorted.filter(([key]) => !topKeys.has(key)).reduce((sum, [, value]) => sum + value, 0);
  const restPrevious = [...previous.entries()].filter(([key]) => !topKeys.has(key)).reduce((sum, [, value]) => sum + value, 0);
  if (restCurrent > 0) {
    items.push({ key: OTHER_KEY, current: restCurrent, ...(hasPrevious ? { previous: restPrevious } : {}) });
  }
  return items;
}

const DEVICE_LABELS: Record<string, string> = {
  mobile: 'Handy',
  desktop: 'Computer',
  tablet: 'Tablet',
  'smart tv': 'Fernseher',
};

export function deviceLabel(key: string): string {
  if (key === OTHER_KEY) return 'Sonstige';
  return DEVICE_LABELS[key.toLowerCase()] ?? key;
}

export function firstChannelLabel(key: string): string {
  if (key === OTHER_KEY) return 'Sonstige';
  return channelLabel(key);
}

/** Neue Besucher nach Kanal und Besucher nach Gerät als Text für DataMax. */
export function visitorBreakdownChatContext(data: VisitorBreakdownData): string {
  const number = new Intl.NumberFormat('de-AT');
  const lines = (items: BreakdownItem[], label: (key: string) => string, unit: string) =>
    items.map((item) => {
      const change = item.previous && item.previous > 0 ? ((item.current - item.previous) / item.previous) * 100 : null;
      const compared = change === null ? 'kein Vergleich' : `${change > 0 ? '+' : ''}${change.toFixed(1)}% zur Vorperiode`;
      return `${label(item.key)}: ${number.format(item.current)} ${unit} (${compared})`;
    });
  const sections: string[] = [];
  if (data.newUsersByChannel?.length) {
    sections.push('=== NEUE BESUCHER: ZUM ERSTEN MAL GEKOMMEN UEBER ===', ...lines(data.newUsersByChannel, firstChannelLabel, 'neue Besucher'));
  }
  if (data.usersByDevice?.length) {
    sections.push(
      '=== BESUCHER NACH GERAET ===',
      ...lines(data.usersByDevice, deviceLabel, 'Besucher'),
      'HINWEIS: Wer mit zwei Geraeten kommt, zaehlt bei beiden; die Summe ist daher etwas hoeher als die Besucherzahl.',
    );
  }
  return sections.join('\n');
}
