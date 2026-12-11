'use client';

import { useMemo, useState } from 'react';
import { Download, Search, X } from 'react-bootstrap-icons';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { format } from 'date-fns';
import { de } from 'date-fns/locale';
import type { GoogleGenAiPerformanceData } from '@/lib/dashboard-shared';
import { cn } from '@/lib/utils';
import { errorFields } from '@/lib/errors';
import GoogleCleanUnderline from '@/components/ui/GoogleCleanUnderline';
import GenAiDisplacementSection from '@/components/GenAiDisplacementSection';

interface GoogleGenAiVisibilityCardProps {
  data?: GoogleGenAiPerformanceData;
  className?: string;
  projectId?: string;
  userRole?: string;
}

function formatCompact(value: number) {
  return new Intl.NumberFormat('de-DE', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

function formatDay(isoDate: string) {
  return format(new Date(`${isoDate}T00:00:00`), 'd. MMMM yyyy', { locale: de });
}

function formatPercent(value: number) {
  return new Intl.NumberFormat('de-DE', { style: 'percent', maximumFractionDigits: 1 }).format(value);
}

function ChangeBadge({ change }: { change?: number }) {
  if (change === undefined || change === null) return null;
  const isPositive = change >= 0;
  return (
    <span className={cn(
      'rounded-md px-2 py-1 text-12 font-semibold tabular-nums',
      isPositive
        ? 'bg-emerald-500/10 text-success'
        : 'bg-rose-500/10 text-danger'
    )}>
      {isPositive ? '+' : ''}{change.toFixed(1)}%
    </span>
  );
}

export default function GoogleGenAiVisibilityCard({ data, className, projectId, userRole }: GoogleGenAiVisibilityCardProps) {
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const isManualExport = data?.source === 'gsc-manual-export';
  // Klicks liefert nur die API; der manuelle Export kennt nur Impressionen.
  const hasClicks = !isManualExport && typeof data?.totalClicks === 'number';
  const chartData = (data?.trend || []).map((point) => ({
    date: point.date,
    impressions: point.impressions,
    ...(hasClicks ? { clicks: point.clicks ?? 0 } : {}),
  }));
  const hasTrendData = chartData.length > 0;
  const hasData = data?.status === 'available' && data.totalImpressions > 0;
  const topPages = data?.topPages || [];
  const [searchTerm, setSearchTerm] = useState('');
  // Import nur noch als Notlösung für Admins, wenn die API gerade nichts liefert.
  const canManageExport = Boolean(projectId && (userRole === 'ADMIN' || userRole === 'SUPERADMIN'))
    && (isManualExport || data?.status === 'api_unsupported');
  const displayedPages = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLocaleLowerCase('de-DE');
    if (!normalizedSearch) return topPages;
    return topPages.filter((page) => page.key.toLocaleLowerCase('de-DE').includes(normalizedSearch));
  }, [searchTerm, topPages]);

  function exportCsv() {
    if (!displayedPages.length) return;
    const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
    const rows = displayedPages.map((page) => [
      escape(page.key),
      page.impressions,
      ...(hasClicks ? [page.clicks ?? 0] : []),
    ]);
    const csv = [
      ['Seite', 'Einblendungen in KI-Antworten', ...(hasClicks ? ['Klicks'] : [])].join(';'),
      ...rows.map((row) => row.join(';')),
    ].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `google-genai-sichtbarkeit-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function saveManualExport() {
    if (!projectId || !importText.trim()) return;
    setIsImporting(true);
    setImportStatus(null);
    try {
      let payload: unknown = { csv: importText };
      const trimmed = importText.trim();
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        payload = JSON.parse(trimmed);
      }

      const response = await fetch(`/api/projects/${projectId}/google-genai-manual`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: payload }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result?.message || 'Import fehlgeschlagen');
      setImportStatus('GSC-Export gespeichert. Dashboard wird neu geladen...');
      window.location.reload();
    } catch (error: unknown) {
      setImportStatus(errorFields(error).message || 'Import fehlgeschlagen');
    } finally {
      setIsImporting(false);
    }
  }

  async function deleteManualExport() {
    if (!projectId) return;
    setIsImporting(true);
    setImportStatus(null);
    try {
      const response = await fetch(`/api/projects/${projectId}/google-genai-manual`, {
        method: 'DELETE',
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result?.message || 'Löschen fehlgeschlagen');
      setImportStatus('Manueller Export gelöscht. Dashboard wird neu geladen...');
      window.location.reload();
    } catch (error: unknown) {
      setImportStatus(errorFields(error).message || 'Löschen fehlgeschlagen');
    } finally {
      setIsImporting(false);
    }
  }

  return (
    <div className={cn('dashboard-widget-surface rounded-lg p-6', className)}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h3 className="widget-title text-heading">Google GenAI Sichtbarkeit</h3>
          <GoogleCleanUnderline id="google-clean-gradient-genai-visibility" />
          <div className="widget-meta mt-2 flex flex-wrap items-center gap-2">
            <span className="bg-surface-tertiary text-body px-2 py-0.5 rounded font-medium">
              Quelle: {isManualExport ? 'GSC Export' : 'Search Console'}
            </span>
            <span className="text-faint">•</span>
            <span className="text-muted">AI Overviews &amp; AI Mode</span>
            {isManualExport && data?.manualSource?.dateRange ? (
              <>
                <span className="text-faint">•</span>
                <span className="text-muted">{data.manualSource.dateRange}</span>
              </>
            ) : null}
          </div>
          <p className="mt-2 max-w-xl text-sm text-muted leading-relaxed">
            So oft hat Google Ihre Website in seinen KI-Antworten gezeigt{hasClicks ? ' und so oft wurde von dort auf Ihre Seiten geklickt' : ''}.
          </p>
        </div>

        <div className="flex flex-col items-start gap-2 sm:items-end">
          <div className="flex flex-wrap gap-2 sm:justify-end">
            <div className="rounded-lg bg-surface-secondary px-4 py-3">
              <p className="widget-eyebrow text-muted">Einblendungen</p>
              <div className="flex items-center gap-2">
                <span className="widget-metric text-heading tabular-nums">
                  {formatCompact(data?.totalImpressions || 0)}
                </span>
                <ChangeBadge change={data?.impressionsChange} />
              </div>
            </div>
            {hasClicks ? (
              <div className="rounded-lg bg-surface-secondary px-4 py-3">
                <p className="widget-eyebrow text-muted">Klicks</p>
                <div className="flex items-center gap-2">
                  <span className="widget-metric text-heading tabular-nums">
                    {formatCompact(data?.totalClicks || 0)}
                  </span>
                  <ChangeBadge change={data?.clicksChange} />
                </div>
                {hasData && typeof data?.ctr === 'number' ? (
                  <p className="mt-0.5 text-xs text-muted tabular-nums">Klickrate {formatPercent(data.ctr)}</p>
                ) : null}
              </div>
            ) : null}
          </div>
          {canManageExport ? (
            <div className="flex flex-wrap justify-start gap-2 sm:justify-end">
              <button
                type="button"
                onClick={() => setShowImport((value) => !value)}
                className="rounded-md border border-border-subtle bg-surface px-3 py-1.5 text-xs font-semibold text-body transition hover:bg-surface-secondary"
              >
                {showImport ? 'Import schließen' : 'GSC-Export importieren'}
              </button>
              {isManualExport ? (
                <button
                  type="button"
                  onClick={deleteManualExport}
                  disabled={isImporting}
                  className="rounded-md border border-rose-300 bg-danger-bg px-3 py-1.5 text-xs font-semibold text-danger transition hover:bg-rose-100 disabled:opacity-60"
                >
                  Export löschen
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {canManageExport && showImport ? (
        <div className="mt-5 rounded-lg border border-border-subtle bg-surface-secondary p-4">
          <div className="flex flex-col gap-3">
            <div>
              <p className="widget-section-title text-heading">GSC GenAI-Export einfügen</p>
              <p className="mt-1 text-xs text-muted">
                CSV/TSV aus dem GSC-Report oder JSON mit <code>totalImpressions</code>, <code>topPages</code> und optional <code>trend</code>.
              </p>
            </div>
            <textarea
              value={importText}
              onChange={(event) => setImportText(event.target.value)}
              rows={7}
              className="w-full rounded-md border border-border bg-surface px-3 py-2 font-mono text-xs text-body outline-none focus:border-accent"
              placeholder={'Seite\tImpressionen\nhttps://anwalt-hofer.at/fehlende-vignette-strafe-und-einspruch/\t15237'}
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={saveManualExport}
                disabled={isImporting || !importText.trim()}
                className="rounded-md bg-accent-solid px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
              >
                {isImporting ? 'Speichert...' : 'Export speichern'}
              </button>
              {importStatus ? <span className="text-xs text-muted">{importStatus}</span> : null}
            </div>
          </div>
        </div>
      ) : null}

      {hasData ? (
        <div className="mt-5 flex items-center justify-end gap-2">
          <div className="relative min-w-0 flex-1 sm:flex-none">
            <input
              type="text"
              placeholder="Seite suchen..."
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              className="w-full rounded-md border border-border bg-surface py-1.5 sm:w-56 pl-8 pr-8 text-sm text-body placeholder-faint outline-none transition focus:ring-1 focus:ring-accent"
            />
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" size={12} />
            {searchTerm ? (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-faint transition hover:text-body"
                title="Filter zurücksetzen"
              >
                <X size={14} />
              </button>
            ) : null}
          </div>
          <button
            type="button"
            onClick={exportCsv}
            disabled={!displayedPages.length}
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-sm text-body transition-colors hover:bg-surface-secondary disabled:cursor-not-allowed disabled:opacity-50 print:hidden"
            title="Als CSV herunterladen"
          >
            <Download size={12} />
            CSV
          </button>
        </div>
      ) : null}

      {!hasData ? (
        <div className="mt-5 rounded-lg border border-dashed border-border-subtle bg-surface-secondary p-4">
          <div>
            <p className="widget-section-title text-heading">
              {data?.status === 'api_unsupported' ? 'Zahlen gerade nicht abrufbar' : 'Noch keine Einblendungen in KI-Antworten'}
            </p>
            <p className="mt-1 text-sm text-muted leading-relaxed">
              {data?.message || 'Sobald Google eine Ihrer Seiten in AI Overviews oder im AI Mode nennt, erscheint sie hier.'}
            </p>
          </div>
        </div>
      ) : (
        <div className={cn('mt-6 grid grid-cols-1 gap-6', hasTrendData ? 'lg:grid-cols-[1.35fr_1fr]' : '')}>
          {hasTrendData ? (
            <div className="h-[260px] min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 10, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="googleGenAiArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--dp-chart-1)" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="var(--dp-chart-1)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--dp-chart-grid)" />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(value) => format(new Date(value), 'd.MMM', { locale: de })}
                    tick={{ fontSize: 12, fill: 'var(--dp-chart-text)' }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={36}
                  />
                  <YAxis
                    tickFormatter={(value) => formatCompact(Number(value))}
                    tick={{ fontSize: 12, fill: 'var(--dp-chart-text)' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 8,
                      border: '1px solid var(--dp-border)',
                      background: 'var(--dp-surface)',
                      color: 'var(--dp-text)',
                    }}
                    labelFormatter={(value) => format(new Date(value), 'dd. MMMM yyyy', { locale: de })}
                    formatter={(value, name) => [
                      new Intl.NumberFormat('de-DE').format(Number(value)),
                      name === 'clicks' ? 'Klicks' : 'Einblendungen',
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey="impressions"
                    stroke="var(--dp-chart-1)"
                    strokeWidth={3}
                    fill="url(#googleGenAiArea)"
                    activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff', fill: 'var(--dp-chart-1)' }}
                  />
                  {hasClicks ? (
                    <Area
                      type="monotone"
                      dataKey="clicks"
                      stroke="var(--dp-chart-2)"
                      strokeWidth={2}
                      fill="none"
                      activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff', fill: 'var(--dp-chart-2)' }}
                    />
                  ) : null}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : null}

          <div className="min-w-0">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="widget-eyebrow text-muted">Seiten in KI-Antworten</p>
              <span className="text-12 font-semibold text-muted tabular-nums">
                {displayedPages.length}{searchTerm ? ` von ${topPages.length}` : ''}
              </span>
            </div>
            <div className={cn(
              'grid grid-cols-1 gap-2 overflow-y-auto pr-1 custom-scrollbar',
              hasTrendData ? 'max-h-[260px]' : 'max-h-[360px]'
            )}>
              {displayedPages.length ? displayedPages.map((page) => (
                  <div key={page.key} className="flex items-center justify-between gap-3 rounded-md bg-surface-secondary px-3 py-2">
                    <span className="truncate font-mono text-xs text-body" title={page.key}>
                      {page.key}
                    </span>
                    <span className="widget-item-title shrink-0 text-heading tabular-nums">
                      {formatCompact(page.impressions)}
                      {hasClicks ? (
                        <span className="ml-1 font-normal text-muted">{' '}· {formatCompact(page.clicks ?? 0)} Klicks</span>
                      ) : null}
                    </span>
                  </div>
                )) : (
                  <div className="py-10 text-center text-sm text-muted">
                    Keine Seite für diese Suche gefunden.
                  </div>
                )}
            </div>
          </div>
        </div>
      )}

      {hasData && !isManualExport ? <GenAiDisplacementSection data={data?.displacement} /> : null}

      {data?.availableFrom ? (
        <p className="mt-5 text-xs leading-relaxed text-muted">
          Google liefert diese Zahlen erst ab dem {formatDay(data.availableFrom)}. Frühere Tage im gewählten Zeitraum fehlen deshalb.
        </p>
      ) : null}

      <p className="mt-5 text-xs leading-relaxed text-muted">
        {isManualExport
          ? 'Diese Zahlen stammen aus einem manuell gespeicherten Search-Console-Export, weil die Schnittstelle von Google gerade keine Daten geliefert hat.'
          : 'Offizielle Zahlen aus der Google Search Console. Eine Position oder die Suchbegriffe gibt Google für KI-Antworten nicht heraus. Besuche aus ChatGPT, Perplexity und anderen KI-Diensten zeigt der Bereich KI-Traffic.'}
      </p>
    </div>
  );
}
