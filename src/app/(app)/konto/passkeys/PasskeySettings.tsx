// src/app/(app)/konto/passkeys/PasskeySettings.tsx
'use client';

import { useCallback, useEffect, useState } from 'react';
import { startRegistration } from '@simplewebauthn/browser';
import { CloudCheck, Fingerprint, Phone, Trash } from 'react-bootstrap-icons';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { passkeyErrorMessage } from '@/lib/passkeys/client-messages';
import { usePasskeySupport } from '@/lib/passkeys/use-passkey-support';

interface PasskeyItem {
  id: string;
  name: string;
  synced: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

interface Status {
  available: boolean;
  allowed: boolean;
  passkeys: PasskeyItem[];
}

const cardClasses = 'rounded-container border border-border bg-surface p-6';
const dateFormat = new Intl.DateTimeFormat('de-AT', { day: '2-digit', month: '2-digit', year: 'numeric' });

async function request(method: 'GET' | 'POST' | 'DELETE', body?: Record<string, unknown>, query = '') {
  const response = await fetch(`/api/account/passkeys${query}`, {
    method,
    cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.message || `HTTP ${response.status}`);
  return result;
}

export default function PasskeySettings() {
  const [status, setStatus] = useState<Status | null>(null);
  const supported = usePasskeySupport();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const applyLoaded = useCallback((loaded: Status | { error: string }) => {
    if ('error' in loaded) setError(loaded.error);
    else setStatus(loaded);
    setLoading(false);
  }, []);

  const load = useCallback(
    () => request('GET').then((result: Status) => result, (err: unknown) => ({ error: err instanceof Error ? err.message : 'Fehler beim Laden' })),
    [],
  );

  useEffect(() => {
    void load().then(applyLoaded);
  }, [load, applyLoaded]);

  const addPasskey = async () => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const optionsJSON = await request('POST', { action: 'options' });
      const response = await startRegistration({ optionsJSON });
      const result = await request('POST', { action: 'verify', response });
      setNotice(`Passkey „${result.name}“ eingerichtet. Ab jetzt können Sie sich damit anmelden.`);
      applyLoaded(await load());
    } catch (err) {
      setError(passkeyErrorMessage(err, 'register'));
    } finally {
      setBusy(false);
    }
  };

  const removePasskey = async (item: PasskeyItem) => {
    if (!window.confirm(`Passkey „${item.name}“ entfernen? Mit diesem Gerät ist dann keine Anmeldung per Passkey mehr möglich.`)) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await request('DELETE', undefined, `?id=${encodeURIComponent(item.id)}`);
      setNotice(`Passkey „${item.name}“ entfernt.`);
      applyLoaded(await load());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Entfernen fehlgeschlagen');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className={cardClasses}><Spinner size={20} /></div>;
  }

  const messages = (
    <>
      {error && <p className="mt-3 text-13 text-danger" role="alert">{error}</p>}
      {notice && <p className="mt-3 text-13 text-success" role="status">{notice}</p>}
    </>
  );

  if (!status?.available) {
    return (
      <div className={cardClasses}>
        <p className="text-14 text-muted">Die Anmeldung mit Passkey ist auf diesem System noch nicht freigeschaltet.</p>
        {messages}
      </div>
    );
  }

  const passkeys = status.passkeys;

  return (
    <div className="flex flex-col gap-4">
      <div className={cardClasses}>
        <h2 className="flex items-center gap-2 text-17 font-semibold text-heading">
          <Fingerprint size={18} aria-hidden="true" />
          {passkeys.length > 0 ? `${passkeys.length === 1 ? '1 Passkey' : `${passkeys.length} Passkeys`} eingerichtet` : 'Noch kein Passkey eingerichtet'}
        </h2>
        <p className="mt-2 text-14 text-muted">
          Mit einem Passkey melden Sie sich ohne Passwort und ohne Code an: Sie bestätigen einfach mit Fingerabdruck, Gesicht oder der PIN Ihres Geräts.
          Passwort und Zwei-Faktor-Anmeldung bleiben als Ausweg erhalten, falls ein Gerät verloren geht.
        </p>

        {passkeys.length > 0 && (
          <ul className="mt-4 divide-y divide-border-subtle rounded-control border border-border">
            {passkeys.map((item) => (
              <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-control bg-surface-secondary text-muted" aria-hidden="true">
                  {item.synced ? <CloudCheck size={16} /> : <Phone size={16} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-14 font-medium text-heading">{item.name}</p>
                  <p className="text-13 text-muted">
                    Eingerichtet am {dateFormat.format(new Date(item.createdAt))}
                    {' · '}
                    {item.lastUsedAt ? `zuletzt benutzt am ${dateFormat.format(new Date(item.lastUsedAt))}` : 'noch nicht benutzt'}
                    {item.synced ? ' · auf Ihren Geräten synchronisiert' : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void removePasskey(item)}
                  disabled={busy}
                  className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-control text-muted transition-colors duration-150 ease-out hover:bg-fill hover:text-danger disabled:opacity-60"
                  aria-label={`Passkey ${item.name} entfernen`}
                >
                  <Trash size={15} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {messages}

        {!supported ? (
          <p className="mt-4 text-14 text-muted">Dieser Browser unterstützt keine Passkeys. Bitte einen aktuellen Browser verwenden.</p>
        ) : !status.allowed ? (
          <p className="mt-4 text-14 text-muted">Im Demo-Zugang lassen sich keine Passkeys einrichten.</p>
        ) : (
          <Button className="mt-4" onClick={() => void addPasskey()} disabled={busy}>
            {busy ? 'Bitte am Gerät bestätigen …' : passkeys.length > 0 ? 'Weiteren Passkey hinzufügen' : 'Passkey einrichten'}
          </Button>
        )}
      </div>

      <div className={cardClasses}>
        <h2 className="text-15 font-semibold text-heading">So funktioniert es</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-14 text-muted">
          <li>Auf „Passkey einrichten“ klicken und am Gerät bestätigen. Das Gerät speichert den Passkey.</li>
          <li>Beim nächsten Mal auf der Anmeldeseite „Mit Passkey anmelden“ wählen.</li>
          <li>Auf iPhone und Mac wird der Passkey über den iCloud-Schlüsselbund geteilt, bei Android über den Google-Passwortmanager.</li>
          <li>Auf einem fremden Computer können Sie den Passkey vom Handy aus nutzen: QR-Code scannen und bestätigen.</li>
        </ul>
      </div>
    </div>
  );
}
