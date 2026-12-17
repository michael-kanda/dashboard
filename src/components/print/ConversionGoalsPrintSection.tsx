// src/components/print/ConversionGoalsPrintSection.tsx
// „Abschlüsse & Anfragen“ im PDF-Bericht: Hauptzahl mit Vergleich, je Art (Formular, Termin, Kauf),
// Umsatz bei Onlineshops, Herkunft und darunter getrennt die Klicks auf Telefon oder E-Mail.
// Feste Farben wie im restlichen Bericht, damit der Druck immer hell und gut lesbar ist.
'use client';

import { GOOGLE_ADS_CHANNEL, googleAdsConversionsHint, googleAdsSourceLabel, withGoogleAdsConversions, conversionChange, conversionSubject, entrySearchTerms, type ConversionGoalsData, type ConversionPeriodCounts, type GoogleAdsConversionSource } from '@/lib/conversion-goals';
import type { ComparisonMode } from '@/lib/comparison';
import {
  comparisonValue,
  contactLine,
  conversionChannelLabel,
  CONTACT_SIGNAL_HINT,
  googleAdsExclusionNote,
} from '@/components/ConversionGoalsWidget';

const number = new Intl.NumberFormat('de-AT');
const formatCount = (value: number) => number.format(Math.round(value));
const formatChange = (value: number) => (Math.round(value) === 0 ? '±0 %' : `${value > 0 ? '+' : '−'}${number.format(Math.abs(Math.round(value)))} %`);
const CHANNEL_COLORS = ['#0066CC', '#34C759', '#32ADE6', '#FF3B30', '#AF52DE'];
/** Anzeigen wie im Dashboard in Orange: Zeile aus Google Ads und Such-Anzeigen bei der Herkunft */
const ADS_COLOR = '#FF9F0A';
const channelColor = (raw: string, index: number) => (raw === GOOGLE_ADS_CHANNEL || raw === 'Paid Search' || raw === 'Cross-network' ? ADS_COLOR : CHANNEL_COLORS[index % CHANNEL_COLORS.length]);
const SHOWN_CHANNELS = 4;

function Change({ value }: { value: number | null }) {
  if (value === null) return null;
  const tone = Math.round(value) === 0 ? 'text-[#636366]' : value > 0 ? 'text-[#1B7A35]' : 'text-[#C4001A]';
  return <span className={`font-semibold tabular-nums ${tone}`}>{formatChange(value)}</span>;
}

