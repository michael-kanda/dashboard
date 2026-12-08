// src/app/(app)/admin/edit/[id]/sections/MonthlyReportSection.tsx
// Monatsbericht per E-Mail: Schalter (speichert sofort), Empfänger mit weiteren Adressen,
// Testversand an die eigene Adresse, Sofortversand an alle Empfänger und letzte Versände.
// Eigene API (/api/projects/[id]/monthly-report), unabhängig vom Formular.
'use client';

import { useEffect, useState } from 'react';
import { Envelope } from 'react-bootstrap-icons';
import { Toggle } from '@/components/ui/Toggle';

interface Run { period: string; status: string; recipient_count: number }
interface Recipients { fixed: string[]; extra: string[]; optedOut: string[] }
interface SentNow { at: string; count: number | null }

const STATUS_LABEL: Record<string, string> = {
  sent: 'gesendet',
  no_data: 'keine Daten',
  no_recipients: 'alle Empfänger abgemeldet',
  failed: 'fehlgeschlagen',
};

const dateTime = new Intl.DateTimeFormat('de-AT', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const buttonClass = 'rounded-control border border-border px-3 py-1.5 text-sm text-body hover:bg-surface-secondary disabled:opacity-50';

export default function MonthlyReportSection({ projectId }: { projectId: string }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [recipients, setRecipients] = useState<Recipients | null>(null);
  const [extraText, setExtraText] = useState('');
  const [sentNow, setSentNow] = useState<SentNow | null>(null);
  const [confirmNow, setConfirmNow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const applyRecipients = (value: unknown) => {
    if (!value || typeof value !== 'object') return;
    const next = value as Recipients;
    setRecipients(next);
    setExtraText(next.extra.join('\n'));
  };

  useEffect(() => {
    let active = true;
    fetch(`/api/projects/${projectId}/monthly-report`)
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!active) return;
        if (!response.ok) { setMessage(body.message || 'Status nicht lesbar'); return; }
        setEnabled(body.enabled === true);
        setRuns(Array.isArray(body.runs) ? body.runs : []);
        applyRecipients(body.recipients);
        setSentNow(body.sentNow ?? null);
      })
      .catch(() => active && setMessage('Status nicht lesbar'));
    return () => { active = false; };
  }, [projectId]);

  const patch = async (payload: Record<string, unknown>, success?: string) => {
    setBusy(true);
    setMessage('');
    const response = await fetch(`/api/projects/${projectId}/monthly-report`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => null);
    const body = await response?.json().catch(() => ({}));
    if (response?.ok) {
      setEnabled(body.enabled === true);
      applyRecipients(body.recipients);
      if (success) setMessage(success);
    } else {
      setMessage(body?.message || 'Speichern fehlgeschlagen');
    }
    setBusy(false);
  };

  const send = async (mode: 'test' | 'now') => {
    setBusy(true);
    setMessage('');
    setConfirmNow(false);
    const response = await fetch(`/api/projects/${projectId}/monthly-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode }),
    }).catch(() => null);
    const body = await response?.json().catch(() => ({}));
    if (response?.ok && body?.sentNow) setSentNow(body.sentNow);
    setMessage(body?.message || (response?.ok ? 'Gesendet.' : 'Versand fehlgeschlagen'));
    setBusy(false);
  };

  const savedExtra = recipients?.extra.join('\n') ?? '';
  const extraChanged = extraText.trim() !== savedExtra;
  const active = recipients ? [...recipients.fixed, ...recipients.extra].filter((email) => !recipients.optedOut.includes(email)) : [];

  return (
    <fieldset className="mt-8">
      <legend className="dp-section-title">
        <Envelope className="text-muted" size={16} />
        Monatsbericht per E-Mail
      </legend>
      <div className="flex items-start justify-between gap-4">
        <p className="text-sm text-muted">
          Am 1. jedes Monats gehen die wichtigsten Kennzahlen der letzten 30 Tage mit einer kurzen Erklärung von DataMax
          an die Login-Adresse des Projekts, die zugewiesenen Betreuer und die weiteren Empfänger unten. Jeder Empfänger
          kann sich über den Link in der E-Mail abmelden.
        </p>
        <Toggle
          checked={enabled === true}
          onChange={(next) => patch({ enabled: next })}
          label="Monatsbericht per E-Mail"
          disabled={busy || enabled === null}
        />
      </div>

      {recipients && (
        <div className="mt-4 space-y-3">
          <div>
            <p className="dp-label">Empfänger immer</p>
            <p className="mt-1 text-sm text-body">
              {recipients.fixed.map((email, index) => (
                <span key={email}>
                  {index > 0 && ', '}
                  {email}
                  {recipients.optedOut.includes(email) && <span className="text-muted"> (abgemeldet)</span>}
                </span>
              ))}
            </p>
          </div>
          <div>
            <label htmlFor={`monthly-report-extra-${projectId}`} className="dp-label">Weitere Empfänger</label>
            <textarea
              id={`monthly-report-extra-${projectId}`}
              value={extraText}
              onChange={(event) => setExtraText(event.target.value)}
              rows={Math.min(6, Math.max(2, extraText.split('\n').length + 1))}
              placeholder={'chefin@firma.at\nmarketing@firma.at'}
              className="dp-field mt-1 font-mono text-sm"
              disabled={busy}
            />
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted">
                Eine Adresse pro Zeile, höchstens 10.
                {recipients.extra.some((email) => recipients.optedOut.includes(email)) && (
                  <> Abgemeldet: {recipients.extra.filter((email) => recipients.optedOut.includes(email)).join(', ')}.</>
                )}
              </span>
              <button
                type="button"
                onClick={() => patch({ recipients: extraText }, 'Empfänger gespeichert.')}
                disabled={busy || !extraChanged}
                className={buttonClass}
              >
                Empfänger speichern
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => send('test')} disabled={busy} className={buttonClass}>
          Testbericht an mich senden
        </button>
        {confirmNow ? (
          <span className="flex flex-wrap items-center gap-2 text-sm text-body">
            Bericht jetzt an {active.length} Empfänger senden?
            <button
              type="button"
              onClick={() => send('now')}
              disabled={busy}
              className="rounded-control bg-accent-solid px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              Ja, senden
            </button>
            <button type="button" onClick={() => setConfirmNow(false)} disabled={busy} className={buttonClass}>
              Abbrechen
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmNow(true)}
            disabled={busy || active.length === 0 || extraChanged}
            title={extraChanged ? 'Erst die Empfänger speichern' : undefined}
            className={buttonClass}
          >
            Jetzt an alle senden
          </button>
        )}
      </div>
      {(runs.length > 0 || sentNow) && (
        <p className="mt-2 text-xs text-muted">
          {runs.length > 0 && (
            <>Monatlich: {runs.map((run) => `${run.period} ${STATUS_LABEL[run.status] ?? run.status}${run.status === 'sent' ? ` (${run.recipient_count})` : ''}`).join(' · ')}</>
          )}
          {runs.length > 0 && sentNow && ' · '}
          {sentNow && <>Zuletzt sofort gesendet: {dateTime.format(new Date(sentNow.at))}{sentNow.count ? ` (${sentNow.count})` : ''}</>}
        </p>
      )}
      {message && <p className="mt-2 text-sm text-muted" role="status">{message}</p>}
    </fieldset>
  );
}
