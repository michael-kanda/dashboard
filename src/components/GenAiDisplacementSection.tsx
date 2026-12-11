'use client';

import { useState } from 'react';
import { ArrowLeftRight, InfoCircle, Lightbulb } from 'react-bootstrap-icons';
import type { GenAiDisplacementData, GenAiDisplacementItem, GenAiDisplacementKind } from '@/lib/dashboard-shared';
import { cn } from '@/lib/utils';

const VISIBLE_ITEMS = 5;

const KIND_LABEL: Record<GenAiDisplacementKind, { text: string; className: string }> = {
  ai_displacement: { text: 'Wahrscheinlich KI', className: 'bg-warning-bg text-warning' },
  ranking_drop: { text: 'Eher Platzierung', className: 'bg-surface-tertiary text-muted' },
  ai_gain: { text: 'KI bringt Besucher', className: 'bg-success-bg text-success' },
};

const KIND_EXPLANATION: Record<GenAiDisplacementKind, string> = {
  ai_displacement: 'Google zeigt diese Seite viel öfter in der KI-Übersicht. Gleichzeitig klicken weniger Menschen in den normalen Ergebnissen, obwohl die Seite gleich gut platziert ist. Viele Fragen werden wohl schon in der KI-Antwort beantwortet.',
  ranking_drop: 'Die Klicks sinken vor allem, weil die Seite in Google weiter nach unten gerutscht ist. Das liegt eher nicht an der KI.',
  ai_gain: 'Googles KI nennt diese Seite häufiger, und von dort kommen mehr Besucher auf Ihre Website.',
};

const numberFormat = new Intl.NumberFormat('de-DE');
const percentFormat = new Intl.NumberFormat('de-DE', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });
const positionFormat = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function pagePath(page: string): string {
  try {
    const url = new URL(page);
    return `${url.pathname}${url.search}` || '/';
  } catch {
    return page;
  }
}

function Figure({ label, before, after, tone }: { label: string; before: string; after: string; tone?: 'good' | 'bad' }) {
  return (
    <span>
      {label}{' '}
      <span className={cn(
        'font-semibold tabular-nums',
        tone === 'good' ? 'text-success' : tone === 'bad' ? 'text-danger' : 'text-heading',
      )}>
        {before} → {after}
      </span>
    </span>
  );
}

function DisplacementRow({ item }: { item: GenAiDisplacementItem }) {
  const label = KIND_LABEL[item.kind];
  // Kleinere Positionszahl ist besser.
  const positionTone = item.position - item.positionPrevious > 1 ? 'bad' : undefined;
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span className="min-w-0 break-all text-sm font-semibold text-heading" title={item.page}>
          {pagePath(item.page)}
        </span>
        <span className={cn('shrink-0 rounded-md px-2 py-0.5 text-12 font-semibold', label.className)}>
          {label.text}
        </span>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
        <Figure
          label="KI-Einblendungen"
          before={numberFormat.format(item.genAiImpressionsPrevious)}
          after={numberFormat.format(item.genAiImpressions)}
        />
        {item.kind === 'ai_gain' ? (
          <Figure
            label="Klicks aus KI"
            before={numberFormat.format(item.genAiClicksPrevious)}
            after={numberFormat.format(item.genAiClicks)}
            tone="good"
          />
        ) : (
          <Figure
            label="Klickrate normal"
            before={percentFormat.format(item.classicCtrPrevious)}
            after={percentFormat.format(item.classicCtr)}
            tone="bad"
          />
        )}
        <Figure
          label="Position"
          before={positionFormat.format(item.positionPrevious)}
          after={positionFormat.format(item.position)}
          tone={positionTone}
        />
      </div>
      <p className="mt-2 text-sm leading-relaxed text-body">{KIND_EXPLANATION[item.kind]}</p>
      {item.tip ? (
        <p className="mt-1.5 flex gap-1.5 text-sm leading-relaxed text-muted">
          <Lightbulb className="mt-1 shrink-0" size={13} aria-hidden="true" />
          <span><span className="font-semibold text-body">Was Sie tun können:</span> {item.tip}</span>
        </p>
      ) : null}
    </li>
  );
}

export default function GenAiDisplacementSection({ data }: { data?: GenAiDisplacementData }) {
  const [showAll, setShowAll] = useState(false);
  if (!data) return null;
  const items = showAll ? data.items : data.items.slice(0, VISIBLE_ITEMS);
  const hiddenCount = data.items.length - VISIBLE_ITEMS;

  return (
    <section id="section-genai-displacement" className="mt-6 border-t border-border-subtle pt-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="widget-section-title flex items-center gap-2 text-heading">
          <ArrowLeftRight size={15} className="text-muted" aria-hidden="true" />
          Nimmt Googles KI Ihnen Klicks weg?
        </h4>
        <span className="text-xs text-muted">gegenüber dem gleich langen Zeitraum davor</span>
      </div>
      <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
        Wir vergleichen pro Seite die Nennungen in Googles KI-Antworten mit den Klicks aus den normalen Suchergebnissen.
      </p>

      {data.items.length ? (
        <>
          <ul className="mt-3 divide-y divide-border-subtle rounded-lg border border-border-subtle">
            {items.map((item) => <DisplacementRow key={item.page} item={item} />)}
          </ul>
          {hiddenCount > 0 ? (
            <button
              type="button"
              onClick={() => setShowAll((value) => !value)}
              className="mt-2 rounded-md px-2 py-1 text-sm font-semibold text-accent transition hover:bg-surface-secondary print:hidden"
              aria-expanded={showAll}
            >
              {showAll ? 'Weniger anzeigen' : `Alle anzeigen (${hiddenCount} weitere)`}
            </button>
          ) : null}
        </>
      ) : (
        <p className="mt-3 rounded-lg bg-surface-secondary px-4 py-3 text-sm text-body">
          {data.checkedPages > 0
            ? 'Bei keiner Ihrer Seiten sehen wir gerade, dass Googles KI Ihnen spürbar Klicks wegnimmt.'
            : 'Noch zu wenig Daten: Für eine Aussage braucht eine Seite mehr Einblendungen in beiden Zeiträumen.'}
        </p>
      )}

      <p className="mt-3 flex gap-1.5 text-xs leading-relaxed text-muted">
        <InfoCircle className="mt-0.5 shrink-0" size={12} aria-hidden="true" />
        <span>
          Ein Hinweis, kein Beweis. Wir zeigen nur Seiten mit genug Daten. Die Tipps formuliert DataMax pro Seite.
          Google liefert diese Zahlen erst ab dem 18. Mai 2026, ein Vergleich mit dem Vorjahr ist daher noch nicht möglich.
        </span>
      </p>
    </section>
  );
}
