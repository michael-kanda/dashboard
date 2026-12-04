// src/components/CharlotteWidget.tsx
// Charlotte-Chatbot (fragcharlotte.at): Zahlen aus dem Snapshot, Fragen ohne Antwort per eigenem Abruf.
// Die Fragetexte gelten immer für die letzten 30 Tage, unabhängig vom gewählten Zeitraum.
'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  charlotteAssistantName,
  type CharlotteDashboardData,
  type CharlotteQuestionGroup,
  type CharlotteQuestions,
  type CharlotteQuestionsResponse,
} from '@/lib/charlotte/types';
import GoogleCleanUnderline from '@/components/ui/GoogleCleanUnderline';
import { formatReportingPeriod } from '@/lib/reporting-period';
import { cn } from '@/lib/utils';

interface CharlotteWidgetProps {
  data: CharlotteDashboardData;
  projectId?: string;
  /** false in der Gastansicht: nur Zahlen, keine Fragetexte */
  canSeeQuestions: boolean;
  isAdmin: boolean;
  reportingPeriod?: { from: string; to: string };
}

const COLORS = { answered: '#10b981', noContext: '#f59e0b' };
const SHOWN_GROUPS = 8;

const fetcher = async (url: string): Promise<CharlotteQuestionsResponse> => {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
};

function formatNumber(value: number) {
  return value.toLocaleString('de-AT');
}

function formatDay(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('de-AT', { day: '2-digit', month: '2-digit' });
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2.5">
      <p className="text-12 text-muted leading-snug">{label}</p>
      <p className="mt-0.5 text-20 font-semibold text-heading tabular-nums">{value}</p>
      {hint && <p className="text-12 text-muted leading-snug">{hint}</p>}
    </div>
  );
}

function QuestionList({ groups, emptyText }: { groups: CharlotteQuestionGroup[]; emptyText: string }) {
  if (groups.length === 0) return <p className="text-sm text-muted italic py-2">{emptyText}</p>;
  return (
    <ol className="flex flex-col">
      {groups.slice(0, SHOWN_GROUPS).map((group, index) => (
        <li key={`${group.text}-${index}`} className="flex items-start gap-2.5 px-1.5 py-1.5 rounded-md hover:bg-surface-tertiary/60">
          <span className="w-4 flex-shrink-0 pt-0.5 text-right text-xs text-muted tabular-nums">{index + 1}</span>
          <span className="flex-1 min-w-0">
            <span className="block text-14 text-body break-words">{group.text}</span>
            {(group.pages.length > 0 || group.lastAt) && (
              <span className="block text-12 text-muted truncate">
                {group.pages.length > 0 ? `gefragt auf ${group.pages.join(', ')}` : ''}
                {group.pages.length > 0 && group.lastAt ? ' · ' : ''}
                {group.lastAt ? `zuletzt ${formatDay(group.lastAt)}` : ''}
              </span>
            )}
          </span>
          <span className="flex-shrink-0 text-14 font-medium text-heading tabular-nums">
            {formatNumber(group.count)}×
          </span>
        </li>
      ))}
    </ol>
  );
}

interface QuestionsContext {
  /** Zahl der Kachel „Ohne Antwort“, wenn ihr Zeitraum dem der Liste entspricht; sonst null */
  recentUnanswered: number | null;
  /** Gewählter Zeitraum ist länger als die 30 Tage der Liste */
  longerPeriod: boolean;
}

/** Ein Satz für Laien, warum die Liste weniger Fragen zeigt als die Kachel */
function unansweredNote(listTotal: number, ctx: QuestionsContext): string | null {
  const missing = ctx.recentUnanswered === null ? 0 : ctx.recentUnanswered - listTotal;
  const parts: string[] = [];
  if (missing > 0) {
    parts.push(
      missing === 1
        ? 'Eine weitere Frage aus den letzten 30 Tagen wurde in Charlotte schon gelöscht. Sie zählt oben mit, steht hier aber nicht mehr.'
        : `${formatNumber(missing)} weitere Fragen aus den letzten 30 Tagen wurden in Charlotte schon gelöscht. Sie zählen oben mit, stehen hier aber nicht mehr.`,
    );
  }
  if (ctx.longerPeriod) parts.push('Die Zahlen oben gelten für den ganzen gewählten Zeitraum, die Liste zeigt nur die letzten 30 Tage.');
  return parts.length ? parts.join(' ') : null;
}

