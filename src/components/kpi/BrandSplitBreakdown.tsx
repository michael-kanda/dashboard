// src/components/kpi/BrandSplitBreakdown.tsx
// Aufteilung der Google-Klicks in der Kennzahl-Kachel: Suche nach dem eigenen Namen, nach Themen
// und der Teil, dessen Suchbegriff Google nicht nennt.
import { brandSplitChange, type BrandSplitData } from '@/lib/brand-split';

const HIDDEN_HINT =
  'Bei seltenen Suchbegriffen nennt Google den Begriff nicht. Diese Klicks lassen sich weder Ihrem Namen noch einem Thema zuordnen.';

const formatNumber = (value: number) => Math.round(value).toLocaleString('de-DE');
const formatChange = (value: number) =>
  `${value >= 0 ? '+' : ''}${Math.round(value).toLocaleString('de-DE')} %`;

interface Row {
  key: 'brand' | 'topic' | 'hidden';
  label: string;
  color: string;
  title?: string;
}

const ROWS: Row[] = [
  { key: 'brand', label: 'Ihrem Namen', color: 'var(--dp-chart-1)', title: 'Menschen, die Sie schon kennen und nach Ihrem Firmen- oder Markennamen suchen.' },
  { key: 'topic', label: 'Themen', color: 'var(--dp-chart-6)', title: 'Menschen, die nach Ihren Themen suchen und dabei Ihre Website finden: oft neue Interessenten.' },
  { key: 'hidden', label: 'Nicht genannt', color: 'var(--dp-border-strong, #c7c7cc)', title: HIDDEN_HINT },
];

export default function BrandSplitBreakdown({ split, showChange = true }: { split: BrandSplitData; showChange?: boolean }) {
  const { current, previous } = split;
  const total = current.brand + current.topic + current.hidden;
  if (total <= 0) return null;

  const share = (value: number) => `${(value / total) * 100}%`;
  const summary = `Davon ${formatNumber(current.brand)} über Ihren Namen, ${formatNumber(current.topic)} über Themen, ${formatNumber(current.hidden)} nennt Google nicht.`;

  return (
    <div className="mt-3 border-t border-border-subtle pt-3">
      <div className="flex h-1.5 overflow-hidden rounded-full bg-fill" role="img" aria-label={summary}>
        {ROWS.map((row) =>
          current[row.key] > 0 ? <span key={row.key} style={{ width: share(current[row.key]), backgroundColor: row.color }} /> : null,
        )}
      </div>
      <p className="mt-2 text-12 text-faint" aria-hidden="true">Gesucht nach</p>
      <ul className="mt-1 space-y-1 text-12" aria-hidden="true">
        {ROWS.map((row) => {
          const change = showChange && row.key !== 'hidden' ? brandSplitChange(current[row.key], previous?.[row.key]) : null;
          return (
            <li key={row.key} className="flex items-center gap-2" title={row.title}>
              <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: row.color }} />
              <span className={`min-w-0 flex-1 truncate ${row.key === 'hidden' ? 'text-muted' : 'text-body'}`}>{row.label}</span>
              <span className={`tabular-nums ${row.key === 'hidden' ? 'text-muted' : 'font-medium text-heading'}`}>{formatNumber(current[row.key])}</span>
              <span className={`w-11 shrink-0 text-right tabular-nums ${change === null ? 'text-faint' : change >= 0 ? 'text-success' : 'text-danger'}`}>
                {change === null ? '' : formatChange(change)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
