// src/components/fragen-kreislauf/TopicCard.tsx
// Karten des Widgets „Was Ihre Kunden wissen wollen“: offenes Thema mit Empfehlung, umgesetztes Thema
// (wartet auf Werte oder zeigt die Wirkung) und die Liste der ausgeblendeten Themen.
'use client';

import { useState } from 'react';
import { ArrowCounterclockwise, Check2, CheckCircleFill, ChevronDown, PersonCheck, Search } from 'react-bootstrap-icons';
import CharlotteMark from '@/components/marketing/CharlotteMark';
import { trendNote } from '@/lib/fragen-kreislauf/logic';
import type { FragenKreislaufAction, FragenKreislaufTopic } from '@/lib/fragen-kreislauf/types';
import { cn } from '@/lib/utils';
import {
  CategoryBadge,
  GHOST_BUTTON,
  LINK_BUTTON,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
  formatDate,
  formatNumber,
  type RunAction,
} from './parts';

function useAction(run: RunAction) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  async function send(action: FragenKreislaufAction) {
    setBusy(true);
    setNote(await run(action));
    setBusy(false);
  }
  return { busy, note, send };
}

function Note({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p role="status" className="mt-2 text-12 text-[#C2672A] dark:text-[#F4A261]">
      {text}
    </p>
  );
}

function Quote({ text }: { text: string }) {
  return <p className="mt-2 text-15 italic leading-snug text-heading">„{text}“</p>;
}

function Signals({ topic }: { topic: FragenKreislaufTopic }) {
  return (
    <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-13 text-muted">
      <span className="inline-flex items-center gap-1.5">
        <CharlotteMark className="h-3.5 w-3.5" />
        <span>
          <strong className="font-semibold tabular-nums text-heading">{formatNumber(topic.chatCount)}-mal</strong> im Chat gefragt
        </span>
      </span>
      {/* Einblendungen der Website in der Google-Suche zu diesen Suchanfragen (28 Tage), kein Suchvolumen */}
      <span className="inline-flex items-center gap-1.5" title="So oft ist Ihre Website in den letzten vier Wochen bei Google zu diesen Suchen erschienen.">
        <Search className="h-3 w-3" aria-hidden="true" />
        {topic.googleImpressions > 0 ? (
          <span>
            <strong className="font-semibold tabular-nums text-heading">{formatNumber(topic.googleImpressions)}-mal</strong> bei Google angezeigt
          </span>
        ) : (
          <span>bei Google kaum angezeigt</span>
        )}
      </span>
    </p>
  );
}

