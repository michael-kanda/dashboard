// src/components/FragenKreislaufWidget.tsx
// Widget „Offene Fragen“: Fragen, die Charlotte nicht beantworten konnte, abgeglichen mit der Search Console,
// über die neue Seite bis zur gemessenen Wirkung.
// Demo: feste Daten (data). Echte Projekte: /api/projects/[id]/fragen-kreislauf, nur mit Sitzung (keine Gastlinks).
'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { ArrowRight, ChevronDown, FileEarmarkText, Search } from 'react-bootstrap-icons';
import CharlotteMark from '@/components/marketing/CharlotteMark';
import GoogleCleanUnderline from '@/components/ui/GoogleCleanUnderline';
import TopicDetails from '@/components/fragen-kreislauf/TopicDetails';
import {
  PAGE_COLOR,
  POTENTIAL,
  STAGES,
  Signal,
  formatDate,
  formatNumber,
  type RunAction,
} from '@/components/fragen-kreislauf/parts';
import type {
  FragenKreislaufData,
  FragenKreislaufLandingpageOption,
  FragenKreislaufResponse,
  FragenKreislaufStage,
  FragenKreislaufTopic,
} from '@/lib/fragen-kreislauf/types';
import { cn } from '@/lib/utils';

interface FragenKreislaufWidgetProps {
  /** Demodaten; ohne sie lädt das Widget die Themen des Projekts */
  data?: FragenKreislaufData;
  projectId?: string;
  isAdmin?: boolean;
  /** In der Demo lösen die Knöpfe nichts aus, sondern erklären, was passieren würde. */
  isDemo?: boolean;
}

const TITLE = 'Offene Fragen: vom Chat zur neuen Seite';

const fetcher = async (url: string): Promise<FragenKreislaufResponse> => {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok && response.status !== 500) throw new Error(`HTTP ${response.status}`);
  return response.json();
};

function statusLine(topic: FragenKreislaufTopic) {
  if (topic.draft) return `Wartet seit ${formatDate(topic.draft.since)} auf Ihre Freigabe`;
  if (topic.stage === 'beauftragt' && topic.handedOverAt) return `Übergeben am ${formatDate(topic.handedOverAt)}`;
  if (topic.online) return `Online seit ${formatDate(topic.online.since)} · erste Werte ab ${formatDate(topic.online.firstResultsAt)}`;
  if (topic.effect) return `Online seit ${formatDate(topic.effect.since)}`;
  return null;
}

interface RowContext {
  isDemo: boolean;
  isAdmin: boolean;
  run?: RunAction;
  landingpages?: FragenKreislaufLandingpageOption[];
}

function TopicRow({ topic, open, onToggle, ctx }: { topic: FragenKreislaufTopic; open: boolean; onToggle: () => void; ctx: RowContext }) {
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
            {topic.stage === 'erkannt' && (
              <span className={cn('inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-12 font-medium', potential.className)}>
                {potential.label}
              </span>
            )}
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
        <ChevronDown className={cn('mt-1 h-4 w-4 flex-shrink-0 text-muted transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>

      {open && (
        <div id={detailsId} className="border-t border-border-subtle px-3 pb-4 pt-3 sm:px-4">
          <TopicDetails topic={topic} {...ctx} />
        </div>
      )}
    </li>
  );
}

function Frame({ meta, children }: { meta: string; children: React.ReactNode }) {
  return (
    <div id="section-fragen-kreislauf" className="mt-8 scroll-mt-20">
      <section className="dashboard-widget-surface rounded-lg p-4 sm:p-6" aria-label={TITLE}>
        <div className="mb-4">
          <h3 className="widget-title text-heading">{TITLE}</h3>
          <GoogleCleanUnderline id="google-clean-gradient-fragen-kreislauf" />
          <p className="widget-meta mt-2 text-muted">{meta}</p>
        </div>
        {children}
      </section>
    </div>
  );
}

function FragenKreislaufView({ data, meta, ctx }: { data: FragenKreislaufData; meta: string; ctx: RowContext }) {
  const [filter, setFilter] = useState<FragenKreislaufStage | 'alle'>('alle');
  const [openId, setOpenId] = useState<string | null>(data.topics[0]?.id ?? null);
  const stages = STAGES.map((stage) => ({ ...stage, count: data.topics.filter((topic) => topic.stage === stage.key).length }));
  const shown = filter === 'alle' ? data.topics : data.topics.filter((topic) => topic.stage === filter);

  if (data.topics.length === 0) {
    return (
      <Frame meta={meta}>
        <p className="text-14 text-body">
          Gerade gibt es keine offenen Fragen. Sobald Charlotte eine Frage nicht beantworten kann, gleicht DataPeak sie hier mit den
          Suchanfragen bei Google ab und zeigt, ob sich eine eigene Seite lohnt.
        </p>
      </Frame>
    );
  }

  return (
    <Frame meta={meta}>
      <p className="rounded-lg bg-accent-tint px-4 py-3 text-14 text-body">
        <strong className="text-heading">Kurz gesagt:</strong> {data.summary}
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
            ? `${shown.length} ${shown.length === 1 ? 'Thema' : 'Themen'}`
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
              ctx={ctx}
            />
          ))}
        </ul>
      )}
    </Frame>
  );
}

