// src/components/DailyActivityCard.tsx
// „Wann kommen Ihre Besucher?“: ein Punkt pro Tag über die letzten 26 Wochen, Montag oben.
// Umschaltbar zwischen Besuchern und Abschlüssen & Anfragen. Die Farbe folgt der Akzentfarbe des
// Designs, damit die Karte zu jeder Kunden-Vorlage passt.
'use client';

import { useMemo, useState } from 'react';
import { CalendarWeek, InfoCircle } from 'react-bootstrap-icons';
import GoogleCleanUnderline from '@/components/ui/GoogleCleanUnderline';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import {
  WEEKDAY_NAMES,
  WEEKDAY_SHORT,
  buildDailyActivityGrid,
  dailyActivityInsight,
  dailyActivityStats,
  type DailyActivityData,
  type DailyActivityMetric,
} from '@/lib/daily-activity';
import { cn } from '@/lib/utils';
import ShareSnapshotButton, { snapshotRootProps } from '@/components/snapshot/ShareSnapshotButton';

const numberFormat = new Intl.NumberFormat('de-DE');
/** Google Ads meldet Conversions je nach Zuordnung auch anteilig, etwa 0,5. */
const countFormat = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });

/** Orange wie Google Ads in „Abschlüsse & Anfragen“ */
const GOOGLE_ADS_COLOR = 'var(--dp-chart-3)';
const adsRing = { boxShadow: `inset 0 0 0 2px ${GOOGLE_ADS_COLOR}` };
const decimalFormat = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });

/** Stufe 1 bis 4 als Anteil der Akzentfarbe; Stufe 0 ist ein neutrales Grau. */
const LEVEL_MIX = [0, 35, 55, 78, 100];

function levelStyle(level: number) {
  return level === 0 ? undefined : { backgroundColor: `color-mix(in srgb, var(--dp-accent) ${LEVEL_MIX[level]}%, transparent)` };
}

function utc(date: string) {
  return new Date(`${date}T00:00:00Z`);
}

function formatDay(date: string) {
  const value = utc(date);
  const weekday = WEEKDAY_SHORT[(value.getUTCDay() + 6) % 7];
  return `${weekday}, ${value.toLocaleDateString('de-DE', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`;
}

function formatMonth(date: string) {
  return utc(date).toLocaleDateString('de-DE', { month: 'short', timeZone: 'UTC' });
}

/**
 * Monatsname über der ersten Woche des Monats. Folgt der nächste Name weniger als drei Spalten
 * später, bleibt der vordere weg (meist der angeschnittene erste Monat), damit nichts zusammenstößt.
 */
function monthLabelsFor(mondays: string[]): string[] {
  const starts = mondays
    .map((monday, index) => ({ index, month: formatMonth(monday) }))
    .filter(({ index, month }) => index === 0 || month !== formatMonth(mondays[index - 1]));
  const labels = mondays.map(() => '');
  starts.forEach((start, position) => {
    const next = starts[position + 1];
    if (!next || next.index - start.index >= 3) labels[start.index] = start.month;
  });
  return labels;
}

function valueText(value: number, metric: DailyActivityMetric, ads?: number) {
  if (metric === 'visitors') return `${numberFormat.format(value)} Besucher`;
  const text = `${countFormat.format(value)} ${value === 1 ? 'Abschluss oder Anfrage' : 'Abschlüsse und Anfragen'}`;
  return ads ? `${text} (Website ${countFormat.format(value - ads)}, Google-Anzeigen ${countFormat.format(ads)})` : text;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-12 text-muted">{label}</div>
      <div className="mt-0.5 text-15 font-semibold tabular-nums text-heading">{value}</div>
    </div>
  );
}