function Examples({ topic }: { topic: FragenKreislaufTopic }) {
  const [open, setOpen] = useState(false);
  const examples = topic.examples;
  if (!examples) return null;
  const id = `fragen-beispiele-${topic.id}`;
  return (
    <div className="mt-3">
      <button type="button" className={cn(LINK_BUTTON, 'inline-flex items-center gap-1')} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {open ? 'Beispiele ausblenden' : 'So fragen Ihre Kunden'}
        <ChevronDown className={cn('h-3 w-3 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && (
        <div id={id} className="mt-2 grid gap-3 text-13 sm:grid-cols-2">
          {examples.chatQuestions.length > 0 && (
            <div>
              <p className="text-12 text-muted">Im Chat, wörtlich</p>
              <ul className="mt-1 list-disc pl-4 text-body">
                {examples.chatQuestions.map((question) => <li key={question}>{question}</li>)}
              </ul>
            </div>
          )}
          {examples.queries.length > 0 && (
            <div>
              <p className="text-12 text-muted">Bei Google gesucht</p>
              <ul className="mt-1 list-disc pl-4 text-body">
                {examples.queries.map((query) => <li key={query}>{query}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function OpenTopicCard({ topic, run, canHandOver }: { topic: FragenKreislaufTopic; run: RunAction; canHandOver: boolean }) {
  const { busy, note, send } = useAction(run);
  return (
    <li className="rounded-lg border border-border bg-surface p-4">
      <CategoryBadge category={topic.category} />
      <Quote text={topic.chatQuote} />
      <Signals topic={topic} />
      <p className="mt-3 rounded-md bg-section-alt px-3 py-2.5 text-14 leading-relaxed text-body">{topic.advice}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className={PRIMARY_BUTTON} disabled={busy} onClick={() => send({ action: 'implemented', topicId: topic.id })}>
          <Check2 className="h-4 w-4" aria-hidden="true" />
          Habe ich umgesetzt
        </button>
        <button type="button" className={GHOST_BUTTON} disabled={busy} onClick={() => send({ action: 'dismiss', topicId: topic.id })}>
          Nicht relevant
        </button>
        {canHandOver && !topic.handedOverAt && (
          <button type="button" className={SECONDARY_BUTTON} disabled={busy} onClick={() => send({ action: 'handover', topicId: topic.id })}>
            <PersonCheck className="h-4 w-4" aria-hidden="true" />
            An Ihre Betreuung übergeben
          </button>
        )}
        {topic.handedOverAt && (
          <span className="text-12 text-muted">Am {formatDate(topic.handedOverAt)} an Ihre Betreuung übergeben</span>
        )}
      </div>
      <Note text={note} />
      <Examples topic={topic} />
    </li>
  );
}

function EffectStats({ topic }: { topic: FragenKreislaufTopic }) {
  const effect = topic.effect!;
  const trend = effect.siteTrendPercent;
  const comparison = trendNote(effect);
  return (
    <>
      <p className="mt-2 text-12 text-muted">Je 30 Tage vor und nach dem {formatDate(effect.since)}</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        {effect.stats.map((stat) => (
          <div key={stat.label} className="rounded-md bg-section-alt px-3 py-2.5">
            <p className="text-12 text-muted">{stat.label}</p>
            <p className="mt-0.5 text-20 font-semibold tabular-nums text-heading">
              {formatNumber(stat.before)} → {formatNumber(stat.after)}
            </p>
            <p className={cn('text-12', stat.good ? 'text-[#047857] dark:text-[#34d399]' : 'text-[#C2672A] dark:text-[#F4A261]')}>{stat.note}</p>
          </div>
        ))}
        {trend !== null && (
          <div className="rounded-md bg-section-alt px-3 py-2.5">
            <p className="text-12 text-muted">Zum Vergleich: übrige Website</p>
            <p className="mt-0.5 text-20 font-semibold tabular-nums text-heading">
              {trend > 0 ? '+' : trend < 0 ? '−' : '±'}
              {formatNumber(Math.abs(trend))} %
            </p>
            {comparison && <p className="text-12 text-muted">{comparison}</p>}
          </div>
        )}
      </div>
    </>
  );
}

export function DoneTopicCard({ topic, run }: { topic: FragenKreislaufTopic; run: RunAction }) {
  const { busy, note, send } = useAction(run);
  const since = topic.implemented?.since ?? topic.effect?.since;
  return (
    <li className="rounded-lg border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CategoryBadge category={topic.category} />
        {since && (
          <span className="inline-flex items-center gap-1.5 text-12 font-medium text-[#047857] dark:text-[#34d399]">
            <CheckCircleFill className="h-3.5 w-3.5" aria-hidden="true" />
            Umgesetzt am {formatDate(since)}
          </span>
        )}
      </div>
      <Quote text={topic.chatQuote} />
      {topic.effect ? (
        <EffectStats topic={topic} />
      ) : (
        topic.implemented && (
          <p className="mt-2 text-13 text-body">
            Ab <strong className="text-heading">{formatDate(topic.implemented.firstResultsAt)}</strong> sehen Sie hier, ob die Frage im Chat
            seltener kommt und ob mehr Menschen über Google zu Ihnen finden.
          </p>
        )
      )}
      <div className="mt-3">
        <button type="button" className={LINK_BUTTON} disabled={busy} onClick={() => send({ action: 'reopen', topicId: topic.id })}>
          Zurücknehmen
        </button>
      </div>
      <Note text={note} />
    </li>
  );
}

export function HiddenTopics({ topics, run }: { topics: FragenKreislaufTopic[]; run: RunAction }) {
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  if (topics.length === 0) return null;
  async function restore(topicId: string) {
    setBusyId(topicId);
    setNote(await run({ action: 'restore', topicId }));
    setBusyId(null);
  }
  return (
    <div className="mt-6">
      <button type="button" className={cn(LINK_BUTTON, 'inline-flex items-center gap-1 text-13')} aria-expanded={open} onClick={() => setOpen(!open)}>
        Ausgeblendet · {topics.length} {topics.length === 1 ? 'Thema' : 'Themen'}
        <ChevronDown className={cn('h-3 w-3 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && (
        <ul className="mt-2 divide-y divide-border-subtle rounded-lg border border-border">
          {topics.map((topic) => (
            <li key={topic.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0 truncate text-13 text-body">„{topic.chatQuote}“</span>
              <button type="button" className={cn(LINK_BUTTON, 'inline-flex flex-shrink-0 items-center gap-1')} disabled={busyId === topic.id} onClick={() => restore(topic.id)}>
                <ArrowCounterclockwise className="h-3 w-3" aria-hidden="true" />
                Wieder anzeigen
              </button>
            </li>
          ))}
        </ul>
      )}
      <Note text={note} />
    </div>
  );
}
