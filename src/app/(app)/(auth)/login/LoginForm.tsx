// src/app/(app)/(auth)/login/LoginForm.tsx
'use client';

import { getSession, signIn } from 'next-auth/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { startAuthentication } from '@simplewebauthn/browser';
import { Eye, EyeSlash, Fingerprint, Lock } from 'react-bootstrap-icons';
import ThemeSwitch from '@/components/ThemeSwitch';
import { CodeInput } from '@/components/ui/CodeInput';
import { Spinner } from '@/components/ui/Spinner';
import { passkeyErrorMessage } from '@/lib/passkeys/client-messages';
import { usePasskeySupport } from '@/lib/passkeys/use-passkey-support';

interface LoginFormProps {
  callbackUrl?: string;
  /** Landingpage mit geöffnetem Formular „Zugang anfragen“ */
  accessRequestHref?: string;
}

export default function LoginForm({ callbackUrl = '/', accessRequestHref }: LoginFormProps) {
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [successAnsprache, setSuccessAnsprache] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  // Zweiter Schritt bei aktiver Zwei-Faktor-Anmeldung
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState('');
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);
  // Passkey-Button nur, wenn der Browser Passkeys kann (erst nach dem Laden bekannt).
  const passkeySupported = usePasskeySupport();

  const switchCodeType = () => {
    setUseRecoveryCode((current) => !current);
    setCode('');
    setError('');
  };

  const handleEmailChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (error) setError('');
    setNeedsCode(false);
    setUseRecoveryCode(false);
    setCode('');
    setEmail(e.target.value);
  };

  const handlePasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (error) setError('');
    setPassword(e.target.value);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitLogin(code);
  };

  // Der Code kommt als Argument, damit das automatische Absenden nach der sechsten Ziffer
  // nicht den noch alten State-Wert schickt.
  const submitLogin = async (codeValue: string) => {
    if (isLoading) return;
    setError('');
    setIsLoading(true);

    const result = await signIn('credentials', {
      redirect: false,
      callbackUrl,
      email,
      password,
      ...(needsCode ? { code: codeValue } : {}),
    });

    if (result?.error) {
      setIsLoading(false);
      if (result.code === 'totp_invalid') setCode('');
      if (result.code === 'totp_required') {
        setNeedsCode(true);
        return;
      }
      setError(result.code === 'locked'
        ? 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.'
        : result.code === 'totp_invalid'
          ? 'Der Code stimmt nicht oder wurde schon benutzt.'
          : 'E-Mail oder Passwort ist falsch.');
    } else {
      await showSuccess();
    }
  };

  const showSuccess = async () => {
    const session = await getSession();
    setSuccessAnsprache(session?.user?.ansprache?.trim() || '');
    setIsSuccess(true);

    setTimeout(() => {
      router.push(callbackUrl);
      router.refresh();
    }, 3000);
  };

  // Anmeldung mit Passkey: ersetzt Passwort und Code, eine E-Mail braucht es nicht.
  const loginWithPasskey = async () => {
    if (isLoading) return;
    setError('');
    setIsLoading(true);
    try {
      const optionsResponse = await fetch('/api/passkey/login-options', { method: 'POST', cache: 'no-store' });
      const optionsJSON = await optionsResponse.json().catch(() => ({}));
      if (!optionsResponse.ok) throw new Error(optionsJSON.message || 'Die Anmeldung mit Passkey ist gerade nicht möglich.');
      const assertion = await startAuthentication({ optionsJSON });
      const result = await signIn('passkey', {
        redirect: false,
        callbackUrl,
        response: JSON.stringify(assertion),
      });
      if (result?.error) {
        setIsLoading(false);
        setError(result.code === 'locked'
          ? 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.'
          : result.code === 'passkey_unavailable'
            ? 'Die Anmeldung mit Passkey ist noch nicht freigeschaltet.'
            : 'Dieser Passkey ist nicht (mehr) gültig. Bitte mit Passwort anmelden.');
        return;
      }
      await showSuccess();
    } catch (err) {
      setIsLoading(false);
      setError(passkeyErrorMessage(err, 'login'));
    }
  };

  const rowClasses =
    'flex min-h-11 items-center gap-3 border-b border-border-subtle px-4 last:border-b-0 focus-within:bg-surface-secondary';
  const fieldClasses =
    'h-11 min-w-0 flex-1 bg-transparent text-15 text-heading placeholder:text-placeholder focus:outline-none disabled:opacity-60';

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center bg-page px-4 py-16">
      <div className="absolute right-4 top-4">
        <ThemeSwitch />
      </div>
      <div className="w-full max-w-[360px]">
        {!isSuccess ? (
          <>
            <div className="mb-8 flex flex-col items-center text-center">
              <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-[11px] bg-accent-solid text-18 font-bold text-white" aria-hidden="true">
                DP
              </span>
              <h1 className="text-23 font-bold tracking-[-0.02em] text-heading">Willkommen zurück</h1>
              <p className="mt-1 text-14 text-muted">Ihre aktuellen Daten warten bereits.</p>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <div className="overflow-hidden rounded-container border border-border bg-surface">
                <div className={rowClasses}>
                  <label htmlFor="login-email" className="w-[72px] flex-shrink-0 text-14 text-heading">E-Mail</label>
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={handleEmailChange}
                    className={fieldClasses}
                    placeholder="name@firma.de"
                    disabled={isLoading || isSuccess}
                  />
                </div>
                <div className={rowClasses}>
                  <label htmlFor="login-password" className="w-[72px] flex-shrink-0 text-14 text-heading">Passwort</label>
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={handlePasswordChange}
                    className={fieldClasses}
                    placeholder="Passwort"
                    disabled={isLoading || isSuccess}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="-mr-2 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-control text-muted transition-colors duration-150 ease-out hover:bg-fill hover:text-heading"
                    disabled={isLoading || isSuccess}
                    aria-label={showPassword ? 'Passwort ausblenden' : 'Passwort anzeigen'}
                  >
                    {showPassword ? <EyeSlash size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                  </button>
                </div>
              </div>

              {needsCode && (
                <div className="flex flex-col gap-2 rounded-container border border-border bg-surface px-4 py-4">
                  <label htmlFor="login-code" className="text-14 font-semibold text-heading">
                    {useRecoveryCode ? 'Wiederherstellungscode' : 'Bestätigungscode'}
                  </label>
                  {useRecoveryCode ? (
                    <input
                      id="login-code"
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      autoFocus
                      required
                      value={code}
                      onChange={(e) => { if (error) setError(''); setCode(e.target.value); }}
                      className="h-11 w-full rounded-control border border-border-strong bg-surface-secondary px-3 font-mono text-[16px] tracking-wider text-heading placeholder:text-placeholder focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:opacity-60"
                      placeholder="XXXXX-XXXXX"
                      aria-describedby="login-code-hint"
                      disabled={isLoading || isSuccess}
                    />
                  ) : (
                    <CodeInput
                      id="login-code"
                      value={code}
                      onChange={(next) => { if (error) setError(''); setCode(next); }}
                      onComplete={(full) => { void submitLogin(full); }}
                      autoFocus
                      invalid={Boolean(error)}
                      aria-describedby="login-code-hint"
                      disabled={isLoading || isSuccess}
                    />
                  )}
                  <p id="login-code-hint" className="text-13 text-muted">
                    {useRecoveryCode
                      ? 'Einen der Codes, die Sie beim Einrichten gespeichert haben. Jeder funktioniert einmal.'
                      : 'Den 6-stelligen Code aus Ihrer Authenticator-App eingeben.'}
                  </p>
                  <button
                    type="button"
                    onClick={switchCodeType}
                    className="self-start text-left text-13 text-accent hover:underline disabled:opacity-60"
                    disabled={isLoading || isSuccess}
                  >
                    {useRecoveryCode ? 'Code aus der App verwenden' : 'Kein Zugriff auf die App? Wiederherstellungscode verwenden'}
                  </button>
                </div>
              )}

              {error && <p className="text-13 text-danger" role="alert">{error}</p>}

              {!needsCode && (
                <p className="-mt-1 text-right text-13">
                  <Link href="/login/passwort-vergessen" className="text-accent hover:underline">Passwort vergessen?</Link>
                </p>
              )}

              <button
                type="submit"
                className="flex h-9 w-full items-center justify-center gap-2 rounded-control bg-accent-solid px-4 text-14 font-semibold text-white transition-opacity duration-150 ease-out hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60"
                disabled={isLoading || isSuccess}
              >
                {isLoading && <Spinner size={14} className="" />}
                {isLoading ? 'Prüfe Daten …' : 'Anmelden'}
              </button>
              {passkeySupported && !needsCode && (
                <>
                  <div className="flex items-center gap-3 text-13 text-muted" aria-hidden="true">
                    <span className="h-px flex-1 bg-border-subtle" />
                    oder
                    <span className="h-px flex-1 bg-border-subtle" />
                  </div>
                  <button
                    type="button"
                    onClick={() => void loginWithPasskey()}
                    className="flex h-9 w-full items-center justify-center gap-2 rounded-control border border-border bg-surface px-4 text-14 font-semibold text-heading transition-colors duration-150 ease-out hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60"
                    disabled={isLoading || isSuccess}
                  >
                    <Fingerprint size={15} aria-hidden="true" />
                    Mit Passkey anmelden
                  </button>
                </>
              )}
              <p className="flex items-center justify-center gap-1.5 text-13 text-muted">
                <Lock size={11} aria-hidden="true" />
                Sichere Verbindung
              </p>
            </form>
            {accessRequestHref && (
              <p className="mt-8 text-center text-14 text-muted">
                Noch kein Konto?{' '}
                <a href={accessRequestHref} className="font-semibold text-accent hover:underline">Zugang anfragen</a>
              </p>
            )}
          </>
        ) : (
          <div className="flex min-h-[360px] flex-col items-center justify-center text-center" role="status" aria-live="polite">
            <Spinner size={28} />
            <h1 className="mt-5 text-23 font-bold tracking-[-0.02em] text-heading">
              Login erfolgreich{successAnsprache ? `, ${successAnsprache}` : ''}
            </h1>
            <p className="mt-1 text-14 text-muted">Daten werden initialisiert, Sie werden gleich weitergeleitet.</p>
          </div>
        )}
      </div>
    </div>
  );
}
