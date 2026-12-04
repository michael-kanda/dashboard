// src/components/fragen-kreislauf/TopicDetails.tsx
// Aufgeklappter Bereich eines Themas: Vorschlag, Stand, Wirkung und die Aktionen dazu.
// In der Demo lösen die Knöpfe nichts aus, sondern sagen, was passieren würde.
'use client';

import { useState } from 'react';
import { ArrowRight } from 'react-bootstrap-icons';
import type { FragenKreislaufLandingpageOption, FragenKreislaufTopic } from '@/lib/fragen-kreislauf/types';
import { cn } from '@/lib/utils';
import { PRIMARY_BUTTON, SECONDARY_BUTTON, SectionLabel, formatDate, type RunAction } from './parts';

interface DetailsContext {
  isDemo: boolean;
  isAdmin: boolean;
  run?: RunAction;
  landingpages?: FragenKreislaufLandingpageOption[];
}

function ActionButton({
  label,
  demoNote,
  ctx,
  onRun,
  primary = true,
}: {
  label: string;
  demoNote: string;
  ctx: DetailsContext;
  onRun?: (run: RunAction) => Promise<string | null>;
  primary?: boolean;
}) {
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function handleClick() {
    if (ctx.isDemo || !ctx.run || !onRun) {
      setNote(`In der Demo passiert nichts. ${demoNote}`);
      return;
    }
    setBusy(true);
    setNote(await onRun(ctx.run));
    setBusy(false);
  }
  return (
    <span className="flex flex-col items-start gap-2">
      <button type="button" onClick={handleClick} disabled={busy} className={primary ? PRIMARY_BUTTON : SECONDARY_BUTTON}>
        {busy ? 'Wird gespeichert …' : label}
        {primary && !busy && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
      </button>
      {note && (
        <span role="status" className="text-12 text-muted">
          {note}
        </span>
      )}
    </span>
  );
}

function FreigabeLink({ ctx }: { ctx: DetailsContext }) {
  if (ctx.isDemo) {
    return <ActionButton label="Entwurf ansehen und freigeben" demoNote="Im Dashboard öffnet sich hier die Freigabe." ctx={ctx} />;
  }
  return (
    <a href={ctx.isAdmin ? '/admin/redaktionsplan' : '/dashboard/freigabe'} className={PRIMARY_BUTTON}>
      Entwurf ansehen und freigeben
      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
    </a>
  );
}

/** Nur für Admins: Landingpage aus der Freigabe zuordnen und Veröffentlichungstag setzen */
function AdminControls({ topic, ctx }: { topic: FragenKreislaufTopic; ctx: DetailsContext }) {
  const publishedAt = topic.online?.since ?? topic.effect?.since ?? '';
  const [date, setDate] = useState(publishedAt);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (ctx.isDemo || !ctx.isAdmin || !ctx.run || !ctx.landingpages) return null;
  const run = ctx.run;

  async function send(action: Parameters<RunAction>[0]) {
    setBusy(true);
    setNote(await run(action));
    setBusy(false);
  }

  const fieldClass = 'h-9 rounded-md border border-border bg-surface px-2 text-13 text-heading disabled:opacity-60';
  return (
    <div className="mt-4 rounded-lg border border-dashed border-border px-3 py-3">
      <SectionLabel>Für Admins</SectionLabel>
      <div className="mt-2 flex flex-wrap items-end gap-x-4 gap-y-3">
        <label className="flex flex-col gap-1 text-12 text-muted">
          Landingpage aus der Freigabe
          <select
            className={cn(fieldClass, 'max-w-[320px]')}
            value={topic.landingpageId ?? ''}
            disabled={busy}
            onChange={(event) =>
              send({ action: 'link', topicId: topic.id, landingpageId: event.target.value ? Number(event.target.value) : null })
            }
          >
            <option value="">Keine zugeordnet</option>
            {ctx.landingpages.map((page) => (
              <option key={page.id} value={page.id}>
                {page.title} · {page.status || 'ohne Status'}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-12 text-muted">
          Online seit
          <input type="date" className={fieldClass} value={date} disabled={busy} onChange={(event) => setDate(event.target.value)} />
        </label>
        <button
          type="button"
          className={SECONDARY_BUTTON}
          disabled={busy || !date || date === publishedAt}
          onClick={() => send({ action: 'publish', topicId: topic.id, publishedAt: date })}
        >
          Datum speichern
        </button>
        {publishedAt && (
          <button
            type="button"
            className="text-12 text-accent hover:underline disabled:opacity-60"
            disabled={busy}
            onClick={() => send({ action: 'publish', topicId: topic.id, publishedAt: null })}
          >
            Zurücknehmen
          </button>
        )}
      </div>
      <p className="mt-2 text-12 text-muted">
        Wird eine zugeordnete Landingpage freigegeben, gilt sie ab diesem Tag als online. Ein neues Datum setzt die Wirkungsmessung neu auf.
      </p>
      {note && (
        <p role="status" className="mt-1 text-12 text-[#C2672A] dark:text-[#F4A261]">
          {note}
        </p>
      )}
    </div>
  );
}

const dismiss = (topic: FragenKreislaufTopic) => (run: RunAction) => run({ action: 'dismiss', topicId: topic.id });

function KurzDetails({ topic, ctx }: { topic: FragenKreislaufTopic; ctx: DetailsContext }) {
  const text =
    topic.kurzReason === 'seite-vorhanden'
      ? `Dazu gibt es schon eine Seite, die bei Google gut gefunden wird (${topic.page.label}). Damit die Frage im Chat nicht offen bleibt, gehört die Antwort ins Wissen von Charlotte, am besten mit einem Verweis auf diese Seite.`
      : 'Bei Google wird danach kaum gesucht, eine eigene Seite lohnt sich nicht. Ein, zwei Sätze im Wissen von Charlotte reichen, damit die Frage im Chat beantwortet wird.';
  return (
    <div>
      <p className="text-13 text-body">{text}</p>
      <div className="mt-3">
        <ActionButton
          label="Als erledigt markieren"
          demoNote="Im Dashboard verschwindet das Thema aus der Liste. Taucht die Frage wieder auf, kommt es zurück."
          ctx={ctx}
          onRun={dismiss(topic)}
          primary={false}
        />
      </div>
    </div>
  );
}

function BriefDetails({ topic, ctx }: { topic: FragenKreislaufTopic; ctx: DetailsContext }) {
  const brief = topic.brief!;
  return (
    <div>
      <SectionLabel>Vorschlag für die neue Seite</SectionLabel>
      <dl className="mt-2 grid gap-x-6 gap-y-2 text-13 sm:grid-cols-2">
        <div>
          <dt className="text-muted">Haupt-Keyword</dt>
          <dd className="text-heading">{brief.keyword}</dd>
        </div>
        {brief.url && (
          <div>
            <dt className="text-muted">Seite</dt>
            <dd className="break-words text-heading">{brief.url}</dd>
          </div>
        )}
        <div>
          <dt className="text-muted">Fragen aus dem Chat, wörtlich</dt>
          <dd>
            <ul className="mt-0.5 list-disc pl-4 text-body">
              {brief.chatQuestions.map((question) => <li key={question}>{question}</li>)}
            </ul>
          </dd>
        </div>
        {brief.queries.length > 0 && (
          <div>
            <dt className="text-muted">Suchanfragen bei Google</dt>
            <dd>
              <ul className="mt-0.5 list-disc pl-4 text-body">
                {brief.queries.map((query) => <li key={query}>{query}</li>)}
              </ul>
            </dd>
          </div>
        )}
      </dl>
      <div className="mt-4 flex flex-wrap items-start gap-x-3 gap-y-2">
        <ActionButton
          label="An Ihre Betreuung übergeben"
          demoNote="Im Dashboard geht der Vorschlag per E-Mail an Ihre Betreuung."
          ctx={ctx}
          onRun={async (run) => (await run({ action: 'handover', topicId: topic.id })) ?? 'Übergeben. Ihre Betreuung hat eine E-Mail bekommen.'}
        />
        <ActionButton
          label="Nicht relevant"
          demoNote="Im Dashboard verschwindet das Thema aus der Liste."
          ctx={ctx}
          onRun={dismiss(topic)}
          primary={false}
        />
      </div>
      <p className="mt-2 text-12 text-muted">Der Text kommt zur Freigabe zu Ihnen, bevor er online geht.</p>
    </div>
  );
}

function EffectDetails({ topic }: { topic: FragenKreislaufTopic }) {
  const effect = topic.effect!;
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
                <td
                  className={cn(
                    'px-3 py-2 text-right font-medium tabular-nums',
                    row.good ? 'text-[#047857] dark:text-[#34d399]' : 'text-[#C2672A] dark:text-[#F4A261]',
                  )}
                >
                  {row.change}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {trend !== null && (
        <p className="mt-2 text-12 text-muted">
          Zum Vergleich: Die übrigen Seiten der Website haben im selben Zeitraum{' '}
          {trend === 0 ? 'gleich viele Klicks bekommen' : `${Math.abs(trend).toLocaleString('de-AT')} % Klicks ${trend < 0 ? 'verloren' : 'gewonnen'}`}.
        </p>
      )}
    </div>
  );
}

function StageDetails({ topic, ctx }: { topic: FragenKreislaufTopic; ctx: DetailsContext }) {
  if (topic.effect) return <EffectDetails topic={topic} />;
  if (topic.online) {
    return (
      <p className="text-13 text-body">
        Google braucht meist zwei bis vier Wochen, bis eine neue Seite stabil gefunden wird. Ab{' '}
        <strong className="text-heading">{formatDate(topic.online.firstResultsAt)}</strong> vergleicht DataPeak hier automatisch je 30
        Tage vorher und nachher: Fragen im Chat, Klicks und Position bei Google.
      </p>
    );
  }
  if (topic.draft) {
    return (
      <div>
        <p className="text-13 text-body">
          Der Entwurf „{topic.draft.title}“ wartet unter „Freigabe“ auf Sie. Sobald Sie ihn freigeben, misst DataPeak automatisch, ob
          die Frage im Chat seltener wird.
        </p>
        <div className="mt-3">
          <FreigabeLink ctx={ctx} />
        </div>
      </div>
    );
  }
  if (topic.potential === 'kurz' && topic.stage === 'erkannt') return <KurzDetails topic={topic} ctx={ctx} />;
  if (topic.brief) return <BriefDetails topic={topic} ctx={ctx} />;
  if (topic.stage === 'beauftragt') {
    return (
      <p className="text-13 text-body">
        {topic.handedOverAt ? `Am ${formatDate(topic.handedOverAt)} an Ihre Betreuung übergeben. ` : ''}
        Ihre Betreuung schreibt die Seite. Der Entwurf kommt unter „Freigabe“ zu Ihnen, bevor er online geht.
      </p>
    );
  }
  return null;
}

export default function TopicDetails({ topic, ...ctx }: DetailsContext & { topic: FragenKreislaufTopic }) {
  return (
    <>
      <StageDetails topic={topic} ctx={ctx} />
      {!(topic.stage === 'erkannt' && topic.potential === 'kurz') && <AdminControls topic={topic} ctx={ctx} />}
    </>
  );
}
