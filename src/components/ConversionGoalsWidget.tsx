// src/components/ConversionGoalsWidget.tsx
// „Abschlüsse & Anfragen“: echte Abschlüsse (Kauf, Anfrage, Termin) als Hauptzahl, aufgeteilt nach Art,
// mit Verlauf und Herkunft. Klicks auf Telefon oder E-Mail stehen getrennt darunter, weil sie nur die
// Absicht zeigen. Welche GA4-Ereignisse wohin zählen, legt die Agentur im Admin-Bereich fest.
'use client';

import { InfoCircle, Telephone } from 'react-bootstrap-icons';
import GoogleCleanUnderline from '@/components/ui/GoogleCleanUnderline';
import ShareSnapshotButton, { snapshotIgnoreProps, snapshotRootProps } from '@/components/snapshot/ShareSnapshotButton';
import { channelLabel, isPaidChannel } from '@/lib/channel-labels';
import { formatReportingPeriod } from '@/lib/reporting-period';
import {
  contactItemLabel,
  contactKindsLabel,
  conversionChange,
  entrySearchTerms,
  weeklyTotals,
  conversionSubject,
  purchasedItemLabels,
  type ConversionGoalItem,
  type ConversionGoalsData,
  type ConversionPeriodCounts,
  GOOGLE_ADS_CHANNEL,
  withGoogleAdsConversions,
} from '@/lib/conversion-goals';
import type { ComparisonMode } from '@/lib/comparison';

interface ConversionGoalsWidgetProps {
  data: ConversionGoalsData;
  reportingPeriod?: { from: string; to: string };
  comparisonMode?: ComparisonMode;
  /** Vorjahreswerte der Website liegen vor (GA4 reicht so weit zurück) */
  previousYearAvailable?: boolean;
  /** Suchbegriffe je Seite aus der Search Console, für die Zeile unter jeder Art */
  searchTermsByPath?: Record<string, { query: string; clicks: number; impressions: number }[]>;
  /** Bereich Google Ads Performance ist im Dashboard sichtbar */
  googleAdsVisible?: boolean;
  /** Conversions laut Google Ads Performance im selben Zeitraum, wie dort in der Kachel */
  googleAdsConversions?: number;
  /** Umsatz laut Google Ads (Conversion-Wert), falls das Sheet ihn liefert */
  googleAdsConversionValue?: number;
}

export const ENTRY_PAGES_HINT =
  'Die Seiten zeigen, wo der Besuch mit der Anfrage begann. Danke-Seiten nach dem Absenden zählen nicht als Einstieg. Die Suchbegriffe stammen aus der Search Console und gehören zur Seite, nicht zur einzelnen Anfrage: Google gibt die Suchbegriffe einzelner Besucher nicht weiter.';

/** „ohne Käufe über Google-Anzeigen“, mit Verweis, wenn der Bereich sichtbar ist */
export function googleAdsExclusionNote(googleAdsVisible: boolean, noun = 'Anfragen') {
  return `ohne ${noun} über Google-Anzeigen${googleAdsVisible ? ', siehe Google Ads Performance' : ''}`;
}

/** „Telefon oder E-Mail“ und die Aufteilung dahinter („Telefon 61 · E-Mail 12“) */
export function contactLine(items: ConversionGoalItem[], format: (value: number) => string) {
  return {
    kinds: contactKindsLabel(items),
    breakdown: items.length > 1 ? items.filter((item) => item.current > 0).map((item) => `${contactItemLabel(item.label)} ${format(item.current)}`).join(' · ') : '',
  };
}

export const CONTACT_SIGNAL_HINT =
  'Klicks auf Telefon oder E-Mail zeigen die Absicht, nicht ob der Anruf oder die Mail wirklich erfolgt ist – und wie alle Analytics-Werte zählen sie nur bei Zustimmung im Cookie-Banner.';

