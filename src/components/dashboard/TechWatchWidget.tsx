// src/components/dashboard/TechWatchWidget.tsx
// Technik-Wächter: tägliche Prüfung der Website als Ampel-Liste. Läuft alles, ist es eine schmale
// Zeile zum Aufklappen; bei Hinweisen und Problemen ist die Liste offen.
'use client';

import { useState } from 'react';
import { ChevronDown, ShieldCheck } from 'react-bootstrap-icons';
import { Button } from '@/components/ui/Button';
import { StatusDot, StatusPill, type StatusTone } from '@/components/ui/Status';
import type { TechWatchTone, TechWatchView } from '@/lib/tech-watch/view';

const DOT: Record<TechWatchTone, 'success' | 'warning' | 'danger' | 'off'> = {
  success: 'success',
  warning: 'warning',
  danger: 'danger',
  neutral: 'off',
};

const PILL: Record<TechWatchTone, StatusTone> = {
  success: 'success',
  warning: 'warning',
  danger: 'danger',
  neutral: 'neutral',
};

interface TechWatchWidgetProps {
  view: TechWatchView;
  projectId?: string;
  /** „Jetzt prüfen“ anzeigen (Kunde und Admins; nicht in Gast- und Demoansicht) */
  canCheck: boolean;
  isAdmin: boolean;
  /** Einstellungen der E-Mail (Kontoseite oder Admin-Bereich); ohne Wert kein Link */
  settingsHref?: string;
}

export default function TechWatchWidget({ view: initialView, projectId, canCheck, isAdmin, settingsHref }: TechWatchWidgetProps) {
  const [view, setView] = useState(initialView);
  const [open, setOpen] = useState(view.state === 'ready' && view.tone !== 'success' && view.tone !== 'neutral');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  // Ohne Domain gibt es nichts zu prüfen; nur Admins sehen den Hinweis zum Eintragen.
  if (view.state === 'no_domain' && !isAdmin) return null;

  const checkNow = async () => {
    if (!projectId) return;
    setBusy(true);
    setMessage('');
    const response = await fetch(`/api/projects/${projectId}/tech-checks`, { method: 'POST' }).catch(() => null);
    const body = await response?.json().catch(() => ({}));
    setBusy(false);
    if (!response?.ok || !body?.view) {
      setMessage(body?.message || 'Die Prüfung hat nicht geklappt. Bitte versuchen Sie es später noch einmal.');
      return;
    }
    setView(body.view);
    setOpen(true);
  };

  const checkButton = canCheck && projectId && view.state !== 'no_domain' && (
    <Button variant="tonal" size="sm" onClick={checkNow} disabled={busy} className="print:hidden">
      {busy ? 'Wird geprüft …' : 'Jetzt prüfen'}
    </Button>
  );

  return (
    <div id="section-technik" className="mt-8 scroll-mt-20 print:hidden">
      <div className="dashboard-widget-surface rounded-lg p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {view.state === 'ready' ? (
            <button
              type="button"
              onClick={() => setOpen((value) => !value)}
              aria-expanded={open}
              aria-controls="technik-waechter-liste"
              className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <ShieldCheck size={16} aria-hidden="true" className="flex-shrink-0 text-accent" />
              <span className="widget-section-title text-heading">Technik-Wächter</span>
              <StatusPill tone={PILL[view.tone]}>{view.summary}</StatusPill>
              {view.checkedLabel && <span className="widget-meta hidden text-muted sm:inline">· {view.checkedLabel}</span>}
              <ChevronDown
                size={14}
                aria-hidden="true"
                className={`ml-1 flex-shrink-0 text-muted transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
              />
            </button>
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <ShieldCheck size={16} aria-hidden="true" className="flex-shrink-0 text-accent" />
              <span className="widget-section-title text-heading">Technik-Wächter</span>
            </div>
          )}
          {checkButton}
        </div>

        {busy && (
          <p className="mt-2 text-14 text-muted" role="status">
            Wir prüfen Ihre Website gerade. Das dauert meist unter einer Minute.
          </p>
        )}
        {message && <p className="mt-2 text-14 text-danger" role="alert">{message}</p>}

        {view.state === 'no_domain' && (
          <p className="mt-2 text-14 text-muted">
            Für dieses Projekt ist keine Website-Adresse eingetragen. Ohne Adresse kann der Technik-Wächter nichts prüfen.
          </p>
        )}

        {view.state === 'pending' && (
          <p className="mt-2 text-14 text-muted">
            Wir prüfen jeden Morgen, ob Ihre Website erreichbar ist und Google sie lesen kann. Die erste Prüfung folgt morgen früh.
          </p>
        )}

        {view.state === 'ready' && open && (
          <ul id="technik-waechter-liste" className="mt-3 divide-y divide-border">
            {view.checkedLabel && <li className="pb-2 text-13 text-muted sm:hidden">{view.checkedLabel}</li>}
            {view.items.map((item) => (
              <li key={item.key} className="py-2.5">
                <StatusDot tone={DOT[item.tone]}>
                  <span><span className="font-semibold text-heading">{item.label}:</span> {item.headline}</span>
                </StatusDot>
                {item.text && <p className="mt-1 pl-[15px] text-13 text-body">{item.text}</p>}
                {item.urls && item.urls.length > 0 && (
                  <ul className="mt-1 space-y-0.5 pl-[15px]">
                    {item.urls.map((entry) => (
                      <li key={entry.url} className="text-13 text-muted break-all">
                        {entry.url} <span className="whitespace-nowrap">({entry.label})</span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
            {view.passed.length > 0 && (
              <li className="py-2.5 text-14 text-body">
                <span className="font-semibold text-success" aria-hidden="true">✓</span>{' '}
                <span className="font-semibold text-heading">
                  {view.items.length > 0 ? 'Alle weiteren Prüfungen erfolgreich' : 'Alle Prüfungen erfolgreich'}:
                </span>{' '}
                {view.passed.join(' · ')}
              </li>
            )}
          </ul>
        )}

        {settingsHref && view.alertsEnabled === false && view.state !== 'no_domain' && (view.state === 'pending' || open) && (
          <p className="mt-3 text-13 text-muted print:hidden">
            <a href={settingsHref} className="font-medium text-accent hover:underline">
              {isAdmin ? 'E-Mail an den Kunden einschalten' : 'Bei Problemen eine E-Mail bekommen'}
            </a>
            {isAdmin ? ' · Betreuer bekommen sie immer.' : ''}
          </p>
        )}
      </div>
    </div>
  );
}
