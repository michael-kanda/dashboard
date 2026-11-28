'use client';
// src/components/google-ads/GoogleAdsWidgetParts.tsx
// Bausteine des Google-Ads-Widgets: Formatierung, Gruppierung, Sortierpfeil, Kennzahl, Tabellenzeile.
import { useMemo } from 'react';
import { ChevronDown, ChevronRight, ArrowUp, ArrowDown, ArrowDownUp } from 'react-bootstrap-icons';
import type { GoogleAdsRow } from '@/lib/dashboard-shared';
import { aggregateGoogleAdsRows, GOOGLE_ADS_COMPARISON_TOLERANCE_PERCENT, type GoogleAdsSourceComparison, type GoogleAdsSourceComparisonValue } from '@/lib/google-ads-table';
import type { SortField, ViewMode, AggregatedRow } from '../GoogleAdsWidget';

// ── Hilfsfunktionen ──

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('de-DE').format(value);
}

export const aggregateBy = aggregateGoogleAdsRows;

/**
 * Bestimmt die nächste Drill-Down-Dimension und das zugehörige Label.
 */
export function getNextDimension(viewMode: ViewMode): { field: keyof GoogleAdsRow; label: string } | null {
  switch (viewMode) {
    case 'campaign':
      return { field: 'adGroup', label: 'Anzeigengr.' };
    case 'adgroup':
      return { field: 'adName', label: 'Anzeige' };
    case 'ads':
      return null;
    default:
      return null;
  }
}

// ── Sub-Komponenten ──

export function formatDiff(value: GoogleAdsSourceComparisonValue): string {
  if (value.diffPercent === null) return '';
  const rounded = Math.round(value.diffPercent * 10) / 10;
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '±';
  return ` (${sign}${new Intl.NumberFormat('de-DE').format(Math.abs(rounded))} %)`;
}

// Sort-Indikator: aktiv = Pfeil, inaktiv = subtiler Doppelpfeil
export function SortIcon({ field, sortField, sortAsc }: { field: SortField; sortField: SortField; sortAsc: boolean }) {
  if (sortField !== field) {
    return <ArrowDownUp size={10} className="ml-1 inline opacity-40" />;
  }
  return sortAsc
    ? <ArrowUp size={10} className="ml-1 inline" />
    : <ArrowDown size={10} className="ml-1 inline" />;
}

export function SourceComparisonNote({ comparison }: { comparison: GoogleAdsSourceComparison }) {
  const { cost, clicks, hasWarning } = comparison;
  return (
    <p
      className={`widget-meta mt-1.5 ${hasWarning ? 'text-warning' : 'text-faint'}`}
      title={`Nur für Admins sichtbar. Abweichungen bis ${GOOGLE_ADS_COMPARISON_TOLERANCE_PERCENT} % sind normal (Zeitzone, Datenverzögerung). Größere Abweichungen deuten auf ein veraltetes Sheet oder eine fehlende Google-Ads-Verknüpfung in GA4 hin.`}
    >
      {hasWarning ? 'Abweichung prüfen · ' : 'Abgleich · '}
      GA4: {formatCurrency(cost.ga4)}{formatDiff(cost)} · {formatNumber(clicks.ga4)} Klicks{formatDiff(clicks)}
      <span className="ml-1 opacity-70">(nur Admin)</span>
    </p>
  );
}

export function KpiMini({
  label,
  value,
  tooltip,
}: {
  label: string;
  value: string;
  tooltip?: string;
}) {
  return (
    <div className="bg-surface-secondary/60 rounded-md px-3.5 py-3" title={tooltip}>
      <div className="widget-eyebrow text-faint mb-1.5">
        {label}
      </div>
      <div className="widget-metric-sm text-heading">
        {value}
      </div>
    </div>
  );
}

