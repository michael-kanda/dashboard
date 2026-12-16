// src/components/TechAlertSettings.tsx
// E-Mail-Benachrichtigung des Technik-Wächters ein-/ausschalten und Empfänger festlegen.
// Für Kunden (Kontoseite „Benachrichtigungen“) und Admins (Projekt bearbeiten, Tab Dashboard).
'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck } from 'react-bootstrap-icons';
import { Toggle } from '@/components/ui/Toggle';

interface Settings {
  enabled: boolean;
  hasDomain: boolean;
  recipients: string[];
  loginEmail: string | null;
  optedOut: string[];
  hasStaff: boolean;
}

const buttonClass = 'rounded-control border border-border px-3 py-1.5 text-sm text-body hover:bg-surface-secondary disabled:opacity-50';

export default function TechAlertSettings({ projectId, audience }: { projectId: string; audience: 'customer' | 'admin' }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const isAdmin = audience === 'admin';

  const apply = (body: Settings) => {
    setSettings(body);
    setText(body.recipients.join('\n'));
  };

  useEffect(() => {
    let active = true;
    fetch(`/api/projects/${projectId}/tech-alert`)
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!active) return;
        if (!response.ok) { setMessage(body.message || 'Einstellungen nicht lesbar'); return; }
        apply(body);
      })
      .catch(() => active && setMessage('Einstellungen nicht lesbar'));
    return () => { active = false; };
  }, [projectId]);

  const patch = async (payload: Record<string, unknown>, success?: string) => {
    setBusy(true);
    setMessage('');
    const response = await fetch(`/api/projects/${projectId}/tech-alert`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => null);
    const body = await response?.json().catch(() => ({}));
    if (response?.ok) {
      apply(body);
      if (success) setMessage(success);
    } else {
      setMessage(body?.message || 'Speichern fehlgeschlagen');
    }
    setBusy(false);
  };

  const sendTest = async () => {
    setBusy(true);
    setMessage('');
    const response = await fetch(`/api/projects/${projectId}/tech-alert`, { method: 'POST' }).catch(() => null);
    const body = await response?.json().catch(() => ({}));
    setMessage(body?.message || (response?.ok ? 'Gesendet.' : 'Versand fehlgeschlagen'));
    setBusy(false);
  };

  const saved = settings?.recipients.join('\n') ?? '';
  const changed = text.trim() !== saved;
  const fieldId = `tech-alert-recipients-${projectId}`;

  return (
    <fieldset id="technik-waechter-mail" className="mt-8 scroll-mt-20">
      <legend className="dp-section-title">
        <ShieldCheck className="text-muted" size={16} />
        Technik-Wächter per E-Mail
      </legend>
      <div className="flex items-start justify-between gap-4">
        <p className="text-sm text-muted">
          {isAdmin
            ? 'E-Mail an den Kunden, wenn die tägliche Prüfung ein neues Problem findet (Website nicht erreichbar, Zertifikat läuft ab, Google ausgesperrt, Besucherzählung ausgefallen). Eine Erinnerung nach 7 Tagen, eine Entwarnung, wenn es behoben ist. Zugewiesene Betreuer bekommen die E-Mail immer, auch wenn der Schalter aus ist.'
            : 'Wir prüfen Ihre Website jeden Morgen. Findet die Prüfung ein Problem, etwa weil Ihre Website nicht erreichbar ist oder Google sie nicht mehr lesen kann, bekommen Sie eine E-Mail mit einer kurzen Anleitung. Ist es behoben, sagen wir Ihnen auch das.'}
        </p>
        <Toggle
          checked={settings?.enabled === true}
          onChange={(next) => patch({ enabled: next }, next ? 'Benachrichtigung eingeschaltet.' : 'Benachrichtigung ausgeschaltet.')}
          label="Technik-Wächter per E-Mail"
          disabled={busy || !settings}
        />
      </div>

      {settings && !settings.hasDomain && (
        <p className="mt-3 text-sm text-muted">Für dieses Projekt ist keine Website-Adresse eingetragen, deshalb wird noch nichts geprüft.</p>
      )}

      {settings && (
        <div className="mt-4">
          <label htmlFor={fieldId} className="dp-label">Empfänger</label>
          <textarea
            id={fieldId}
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={Math.min(6, Math.max(2, text.split('\n').length + 1))}
            placeholder={settings.loginEmail ?? 'name@firma.at'}
            className="dp-field mt-1 font-mono text-sm"
            disabled={busy}
          />
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted">
              Eine Adresse pro Zeile, höchstens 10.
              {settings.loginEmail && <> Leer lassen: Die E-Mail geht an {settings.loginEmail}.</>}
              {settings.optedOut.length > 0 && (
                <> Abgemeldet: {settings.optedOut.join(', ')}.{!isAdmin && ' Einschalten oder Speichern meldet wieder an.'}</>
              )}
            </span>
            <button
              type="button"
              onClick={() => patch({ recipients: text }, 'Empfänger gespeichert.')}
              disabled={busy || !changed}
              className={buttonClass}
            >
              Empfänger speichern
            </button>
          </div>
          {!isAdmin && settings.hasStaff && (
            <p className="mt-3 text-xs text-muted">Ihre Betreuung bei DataPeak wird bei Problemen ebenfalls benachrichtigt.</p>
          )}
        </div>
      )}

      {isAdmin && settings && (
        <div className="mt-4">
          <button type="button" onClick={sendTest} disabled={busy || !settings.hasDomain} className={buttonClass}>
            Test-E-Mail an mich senden
          </button>
        </div>
      )}
      {message && <p className="mt-2 text-sm text-muted" role="status">{message}</p>}
    </fieldset>
  );
}