function QuestionsSection({
  questions,
  feedbackEnabled,
  ctx,
}: {
  questions: CharlotteQuestions;
  feedbackEnabled: boolean;
  ctx: QuestionsContext;
}) {
  const [tab, setTab] = useState<'unanswered' | 'unhelpful'>('unanswered');
  const list = tab === 'unanswered' ? questions.unanswered : questions.unhelpful;
  const note = tab === 'unanswered' ? unansweredNote(questions.unanswered.total, ctx) : null;
  const tabs = [
    { key: 'unanswered' as const, label: 'Noch offen', total: questions.unanswered.total },
    ...(feedbackEnabled ? [{ key: 'unhelpful' as const, label: 'Nicht hilfreich', total: questions.unhelpful.total }] : []),
  ];
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div role="tablist" aria-label="Fragen" className="inline-flex rounded-md border border-border p-0.5">
          {tabs.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              onClick={() => setTab(item.key)}
              className={cn(
                'px-2.5 py-1 text-12 rounded transition-colors',
                tab === item.key ? 'bg-surface-tertiary text-heading font-medium' : 'text-muted hover:text-body',
              )}
            >
              {item.label} <span className="tabular-nums">({formatNumber(item.total)})</span>
            </button>
          ))}
        </div>
        <p className="text-12 text-muted">Letzte {questions.days} Tage · persönliche Angaben unkenntlich gemacht</p>
      </div>
      <QuestionList
        groups={list.groups}
        emptyText={tab === 'unanswered' ? 'Keine offenen Fragen in den letzten 30 Tagen.' : 'Keine Antwort als „nicht hilfreich“ markiert.'}
      />
      {note && <p className="mt-2 text-12 text-muted">{note}</p>}
      {list.groups.length > SHOWN_GROUPS && (
        <p className="mt-1 text-12 text-muted">
          {list.groups.length - SHOWN_GROUPS} weitere Themen im Charlotte-Dashboard unter „Fragen ohne Antwort“.
        </p>
      )}
    </div>
  );
}

function RemoteQuestions({ projectId, feedbackEnabled, ctx }: { projectId: string; feedbackEnabled: boolean; ctx: QuestionsContext }) {
  const { data, error, isLoading } = useSWR(
    `/api/projects/${projectId}/charlotte-questions`,
    fetcher,
    { revalidateOnFocus: false },
  );
  if (isLoading) return <p className="text-sm text-muted py-2">Fragen werden geladen …</p>;
  if (error || !data) return <p className="text-sm text-muted py-2">Die Fragen konnten nicht geladen werden.</p>;
  if (data.status === 'available') return <QuestionsSection questions={data.questions} feedbackEnabled={feedbackEnabled} ctx={ctx} />;
  if (data.status === 'not_linked') return <p className="text-sm text-muted py-2">Keine Freigabe für Fragetexte.</p>;
  return <p className="text-sm text-muted py-2">{('message' in data && data.message) || 'Fragen derzeit nicht verfügbar.'}</p>;
}

function WidgetHeader({ title, meta, gradientId }: { title: string; meta?: string; gradientId: string }) {
  return (
    <div className="mb-4">
      <h3 className="widget-title text-heading">{title}</h3>
      <GoogleCleanUnderline id={gradientId} />
      {meta && <p className="widget-meta mt-2 text-muted">{meta}</p>}
    </div>
  );
}

