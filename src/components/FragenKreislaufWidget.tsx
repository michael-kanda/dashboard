// src/components/FragenKreislaufWidget.tsx
// Widget „Was Ihre Kunden wissen wollen“: Fragen, die Charlotte nicht beantworten konnte, abgeglichen mit der
// Search Console. Jedes Thema bekommt eine Empfehlung in Alltagssprache; „Habe ich umgesetzt“ startet den
// Vorher-nachher-Vergleich. Gebaut für KMUs ohne Betreuung (Übergabe nur mit zugewiesener Betreuung).
// Demo: feste Daten (data), die Knöpfe ändern den Stand nur in diesem Browser.
// Echte Projekte: /api/projects/[id]/fragen-kreislauf, nur mit Sitzung (keine Gastlinks).
'use client';

import { useState } from 'react';
import useSWR from 'swr';
import GoogleCleanUnderline from '@/components/ui/GoogleCleanUnderline';
import { DoneTopicCard, HiddenTopics, OpenTopicCard } from '@/components/fragen-kreislauf/TopicCard';
import { SectionHeading, type RunAction } from '@/components/fragen-kreislauf/parts';
import { buildSummary, firstResultsAt, sortTopics, todayInVienna } from '@/lib/fragen-kreislauf/logic';
import type { FragenKreislaufData, FragenKreislaufResponse, FragenKreislaufTopic } from '@/lib/fragen-kreislauf/types';

interface FragenKreislaufWidgetProps {
  /** Demodaten; ohne sie lädt das Widget die Themen des Projekts */
  data?: FragenKreislaufData;
  projectId?: string;
  isAdmin?: boolean;
}

const TITLE = 'Was Ihre Kunden wissen wollen';
const BASE_META = 'Aus Chatbot und Google · letzte 30 Tage';

const fetcher = async (url: string): Promise<FragenKreislaufResponse> => {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok && response.status !== 500) throw new Error(`HTTP ${response.status}`);
  return response.json();
};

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

function count(n: number) {
  return `${n} ${n === 1 ? 'Thema' : 'Themen'}`;
}

function FragenKreislaufView({ data, meta, run }: { data: FragenKreislaufData; meta: string; run: RunAction }) {
  const open = data.topics.filter((topic) => topic.stage === 'offen');
  const done = data.topics.filter((topic) => topic.stage === 'umgesetzt' || topic.stage === 'wirkung');
  const hidden = data.topics.filter((topic) => topic.stage === 'ausgeblendet');

  return (
    <Frame meta={meta}>
      <p className="text-14 text-body">Fragen, auf die Ihre Website oder Ihr Angebot noch keine Antwort hat.</p>
      <p className="mt-3 rounded-lg bg-accent-tint px-4 py-3 text-14 text-body">
        <strong className="text-heading">Kurz gesagt:</strong> {data.summary}
      </p>

      {open.length === 0 && done.length === 0 ? (
        <p className="mt-5 text-14 text-body">
          Sobald Ihr Chatbot eine Frage nicht beantworten kann, sehen Sie sie hier, zusammen mit einem Vorschlag, was Sie an Website
          oder Angebot ändern können.
        </p>
      ) : (
        <div className="mt-6">
          {open.length > 0 && (
            <>
              <SectionHeading>Offen · {count(open.length)}</SectionHeading>
              <ul className="flex flex-col gap-2">
                {open.map((topic) => (
                  <OpenTopicCard key={topic.id} topic={topic} run={run} canHandOver={Boolean(data.canHandOver)} />
                ))}
              </ul>
            </>
          )}
          {done.length > 0 && (
            <>
              <SectionHeading>Umgesetzt · {count(done.length)}</SectionHeading>
              <ul className="flex flex-col gap-2">
                {done.map((topic) => (
                  <DoneTopicCard key={topic.id} topic={topic} run={run} />
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      <HiddenTopics topics={hidden} run={run} />
    </Frame>
  );
}

/** Demo: dieselben Abläufe wie im echten Widget, nur ohne Speichern */
function applyDemoAction(topics: FragenKreislaufTopic[], action: Parameters<RunAction>[0], today: string): FragenKreislaufTopic[] {
  return topics.map((topic) => {
    if (topic.id !== action.topicId) return topic;
    switch (action.action) {
      case 'implemented':
        return { ...topic, stage: 'umgesetzt', implemented: { since: today, firstResultsAt: firstResultsAt(today) } };
      case 'reopen':
        return { ...topic, stage: 'offen', implemented: undefined, effect: undefined };
      case 'dismiss':
        return { ...topic, stage: 'ausgeblendet' };
      case 'restore':
        return { ...topic, stage: topic.effect ? 'wirkung' : topic.implemented ? 'umgesetzt' : 'offen' };
      default:
        return topic;
    }
  });
}

function DemoFragenKreislauf({ data }: { data: FragenKreislaufData }) {
  const [topics, setTopics] = useState(data.topics);
  const run: RunAction = async (action) => {
    setTopics((current) => sortTopics(applyDemoAction(current, action, data.demoToday ?? todayInVienna())));
    return null;
  };
  const view = { ...data, topics, summary: buildSummary(topics), canHandOver: false };
  return <FragenKreislaufView data={view} meta={BASE_META} run={run} />;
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

  if (isLoading) {
    return (
      <Frame meta={BASE_META}>
        <p className="text-13 text-muted">Die Fragen Ihrer Kunden werden ausgewertet …</p>
      </Frame>
    );
  }
  if (error || !data) {
    return isAdmin ? (
      <Frame meta={BASE_META}>
        <p className="text-13 text-muted">Die Fragen konnten nicht geladen werden.</p>
      </Frame>
    ) : null;
  }
  if (data.status === 'unavailable') {
    // Kunden sehen bei fehlender Einrichtung nichts Technisches
    return isAdmin ? (
      <Frame meta={BASE_META}>
        <p className="text-13 text-muted">{data.message}</p>
      </Frame>
    ) : null;
  }

  const meta = [
    BASE_META,
    data.analyzedAt ? `Stand ${new Date(data.analyzedAt).toLocaleDateString('de-AT', { day: 'numeric', month: 'long' })}` : null,
    data.refreshing ? 'wird gerade aktualisiert' : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return <FragenKreislaufView data={data.data} meta={meta} run={run} />;
}

export default function FragenKreislaufWidget({ data, projectId, isAdmin = false }: FragenKreislaufWidgetProps) {
  if (data) return <DemoFragenKreislauf data={data} />;
  if (!projectId) return null;
  return <RemoteFragenKreislauf projectId={projectId} isAdmin={isAdmin} />;
}
