// src/app/(app)/admin/LogoManager.tsx
'use client';

import { useState, FormEvent } from 'react';
import useSWR, { mutate } from 'swr';
import { PencilSquare, Trash } from 'react-bootstrap-icons';
import { GroupedSection } from '@/components/ui/GroupedList';
import { Button, IconButton } from '@/components/ui/Button';
import { Field, inputClasses } from '@/components/ui/Field';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Spinner } from '@/components/ui/Spinner';
import { LOGO_DARK_MODE_OPTIONS, type LogoDarkMode } from '@/lib/mandant-logo';
import { THEME_DEFAULT_COLORS } from '@/lib/theme';

interface MandantLogo {
  mandant_id: string;
  logo_url: string;
  logo_url_dark: string | null;
  dark_mode: LogoDarkMode;
  updated_at: string;
}

const fetcher = (url: string) => fetch(url).then(res => {
  if (!res.ok) throw new Error('Daten konnten nicht geladen werden');
  return res.json();
});

const EMPTY_FORM = { mandantId: '', logoUrl: '', logoUrlDark: '', darkMode: 'original' as LogoDarkMode };

// Logo so, wie es in der Sidebar erscheint: auf heller und auf dunkler Sidebar.
function LogoPreview({ url, darkUrl, darkMode, size = 'md' }: { url: string; darkUrl: string | null; darkMode: LogoDarkMode; size?: 'sm' | 'md' }) {
  const box = size === 'sm' ? 'h-9 w-28 px-2' : 'h-14 w-44 px-3';
  const img = size === 'sm' ? 'h-5' : 'h-[26px]';
  const darkSrc = darkUrl || url;
  const darkImage = !darkUrl && darkMode === 'white' ? 'brightness-0 invert' : '';
  const darkFrame = !darkUrl && darkMode === 'plate' ? 'rounded-md bg-white px-1.5 py-1' : '';
  return (
    <div className="flex gap-2" aria-hidden="true">
      <span className={`flex items-center rounded-lg border border-border-subtle ${box}`} style={{ background: THEME_DEFAULT_COLORS.light.sidebar }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="" className={`${img} w-auto max-w-full object-contain`} />
      </span>
      <span className={`flex items-center rounded-lg ${box}`} style={{ background: THEME_DEFAULT_COLORS.dark.sidebar }}>
        <span className={`flex max-w-full ${darkFrame}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={darkSrc} alt="" className={`${img} w-auto max-w-full object-contain ${darkImage}`} />
        </span>
      </span>
    </div>
  );
}

export default function LogoManager() {
  const { data: logos, error, isLoading } = useSWR<MandantLogo[]>('/api/admin/logos', fetcher);

  const [form, setForm] = useState(EMPTY_FORM);
  const [isEditing, setIsEditing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  const setField = <K extends keyof typeof EMPTY_FORM>(key: K, value: (typeof EMPTY_FORM)[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const isValidUrl = (value: string) => /^https?:\/\/\S+$/.test(value);
  const hasDarkUrl = form.logoUrlDark.trim() !== '';
  const showPreview = isValidUrl(form.logoUrl) && (!hasDarkUrl || isValidUrl(form.logoUrlDark.trim()));

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setIsEditing(false);
  };

  const startEdit = (logo: MandantLogo) => {
    setForm({ mandantId: logo.mandant_id, logoUrl: logo.logo_url, logoUrlDark: logo.logo_url_dark ?? '', darkMode: logo.dark_mode });
    setIsEditing(true);
    setMessage({ type: '', text: '' });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setMessage({ type: '', text: '' });

    try {
      const response = await fetch('/api/admin/logos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mandant_id: form.mandantId,
          logo_url: form.logoUrl,
          logo_url_dark: form.logoUrlDark.trim() || null,
          dark_mode: form.darkMode,
        }),
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || 'Speichern fehlgeschlagen');
      }

      setMessage({ type: 'success', text: 'Logo gespeichert. Angemeldete Nutzer sehen es nach spätestens 5 Minuten.' });
      resetForm();
      mutate('/api/admin/logos'); // SWR-Cache neu laden
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Ein Fehler ist aufgetreten' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (mandant_id: string) => {
    if (!window.confirm(`Möchten Sie das Logo für "${mandant_id}" wirklich löschen?`)) {
      return;
    }

    setMessage({ type: '', text: '' });
    try {
      const response = await fetch('/api/admin/logos', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mandant_id }),
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || 'Löschen fehlgeschlagen');
      }

      setMessage({ type: 'success', text: 'Logo gelöscht' });
      if (form.mandantId === mandant_id) resetForm();
      mutate('/api/admin/logos');
    } catch (err) {
       setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Ein Fehler ist aufgetreten' });
    }
  };

  const modeDescription = LOGO_DARK_MODE_OPTIONS.find((option) => option.value === form.darkMode)?.description;

  return (
    <div className="flex flex-col gap-[22px]">
      <GroupedSection title="Mandanten-Logos" help="Logo je Label für Sidebar und Berichte. Berichte nutzen immer das normale Logo.">
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 px-[18px] py-4">
          <Field label="Mandant-ID (Label)" htmlFor="logo-mandant">
            <input
              id="logo-mandant"
              type="text"
              value={form.mandantId}
              onChange={(e) => setField('mandantId', e.target.value)}
              placeholder="max-online"
              required
              readOnly={isEditing}
              className={`${inputClasses} ${isEditing ? 'text-muted' : ''}`}
            />
          </Field>
          <Field label="Logo-URL (https://…)" htmlFor="logo-url">
            <input
              id="logo-url"
              type="url"
              value={form.logoUrl}
              onChange={(e) => setField('logoUrl', e.target.value)}
              placeholder="https://beispiel.com/logo.png"
              required
              className={inputClasses}
            />
          </Field>
          <Field
            label="Logo für den Dunkelmodus (optional)"
            htmlFor="logo-url-dark"
            hint="Helle oder negative Variante des Logos. Ist sie gesetzt, erscheint sie im Dunkelmodus statt des normalen Logos."
          >
            <input
              id="logo-url-dark"
              type="url"
              value={form.logoUrlDark}
              onChange={(e) => setField('logoUrlDark', e.target.value)}
              placeholder="https://beispiel.com/logo-hell.png"
              className={inputClasses}
            />
          </Field>
          {!hasDarkUrl && (
            <div>
              <p className="mb-1.5 text-14 font-medium text-heading">Ohne eigenes Dunkel-Logo</p>
              <SegmentedControl
                label="Darstellung im Dunkelmodus"
                options={LOGO_DARK_MODE_OPTIONS}
                value={form.darkMode}
                onChange={(value) => setField('darkMode', value)}
              />
              {modeDescription && <p className="mt-1.5 text-13 text-muted">{modeDescription}</p>}
            </div>
          )}
          {showPreview && (
            <div>
              <p className="mb-1.5 text-14 font-medium text-heading">Vorschau in der Sidebar, hell und dunkel</p>
              <LogoPreview url={form.logoUrl} darkUrl={hasDarkUrl ? form.logoUrlDark.trim() : null} darkMode={form.darkMode} />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Spinner size={14} className="" />}
              {isSubmitting ? 'Wird gespeichert …' : isEditing ? 'Änderungen speichern' : 'Logo speichern'}
            </Button>
            {isEditing && (
              <Button variant="plain" onClick={resetForm} disabled={isSubmitting}>
                Abbrechen
              </Button>
            )}
            {message.text && (
              <p role="status" className={`text-13 ${message.type === 'error' ? 'text-danger' : 'text-success'}`}>
                {message.text}
              </p>
            )}
          </div>
        </form>
      </GroupedSection>

      <GroupedSection title="Vorhandene Logos">
        <div className="max-h-96 overflow-y-auto">
          {isLoading && <p className="px-[18px] py-3 text-14 text-muted">Logos werden geladen …</p>}
          {error && <p className="px-[18px] py-3 text-14 text-danger">Fehler beim Laden der Logos.</p>}
          {logos && logos.length === 0 && <p className="px-[18px] py-3 text-14 text-muted">Keine Logos konfiguriert.</p>}
          {logos?.map(logo => (
            <div key={logo.mandant_id} className="flex min-h-11 flex-wrap items-center justify-between gap-3 border-b border-border-subtle px-[18px] py-2.5 last:border-b-0">
              <div className="min-w-0 flex-1">
                <p className="truncate text-15 font-semibold text-heading">{logo.mandant_id}</p>
                <p className="truncate text-13 text-muted">
                  Dunkel: {logo.logo_url_dark ? 'eigenes Logo' : LOGO_DARK_MODE_OPTIONS.find((o) => o.value === logo.dark_mode)?.label}
                </p>
              </div>
              <LogoPreview url={logo.logo_url} darkUrl={logo.logo_url_dark} darkMode={logo.dark_mode} size="sm" />
              <div className="flex gap-0.5">
                <IconButton label={`Logo für ${logo.mandant_id} bearbeiten`} onClick={() => startEdit(logo)}>
                  <PencilSquare size={15} aria-hidden="true" />
                </IconButton>
                <IconButton label={`Logo für ${logo.mandant_id} löschen`} onClick={() => handleDelete(logo.mandant_id)} className="text-danger hover:text-danger">
                  <Trash size={16} aria-hidden="true" />
                </IconButton>
              </div>
            </div>
          ))}
        </div>
      </GroupedSection>
    </div>
  );
}
