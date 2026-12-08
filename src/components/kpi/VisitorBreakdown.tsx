// src/components/kpi/VisitorBreakdown.tsx
// Aufteilung in den Kacheln Neue Besucher (Kanal des ersten Besuchs) und Besucher (Gerät).
import { OTHER_KEY, deviceLabel, firstChannelLabel, type BreakdownItem } from '@/lib/visitor-breakdown';
import KpiSplitBreakdown, { formatSplitNumber, type SplitRow } from './KpiSplitBreakdown';

const COLORS = ['var(--dp-chart-1)', 'var(--dp-chart-2)', 'var(--dp-chart-6)', 'var(--dp-chart-4)'];
const OTHER_COLOR = 'var(--dp-border-strong, #c7c7cc)';

export default function VisitorBreakdown({
  items,
  kind,
  showChange = true,
}: {
  items: BreakdownItem[];
  kind: 'firstChannel' | 'device';
  showChange?: boolean;
}) {
  const label = kind === 'device' ? deviceLabel : firstChannelLabel;
  let colorIndex = 0;
  const rows: SplitRow[] = items.map((item) => ({
    key: item.key,
    label: label(item.key),
    color: item.key === OTHER_KEY ? OTHER_COLOR : COLORS[colorIndex++ % COLORS.length],
    current: item.current,
    previous: item.previous,
  }));
  const parts = rows.map((row) => `${formatSplitNumber(row.current)} ${row.label}`).join(', ');

  return kind === 'device' ? (
    <KpiSplitBreakdown
      heading="Mit welchem Gerät"
      rows={rows}
      summary={`Besucher nach Gerät: ${parts}.`}
      note="Wer mit zwei Geräten kommt, zählt bei beiden."
      showChange={showChange}
    />
  ) : (
    <KpiSplitBreakdown
      heading="Zum ersten Mal gekommen über"
      rows={rows}
      summary={`Neue Besucher nach erstem Besuch: ${parts}.`}
      showChange={showChange}
    />
  );
}