const COUNTING_HINT =
  'Gezählt werden Anfragen, Buchungen und Käufe, die Ihre Website an Google Analytics meldet. Klicks auf Telefon oder E-Mail stehen getrennt darunter. Wie alle Analytics-Werte nur bei Zustimmung im Cookie-Banner.';

/** Deutscher Name eines GA4-Channels für Laien; Unbekanntes bleibt wie geliefert. */
export const conversionChannelLabel = channelLabel;

const CHANNEL_COLORS = ['var(--dp-chart-1)', 'var(--dp-chart-2)', 'var(--dp-chart-6)', 'var(--dp-chart-4)', 'var(--dp-chart-5)'];
/** Anzeigen in einer festen Farbe, gleich im „davon“-Hinweis, im Balken je Art und bei der Herkunft */
export const GOOGLE_ADS_COLOR = 'var(--dp-chart-3)';

/** Farbe eines Kanals; Such-Anzeigen immer in der Anzeigen-Farbe, die anderen der Reihe nach. */
export function conversionChannelColor(name: string, index: number) {
  return name === GOOGLE_ADS_CHANNEL || name === 'Paid Search' || name === 'Cross-network' ? GOOGLE_ADS_COLOR : CHANNEL_COLORS[index % CHANNEL_COLORS.length];
}

/**
 * Was Anzeigen gebracht haben, steht nur aus Google Ads Performance hier: GA4 sieht nur Besucher mit
 * Zustimmung im Cookie-Banner und ohne Verknüpfung keine Kampagnen, ein GA4-Anteil wäre viel zu niedrig.
 */
export const GOOGLE_ADS_CONVERSIONS_HINT = 'Conversions laut Google Ads, wie in Google Ads Performance: Google Ads zählt auch Besucher ohne Zustimmung im Cookie-Banner. Die Website-Zahlen sind ohne Besuche über Google-Anzeigen, damit nichts doppelt zählt. Google Ads liefert keinen Vergleichszeitraum und keine Tageswerte, Vergleich und Verlauf gelten deshalb nur für die Website.';

/** Bei bezahlten Kanälen: die Zahl dort ist nur, was GA4 sieht. */
export const PAID_CHANNEL_HINT = 'Laut GA4, nur Besucher mit Zustimmung im Cookie-Banner. Was Anzeigen gebracht haben, steht bei den Anzeigen selbst.';
const SHOWN_CHANNELS = 4;

const formatNumber = (value: number) => Math.round(value).toLocaleString('de-AT');
const formatChange = (value: number) => `${value >= 0 ? '+' : '−'}${Math.abs(Math.round(value)).toLocaleString('de-AT')} %`;

/** Vergleichswert der gewählten Vergleichsart; undefined = kein Vergleich möglich */
export function comparisonValue(counts: ConversionPeriodCounts, mode: ComparisonMode | undefined, previousYearAvailable: boolean) {
  if (mode === 'vorjahr') return previousYearAvailable ? counts.previousYear : undefined;
  return counts.previous;
}

function ChangeBadge({ value }: { value: number | null }) {
  if (value === null) return null;
  return <span className={`tabular-nums ${value >= 0 ? 'text-success' : 'text-danger'}`}>{formatChange(value)}</span>;
}