export function TableRow({
  row,
  isExpanded,
  onToggle,
  viewMode,
  hideConv,
  isSheet,
  showSessions,
  ga4AdGroupLookup,
  conversionsByAdGroup,
  metricsByAdGroup,
}: {
  row: AggregatedRow;
  isExpanded: boolean;
  onToggle: () => void;
  viewMode: ViewMode;
  hideConv: boolean;
  isSheet: boolean;
  showSessions: boolean;
  ga4AdGroupLookup?: Record<string, { sessions: number }>;
  conversionsByAdGroup?: Record<string, number>;
  metricsByAdGroup?: Record<string, { cost: number; clicks: number; sessions: number; engagedSessions: number }>;
}) {
  const nextDim = getNextDimension(viewMode);

  // Conversions in SubRows ausblenden, wenn SubRows = Suchanfragen (nur GA4)
  const hideSubConv = !isSheet && viewMode === 'adgroup';

  const aggregatedSubRows = useMemo(() => {
    if (!nextDim || !row.subRows || row.subRows.length <= 1) return [];

    const subAgg = aggregateBy(row.subRows, nextDim.field);

    if (!isSheet) {
      if (viewMode === 'campaign' && conversionsByAdGroup) {
        for (const sub of subAgg) {
          if (conversionsByAdGroup[sub.label] !== undefined) {
            sub.conversions = conversionsByAdGroup[sub.label];
          }
        }
      }

      if (viewMode === 'campaign' && metricsByAdGroup) {
        for (const sub of subAgg) {
          const lookup = metricsByAdGroup[sub.label];
          if (lookup) {
            sub.cost = lookup.cost;
            sub.clicks = lookup.clicks;
            sub.cpc = lookup.clicks > 0 ? lookup.cost / lookup.clicks : 0;
            sub.sessions = lookup.sessions;
            sub.interactionRate = lookup.sessions > 0
              ? (lookup.engagedSessions / lookup.sessions) * 100
              : 0;
          }
        }
      }
    }

    // Sheet + GA4: Sitzungen der Anzeigengruppen in der Kampagnen-Ansicht
    if (isSheet && viewMode === 'campaign' && ga4AdGroupLookup) {
      for (const sub of subAgg) {
        sub.sessions = ga4AdGroupLookup[sub.label]?.sessions ?? 0;
      }
    }

    return subAgg;
  }, [row.subRows, nextDim, viewMode, isSheet, conversionsByAdGroup, metricsByAdGroup, ga4AdGroupLookup]);

  const hasSubRows = aggregatedSubRows.length > 1;

  return (
    <>
      <tr
        onClick={hasSubRows ? onToggle : undefined}
        className={`border-t border-border-subtle transition-colors ${
          hasSubRows ? 'cursor-pointer hover:bg-surface-secondary/40' : ''
        } ${isExpanded ? 'bg-surface-secondary/50' : ''}`}
      >
        <td className="widget-table-cell px-2 py-3 font-medium text-strong max-w-[300px]">
          <div className="flex items-center gap-2">
            <span className="text-faint flex-shrink-0 w-3 flex justify-center">
              {hasSubRows ? (
                isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />
              ) : null}
            </span>
            <span
              className={`truncate ${row.isRemainder ? 'font-normal text-muted' : ''}`}
              title={row.isRemainder
                ? 'Kosten, Klicks und Sitzungen, die GA4 keiner einzelnen Kampagne bzw. Anzeigengruppe zuordnet. So passt die Tabelle zu den Summen oben.'
                : row.label}
            >
              {row.label}
            </span>
          </div>
        </td>
        <td className="widget-table-cell text-right px-2 py-3 font-medium text-heading whitespace-nowrap">
          {formatCurrency(row.cost)}
        </td>
        <td className="widget-table-cell text-right px-2 py-3 text-body whitespace-nowrap">
          {formatNumber(row.clicks)}
        </td>
        <td className="widget-table-cell text-right px-2 py-3 text-body whitespace-nowrap">
          {formatCurrency(row.cpc)}
        </td>
        {!hideConv && (
          <td className="widget-table-cell text-right px-2 py-3 text-body whitespace-nowrap">
            {formatNumber(row.conversions)}
          </td>
        )}
        {showSessions && (
          <td className="widget-table-cell text-right px-2 py-3 text-body whitespace-nowrap">
            {formatNumber(row.sessions)}
          </td>
        )}
      </tr>

      {isExpanded &&
        hasSubRows &&
        aggregatedSubRows.map((sub) => (
          <tr key={sub.label} className={isExpanded ? 'bg-surface-secondary/50' : ''}>
            <td className="px-2 py-2">
              <div className="ml-3.5 pl-3.5 border-l-2 border-border-subtle text-xs text-body">
                <span className="text-11 text-faint mr-1.5 font-medium">
                  {nextDim!.label}
                </span>
                <span className="truncate" title={sub.label}>
                  {sub.label}
                </span>
              </div>
            </td>
            <td className="text-right px-2 py-2 text-xs text-body whitespace-nowrap">
              {formatCurrency(sub.cost)}
            </td>
            <td className="text-right px-2 py-2 text-xs text-faint whitespace-nowrap">
              {formatNumber(sub.clicks)}
            </td>
            <td className="text-right px-2 py-2 text-xs text-faint whitespace-nowrap">
              {formatCurrency(sub.cpc)}
            </td>
            {!hideConv && (
              <td className="text-right px-2 py-2 text-xs text-faint whitespace-nowrap">
                {hideSubConv ? '–' : formatNumber(sub.conversions)}
              </td>
            )}
            {showSessions && (
              <td className="text-right px-2 py-2 text-xs text-faint whitespace-nowrap">
                {isSheet && viewMode !== 'campaign' ? '–' : formatNumber(sub.sessions)}
              </td>
            )}
          </tr>
        ))}
    </>
  );
}
