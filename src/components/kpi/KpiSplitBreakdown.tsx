// src/components/kpi/KpiSplitBreakdown.tsx
// Aufteilung unter einer Kennzahl-Kachel: Balken, Überschrift und Zeilen mit Zahl und Veränderung
// zum gleich langen Zeitraum davor. Genutzt für Google Klicks und Impressionen (Marke / Themen),
// Neue Besucher (erster Kanal) und Besucher (Gerät).
import { brandSplitChange } from '@/lib/brand-split';

export interface SplitRow {
  key: string;
  label: string;
  color: string;
  current: number;
  previous?: number;
  /** Grau und ohne Veränderung, etwa „Nicht genannt“ */
  muted?: boolean;
  /** Erklärung beim Darüberfahren */
  title?: string;
}

export const formatSplitNumber = (value: number) => Math.round(value).toLocaleString('de-DE');
const formatChange = (value: number) =>
  `${value >= 0 ? '+' : ''}${Math.round(value).toLocaleString('de-DE')} %`;

export default function KpiSplitBreakdown({
  heading,
  rows,
  summary,
  note,
  showChange = true,
}: {
  heading: string;
  rows: SplitRow[];
  /** Ganzer Satz für Screenreader */
  summary: string;
  /** Kurzer Hinweis unter den Zeilen */
  note?: string;
  showChange?: boolean;
}) {
  const total = rows.reduce((sum, row) => sum + Math.max(0, row.current), 0);
  if (total <= 0) return null;
  const share = (value: number) => `${(value / total) * 100}%`;

  return (
    <div className="mt-3 border-t border-border-subtle pt-3">
      <div className="flex h-1.5 overflow-hidden rounded-full bg-fill" role="img" aria-label={summary}>
        {rows.map((row) =>
          row.current > 0 ? <span key={row.key} style={{ width: share(row.current), backgroundColor: row.color }} /> : null,
        )}
      </div>
      <p className="mt-2 text-12 text-faint" aria-hidden="true">{heading}</p>
      <ul className="mt-1 space-y-1 text-12" aria-hidden="true">
        {rows.map((row) => {
          const change = showChange && !row.muted ? brandSplitChange(row.current, row.previous) : null;
          return (
            <li key={row.key} className="flex items-center gap-2" title={row.title}>
              <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: row.color }} />
              <span className={`min-w-0 flex-1 truncate ${row.muted ? 'text-muted' : 'text-body'}`}>{row.label}</span>
              <span className={`tabular-nums ${row.muted ? 'text-muted' : 'font-medium text-heading'}`}>{formatSplitNumber(row.current)}</span>
              <span className={`w-11 shrink-0 text-right tabular-nums ${change === null ? 'text-faint' : change >= 0 ? 'text-success' : 'text-danger'}`}>
                {change === null ? '' : formatChange(change)}
              </span>
            </li>
          );
        })}
      </ul>
      {note && <p className="mt-2 text-12 leading-snug text-faint">{note}</p>}
    </div>
  );
}