function WeeklyTrend({ current, previous, days, previousLabel }: { current: number[]; previous: number[]; days: number; previousLabel: string }) {
  const width = 300;
  const height = 84;
  const max = Math.max(1, ...current, ...previous);
  const points = (values: number[]) => values
    .map((value, index) => {
      const x = values.length === 1 ? width / 2 : 8 + (index * (width - 16)) / (values.length - 1);
      const y = height - 6 - (value / max) * (height - 16);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const last = current.length > 0 ? points(current).split(' ').pop()!.split(',') : null;
  const label = `Abschlüsse pro Woche: ${current.map(formatNumber).join(', ')}${previous.length ? `; ${previousLabel}: ${previous.map(formatNumber).join(', ')}` : ''}`;
  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[84px] w-full" role="img" aria-label={label} preserveAspectRatio="none">
        <line x1="0" y1={height - 2} x2={width} y2={height - 2} stroke="var(--dp-border-subtle, #e5e5ea)" strokeWidth="1" />
        {previous.length > 1 && (
          <polyline points={points(previous)} fill="none" stroke="var(--dp-border-strong, #c7c7cc)" strokeWidth="1.5" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        )}
        {current.length > 1 && (
          <polyline points={points(current)} fill="none" stroke="var(--dp-chart-1)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        )}
        {last && <circle cx={last[0]} cy={last[1]} r="3" fill="var(--dp-chart-1)" />}
      </svg>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-12 text-muted" aria-hidden="true">
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 bg-[var(--dp-chart-1)]" />{days > 7 ? 'Pro Woche' : 'Zeitraum'}</span>
        {previous.length > 1 && (
          <span className="flex items-center gap-1.5"><span className="w-3 border-t-[1.5px] border-dashed border-[var(--dp-border-strong,#c7c7cc)]" />{previousLabel}</span>
        )}
      </div>
    </div>
  );
}

/** Dezente Zeile unter einer Art: über welche Seiten die Abschlüsse kamen und wonach dort gesucht wurde. */
/** Lange Texte im Fließtext kürzen; der volle Text steht im Tooltip. */
function shorten(text: string, max: number) {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** Produktadressen sind oft sehr lang („/produkt/amano-stempelkarte-form-f-9501-…“). */
function EntryPathLabel({ path }: { path: string }) {
  if (path === '/') return <>Startseite</>;
  const short = shorten(path, 36);
  return short === path ? <>{path}</> : <span title={path}>{short}</span>;
}

/** Meistgekaufte Artikel; Stück, nicht Bestellungen. */
function PurchasedItems({ items }: { items?: ConversionGoalItem['items'] }) {
  if (!items?.length) return null;
  const labels = purchasedItemLabels(items.map((item) => item.name));
  return (
    <p className="mt-1 text-12 leading-[1.5] text-muted">
      Gekauft u. a.:{' '}
      {items.map((item, index) => (
        <span key={item.name}>
          {index > 0 && ' · '}
          <span className="text-body" title={labels[index] !== item.name ? item.name : undefined}>{labels[index]}</span>
          {' '}({formatNumber(item.count)} Stück)
        </span>
      ))}
    </p>
  );
}

function EntryPages({ pages, searchTermsByPath }: { pages?: ConversionGoalItem['pages']; searchTermsByPath?: ConversionGoalsWidgetProps['searchTermsByPath'] }) {
  if (!pages?.length) return null;
  const terms = entrySearchTerms(pages, searchTermsByPath);
  return (
    <p className="mt-1.5 text-12 leading-[1.5] text-muted">
      Meist über{' '}
      {pages.map((page, index) => (
        <span key={page.path}>
          {index > 0 && ' · '}
          <span className="text-body"><EntryPathLabel path={page.path} /></span> ({formatNumber(page.count)})
        </span>
      ))}
      {terms.length > 0 && (
        <>
          <br />
          dort gesucht u. a. nach {terms.map((term) => `„${term}“`).join(', ')}
        </>
      )}
      <span className="ml-1 inline-flex cursor-help align-[-1px]" title={ENTRY_PAGES_HINT}>
        <InfoCircle size={11} aria-hidden="true" />
        <span className="sr-only">{ENTRY_PAGES_HINT}</span>
      </span>
    </p>
  );
}

/** Erster Tag des Zeitraums in ms; undefined, wenn unbekannt. */
function periodStart(period?: { from: string; to: string }) {
  const start = period ? Date.parse(period.from) : Number.NaN;
  return Number.isFinite(start) ? start : undefined;
}

/** Tage zwischen erstem und letztem Wert, beide eingeschlossen. */
function seriesDays(daily: { date: number }[]) {
  if (daily.length === 0) return 0;
  const dates = daily.map((point) => point.date);
  return Math.round((Math.max(...dates) - Math.min(...dates)) / 86_400_000) + 1;
}

/** Länge des Zeitraums; ohne Zeitraum (Demo, ältere Daten) so lang wie die Tageswerte, mindestens 28 Tage. */
function periodDays(period?: { from: string; to: string }, daily: { date: number }[] = []) {
  if (!period) return Math.max(28, seriesDays(daily));
  const days = Math.round((Date.parse(period.to) - Date.parse(period.from)) / 86_400_000) + 1;
  return Number.isFinite(days) && days > 0 ? days : 28;
}

export default function ConversionGoalsWidget({
  data,
  reportingPeriod,
  comparisonMode = 'vorperiode',
  previousYearAvailable = false,
  searchTermsByPath,
  googleAdsVisible = false,
  googleAdsConversions,
  googleAdsConversionValue,
}: ConversionGoalsWidgetProps) {
  const isYearOverYear = comparisonMode === 'vorjahr';
  const compareTo = (counts: ConversionPeriodCounts) => conversionChange(counts.current, comparisonValue(counts, comparisonMode, previousYearAvailable));
  // Mit Bereich Google Ads: Website ohne Anzeigen (GA4) plus Conversions aus Google Ads.
  // Immer dazurechnen, auch wenn der Bereich Google Ads ausgeblendet ist: GA4 zählt dann ohne Anzeigen.
  const withAds = withGoogleAdsConversions(data, googleAdsConversions, googleAdsConversionValue);
  // Umsatz mit Wert aus Google Ads: alle Käufe; sonst nur die Website, dann auf beiden Karten gekennzeichnet.
  const revenueWithAds = withAds?.revenue?.ads !== undefined ? withAds.revenue : null;
  const total = withAds ? withAds.total : data.total.current;
  const websiteChange = compareTo(data.total);
  // Google Ads liefert keinen Vergleichszeitraum, die Summe mit Anzeigen hat deshalb keinen.
  const totalChange = withAds ? null : websiteChange;
  const days = periodDays(reportingPeriod, data.daily);
  const period = formatReportingPeriod(reportingPeriod);
  const maxGoal = Math.max(1, ...data.goals.map((goal) => goal.current), withAds?.ads ?? 0);
  const sourceChannels = withAds ? withAds.channels : data.channels;
  const channelTotal = sourceChannels.reduce((sum, channel) => sum + channel.value, 0);
  const channels = sourceChannels.slice(0, SHOWN_CHANNELS);
  const otherChannels = sourceChannels.slice(SHOWN_CHANNELS).reduce((sum, channel) => sum + channel.value, 0);
  const shownChannels = otherChannels > 0 ? [...channels, { name: 'Sonstige', value: otherChannels }] : channels;
  // Wochen ab dem ersten Tag des Zeitraums; die Vorperiode ist gleich lang und endet direkt davor.
  const start = periodStart(reportingPeriod);
  const weeksCurrent = weeklyTotals(data.daily, days, start);
  // Vorperiode im Verlauf nur beim Vergleich mit der Vorperiode; Vorjahres-Tageswerte gibt es nicht.
  const weeksPrevious = isYearOverYear ? [] : weeklyTotals(data.previousDaily, days, start === undefined ? undefined : start - days * 86_400_000);
  const revenue = data.revenue;
  const subject = conversionSubject(data);
  const currency = revenue ? new Intl.NumberFormat('de-AT', { style: 'currency', currency: revenue.currency || 'EUR', maximumFractionDigits: 0 }) : null;
  const comparisonText = isYearOverYear ? 'verglichen mit dem Vorjahr' : 'verglichen mit dem Zeitraum davor';
  const contact = data.contacts ? contactLine(data.contacts.items, formatNumber) : null;

  return (
    <section className="dashboard-widget-surface rounded-lg p-4 sm:p-6" aria-label="Abschlüsse und Anfragen" {...snapshotRootProps}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="widget-title text-heading">Abschlüsse &amp; Anfragen</h3>
          <GoogleCleanUnderline id="google-clean-gradient-conversion-goals" />
          <p className="widget-meta mt-2 text-muted">{period ? `${period}, ${comparisonText}` : comparisonText}</p>
        </div>
        <div className="flex items-center gap-2">
          {/* Der Hinweis öffnet sich nur beim Überfahren, im Bild sagt er nichts. */}
          <span className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-12 text-muted" title={COUNTING_HINT} {...snapshotIgnoreProps}>
            So wird gezählt <InfoCircle size={12} aria-hidden="true" />
            <span className="sr-only">: {COUNTING_HINT}</span>
          </span>
          <ShareSnapshotButton title="Abschlüsse & Anfragen" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div>
          <div className="flex items-baseline gap-3">
            <span className="text-[40px] font-semibold leading-none tabular-nums text-heading">{formatNumber(total)}</span>
            {!withAds && <span className="text-14"><ChangeBadge value={totalChange} /></span>}
          </div>
          <p className="mt-1.5 text-14 text-muted">
            {subject.headline}
            {!withAds && totalChange === null && (isYearOverYear ? ' · kein Vorjahreswert' : ' · kein Vergleichswert')}
          </p>
          {withAds ? (
            <p className="mt-1 text-12 leading-[1.5] text-muted">
              <span className="tabular-nums text-body">{formatNumber(withAds.website)}</span> über die Website ohne Anzeigen{' '}
              <ChangeBadge value={websiteChange} />
              {' · '}
              <span className="mr-1 inline-block h-2 w-2 rounded-full align-[0px]" style={{ backgroundColor: GOOGLE_ADS_COLOR }} aria-hidden="true" />
              <span className="tabular-nums text-body">{formatNumber(withAds.ads)}</span> über Google-Anzeigen laut Google Ads
              <span className="ml-1 inline-flex cursor-help align-[-1px]" title={GOOGLE_ADS_CONVERSIONS_HINT}>
                <InfoCircle size={11} aria-hidden="true" />
                <span className="sr-only">{GOOGLE_ADS_CONVERSIONS_HINT}</span>
              </span>
            </p>
          ) : (
            data.excludesGoogleAds && <p className="mt-0.5 text-12 text-muted">{googleAdsExclusionNote(googleAdsVisible, subject.noun)}</p>
          )}

          <ul className="mt-5 space-y-3">
            {data.goals.map((goal) => (
              <li key={goal.label}>
                <div className="flex items-center justify-between gap-3 text-14">
                  <span className="min-w-0 truncate text-body">{goal.label}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="font-medium tabular-nums text-heading">{formatNumber(goal.current)}</span>
                    <span className="w-12 text-right text-12"><ChangeBadge value={compareTo(goal)} /></span>
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-fill" aria-hidden="true">
                  <div className="h-full rounded-full bg-[var(--dp-chart-1)]" style={{ width: `${(goal.current / maxGoal) * 100}%` }} />
                </div>
                <PurchasedItems items={goal.items} />
                <EntryPages pages={goal.pages} searchTermsByPath={searchTermsByPath} />
              </li>
            ))}
            {withAds && withAds.ads > 0 && (
              <li>
                <div className="flex items-center justify-between gap-3 text-14">
                  <span className="min-w-0 truncate text-body">Über Google-Anzeigen</span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="font-medium tabular-nums text-heading">{formatNumber(withAds.ads)}</span>
                    <span className="w-12 text-right text-12 text-muted">–</span>
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-fill" aria-hidden="true">
                  <div className="h-full rounded-full" style={{ width: `${(withAds.ads / maxGoal) * 100}%`, backgroundColor: GOOGLE_ADS_COLOR }} />
                </div>
                <p className="mt-1 text-12 text-muted">Conversions laut Google Ads{googleAdsVisible ? ' · Details bei Google Ads Performance' : ''}</p>
              </li>
            )}
          </ul>

          {revenue && currency && (
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-border bg-surface px-3 py-2.5">
                <p className="text-12 text-muted">Umsatz</p>
                <p className="mt-0.5 text-20 font-semibold tabular-nums text-heading">{currency.format(revenueWithAds ? revenueWithAds.total : revenue.current)}</p>
                {revenueWithAds ? (
                  <p className="mt-0.5 text-12 text-muted">
                    davon {currency.format(revenueWithAds.ads ?? 0)} über Google-Anzeigen laut Google Ads
                  </p>
                ) : (
                  <>
                    <p className="text-12"><ChangeBadge value={compareTo(revenue)} /></p>
                    {data.excludesGoogleAds && <p className="mt-0.5 text-12 text-muted">ohne Google-Anzeigen</p>}
                  </>
                )}
              </div>
              <div className="rounded-lg border border-border bg-surface px-3 py-2.5">
                <p className="text-12 text-muted">Ø pro Bestellung</p>
                <p className="mt-0.5 text-20 font-semibold tabular-nums text-heading">
                  {revenueWithAds
                    ? (revenueWithAds.perOrder === null ? '–' : currency.format(revenueWithAds.perOrder))
                    : revenue.purchases > 0 ? currency.format(revenue.current / revenue.purchases) : '–'}
                </p>
                {revenueWithAds
                  ? <p className="mt-0.5 text-12 text-muted">über alle {formatNumber(withAds!.total)} Käufe</p>
                  : data.excludesGoogleAds && <p className="mt-0.5 text-12 text-muted">ohne Google-Anzeigen</p>}
              </div>
            </div>
          )}
        </div>

        <div>
          {weeksCurrent.length > 1 && (
            <>
              <p className="mb-1.5 text-12 text-muted">{withAds ? 'Verlauf der Website ohne Anzeigen' : 'Verlauf'}</p>
              <WeeklyTrend current={weeksCurrent} previous={weeksPrevious} days={days} previousLabel="Zeitraum davor" />
            </>
          )}

          {channelTotal > 0 && (
            <div className={weeksCurrent.length > 1 ? 'mt-5' : ''}>
              <p className="mb-1.5 text-12 text-muted">Woher die Abschlüsse kamen</p>
              <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full" role="img"
                aria-label={shownChannels.map((channel) => `${conversionChannelLabel(channel.name, data.excludesGoogleAds)} ${formatNumber(channel.value)}`).join(', ')}>
                {shownChannels.map((channel, index) => (
                  <span key={channel.name} style={{ flex: channel.value, backgroundColor: conversionChannelColor(channel.name, index) }} />
                ))}
              </div>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-12 text-muted" aria-hidden="true">
                {shownChannels.map((channel, index) => (
                  <li key={channel.name} className="flex items-center gap-1.5" title={channel.name === GOOGLE_ADS_CHANNEL ? 'Conversions laut Google Ads' : isPaidChannel(channel.name) ? PAID_CHANNEL_HINT : undefined}>
                    <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: conversionChannelColor(channel.name, index) }} />
                    {conversionChannelLabel(channel.name, data.excludesGoogleAds)} <span className="tabular-nums text-body">{formatNumber(channel.value)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {data.contacts && (
        <div className="mt-5 border-t border-border-subtle pt-3 text-14 text-muted">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Telephone size={13} aria-hidden="true" />
            <span>
              Dazu {formatNumber(data.contacts.current)} {data.contacts.current === 1 ? 'Klick' : 'Klicks'} auf {contact?.kinds}
            </span>
            {compareTo(data.contacts) !== null && <span className="text-12">({formatChange(compareTo(data.contacts)!)})</span>}
            {contact?.breakdown && <span className="text-12 text-muted">· {contact.breakdown}</span>}
            <span className="inline-flex cursor-help" title={CONTACT_SIGNAL_HINT}>
              <InfoCircle size={12} aria-hidden="true" />
              <span className="sr-only">{CONTACT_SIGNAL_HINT}</span>
            </span>
          </p>
        </div>
      )}
    </section>
  );
}
