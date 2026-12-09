// src/components/marketing/AccessRequestButton.tsx
// Knopf „Zugang anfragen“ mit zweistufigem Formular in einer Lightbox:
// Schritt 1 Kontakt (Name, E-Mail, Telefon), Schritt 2 Projekt (Website, Sonstiges, Einwilligung).
// Zählt in Vercel Web Analytics: Formular geöffnet, Anfrage gesendet, Senden fehlgeschlagen.
// Nur Herkunft und Fehlerart, nie Eingaben aus dem Formular.
'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { track } from '@vercel/analytics';
import { CheckCircleFill, X } from 'react-bootstrap-icons';
import { Spinner } from '@/components/ui/Spinner';
import { useFocusTrap } from '@/components/ui/useFocusTrap';
import { accessRequestSchema } from '@/lib/access-request';

type FieldName = 'name' | 'email' | 'phone' | 'website' | 'message' | 'consent';
type FieldErrors = Partial<Record<FieldName, string>>;

const EMPTY = { name: '', email: '', phone: '', website: '', message: '', consent: false, fax: '' };
const STEP_ONE: FieldName[] = ['name', 'email', 'phone'];

/** Wo auf der Seite der Knopf sitzt; „direktlink“ = über den Anker geöffnet (Link auf der Login-Seite). */
export type AccessRequestSource = 'hero' | 'abschluss' | 'direktlink';
type SendFailure = 'eingabe' | 'zu_viele' | 'server' | 'verbindung';

/** Eventnamen in Vercel Web Analytics. Nicht umbenennen, sonst reißt die Auswertung ab. */
const EVENT_OPENED = 'Zugangsanfrage Formular';
const EVENT_SENT = 'Zugangsanfrage gesendet';
const EVENT_FAILED = 'Zugangsanfrage Fehler';

function failureFor(status: number): SendFailure {
  if (status === 400) return 'eingabe';
  if (status === 429) return 'zu_viele';
  return 'server';
}

const fieldClasses =
  'dp-field rounded-[10px] border-border px-3.5 text-15 focus:border-accent focus-visible:border-accent aria-[invalid=true]:border-danger';
const primaryButton =
  'inline-flex h-10 items-center gap-2 rounded-full bg-accent-solid px-5 text-15 font-semibold text-white transition-opacity duration-150 hover:opacity-90 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const secondaryButton =
  'inline-flex h-10 items-center rounded-full border border-border-strong px-5 text-15 font-semibold text-heading transition-colors duration-150 hover:bg-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

