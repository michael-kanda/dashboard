// src/components/FragenKreislaufWidget.tsx
// Fragen-Kreislauf: offene Chat-Fragen (Charlotte) abgeglichen mit der Search Console,
// über die neue Seite bis zur gemessenen Wirkung. Vorerst nur mit Demodaten.
'use client';

import { useState } from 'react';
import {
  ArrowRight,
  CheckCircleFill,
  ChevronDown,
  FileEarmarkText,
  HourglassSplit,
  Lightbulb,
  PencilSquare,
  Search,
} from 'react-bootstrap-icons';
import CharlotteMark from '@/components/marketing/CharlotteMark';
import GoogleCleanUnderline from '@/components/ui/GoogleCleanUnderline';
import type { FragenKreislaufData, FragenKreislaufStage, FragenKreislaufTopic } from '@/lib/charlotte/types';
import { cn } from '@/lib/utils';

interface FragenKreislaufWidgetProps {
  data: FragenKreislaufData;
  /** In der Demo lösen die Knöpfe nichts aus, sondern erklären, was passieren würde. */
  isDemo?: boolean;
}

const STAGES: { key: FragenKreislaufStage; label: string; hint: string; icon: typeof Lightbulb }[] = [
  { key: 'erkannt', label: 'Erkannt', hint: 'Frage ohne Antwort', icon: Lightbulb },
  { key: 'beauftragt', label: 'Beauftragt', hint: 'Ihre Betreuung schreibt die Seite', icon: PencilSquare },
  { key: 'online', label: 'Online', hint: 'Seite veröffentlicht', icon: HourglassSplit },
  { key: 'wirkung', label: 'Wirkung', hint: 'Vorher und nachher', icon: CheckCircleFill },
];

const POTENTIAL = {
  hoch: { label: 'Potenzial hoch', className: 'bg-[#10b981]/12 text-[#047857] dark:text-[#34d399]' },
  mittel: { label: 'Potenzial mittel', className: 'bg-[#f59e0b]/15 text-[#b45309] dark:text-[#fbbf24]' },
  kurz: { label: 'Kurz beantworten', className: 'bg-surface-tertiary text-muted' },
} as const;

const PAGE_COLOR = {
  keine: 'text-[#C2672A] dark:text-[#F4A261]',
  teilweise: 'text-[#b45309] dark:text-[#fbbf24]',
  neu: 'text-muted',
  unnoetig: 'text-muted',
} as const;

const PRIMARY_BUTTON =
  'inline-flex h-9 items-center gap-1.5 rounded-full bg-accent px-4 text-13 font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const SECONDARY_BUTTON =
  'inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-4 text-13 font-semibold text-heading transition-colors hover:bg-surface-tertiary/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

function formatNumber(value: number) {
  return value.toLocaleString('de-AT');
}

