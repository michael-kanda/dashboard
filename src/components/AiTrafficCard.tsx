// src/components/AiTrafficCard.tsx
'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { cn } from '@/lib/utils';
import type { AiTrafficCardProps } from '@/types/ai-traffic';
import SourceMiniSparkline from '@/components/SourceMiniSparkline';
import AiTrafficAnomalyBanner from '@/components/AiTrafficAnomalyBanner';
import AiTrafficTopQuestions, { type TopQuestionItem } from '@/components/AiTrafficTopQuestions';
import { useAiTrafficExtended } from '@/hooks/useAiTrafficExtended';
import { formatReportingPeriod } from '@/lib/reporting-period';
import {
  Dash,
  ExclamationTriangle,
  Plus,
} from 'react-bootstrap-icons';
import ShareSnapshotButton, { snapshotIgnoreProps, snapshotRootProps } from '@/components/snapshot/ShareSnapshotButton';

const AiTrafficModelTrendChart = dynamic(
  () => import('@/components/AiTrafficModelTrendChart'),
  {
    ssr: false,
    loading: () => (
      <div className="h-[320px] w-full rounded-md bg-surface-secondary animate-pulse" aria-hidden="true" />
    ),
  }
);

// Brand-Farben für KI-Quellen-Dots (konsistent mit AiTrafficModelTrendChart)
const SOURCE_DOT_COLORS: Record<string, string> = {
  chatgpt: '#10a37f',
  claude: 'var(--dp-chart-3)',
  perplexity: 'var(--dp-chart-1)',
  gemini: 'var(--dp-chart-1)',
  bard: 'var(--dp-chart-1)',
  copilot: '#00a4ef',
  bing: '#00a4ef',
  you: 'var(--dp-chart-5)',
  poe: 'var(--dp-chart-5)',
  character: 'var(--dp-chart-5)',
};

function getSourceDotColor(source: string): string {
  const lower = source.toLowerCase();
  for (const [key, color] of Object.entries(SOURCE_DOT_COLORS)) {
    if (lower.includes(key)) return color;
  }
  return 'var(--dp-text-muted)'; // Neutral grau für unbekannte Quellen
}

/** Normalisiert einen rohen Quellnamen auf den kanonischen Modell-Key. */
function normalizeSourceKey(source: string): string {
  const lower = source.toLowerCase();
  if (lower.includes('chatgpt') || lower.includes('openai')) return 'chatgpt.com';
  if (lower.includes('claude') || lower.includes('anthropic')) return 'claude.ai';
  if (lower.includes('perplexity')) return 'perplexity.ai';
  if (lower.includes('gemini') || lower.includes('bard')) return 'gemini.google.com';
  if (lower.includes('copilot') || lower.includes('bing')) return 'copilot.microsoft.com';
  if (lower.includes('you.com')) return 'you.com';
  if (lower.includes('poe')) return 'poe.com';
  if (lower.includes('character')) return 'character.ai';
  return source;
}