export default function ConversionGoalsPrintSection({
  data,
  comparisonMode,
  previousYearAvailable,
  searchTermsByPath,
  googleAdsVisible = false,
  googleAds,
}: {
  data: ConversionGoalsData;
  comparisonMode?: ComparisonMode;
  previousYearAvailable: boolean;
  searchTermsByPath?: Record<string, { query: string; clicks: number; impressions: number }[]>;
  googleAdsVisible?: boolean;
  /** Conversions über Google-Anzeigen im selben Zeitraum: 1. Google-Ads-Sheet, sonst 2. GA4 */
  googleAds?: GoogleAdsConversionSource;
}) {
  const isYearOverYear = comparisonMode === 'vorjahr';
  const previousOf = (counts: ConversionPeriodCounts) => comparisonValue(counts, comparisonMode, previousYearAvailable);
  const changeOf = (counts: ConversionPeriodCounts) => conversionChange(counts.current, previousOf(counts));
  const previousTotal = previousOf(data.total);
  // Mit Bereich Google Ads: Website ohne Anzeigen (GA4) plus Anzeigen aus Sheet oder GA4, wie im Dashboard.
  const withAds = withGoogleAdsConversions(data, googleAds?.conversions, googleAds?.value);
  const adsSource = googleAdsSourceLabel(googleAds?.source);
  const revenueWithAds = withAds?.revenue?.ads !== undefined ? withAds.revenue : null;
  const maxGoal = Math.max(1, ...data.goals.map((goal) => goal.current), withAds?.ads ?? 0);
  const revenue = data.revenue;
  const currency = revenue ? new Intl.NumberFormat('de-AT', { style: 'currency', currency: revenue.currency || 'EUR', maximumFractionDigits: 0 }) : null;

  const sourceChannels = withAds ? withAds.channels : data.channels;
  const channelTotal = sourceChannels.reduce((sum, channel) => sum + channel.value, 0);
  const otherChannels = sourceChannels.slice(SHOWN_CHANNELS).reduce((sum, channel) => sum + channel.value, 0);
  const channels = [
    ...sourceChannels.slice(0, SHOWN_CHANNELS).map((channel) => ({ raw: channel.name, name: conversionChannelLabel(channel.name, data.excludesGoogleAds), value: channel.value })),
    ...(otherChannels > 0 ? [{ raw: 'Sonstige', name: 'Sonstige', value: otherChannels }] : []),
  ].filter((channel) => channel.value > 0);

  const contacts = data.contacts;
  const contactChange = contacts ? changeOf(contacts) : null;
  const contact = contacts ? contactLine(contacts.items, formatCount) : null;
  const withPages = data.goals.filter((goal) => goal.pages?.length);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)] gap-6">
        <div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-[32px] font-semibold leading-none tabular-nums">{formatCount(withAds ? withAds.total : data.total.current)}</span>
            {!withAds && <span className="text-13"><Change value={changeOf(data.total)} /></span>}
          </div>
          <p className="mt-1 text-11 text-[#3a3a3c]">
            {conversionSubject(data).headline}
          </p>
          {withAds ? (
            <>
              <p className="text-11 tabular-nums text-[#636366]">
                {formatCount(withAds.website)} über die Website ohne Anzeigen <Change value={changeOf(data.total)} />
                {previousTotal !== undefined ? ` (${isYearOverYear ? 'Vorjahr' : 'vorher'} ${formatCount(previousTotal)})` : ''}
              </p>
              <p className="text-11 tabular-nums text-[#636366]">
                <span className="mr-1 inline-block h-2 w-2 rounded-full align-[0px]" style={{ backgroundColor: ADS_COLOR }} />
                {formatCount(withAds.ads)} über Google-Anzeigen laut {adsSource}
              </p>
              <p className="mt-1 text-11 text-[#636366]">{googleAdsConversionsHint(googleAds?.source)}</p>
            </>
          ) : (
            <>
              <p className="text-11 tabular-nums text-[#636366]">
                {previousTotal !== undefined
                  ? `${isYearOverYear ? 'Vorjahr' : 'vorher'} ${formatCount(previousTotal)}`
                  : isYearOverYear ? 'kein Vorjahreswert' : 'kein Vergleichswert'}
              </p>
              {data.excludesGoogleAds && <p className="text-11 text-[#636366]">{googleAdsExclusionNote(googleAdsVisible, conversionSubject(data).noun)}</p>}
            </>
          )}
          {revenue && currency && (
            <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-[8px] border border-[#d2d2d7] bg-[#d2d2d7]">
              <div className="bg-white px-2.5 py-2">
                <div className="text-11 text-[#636366]">Umsatz</div>
                <div className="text-15 font-semibold tabular-nums">{currency.format(revenueWithAds ? revenueWithAds.total : revenue.current)}</div>
                {revenueWithAds ? (
                  <div className="text-11 text-[#636366]">davon {currency.format(revenueWithAds.ads ?? 0)} über Google-Anzeigen laut {adsSource}</div>
                ) : (
                  <>
                    <div className="text-11"><Change value={changeOf(revenue)} /></div>
                    {data.excludesGoogleAds && <div className="text-11 text-[#636366]">ohne Google-Anzeigen</div>}
                  </>
                )}
              </div>
              <div className="bg-white px-2.5 py-2">
                <div className="text-11 text-[#636366]">Ø pro Bestellung</div>
                <div className="text-15 font-semibold tabular-nums">
                  {revenueWithAds
                    ? (revenueWithAds.perOrder === null ? '–' : currency.format(revenueWithAds.perOrder))
                    : revenue.purchases > 0 ? currency.format(revenue.current / revenue.purchases) : '–'}
                </div>
                {revenueWithAds
                  ? <div className="text-11 text-[#636366]">über alle {withAds!.total} Käufe</div>
                  : data.excludesGoogleAds && <div className="text-11 text-[#636366]">ohne Google-Anzeigen</div>}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-3">
          <table className="w-full table-fixed text-11">
            <colgroup><col /><col className="w-[48px]" /><col className="w-[52px]" /><col className="w-[110px]" /></colgroup>
            <tbody>
              {data.goals.map((goal) => (
                <tr key={goal.label} className="border-b border-[#e5e5ea] last:border-0">
                  <td className="truncate py-1 pr-2 text-[#1d1d1f]">{goal.label}</td>
                  <td className="py-1 text-right font-semibold tabular-nums">{formatCount(goal.current)}</td>
                  <td className="py-1 text-right"><Change value={changeOf(goal)} /></td>
                  <td className="py-1 pl-3">
                    <div className="h-1.5 overflow-hidden rounded-full bg-[#f2f2f7]">
                      <div className="h-full rounded-full bg-[#0066CC]" style={{ width: `${(goal.current / maxGoal) * 100}%` }} />
                    </div>
                  </td>
                </tr>
              ))}
              {withAds && withAds.ads > 0 && (
                <tr className="border-b border-[#e5e5ea] last:border-0">
                  <td className="truncate py-1 pr-2 text-[#1d1d1f]">Über Google-Anzeigen (laut {adsSource})</td>
                  <td className="py-1 text-right font-semibold tabular-nums">{formatCount(withAds.ads)}</td>
                  <td className="py-1 text-right text-[#636366]">–</td>
                  <td className="py-1 pl-3">
                    <div className="h-1.5 overflow-hidden rounded-full bg-[#f2f2f7]">
                      <div className="h-full rounded-full" style={{ width: `${(withAds.ads / maxGoal) * 100}%`, backgroundColor: ADS_COLOR }} />
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          {channelTotal > 0 && channels.length > 0 && (
            <div>
              <div className="mb-1 text-11 font-semibold text-[#1d1d1f]">Woher die Abschlüsse kamen</div>
              <div className="flex h-2 overflow-hidden rounded-full">
                {channels.map((channel, index) => (
                  <div key={channel.name} style={{ width: `${(channel.value / channelTotal) * 100}%`, backgroundColor: channelColor(channel.raw, index) }} />
                ))}
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-11 text-[#3a3a3c]">
                {channels.map((channel, index) => (
                  <span key={channel.name} className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: channelColor(channel.raw, index) }} />
                    {channel.name} <span className="tabular-nums text-[#1d1d1f]">{formatCount(channel.value)}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {withPages.length > 0 && (
        <div className="space-y-0.5 text-11 leading-[1.45] text-[#3a3a3c]">
          {withPages.map((goal) => {
            const terms = entrySearchTerms(goal.pages, searchTermsByPath);
            return (
              <p key={goal.label}>
                <span className="font-semibold text-[#1d1d1f]">{goal.label}:</span> meist über{' '}
                {goal.pages!.map((page) => `${page.path === '/' ? 'Startseite' : page.path} (${formatCount(page.count)})`).join(' · ')}
                {terms.length > 0 && <span className="text-[#636366]">, dort gesucht u. a. nach {terms.map((term) => `„${term}“`).join(', ')}</span>}
              </p>
            );
          })}
          <p className="text-[#636366]">Die Suchbegriffe gehören zur Seite, nicht zur einzelnen Anfrage.</p>
        </div>
      )}

      {contacts && contacts.current > 0 && (
        <div className="border-t border-[#e5e5ea] pt-2 text-11 leading-[1.45] text-[#3a3a3c]">
          <p>
            Dazu <span className="font-semibold tabular-nums text-[#1d1d1f]">{formatCount(contacts.current)}</span> {contacts.current === 1 ? 'Klick' : 'Klicks'} auf {contact?.kinds}
            {contactChange !== null && <> (<Change value={contactChange} />)</>}
            {contact?.breakdown && <span className="text-[#636366]"> · {contact.breakdown}</span>}
          </p>
          <p className="text-[#636366]">{CONTACT_SIGNAL_HINT}</p>
        </div>
      )}
    </div>
  );
}