export default function DailyActivityCard({ data }: { data: DailyActivityData }) {
  const [metric, setMetric] = useState<DailyActivityMetric>('visitors');
  const [hover, setHover] = useState<{ text: string; x: number; y: number } | null>(null);
  const activeMetric: DailyActivityMetric = data.hasConversions ? metric : 'visitors';

  const weeks = useMemo(() => buildDailyActivityGrid(data, activeMetric), [data, activeMetric]);
  const stats = useMemo(() => dailyActivityStats(data, activeMetric), [data, activeMetric]);
  const insight = dailyActivityInsight(stats, activeMetric);
  const monthLabels = useMemo(() => monthLabelsFor(weeks.map((week) => week[0].date)), [weeks]);
  const columns = `1.5rem repeat(${weeks.length}, minmax(0, 1fr))`;
  const endLabel = utc(data.endDate).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  // Mit Google Ads: Website ohne Anzeigen plus Anzeigen aus Sheet oder GA4, wie in „Abschlüsse & Anfragen“.
  const withAds = activeMetric === 'conversions' && data.googleAdsFrom !== undefined;
  const firstCounted = weeks.flat().find((cell) => cell.value !== null)?.date;
  const adsLater = withAds && firstCounted !== undefined && data.googleAdsFrom! > firstCounted;

  return (
    <section className="dashboard-widget-surface relative rounded-lg p-4 sm:p-6" aria-label="Wann kommen Ihre Besucher?" {...snapshotRootProps}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="widget-title flex items-center gap-2 text-heading">
            <CalendarWeek size={16} className="text-muted" aria-hidden="true" />
            Wann kommen Ihre Besucher?
          </h3>
          <GoogleCleanUnderline id="google-clean-gradient-daily-activity" />
          <p className="widget-meta mt-2 text-muted">Letzte 26 Wochen, bis {endLabel}</p>
        </div>
        <div className="flex items-center gap-2">
          {data.hasConversions ? (
            <SegmentedControl
              label="Kennzahl im Kalender"
              value={activeMetric}
              onChange={setMetric}
              options={[
                { value: 'visitors', label: 'Besucher' },
                { value: 'conversions', label: 'Abschlüsse & Anfragen' },
              ]}
            />
          ) : null}
          <ShareSnapshotButton title="Wann kommen Ihre Besucher?" periodLabel={`Letzte 26 Wochen, bis ${endLabel}`} hideComparison />
        </div>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        <div className="w-full max-w-[520px]">
          {/* Eine Spalte für die Wochentage, dann eine je Woche. Die Beschriftungen liegen absolut in
              ihrer Zelle, damit nur die Punkte die Zeilenhöhe bestimmen. */}
          <div className="min-w-0">
            <div
              className="grid h-[18px] gap-[3px] text-11 text-muted"
              style={{ gridTemplateColumns: columns }}
              aria-hidden="true"
            >
              <span />
              {monthLabels.map((label, index) => (
                <span key={weeks[index][0].date} className="whitespace-nowrap">{label}</span>
              ))}
            </div>
            <div
              className="grid grid-flow-col grid-rows-7 gap-[3px]"
              style={{ gridTemplateColumns: columns }}
              role="img"
              aria-label={`Kalender mit einem Punkt pro Tag. ${insight}`}
              onMouseLeave={() => setHover(null)}
            >
              {/* Wochentage: nur jede zweite Zeile beschriftet, wie in Kalendern üblich */}
              {WEEKDAY_SHORT.map((day, index) => (
                <span key={day} className="relative" aria-hidden="true">
                  <span className="absolute inset-y-0 left-0 flex items-center text-11 leading-none text-muted">
                    {index % 2 === 0 ? day : ''}
                  </span>
                </span>
              ))}
              {weeks.flat().map((cell) => (
                <span
                  key={cell.date}
                  className={cn(
                    'aspect-square w-full rounded-full',
                    cell.value === null ? 'bg-transparent' : cell.level === 0 ? 'bg-surface-tertiary' : '',
                  )}
                  style={cell.value === null ? undefined : { ...levelStyle(cell.level), ...(cell.ads ? adsRing : {}) }}
                  onMouseEnter={(event) => {
                    if (cell.value === null) return setHover(null);
                    const section = event.currentTarget.closest('section')!.getBoundingClientRect();
                    const rect = event.currentTarget.getBoundingClientRect();
                    setHover({
                      text: `${formatDay(cell.date)} · ${valueText(cell.value, activeMetric, cell.ads)}`,
                      x: rect.left - section.left + rect.width / 2,
                      y: rect.top - section.top,
                    });
                  }}
                />
              ))}
            </div>
          </div>
          {withAds && (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-11 text-muted">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={levelStyle(3)} aria-hidden="true" />
                Website ohne Anzeigen (Google Analytics)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={adsRing} aria-hidden="true" />
                {data.googleAdsSource === 'ga4' ? 'Tag mit Abschluss über Google-Anzeigen (Google Analytics)' : 'Tag mit Conversion aus Google Ads'}
              </span>
              {adsLater && <span>Google Ads ab {formatDay(data.googleAdsFrom!)}</span>}
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-11 text-muted">
            <span>Mo – So, von oben nach unten</span>
            <span className="flex items-center gap-1" aria-hidden="true">
              Weniger
              {LEVEL_MIX.map((_, level) => (
                <span
                  key={level}
                  className={cn('h-2.5 w-2.5 rounded-full', level === 0 && 'bg-surface-tertiary')}
                  style={levelStyle(level)}
                />
              ))}
              Mehr
            </span>
          </div>
        </div>

        <div className="grid shrink-0 grid-cols-2 gap-x-8 gap-y-4 lg:w-[260px]">
          {withAds ? (
            <>
              <Stat label="Abschlüsse & Anfragen" value={numberFormat.format(Math.round(stats.total))} />
              <Stat label="Website ohne Anzeigen" value={numberFormat.format(Math.round(stats.websiteTotal ?? 0))} />
              <Stat label="Über Google-Anzeigen" value={numberFormat.format(Math.round(stats.adsTotal ?? 0))} />
            </>
          ) : activeMetric === 'conversions' ? (
            <Stat label="Abschlüsse & Anfragen" value={numberFormat.format(stats.total)} />
          ) : (
            <Stat label="Besucher pro Tag (Ø)" value={decimalFormat.format(stats.averagePerDay)} />
          )}
          <Stat
            label="Bester Wochentag"
            value={stats.bestWeekday === null ? '–' : WEEKDAY_NAMES[stats.bestWeekday]}
          />
          <Stat
            label="Stärkster Tag"
            value={stats.bestDay ? `${formatDay(stats.bestDay.date)} · ${countFormat.format(stats.bestDay.value)}` : '–'}
          />
          {activeMetric === 'conversions' ? (
            <Stat label="Tage mit Abschluss" value={`${stats.daysWithValue} von ${stats.daysCounted}`} />
          ) : null}
          <p className="col-span-2 text-sm leading-relaxed text-body">{insight}</p>
        </div>
      </div>

      <p className="mt-4 flex gap-1.5 text-xs leading-relaxed text-muted">
        <InfoCircle className="mt-0.5 shrink-0" size={12} aria-hidden="true" />
        <span>
          {activeMetric === 'visitors'
            ? 'Quelle: Google Analytics. Wer an mehreren Tagen kommt, zählt an jedem Tag. Deshalb steht hier keine Summe.'
            : withAds
              ? data.googleAdsSource === 'ga4'
                ? 'Gezählt wie bei Abschlüsse & Anfragen: Website ohne Anzeigen und Abschlüsse über Google-Anzeigen, beides laut Google Analytics. Die Farbe zeigt 0, 1, 2, 3 und 4 oder mehr pro Tag.'
                : 'Gezählt wie bei Abschlüsse & Anfragen: Website ohne Besuche über Google-Anzeigen laut Google Analytics, dazu die Conversions laut Google Ads. Die Farbe zeigt 0, 1, 2, 3 und 4 oder mehr pro Tag.'
              : 'Quelle: Google Analytics, gezählt wie bei Abschlüsse & Anfragen. Die Farbe zeigt 0, 1, 2, 3 und 4 oder mehr pro Tag.'}
        </span>
      </p>

      {hover ? (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md border border-border bg-surface px-2 py-1 text-12 text-heading shadow-segment"
          style={{ left: hover.x, top: hover.y - 6 }}
          role="status"
        >
          {hover.text}
        </div>
      ) : null}
    </section>
  );
}
