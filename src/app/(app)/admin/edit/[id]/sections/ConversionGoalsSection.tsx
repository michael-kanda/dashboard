// src/app/(app)/admin/edit/[id]/sections/ConversionGoalsSection.tsx
// „Abschlüsse & Anfragen einrichten“: GA4-Ereignisse eines Projekts als Abschluss, Kontakt-Signal
// oder „ignorieren“ zuordnen. Gespeichert wird mit dem Formular (users.conversion_setup).
// Offene Ereignisse werden nicht gespeichert und zählen nicht mit.
'use client';

import { useMemo, useState } from 'react';
import { ArrowClockwise, Plus } from 'react-bootstrap-icons';
import { Button } from '@/components/ui/Button';
import {
  CONVERSION_GROUP_LABELS,
  CONVERSION_PROJECT_TYPE_LABELS,
  GA4_AUTOMATIC_EVENTS,
  suggestEventMapping,
  type ConversionEventGroup,
  type ConversionProjectType,
  type ConversionSetup,
} from '@/lib/conversion-goals';

type RowGroup = ConversionEventGroup | 'open';

interface Row {
  name: string;
  group: RowGroup;
  label: string;
  note?: string;
}

interface ConversionGoalsSectionProps {
  projectId: string;
  /** Gespeicherte Zuordnung beim Öffnen; null = noch nicht eingerichtet. Nach dem Speichern
   * setzt das Formular die Sektion über `key` neu auf. */
  setup: ConversionSetup | null;
  onChange: (setup: ConversionSetup | null) => void;
  /** GA4-Property im Formular eingetragen und Quelle GA4 */
  ga4Ready: boolean;
  isSubmitting: boolean;
}

const PROJECT_TYPES = Object.keys(CONVERSION_PROJECT_TYPE_LABELS) as ConversionProjectType[];
const GROUP_OPTIONS: RowGroup[] = ['goal', 'contact', 'ignore', 'open'];
const GROUP_OPTION_LABELS: Record<RowGroup, string> = { ...CONVERSION_GROUP_LABELS, open: 'Noch offen' };
const number = new Intl.NumberFormat('de-AT');

function rowsFromSetup(setup: ConversionSetup | null): Row[] {
  return (setup?.events ?? []).map((event) => ({ ...event }));
}

function setupFromRows(projectType: ConversionProjectType, rows: Row[]): ConversionSetup | null {
  const events = rows
    .filter((row) => row.group !== 'open')
    .map((row) => ({ name: row.name, group: row.group as ConversionEventGroup, label: row.label.trim() || row.name }));
  return events.length > 0 ? { projectType, events } : null;
}