function formatDate(value: string) {
  const date = new Date(`${value.slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('de-AT', { day: 'numeric', month: 'long' });
}

function Signal({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="flex items-start gap-1.5 text-12 leading-snug text-muted">
      <span className="mt-[1px] flex-shrink-0" aria-hidden="true">{icon}</span>
      <span>{children}</span>
    </span>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="text-12 font-semibold uppercase tracking-[0.06em] text-muted">{children}</p>;
}

function ActionButton({
  label,
  demoNote,
  isDemo,
  primary = true,
}: {
  label: string;
  demoNote: string;
  isDemo: boolean;
  primary?: boolean;
}) {
  const [clicked, setClicked] = useState(false);
  return (
    <span className="flex flex-col items-start gap-2">
      <button type="button" onClick={() => setClicked(true)} className={primary ? PRIMARY_BUTTON : SECONDARY_BUTTON}>
        {label}
        {primary && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
      </button>
      {clicked && isDemo && (
        <span role="status" className="text-12 text-muted">
          In der Demo passiert nichts. {demoNote}
        </span>
      )}
    </span>
  );
}

function TopicDetails({ topic, isDemo }: { topic: FragenKreislaufTopic; isDemo: boolean }) {
  if (topic.potential === 'kurz') {
    return (
      <div>
        <p className="text-13 text-body">
          Dafür braucht es keine eigene Seite. Ein Satz auf der Kontaktseite und im Wissen von Charlotte reicht.
        </p>
        <div className="mt-3">
          <ActionButton
            label="Antwort für Charlotte und Kontaktseite vorschlagen"
            demoNote="Im Dashboard schlägt DataMax hier einen kurzen Antworttext vor."
            isDemo={isDemo}
            primary={false}
          />
        </div>
      </div>
    );
  }

  if (topic.brief) {
    const { brief } = topic;
    return (
      <div>
        <SectionLabel>Vorschlag für die neue Seite</SectionLabel>
        <dl className="mt-2 grid gap-x-6 gap-y-2 text-13 sm:grid-cols-2">
          <div>
            <dt className="text-muted">Haupt-Keyword</dt>
            <dd className="text-heading">{brief.keyword}</dd>
          </div>
          <div>
            <dt className="text-muted">Seite</dt>
            <dd className="break-words text-heading">{brief.url}</dd>
          </div>
          <div>
            <dt className="text-muted">Fragen aus dem Chat, wörtlich</dt>
            <dd>
              <ul className="mt-0.5 list-disc pl-4 text-body">
                {brief.chatQuestions.map((question) => <li key={question}>{question}</li>)}
              </ul>
            </dd>
          </div>
          <div>
            <dt className="text-muted">Suchanfragen bei Google</dt>
            <dd>
              <ul className="mt-0.5 list-disc pl-4 text-body">
                {brief.queries.map((query) => <li key={query}>{query}</li>)}
              </ul>
            </dd>
          </div>
        </dl>
        <div className="mt-4 flex flex-wrap items-start gap-x-3 gap-y-2">
          <ActionButton
            label="An Ihre Betreuung übergeben"
            demoNote="Im Dashboard geht der Vorschlag an Ihre Betreuung."
            isDemo={isDemo}
          />
          <span className="pt-2 text-12 text-muted">Der Text kommt zur Freigabe zu Ihnen, bevor er online geht.</span>
        </div>
      </div>
    );
  }

  if (topic.draft) {
    return (
      <div>
        <p className="text-13 text-body">
          Der Entwurf „{topic.draft.title}“ wartet unter „Freigabe“ auf Sie. Danach misst DataPeak automatisch, ob die Frage im
          Chat seltener wird.
        </p>
        <div className="mt-3">
          <ActionButton
            label="Entwurf ansehen und freigeben"
            demoNote="Im Dashboard öffnet sich hier die Freigabe."
            isDemo={isDemo}
          />
        </div>
      </div>
    );
  }

  if (topic.online) {
    return (
      <p className="text-13 text-body">
        Google braucht meist zwei bis vier Wochen, bis eine neue Seite stabil gefunden wird. Bis dahin zeigt DataPeak hier den Stand
        der Indexierung:{' '}
        <strong className="text-heading">
          {topic.online.indexedSince ? `indexiert seit ${formatDate(topic.online.indexedSince)}` : 'noch nicht indexiert'}
        </strong>
        .
      </p>
    );
  }

  if (topic.effect) {
    const { effect } = topic;
    const trend = effect.siteTrendPercent;
    return (
      <div>
        <SectionLabel>Wirkung seit {formatDate(effect.since)} · je 30 Tage vorher und nachher</SectionLabel>
        <div className="mt-2 overflow-x-auto rounded-lg border border-border-subtle">
          <table className="w-full min-w-[420px] text-13">
            <thead className="bg-section-alt text-12 text-muted">
              <tr>
                <th scope="col" className="px-3 py-2 text-left font-medium">Kennzahl</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Vorher</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Nachher</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Veränderung</th>
              </tr>
            </thead>
            <tbody>
              {effect.rows.map((row) => (
                <tr key={row.label} className="border-t border-border-subtle">
                  <td className="px-3 py-2 text-body">{row.label}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-muted">{row.before}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums text-heading">{row.after}</td>
                  <td className="px-3 py-2 text-right font-medium tabular-nums text-[#047857] dark:text-[#34d399]">{row.change}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-12 text-muted">
          Bereinigt um den Trend der ganzen Website: Die übrigen Seiten haben im selben Zeitraum{' '}
          {Math.abs(trend).toLocaleString('de-AT')} % Klicks {trend < 0 ? 'verloren' : 'gewonnen'}.
        </p>
      </div>
    );
  }

  return null;
}

function statusLine(topic: FragenKreislaufTopic) {
  if (topic.draft) return `Wartet seit ${formatDate(topic.draft.since)} auf Ihre Freigabe`;
  if (topic.online) return `Online seit ${formatDate(topic.online.since)} · erste Werte ab ${formatDate(topic.online.firstResultsAt)}`;
  if (topic.effect) return `Online seit ${formatDate(topic.effect.since)}`;
  return null;
}

function TopicRow({
  topic,
  open,
  onToggle,
  isDemo,
}: {
  topic: FragenKreislaufTopic;
  open: boolean;
  onToggle: () => void;
  isDemo: boolean;
}) {
  const potential = POTENTIAL[topic.potential];
  const status = statusLine(topic);
  const detailsId = `fragen-kreislauf-${topic.id}`;
  return (
    <li className="rounded-lg border border-border bg-surface">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={detailsId}
        className="flex w-full items-start gap-3 rounded-lg p-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:p-4"
      >
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-14 font-semibold text-heading">{topic.title}</span>
            <span className={cn('inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-12 font-medium', potential.className)}>
              {potential.label}
            </span>
          </span>
          <span className="mt-1 block text-13 italic text-body">„{topic.chatQuote}“</span>
          <span className="mt-2 grid gap-1 sm:grid-cols-3 sm:gap-3">
            <Signal icon={<CharlotteMark className="h-3.5 w-3.5" />}>
              <strong className="font-semibold tabular-nums text-heading">{formatNumber(topic.chatCount)}×</strong> im Chat ohne Antwort
            </Signal>
            <Signal icon={<Search className="h-3 w-3" />}>
              {topic.google ? (
                <>
                  <strong className="font-semibold tabular-nums text-heading">{formatNumber(topic.google.impressions)}</strong> Einblendungen
                  bei Google, Pos. {topic.google.position.toLocaleString('de-AT')}
                </>
              ) : (
                'bei Google kaum gesucht'
              )}
            </Signal>
            <Signal icon={<FileEarmarkText className="h-3 w-3" />}>
              <span className={PAGE_COLOR[topic.page.state]}>{topic.page.label}</span>
            </Signal>
          </span>
          {status && <span className="mt-2 block text-12 font-medium text-accent">{status}</span>}
        </span>
        <ChevronDown
          className={cn('mt-1 h-4 w-4 flex-shrink-0 text-muted transition-transform', open && 'rotate-180')}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div id={detailsId} className="border-t border-border-subtle px-3 pb-4 pt-3 sm:px-4">
          <TopicDetails topic={topic} isDemo={isDemo} />
        </div>
      )}
    </li>
  );
}

export default function FragenKreislaufWidget({ data, isDemo = false }: FragenKreislaufWidgetProps) {
  const [filter, setFilter] = useState<FragenKreislaufStage | 'alle'>('alle');
  const [openId, setOpenId] = useState<string | null>(data.topics[0]?.id ?? null);
  const stages = STAGES.map((stage) => ({ ...stage, count: data.topics.filter((topic) => topic.stage === stage.key).length }));
  const shown = filter === 'alle' ? data.topics : data.topics.filter((topic) => topic.stage === filter);
  const title = 'Offene Fragen: vom Chat zur neuen Seite';

  return (
    <section className="dashboard-widget-surface rounded-lg p-4 sm:p-6" aria-label={title}>
      <div className="mb-4">
        <h3 className="widget-title text-heading">{title}</h3>
        <GoogleCleanUnderline id="google-clean-gradient-fragen-kreislauf" />
        <p className="widget-meta mt-2 text-muted">Abgleich von Charlotte und Search Console · letzte {data.days} Tage</p>
      </div>

      <p className="rounded-lg bg-accent-tint px-4 py-3 text-14 text-body">
        <strong className="text-heading">DataMax:</strong> {data.summary}
      </p>

      <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Nach Stand filtern">
        {stages.map((stage, index) => {
          const Icon = stage.icon;
          const active = filter === stage.key;
          return (
            <button
              key={stage.key}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(active ? 'alle' : stage.key)}
              className={cn(
                'relative rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                active ? 'border-accent bg-accent-tint' : 'border-border bg-surface hover:bg-surface-tertiary/60',
              )}
            >
              <span className="flex items-center gap-1.5 text-12 text-muted">
                <Icon className={cn('h-3.5 w-3.5', stage.key === 'wirkung' ? 'text-[#10b981]' : 'text-accent')} aria-hidden="true" />
                {index + 1}. {stage.label}
              </span>
              <span className="mt-0.5 block text-20 font-semibold tabular-nums text-heading">{stage.count}</span>
              <span className="block text-12 leading-snug text-muted">{stage.hint}</span>
              {index < stages.length - 1 && (
                <ArrowRight
                  className="absolute -right-[13px] top-1/2 z-10 hidden h-3.5 w-3.5 -translate-y-1/2 text-muted sm:block"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-5 flex items-center justify-between gap-2">
        <p className="text-13 font-medium text-heading" aria-live="polite">
          {filter === 'alle'
            ? `${shown.length} Themen`
            : `${shown.length} ${shown.length === 1 ? 'Thema' : 'Themen'} · ${STAGES.find((stage) => stage.key === filter)?.label}`}
        </p>
        {filter !== 'alle' && (
          <button type="button" onClick={() => setFilter('alle')} className="text-12 text-accent hover:underline">
            Alle zeigen
          </button>
        )}
      </div>

      {shown.length === 0 ? (
        <p className="mt-2 text-13 italic text-muted">In dieser Stufe gibt es gerade kein Thema.</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {shown.map((topic) => (
            <TopicRow
              key={topic.id}
              topic={topic}
              open={openId === topic.id}
              onToggle={() => setOpenId(openId === topic.id ? null : topic.id)}
              isDemo={isDemo}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