export default function AccessRequestButton({
  className = '',
  children = 'Zugang anfragen',
  openOnHash,
  source,
}: {
  className?: string;
  children?: React.ReactNode;
  /** Herkunft für die Auswertung in Vercel Web Analytics */
  source: Exclude<AccessRequestSource, 'direktlink'>;
  /** Öffnet das Formular, wenn die Adresse auf diesen Anker endet (etwa /#zugang-anfragen). Nur bei einem Knopf je Seite setzen. */
  openOnHash?: string;
}) {
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [sent, setSent] = useState(false);
  const openedAt = useRef(0);
  /** Herkunft des aktuell offenen Formulars, für das Event beim Absenden */
  const openedFrom = useRef<AccessRequestSource>(source);
  const panelRef = useRef<HTMLDivElement>(null);
  const stepRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    // Anker aus der Adresse nehmen: Neu laden öffnet das Formular nicht erneut, der Link funktioniert wieder.
    if (openOnHash && window.location.hash === `#${openOnHash}`) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    if (sent) {
      setSent(false);
      setValues(EMPTY);
      setStep(1);
    }
    setErrors({});
    setFormError(null);
  }, [sent, openOnHash]);

  useFocusTrap(open, panelRef, close);

  // Seite dahinter nicht mitscrollen lassen
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  // Beim Schrittwechsel das erste Feld des neuen Schritts fokussieren
  useEffect(() => {
    if (!open || sent) return;
    stepRef.current?.querySelector<HTMLElement>('input, textarea')?.focus();
  }, [open, step, sent]);

  const openDialog = () => {
    openedAt.current = Date.now();
    openedFrom.current = source;
    track(EVENT_OPENED, { quelle: source });
    setOpen(true);
  };

  // Direktlink aus dem Dashboard (Login-Seite): Formular sofort öffnen, auch bei späterem Wechsel des Ankers.
  useEffect(() => {
    if (!openOnHash) return;
    const openFromHash = () => {
      if (window.location.hash !== `#${openOnHash}`) return;
      openedAt.current = Date.now();
      openedFrom.current = 'direktlink';
      track(EVENT_OPENED, { quelle: 'direktlink' });
      setOpen(true);
    };
    const timer = window.setTimeout(openFromHash, 0);
    window.addEventListener('hashchange', openFromHash);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('hashchange', openFromHash);
    };
  }, [openOnHash]);

  const update = (name: keyof typeof EMPTY, value: string | boolean) => {
    setValues((current) => ({ ...current, [name]: value }));
    if (errors[name as FieldName]) setErrors((current) => ({ ...current, [name]: undefined }));
  };

  /** Prüft das ganze Formular; liefert die Fehler, auf Wunsch nur die von Schritt 1. */
  const validate = (onlyStepOne: boolean) => {
    const check = accessRequestSchema.safeParse({ ...values, consent: onlyStepOne ? true : values.consent, openedAt: openedAt.current || 1 });
    const next: FieldErrors = {};
    if (!check.success) {
      for (const issue of check.error.issues) {
        const key = String(issue.path[0]) as FieldName;
        if (onlyStepOne && !STEP_ONE.includes(key)) continue;
        if (!next[key]) next[key] = issue.message;
      }
    }
    return next;
  };

  const goNext = () => {
    const next = validate(true);
    setErrors(next);
    if (Object.keys(next).length === 0) setStep(2);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (step === 1) {
      goNext();
      return;
    }
    setFormError(null);
    const next = validate(false);
    if (Object.keys(next).length > 0) {
      setErrors(next);
      if (STEP_ONE.some((key) => next[key])) setStep(1);
      return;
    }

    setIsSending(true);
    try {
      const response = await fetch('/api/zugang-anfragen', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...values, openedAt: openedAt.current }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        track(EVENT_FAILED, { quelle: openedFrom.current, grund: failureFor(response.status) });
        if (data.fieldErrors) {
          setErrors(data.fieldErrors);
          if (STEP_ONE.some((key) => data.fieldErrors[key])) setStep(1);
        }
        setFormError(data.message || 'Die Anfrage konnte nicht gesendet werden.');
        return;
      }
      // Erst nach der Antwort des Servers zählen, nicht schon beim Klick
      track(EVENT_SENT, { quelle: openedFrom.current });
      setSent(true);
    } catch {
      track(EVENT_FAILED, { quelle: openedFrom.current, grund: 'verbindung' });
      setFormError('Keine Verbindung. Bitte versuchen Sie es noch einmal.');
    } finally {
      setIsSending(false);
    }
  };

  const fieldId = (name: string) => `${formId}-${name}`;
  const errorText = (name: FieldName) =>
    errors[name] ? <p id={`${fieldId(name)}-error`} className="mt-1.5 text-13 text-danger">{errors[name]}</p> : null;
  const a11y = (name: FieldName) => ({
    id: fieldId(name),
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby': errors[name] ? `${fieldId(name)}-error` : undefined,
  });
  // Beschriftung nur für Screenreader; sichtbar ist der Platzhalter im Feld
  const label = (name: FieldName, text: string) => <label htmlFor={fieldId(name)} className="sr-only">{text}</label>;

  const progress = step === 1 ? 50 : 100;

  return (
    <>
      <button type="button" onClick={openDialog} className={className}>
        {children}
      </button>

      {open && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          {/* Hintergrund leicht weichgezeichnet und abgedunkelt, damit der Blick beim Formular bleibt */}
          <div className="absolute inset-0 bg-[rgba(0,0,0,0.35)] backdrop-blur-[7px] motion-safe:animate-[dp-fade-in_220ms_ease-out]" onClick={close} aria-hidden="true" />
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${formId}-title`}
            className="relative max-h-[calc(100dvh-32px)] w-full max-w-[520px] overflow-y-auto rounded-[20px] motion-safe:animate-[dp-fade-in_220ms_ease-out] border border-border bg-surface px-6 pb-6 pt-7 shadow-dialog sm:px-8 sm:pb-8 sm:pt-8"
          >
            <button
              type="button"
              onClick={close}
              aria-label="Schließen"
              className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full text-muted transition-colors hover:bg-fill hover:text-heading focus-visible:outline-2 focus-visible:outline-accent sm:right-4 sm:top-4"
            >
              <X size={24} aria-hidden="true" />
            </button>

            <p className="text-12 font-semibold uppercase tracking-[0.18em] text-accent">DataPeak</p>
            <h2 id={`${formId}-title`} className="mt-1.5 text-28 font-bold tracking-[-0.02em] text-heading">
              {sent ? 'Danke für Ihre Anfrage' : 'Zugang anfragen'}
              <span className="text-accent">.</span>
            </h2>

            {sent ? (
              <div className="mt-6 flex flex-col items-center text-center" role="status">
                <CheckCircleFill size={40} className="text-success-bar" aria-hidden="true" />
                <p className="mt-4 text-15 leading-[1.55] text-body">
                  Wir melden uns umgehend bei{' '}
                  <span className="font-semibold text-heading">{values.email}</span>.
                </p>
                <button type="button" onClick={close} className={`${primaryButton} mt-6`}>Schließen</button>
              </div>
            ) : (
              <>
                <p className="mt-2 text-15 leading-[1.55] text-muted">Erzählen Sie uns kurz von Ihrem Projekt.</p>

                <div className="mt-6">
                  <div className="mb-2 flex items-center justify-between text-13 text-body">
                    <span>Schritt {step} von 2 · {step === 1 ? 'Kontakt' : 'Projekt'}</span>
                    <span className="tabular-nums text-muted">{progress} %</span>
                  </div>
                  <div
                    className="h-1.5 overflow-hidden rounded-full bg-fill"
                    role="progressbar"
                    aria-label="Fortschritt"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={progress}
                  >
                    <div className="h-full rounded-full bg-accent-solid transition-[width] duration-300 ease-out" style={{ width: `${progress}%` }} />
                  </div>
                </div>

                <form id={formId} onSubmit={submit} noValidate className="mt-6">
                  <div ref={stepRef} className="space-y-3">
                    {step === 1 ? (
                      <>
                        <div>
                          {label('name', 'Name')}
                          <input {...a11y('name')} type="text" autoComplete="name" placeholder="Name" value={values.name} onChange={(e) => update('name', e.target.value)} className={`${fieldClasses} h-11`} />
                          {errorText('name')}
                        </div>
                        <div>
                          {label('email', 'E-Mail')}
                          <input {...a11y('email')} type="email" autoComplete="email" placeholder="E-Mail" value={values.email} onChange={(e) => update('email', e.target.value)} className={`${fieldClasses} h-11`} />
                          {errorText('email')}
                        </div>
                        <div>
                          {label('phone', 'Telefonnummer (optional)')}
                          <input {...a11y('phone')} type="tel" autoComplete="tel" placeholder="Telefonnummer (optional)" value={values.phone} onChange={(e) => update('phone', e.target.value)} className={`${fieldClasses} h-11`} />
                          {errorText('phone')}
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          {label('website', 'Ihre Website')}
                          <input {...a11y('website')} type="text" inputMode="url" autoComplete="url" placeholder="Ihre Website" value={values.website} onChange={(e) => update('website', e.target.value)} className={`${fieldClasses} h-11`} />
                          {errorText('website')}
                        </div>
                        <div>
                          {label('message', 'Sonstiges (optional)')}
                          <textarea {...a11y('message')} rows={4} placeholder="Sonstiges (optional)" value={values.message} onChange={(e) => update('message', e.target.value)} className={`${fieldClasses} py-2.5`} />
                          {errorText('message')}
                        </div>

                        {/* Für Menschen unsichtbar; Bots füllen es aus. */}
                        <div className="absolute -left-[10000px] h-px w-px overflow-hidden" aria-hidden="true">
                          <label htmlFor={fieldId('fax')}>Dieses Feld bitte leer lassen</label>
                          <input id={fieldId('fax')} type="text" tabIndex={-1} autoComplete="off" value={values.fax} onChange={(e) => update('fax', e.target.value)} />
                        </div>

                        <div className="pt-2">
                          <label className="flex items-start gap-3 text-13 leading-[1.55] text-body">
                            <input
                              type="checkbox"
                              checked={values.consent}
                              onChange={(e) => update('consent', e.target.checked)}
                              aria-invalid={errors.consent ? true : undefined}
                              aria-describedby={errors.consent ? `${fieldId('consent')}-error` : undefined}
                              className="mt-0.5 h-4 w-4 flex-shrink-0 accent-[var(--dp-accent-solid)]"
                            />
                            <span>
                              Ich bin einverstanden, dass meine Angaben zur Bearbeitung der Anfrage verwendet werden. Mehr in der{' '}
                              <a href="/datenschutz" target="_blank" className="text-accent underline-offset-2 hover:underline">Datenschutzerklärung</a>.
                            </span>
                          </label>
                          {errorText('consent')}
                        </div>
                      </>
                    )}
                  </div>

                  {formError && <p className="mt-4 text-13 text-danger" role="alert">{formError}</p>}

                  <div className={`mt-6 flex items-center gap-3 ${step === 1 ? 'justify-end' : 'justify-between'}`}>
                    {step === 2 && (
                      <button type="button" onClick={() => { setStep(1); setFormError(null); }} className={secondaryButton}>
                        Zurück
                      </button>
                    )}
                    <button type="submit" disabled={isSending} className={primaryButton}>
                      {isSending && <Spinner size={14} className="" />}
                      {step === 1 ? 'Weiter' : isSending ? 'Wird gesendet …' : 'Anfrage senden'}
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
