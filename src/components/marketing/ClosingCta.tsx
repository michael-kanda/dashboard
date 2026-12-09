// src/components/marketing/ClosingCta.tsx
// Abschluss der Landingpage: Karte mit Text links und Dashboard-Ausschnitt „Abschlüsse & Anfragen“ rechts.
// Die Grafik nutzt Design-Tokens und passt sich hell und dunkel an.
import { Download } from 'react-bootstrap-icons';
import { HANDBOOK_FILENAME, HANDBOOK_META, HANDBOOK_PATH } from '@/lib/handbook';
import AccessRequestButton from './AccessRequestButton';

// Zahlen wie in der Demo (30 Tage): Abschlüsse je Art, pro Woche und die Klicks auf Telefon oder E-Mail
const GOALS = [
  { label: 'Formular-Anfrage', value: 41, delta: '+17 %' },
  { label: 'Terminbuchung', value: 12, delta: '+20 %' },
];
const WEEKS = [9, 11, 10, 13, 10];
const WEEKS_BEFORE = [8, 9, 9, 10, 9];

function DashboardSnippet() {
  const maxGoal = Math.max(...GOALS.map((goal) => goal.value));
  const maxWeek = Math.max(...WEEKS, ...WEEKS_BEFORE);
  return (
    <div className="h-full w-full rounded-tl-[14px] border-l border-t border-border bg-surface p-4" aria-hidden="true">
      <div className="mb-4 flex gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full bg-dot-off" />
        <span className="h-2.5 w-2.5 rounded-full bg-dot-off" />
        <span className="h-2.5 w-2.5 rounded-full bg-dot-off" />
      </div>
      <p className="text-13 font-semibold text-heading">Abschlüsse &amp; Anfragen</p>
      <div className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-end gap-5">
        <div>
          <p className="flex items-baseline gap-2">
            <span className="text-[34px] font-bold leading-none tracking-[-0.02em] text-heading">53</span>
            <span className="text-13 font-semibold text-success">+18 %</span>
          </p>
          <p className="mt-1 text-11 text-muted">Anfragen und Buchungen</p>
        </div>
        <div className="flex h-14 items-end gap-1.5">
          {WEEKS.map((value, index) => (
            <div key={index} className="flex h-full flex-1 items-end gap-0.5">
              <span className="flex-1 rounded-t-[3px] bg-fill" style={{ height: `${(WEEKS_BEFORE[index] / maxWeek) * 100}%` }} />
              <span className="flex-1 rounded-t-[3px]" style={{ height: `${(value / maxWeek) * 100}%`, backgroundColor: 'var(--dp-accent)' }} />
            </div>
          ))}
        </div>
      </div>
      <div className="mt-4 space-y-2">
        {GOALS.map((goal) => (
          <div key={goal.label} className="rounded-[10px] bg-fill px-3 py-2">
            <div className="flex items-baseline justify-between gap-2 text-13">
              <span className="text-body">{goal.label}</span>
              <span>
                <span className="font-semibold text-heading">{goal.value}</span>{' '}
                <span className="text-11 font-semibold text-success">{goal.delta}</span>
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface">
              <div className="h-full rounded-full" style={{ width: `${(goal.value / maxGoal) * 100}%`, backgroundColor: 'var(--dp-accent)' }} />
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-11 text-muted">Dazu 64 Klicks auf Telefon oder E-Mail</p>
    </div>
  );
}

export default function ClosingCta({ demoHref }: { demoHref: string }) {
  return (
    <section className="px-4 pb-24 sm:px-6">
      <div className="dp-reveal mx-auto grid max-w-[1120px] overflow-hidden rounded-[24px] border border-border bg-surface-secondary md:grid-cols-2">
        <div className="px-6 py-12 sm:px-12">
          <p className="mb-3 flex items-center gap-3 text-12 font-semibold uppercase tracking-[0.08em] text-accent">
            <span className="h-px w-6 bg-accent" aria-hidden="true" />
            Demo
          </p>
          <h2 className="text-[calc(clamp(30px,4.2vw,44px)*var(--dp-fs-heading))] font-bold leading-[1.08] tracking-[-0.025em] text-heading">Sehen Sie selbst<span className="text-accent">.</span></h2>
          <p className="mt-4 max-w-[440px] text-17 leading-[1.55] text-body">
            Die Demo zeigt das DataPeak-Dashboard mit Beispieldaten, ohne Anmeldung. Für Ihr eigenes Projekt fragen Sie einfach einen Zugang an.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a
              href={demoHref}
              target="_blank"
              rel="noopener"
              className="inline-flex h-11 items-center gap-2 rounded-full bg-accent-solid px-6 text-15 font-semibold text-white transition-opacity duration-150 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Live Demo
            </a>
            <AccessRequestButton source="abschluss" className="inline-flex h-11 items-center rounded-full border border-border-strong px-6 text-15 font-semibold text-heading transition-colors duration-150 hover:bg-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" />
          </div>
          <a
            href={HANDBOOK_PATH}
            download={HANDBOOK_FILENAME}
            className="dp-underline-host mt-6 inline-flex items-start gap-2 text-15 font-medium text-accent focus-visible:outline-none"
          >
            <Download size={15} aria-hidden="true" className="mt-[3px] flex-shrink-0" />
            {/* Text in einem Element, sonst wird jedes Wortstück zur eigenen Flex-Spalte */}
            <span>
              <span className="dp-underline">Handbuch herunterladen</span> <span className="whitespace-nowrap text-muted">({HANDBOOK_META})</span>
            </span>
          </a>
        </div>
        <div className="hidden items-end pl-6 pt-10 md:flex">
          <DashboardSnippet />
        </div>
      </div>
    </section>
  );
}