function RemoteFragenKreislauf({ projectId, isAdmin }: { projectId: string; isAdmin: boolean }) {
  const url = `/api/projects/${projectId}/fragen-kreislauf`;
  const { data, error, isLoading, mutate } = useSWR(url, fetcher, {
    revalidateOnFocus: false,
    // Läuft ein Abgleich im Hintergrund, nach 20 Sekunden erneut nachsehen
    refreshInterval: (latest) => (latest?.status === 'available' && latest.refreshing ? 20_000 : 0),
  });

  const run: RunAction = async (action) => {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action),
      });
      const body = (await response.json().catch(() => ({}))) as { message?: string };
      if (!response.ok) return body.message ?? 'Das hat nicht geklappt. Bitte später noch einmal versuchen.';
      await mutate();
      return null;
    } catch {
      return 'Keine Verbindung. Bitte später noch einmal versuchen.';
    }
  };

  const baseMeta = 'Abgleich von Charlotte und Search Console · letzte 30 Tage';
  if (isLoading) {
    return (
      <Frame meta={baseMeta}>
        <p className="text-13 text-muted">Fragen werden mit der Search Console abgeglichen …</p>
      </Frame>
    );
  }
  if (error || !data) {
    return isAdmin ? (
      <Frame meta={baseMeta}>
        <p className="text-13 text-muted">Die offenen Fragen konnten nicht geladen werden.</p>
      </Frame>
    ) : null;
  }
  if (data.status === 'unavailable') {
    // Kunden sehen bei fehlender Einrichtung nichts Technisches
    return isAdmin ? (
      <Frame meta={baseMeta}>
        <p className="text-13 text-muted">{data.message}</p>
      </Frame>
    ) : null;
  }

  const meta = [
    baseMeta,
    data.analyzedAt ? `Stand ${new Date(data.analyzedAt).toLocaleDateString('de-AT', { day: 'numeric', month: 'long' })}` : null,
    data.refreshing ? 'wird gerade aktualisiert' : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return <FragenKreislaufView data={data.data} meta={meta} ctx={{ isDemo: false, isAdmin, run, landingpages: data.landingpages }} />;
}

export default function FragenKreislaufWidget({ data, projectId, isAdmin = false, isDemo = false }: FragenKreislaufWidgetProps) {
  if (data) {
    return (
      <FragenKreislaufView
        data={data}
        meta={`Abgleich von Charlotte und Search Console · letzte ${data.days} Tage`}
        ctx={{ isDemo, isAdmin: false }}
      />
    );
  }
  if (!projectId) return null;
  return <RemoteFragenKreislauf projectId={projectId} isAdmin={isAdmin} />;
}