export default function ConversionGoalsSection({ projectId, setup, onChange, ga4Ready, isSubmitting }: ConversionGoalsSectionProps) {
  const [projectType, setProjectType] = useState<ConversionProjectType>(setup?.projectType ?? 'service');
  const [rows, setRows] = useState<Row[]>(() => rowsFromSetup(setup));
  const [counts, setCounts] = useState<Map<string, number> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [manualName, setManualName] = useState('');

  const update = (nextRows: Row[], nextType = projectType) => {
    setRows(nextRows);
    onChange(setupFromRows(nextType, nextRows));
  };

  const loadEvents = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`/api/users/${projectId}/ga4-events`, { cache: 'no-store' });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.message || `Fehler ${response.status}`);
      const events = (Array.isArray(body.events) ? body.events : []) as { name: string; count: number }[];
      setCounts(new Map(events.map((event) => [event.name, event.count])));
      const known = new Set(rows.map((row) => row.name));
      const added: Row[] = events
        .filter((event) => !known.has(event.name) && !GA4_AUTOMATIC_EVENTS.has(event.name))
        .map((event) => {
          const suggestion = suggestEventMapping(event.name, projectType);
          return suggestion
            ? { name: event.name, group: suggestion.group, label: suggestion.label, note: suggestion.note }
            : { name: event.name, group: 'open' as const, label: event.name };
        });
      update([...rows, ...added]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Ereignisse konnten nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  };

  const addManual = () => {
    const name = manualName.trim();
    if (!/^[A-Za-z0-9_]{1,40}$/.test(name)) {
      setError('Ereignisname: nur Buchstaben, Ziffern und Unterstrich, höchstens 40 Zeichen.');
      return;
    }
    if (rows.some((row) => row.name === name)) {
      setError(`„${name}“ steht schon in der Liste.`);
      return;
    }
    const suggestion = suggestEventMapping(name, projectType);
    update([...rows, { name, group: suggestion?.group ?? 'goal', label: suggestion?.label ?? name }]);
    setManualName('');
    setError('');
  };

  const setRow = (name: string, patch: Partial<Row>) =>
    update(rows.map((row) => (row.name === name ? { ...row, ...patch, note: patch.group ? undefined : row.note } : row)));

  const removeRow = (name: string) => update(rows.filter((row) => row.name !== name));

  // Sortierung: Abschlüsse, Kontakt-Signale, offen, ignoriert; darin nach Anzahl.
  const sortedRows = useMemo(() => {
    const order: Record<RowGroup, number> = { goal: 0, contact: 1, open: 2, ignore: 3 };
    return [...rows].sort((a, b) => order[a.group] - order[b.group] || (counts?.get(b.name) ?? 0) - (counts?.get(a.name) ?? 0));
  }, [rows, counts]);

  const preview = useMemo(() => {
    if (!counts) return null;
    const sum = (group: RowGroup) => rows.filter((row) => row.group === group).reduce((total, row) => total + (counts.get(row.name) ?? 0), 0);
    return { goals: sum('goal'), contacts: sum('contact'), open: rows.filter((row) => row.group === 'open').length };
  }, [rows, counts]);

  return (
    <fieldset className="mt-8">
      <legend className="dp-section-title">Abschlüsse &amp; Anfragen</legend>
      <p className="mb-4 text-xs text-muted">
        Legt fest, welche GA4-Ereignisse im Dashboard als Abschluss zählen (Kauf, Anfrage, Termin) und welche nur als
        Kontakt-Signal (Klick auf Telefon oder E-Mail). Ereignisse mit gleichem Namen im Dashboard werden zusammengezählt.
        Die Sektion erscheint, sobald mindestens ein Abschluss zugeordnet ist, nach dem nächsten Datenabgleich. Kunden sehen
        diese Einstellung nicht.
      </p>

      {!ga4Ready ? (
        <p className="rounded-lg bg-surface-secondary px-4 py-3 text-sm text-muted">
          Nur mit Google Analytics 4: Bitte zuerst oben die GA4 Property ID eintragen und speichern.
        </p>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <span className="dp-label !mb-0">Art des Projekts</span>
            <div role="radiogroup" aria-label="Art des Projekts" className="inline-flex overflow-hidden rounded-[8px] border border-border">
              {PROJECT_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  role="radio"
                  aria-checked={projectType === type}
                  disabled={isSubmitting}
                  onClick={() => { setProjectType(type); onChange(setupFromRows(type, rows)); }}
                  className={`px-3 py-1.5 text-sm transition-colors ${projectType === type ? 'bg-accent-solid text-white' : 'text-heading hover:bg-surface-secondary'}`}
                >
                  {CONVERSION_PROJECT_TYPE_LABELS[type]}
                </button>
              ))}
            </div>
            <span className="text-xs text-muted">füllt nur Vorschläge vor</span>
            <Button variant="tonal" size="sm" className="ml-auto" onClick={loadEvents} disabled={loading || isSubmitting}>
              <ArrowClockwise size={13} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
              {loading ? 'Lade …' : 'Ereignisse aus GA4 laden'}
            </Button>
          </div>

          {sortedRows.length > 0 ? (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[620px] table-fixed text-sm">
                <colgroup><col /><col className="w-[84px]" /><col className="w-[160px]" /><col className="w-[190px]" /><col className="w-[40px]" /></colgroup>
                <thead className="bg-surface-secondary text-left text-xs text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Ereignis in GA4</th>
                    <th className="px-3 py-2 text-right font-medium">90 Tage</th>
                    <th className="px-3 py-2 font-medium">Zuordnung</th>
                    <th className="px-3 py-2 font-medium">Name im Dashboard</th>
                    <th className="px-1 py-2"><span className="sr-only">Entfernen</span></th>
                  </tr>
                </thead>
                <tbody>
                  {sortedRows.map((row) => (
                    <tr key={row.name} className={`border-t border-border ${row.group === 'open' ? 'bg-warning-bg' : ''}`}>
                      <td className="truncate px-3 py-1.5" title={row.name}>
                        <code className="text-xs">{row.name}</code>
                        {row.note && <span className="ml-2 text-xs text-muted">{row.note}</span>}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums text-muted">
                        {counts ? number.format(counts.get(row.name) ?? 0) : '–'}
                      </td>
                      <td className="px-3 py-1.5">
                        <select
                          aria-label={`Zuordnung für ${row.name}`}
                          value={row.group}
                          disabled={isSubmitting}
                          onChange={(event) => setRow(row.name, { group: event.target.value as RowGroup })}
                          className="dp-field !py-1 text-sm"
                        >
                          {GROUP_OPTIONS.map((group) => <option key={group} value={group}>{GROUP_OPTION_LABELS[group]}</option>)}
                        </select>
                      </td>
                      <td className="px-3 py-1.5">
                        <input
                          aria-label={`Name im Dashboard für ${row.name}`}
                          type="text"
                          value={row.label}
                          maxLength={40}
                          disabled={isSubmitting || row.group === 'ignore' || row.group === 'open'}
                          onChange={(event) => setRow(row.name, { label: event.target.value })}
                          className="dp-field !py-1 text-sm"
                        />
                      </td>
                      <td className="px-1 py-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => removeRow(row.name)}
                          disabled={isSubmitting}
                          aria-label={`${row.name} entfernen`}
                          className="rounded px-1.5 text-muted hover:bg-surface-secondary hover:text-heading"
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="rounded-lg bg-surface-secondary px-4 py-3 text-sm text-muted">
              Noch nichts eingerichtet. „Ereignisse aus GA4 laden“ zeigt alle Ereignisse der letzten 90 Tage mit Vorschlag.
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={manualName}
              onChange={(event) => setManualName(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addManual(); } }}
              placeholder="ereignis_name"
              aria-label="Ereignis von Hand hinzufügen"
              className="dp-field !w-56 !py-1 text-sm"
              disabled={isSubmitting}
              spellCheck={false}
            />
            <Button variant="plain" size="sm" onClick={addManual} disabled={isSubmitting || !manualName.trim()}>
              <Plus size={14} aria-hidden="true" />
              Von Hand hinzufügen
            </Button>
            {preview && (
              <span className="ml-auto text-xs text-muted">
                Vorschau 90 Tage: {number.format(preview.goals)} Abschlüsse, dazu {number.format(preview.contacts)} Kontakt-Klicks
                {preview.open > 0 ? ` · ${preview.open} noch offen` : ''}
              </span>
            )}
          </div>
          {error && <p className="mt-2 text-sm text-danger" role="alert">{error}</p>}
          <p className="mt-2 text-xs text-muted">
            Von Hand: für Ereignisse, die gerade erst auf der Website eingerichtet werden. Klicks auf Telefon oder E-Mail misst
            GA4 nur, wenn die Website dafür ein eigenes Ereignis sendet (z. B. über den Tag Manager). „form_submit“ zählt auch
            Suchfelder und Newsletter und eignet sich nicht als Abschluss. Gespeichert wird mit „Änderungen speichern“.
          </p>
        </>
      )}
    </fieldset>
  );
}