export default function AiTrafficCard({
  totalSessions = 0,
  totalUsers = 0,
  percentage = 0,
  totalSessionsChange,
  totalUsersChange,
  trend = [],
  topAiSources = [],
  isLoading = false,
  dateRange = '30d',
  reportingPeriod,
  className,
  error,
  onDetailClick,
  onPromptTrackingClick,
  detailOpen = false,
  promptTrackingOpen = false,
  projectId,
  promptTracking,
  promptTrackingEnabled = true,
  analyticsSource = 'ga4',
}: AiTrafficCardProps) {
  const isVercel = analyticsSource === 'vercel';
  const sourceName = isVercel ? 'Vercel Analytics' : 'GA4';

  const safePercentage = typeof percentage === 'number' && !isNaN(percentage) ? percentage : 0;
  const safeTopAiSources = Array.isArray(topAiSources) ? topAiSources : [];

  // Hinweis: trend-Prop wird nicht mehr verwendet — AiTrafficModelTrendChart holt eigene Daten.
  void trend;
  // Die großen Sitzungen/Nutzer-KPI-Kacheln entfallen im neuen Layout (siehe Mockup).
  // Props bleiben für API-Kompatibilität erhalten — bei Bedarf wieder einblendbar.
  void totalSessions;
  void totalUsers;
  void totalSessionsChange;
  void totalUsersChange;

  // Klick-State: synchronisiert Liste ↔ Trend-Chart
  const [selectedModel, setSelectedModel] = useState<string | undefined>(undefined);

  // Geteilte Extended-Daten (Hook deduped via Module-Cache)
  // Die erweiterte Auswertung fragt GA4 live ab; mit Vercel Analytics entfällt sie.
  const { data: extendedData } = useAiTrafficExtended(isVercel ? undefined : projectId, dateRange);

  // Sparkline-Daten pro normalisiertem Modell-Key vorbereiten (letzte ~14 Tage)
  const sparklinesByModel = useMemo<Record<string, number[]>>(() => {
    if (!extendedData?.trendBySource?.length) return {};
    const result: Record<string, Map<string, number>> = {};
    for (const row of extendedData.trendBySource) {
      if (!result[row.source]) result[row.source] = new Map();
      const existing = result[row.source].get(row.date) || 0;
      result[row.source].set(row.date, existing + row.sessions);
    }
    const out: Record<string, number[]> = {};
    for (const [src, dayMap] of Object.entries(result)) {
      const sortedDates = Array.from(dayMap.keys()).sort();
      out[src] = sortedDates.slice(-14).map((d) => dayMap.get(d) || 0);
    }
    return out;
  }, [extendedData]);

  // Extended-Source-Daten (conversions, topLandingPage) pro normalisiertem Modell-Key
  type ExtendedSource = NonNullable<typeof extendedData>['sources'][number];
  const extendedSourceMap = useMemo<Map<string, ExtendedSource>>(() => {
    const map = new Map<string, ExtendedSource>();
    for (const src of extendedData?.sources ?? []) {
      map.set(normalizeSourceKey(src.source), src);
    }
    return map;
  }, [extendedData]);

  // Top-Fragen aus den PromptTracking-Daten ableiten.
  // Top 5 nach Klicks (Tiebreak: bessere Position). position ist ein GSC-Float → für die Anzeige gerundet.
  const topQuestions = useMemo<TopQuestionItem[]>(() => {
    const queries = promptTracking?.queries ?? [];
    return [...queries]
      .sort((a, b) => b.clicks - a.clicks || a.position - b.position)
      .slice(0, 5)
      .map((q) => ({
        query: q.query,
        clicks: q.clicks,
        position: Math.round(q.position),
      }));
  }, [promptTracking]);

  const formattedDateRange = formatReportingPeriod(reportingPeriod);

  // Ladezustand
  if (isLoading) {
    return (
      <div className={cn('dashboard-widget-surface rounded-lg p-6', className)}>
        <div className="animate-pulse">
          <div className="h-6 bg-surface-tertiary rounded w-1/3 mb-4"></div>
          <div className="h-16 bg-surface-tertiary rounded mb-4"></div>
          <div className="space-y-3">
            <div className="h-4 bg-surface-tertiary rounded"></div>
            <div className="h-4 bg-surface-tertiary rounded"></div>
            <div className="h-4 bg-surface-tertiary rounded"></div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={cn('dashboard-widget-surface rounded-lg p-6 flex flex-col', className)} {...snapshotRootProps}>

      {/* Header (volle Breite) */}
      <div className="flex items-center justify-between gap-3 flex-wrap mb-5">
        <div className="min-w-0">
          <h3 className="widget-title text-heading">KI-Traffic</h3>
          <div className="mt-1 h-[12px] max-w-[220px]" aria-hidden="true">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 12" width="100%" height="12">
              <defs>
                <linearGradient id="google-clean-gradient-ai-traffic" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="var(--dp-chart-1)" />
                  <stop offset="25%" stopColor="var(--dp-chart-1)" />
                  <stop offset="25%" stopColor="var(--dp-chart-4)" />
                  <stop offset="50%" stopColor="var(--dp-chart-4)" />
                  <stop offset="50%" stopColor="var(--dp-chart-3)" />
                  <stop offset="75%" stopColor="var(--dp-chart-3)" />
                  <stop offset="75%" stopColor="var(--dp-chart-2)" />
                  <stop offset="100%" stopColor="var(--dp-chart-2)" />
                </linearGradient>
              </defs>
              <rect width="100%" height="12" rx="6" fill="url(#google-clean-gradient-ai-traffic)" />
            </svg>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!error && (
            <span className="tone-pill tone-pill--soft tone--purple text-xs px-2.5 py-1 whitespace-nowrap flex-shrink-0">
              {safePercentage.toFixed(1)}%
              <span className="hidden sm:inline ml-1">Anteil</span>
            </span>
          )}
          {!error && <ShareSnapshotButton title="KI-Traffic" />}
        </div>
      </div>

      {/* Fehler-Zustand */}
      {error ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center my-4">
          <ExclamationTriangle className="text-danger w-8 h-8 mb-3" />
          <p className="text-sm text-danger font-semibold">Fehler bei {sourceName}-Daten</p>
          <p className="text-xs text-muted mt-1" title={error}>
            Die KI-Traffic-Daten konnten nicht geladen werden.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-6 flex-1">

          {/* Anomalie-Banner — nur wenn ungewöhnliche Bewegungen erkannt */}
          <AiTrafficAnomalyBanner data={extendedData} />

          {/* Zwei Spalten: links Quellen + Top-Fragen, rechts Trend + Buttons */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8">

            {/* ── Spalte 1: Quelle/Datum + Top KI-Quellen + Top-Fragen ── */}
            <div className="min-w-0 flex flex-col gap-4">

              {/* Meta-Info: Quelle und Datum */}
              <div className="widget-meta flex items-center gap-2">
                <span className="bg-surface-tertiary text-body px-2 py-0.5 rounded font-medium">
                  Quelle: {sourceName}
                </span>
                {formattedDateRange && (
                  <>
                    <span className="text-faint">•</span>
                    <span className="text-muted">{formattedDateRange}</span>
                  </>
                )}
              </div>

              {/* Top KI-Quellen */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="widget-eyebrow text-muted">
                    Top KI-Quellen
                  </p>
                  {selectedModel && (
                    <button
                      type="button"
                      onClick={() => setSelectedModel(undefined)}
                      className="text-11 text-muted hover:text-body underline underline-offset-2 transition-colors"
                    >
                      Auswahl zurücksetzen
                    </button>
                  )}
                </div>
                <div className="space-y-0.5">
                  {safeTopAiSources.length > 0 ? (
                    safeTopAiSources.map((source, index) => {
                      const sourceName = source.source || 'Unbekannt';
                      const dotColor = getSourceDotColor(sourceName);
                      const modelKey = normalizeSourceKey(sourceName);
                      const isSelected = selectedModel === modelKey;
                      const sparklineValues = sparklinesByModel[modelKey] ?? [];
                      const extSource = extendedSourceMap.get(modelKey);

                      // Alle Zahlen einer Zeile aus derselben Quelle ziehen. Ist v2-Extended
                      // geladen, gewinnt es – sonst widersprechen sich die (bis 24 h) gecachte
                      // Session-Zahl aus dem Haupt-Loader und die frische Conv.-Rate aus v2
                      // (dort gilt conversionRate = conversions / sessions, also nur konsistent,
                      // wenn die danebenstehende Session-Zahl ebenfalls aus v2 stammt).
                      const sourceSessions =
                        typeof extSource?.sessions === 'number' && !isNaN(extSource.sessions)
                          ? extSource.sessions
                          : (typeof source.sessions === 'number' && !isNaN(source.sessions) ? source.sessions : 0);
                      const sourcePercentage =
                        typeof extSource?.percentage === 'number' && !isNaN(extSource.percentage)
                          ? extSource.percentage
                          : (typeof source.percentage === 'number' && !isNaN(source.percentage) ? source.percentage : 0);
                      const topLp = extSource?.topLandingPage;
                      const convRate = extSource?.conversionRate ?? 0;
                      const convCount = extSource?.conversions ?? 0;
                      const hasSubRow = !!topLp || convCount > 0;

                      return (
                        <button
                          key={index}
                          type="button"
                          onClick={() => setSelectedModel(isSelected ? undefined : modelKey)}
                          className={cn(
                            'w-full flex flex-col gap-0.5 text-sm px-2 py-1.5 rounded-md transition-colors text-left',
                            isSelected
                              ? 'bg-surface-tertiary ring-1 ring-border'
                              : 'hover:bg-surface-tertiary/60'
                          )}
                          title={`Im Trend-Chart anzeigen: ${sourceName}`}
                        >
                          <div className="flex items-center justify-between gap-3 w-full">
                            <div className="flex items-center gap-2 flex-1 min-w-0">
                              <div
                                className="w-2 h-2 rounded-full flex-shrink-0"
                                style={{ backgroundColor: dotColor }}
                              />
                              <span className={cn('truncate', isSelected ? 'text-heading font-medium' : 'text-body')}>
                                {sourceName}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 flex-shrink-0 tabular-nums">
                              {sparklineValues.length >= 2 && (
                                <SourceMiniSparkline
                                  values={sparklineValues}
                                  color={dotColor}
                                  width={50}
                                  height={18}
                                  className="opacity-80"
                                />
                              )}
                              <span className="font-medium text-heading">
                                {sourceSessions.toLocaleString('de-DE')}
                              </span>
                              <span className="text-xs text-muted min-w-[3rem] text-right">
                                {sourcePercentage.toFixed(1)}%
                              </span>
                            </div>
                          </div>

                          {hasSubRow && (
                            <div className="flex items-center justify-between gap-2 pl-4 text-12 text-muted">
                              {topLp ? (
                                <span className="truncate font-mono" title={topLp.path}>
                                  {topLp.path === '/' ? '/ (Startseite)' : topLp.path}
                                </span>
                              ) : (
                                <span />
                              )}
                              {convCount > 0 && (
                                <span className="flex-shrink-0 tabular-nums">
                                  <span className="text-heading font-medium">{convCount.toLocaleString('de-DE')}</span>
                                  <span className="ml-1">Conv</span>
                                  <span className="text-faint mx-1">·</span>
                                  <span className={cn(
                                    'font-medium',
                                    convRate >= 3 ? 'text-success' :
                                    convRate >= 1 ? 'text-warning' :
                                    'text-muted'
                                  )}>
                                    {convRate.toFixed(1)}%
                                  </span>
                                </span>
                              )}
                            </div>
                          )}
                        </button>
                      );
                    })
                  ) : (
                    <p className="text-sm text-muted italic">Keine KI-Traffic-Daten verfügbar</p>
                  )}
                </div>
              </div>

              {/* Trennlinie */}
              <div className="border-t border-border-subtle" />

              {/* Top-Fragen (redesignt, volle Spaltenbreite) */}
              {promptTrackingEnabled && (
                <AiTrafficTopQuestions items={topQuestions} />
              )}
            </div>

            {/* ── Spalte 2: Sitzungs-Trend nach KI-Modell + Action-Buttons ── */}
            <div className="min-w-0 flex flex-col">
              <p className="widget-eyebrow text-muted mb-3">
                {isVercel ? 'KI-Besucher' : 'Sitzungs-Trend nach KI-Modell'}
              </p>

              {!isVercel && (
                <AiTrafficModelTrendChart
                  projectId={projectId}
                  dateRange={dateRange}
                  externalPrimaryModel={selectedModel}
                  onPrimaryModelChange={setSelectedModel}
                />
              )}

              <p className="text-xs text-muted mt-4">
                {isVercel
                  ? 'KI-Traffic umfasst Besucher, deren Browser den Referrer eines bekannten KI-Assistenten übermittelt hat (Vercel Web Analytics, ohne Sitzungen). Google-GenAI-Sichtbarkeit und Fragen-Radar werden separat ausgewertet.'
                  : 'KI-Traffic umfasst GA4-Besuche über das offizielle Medium ai-assistant sowie ergänzend erkannte KI-Referrer. Google-GenAI-Sichtbarkeit und Fragen-Radar werden separat ausgewertet.'}
              </p>

              {/* Action-Buttons — an den unteren Rand gezogen für die Balance */}
              <div className="mt-auto pt-4 grid grid-cols-2 gap-2" {...snapshotIgnoreProps}>
                <button
                  type="button"
                  onClick={onDetailClick}
                  disabled={!onDetailClick}
                  className="widget-control group w-full py-2 px-4 bg-surface hover:bg-surface-tertiary border border-border text-body rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-surface"
                >
                  KI-Traffic Analyse
                  {detailOpen ? <Dash className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={onPromptTrackingClick}
                  disabled={!onPromptTrackingClick}
                  className="widget-control group w-full py-2 px-4 bg-surface hover:bg-surface-tertiary border border-border text-body rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-surface"
                >
                  Fragen-Radar
                  {promptTrackingOpen ? <Dash className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

          </div>
        </div>
      )}
    </div>
  );
}