export default function CharlotteWidget({ data, projectId, canSeeQuestions, isAdmin, reportingPeriod }: CharlotteWidgetProps) {
  // Zeitraum des Dashboards, sonst der Zeitraum der gelieferten Charlotte-Tageswerte
  const ownPeriod = data.daily.length > 0
    ? { from: data.daily[0].date, to: data.daily[data.daily.length - 1].date }
    : undefined;
  const period = formatReportingPeriod(reportingPeriod ?? ownPeriod);
  const assistant = charlotteAssistantName(data);
  const title = `${assistant} – Fragen an den Chatbot`;

  if (data.status !== 'available') {
    // Kunden sehen bei fehlender Freigabe nichts Technisches; Admins bekommen die Anleitung.
    if (!isAdmin) return null;
    return (
      <section className="dashboard-widget-surface rounded-lg p-4 sm:p-6" aria-label={title}>
        <WidgetHeader title={title} gradientId="google-clean-gradient-charlotte-hint" />
        {data.status === 'not_linked' ? (
          <p className="mt-2 text-14 text-body">
            Charlotte gibt für den Bot <code>{data.tenantId}</code> keine Daten frei. Im Charlotte-Dashboard unter
            „Einbindung → DataPeak-Dashboard“ diese Projekt-ID eintragen: <code>{projectId}</code>
          </p>
        ) : (
          <p className="mt-2 text-14 text-body">
            Charlotte ist gerade nicht erreichbar oder die Anbindung ist nicht eingerichtet (CHARLOTTE_API_TOKEN).
          </p>
        )}
      </section>
    );
  }

  const { totals } = data;
  // Für die Erklärung unter der Liste: Gilt der Zeitraum für rund 30 Tage wie die Liste, nennt sie genau
  // die sichtbare Differenz „Kachel minus Liste“; bei längeren Zeiträumen nur den Hinweis auf die 30 Tage.
  const longerPeriod = data.daily.length > 31;
  const questionsCtx: QuestionsContext = {
    recentUnanswered: data.daily.length > 0 && !longerPeriod ? totals.noContext : null,
    longerPeriod,
  };
  const chartData = data.daily.map((point) => ({
    date: point.date,
    answered: point.answered,
    noContext: point.noContext,
  }));

  return (
    <section className="dashboard-widget-surface rounded-lg p-4 sm:p-6" aria-label={title}>
      <WidgetHeader
        title={title}
        meta={`Quelle ${assistant}${period ? ` · ${period}` : ''}`}
        gradientId="google-clean-gradient-charlotte"
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Fragen" value={formatNumber(totals.messages)} hint={totals.conversations ? `in ${formatNumber(totals.conversations)} Gesprächen` : undefined} />
        <Tile label="Beantwortet" value={totals.answeredRate === null ? '–' : `${totals.answeredRate.toLocaleString('de-AT')} %`} hint="der Sachfragen" />
        <Tile label="Ohne Antwort" value={formatNumber(totals.noContext)} hint="konnte der Chatbot nicht beantworten" />
        {data.feedbackEnabled !== false
          ? <Tile label="Nicht hilfreich" value={formatNumber(totals.unhelpful)} hint={`${formatNumber(totals.helpful)}× hilfreich`} />
          : <Tile label="Gespräche" value={formatNumber(totals.conversations)} />}
      </div>

      {chartData.some((point) => point.answered || point.noContext) && (
        <div className="mt-4 h-40" aria-hidden="true">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 4, right: 4, bottom: 0, left: -16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--dp-chart-grid)" vertical={false} />
              <XAxis dataKey="date" tickFormatter={formatDay} tick={{ fontSize: 11, fill: 'var(--dp-chart-text)' }} minTickGap={24} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--dp-chart-text)' }} width={40} />
              <Tooltip
                labelFormatter={(value) => new Date(String(value)).toLocaleDateString('de-AT')}
                contentStyle={{ backgroundColor: 'var(--dp-chart-tooltip-bg)', border: '1px solid var(--dp-chart-tooltip-border)', borderRadius: '8px', fontSize: '13px', color: 'var(--dp-chart-tooltip-text)' }}
              />
              <Area type="monotone" dataKey="answered" name="Beantwortet" stackId="q" stroke={COLORS.answered} fill={COLORS.answered} fillOpacity={0.25} />
              <Area type="monotone" dataKey="noContext" name="Ohne Antwort" stackId="q" stroke={COLORS.noContext} fill={COLORS.noContext} fillOpacity={0.35} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}

      {canSeeQuestions && (
        <div className="mt-5 border-t border-border pt-4">
          {data.demoQuestions
            ? <QuestionsSection questions={data.demoQuestions} feedbackEnabled={data.feedbackEnabled !== false} ctx={questionsCtx} />
            : projectId
              ? <RemoteQuestions projectId={projectId} feedbackEnabled={data.feedbackEnabled !== false} ctx={questionsCtx} />
              : null}
        </div>
      )}
    </section>
  );
}
