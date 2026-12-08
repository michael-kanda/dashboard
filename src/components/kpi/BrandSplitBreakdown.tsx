// src/components/kpi/BrandSplitBreakdown.tsx
// Aufteilung der Google-Klicks oder Impressionen in der Kennzahl-Kachel: Suche nach dem eigenen Namen,
// nach Themen und der Teil, dessen Suchbegriff Google nicht nennt.
import type { BrandSplitData, BrandSplitPeriods } from '@/lib/brand-split';
import KpiSplitBreakdown, { formatSplitNumber, type SplitRow } from './KpiSplitBreakdown';

const HIDDEN_HINT =
  'Bei seltenen Suchbegriffen nennt Google den Begriff nicht. Diese Werte lassen sich weder Ihrem Namen noch einem Thema zuordnen.';

export default function BrandSplitBreakdown({
  split,
  metric = 'clicks',
  showChange = true,
}: {
  split: BrandSplitData;
  metric?: 'clicks' | 'impressions';
  showChange?: boolean;
}) {
  const periods: BrandSplitPeriods | undefined = metric === 'impressions' ? split.impressions : split;
  if (!periods) return null;
  const { current, previous } = periods;

  const rows: SplitRow[] = [
    { key: 'brand', label: 'Ihrem Namen', color: 'var(--dp-chart-1)', current: current.brand, previous: previous?.brand, title: 'Menschen, die Sie schon kennen und nach Ihrem Firmen- oder Markennamen suchen.' },
    { key: 'topic', label: 'Themen', color: 'var(--dp-chart-6)', current: current.topic, previous: previous?.topic, title: 'Menschen, die nach Ihren Themen suchen und dabei Ihre Website finden: oft neue Interessenten.' },
    { key: 'hidden', label: 'Nicht genannt', color: 'var(--dp-border-strong, #c7c7cc)', current: current.hidden, muted: true, title: HIDDEN_HINT },
  ];
  const unit = metric === 'impressions' ? 'Impressionen' : '';
  const summary = `Davon ${formatSplitNumber(current.brand)}${unit ? ` ${unit}` : ''} über Ihren Namen, ${formatSplitNumber(current.topic)} über Themen, ${formatSplitNumber(current.hidden)} nennt Google nicht.`;

  return (
    <KpiSplitBreakdown
      heading="Gesucht nach"
      rows={rows}
      summary={summary}
      showChange={showChange}
    />
  );
}
