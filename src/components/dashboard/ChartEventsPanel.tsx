// src/components/dashboard/ChartEventsPanel.tsx
// Markierungen unter dem Verlaufsdiagramm: Liste und Eingabe (Datum + Bezeichnung).
// Speichern über /api/projects/[id]/events, danach lädt router.refresh() die Seite neu.
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Flag, X } from 'react-bootstrap-icons';
import { Button } from '@/components/ui/Button';
import { inputClasses } from '@/components/ui/Field';
import type { ProjectEvent } from '@/lib/project-events';

function formatDate(iso: string) {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

export default function ChartEventsPanel({ projectId, events, canEdit: canEditProp }: { projectId?: string; events: ProjectEvent[]; canEdit: boolean }) {
  // Bearbeiten nur mit Projekt (die Demo zeigt Beispiel-Markierungen nur zum Ansehen)
  const canEdit = canEditProp && Boolean(projectId);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (events.length === 0 && !canEdit) return null;

  const save = async () => {
    setBusy(true);
    setError('');
    const response = await fetch(`/api/projects/${projectId}/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date, label }),
    }).catch(() => null);
    const body = await response?.json().catch(() => ({}));
    setBusy(false);
    if (!response?.ok) { setError(body?.message || 'Speichern fehlgeschlagen'); return; }
    setLabel('');
    setOpen(false);
    router.refresh();
  };

  const remove = async (eventId: number) => {
    setBusy(true);
    const response = await fetch(`/api/projects/${projectId}/events?eventId=${eventId}`, { method: 'DELETE' }).catch(() => null);
    setBusy(false);
    if (response?.ok) router.refresh();
    else setError((await response?.json().catch(() => ({})))?.message || 'Löschen fehlgeschlagen');
  };

  return (
    <div className="mt-3 print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-13 text-muted"><Flag size={13} aria-hidden="true" /> Markierungen</span>
        {events.map((event) => (
          <span key={event.id} className="inline-flex items-center gap-1 rounded-pill border border-border-subtle bg-surface-secondary px-2 py-0.5 text-13 text-body">
            <span className="tabular-nums text-muted">{formatDate(event.date)}</span> {event.label}
            {canEdit && event.canDelete && (
              <button type="button" onClick={() => remove(event.id)} disabled={busy} aria-label={`Markierung „${event.label}“ löschen`} className="ml-0.5 rounded-full p-0.5 text-faint hover:text-danger">
                <X size={14} />
              </button>
            )}
          </span>
        ))}
        {events.length === 0 && <span className="text-13 text-faint">Noch keine, z. B. Relaunch oder Kampagnenstart</span>}
        {canEdit && !open && (
          <Button variant="plain" size="sm" onClick={() => setOpen(true)}>Hinzufügen</Button>
        )}
      </div>
      {canEdit && open && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${inputClasses} w-auto`} aria-label="Datum der Markierung" />
          <input
            type="text"
            value={label}
            maxLength={80}
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void save(); } }}
            placeholder="z. B. Relaunch, Newsletter, Messe"
            className={`${inputClasses} min-w-[200px] flex-1`}
            aria-label="Bezeichnung der Markierung"
          />
          <Button size="sm" onClick={save} disabled={busy || !label.trim()}>Speichern</Button>
          <Button variant="plain" size="sm" onClick={() => { setOpen(false); setError(''); }}>Abbrechen</Button>
        </div>
      )}
      {error && <p className="mt-1 text-13 text-danger" role="alert">{error}</p>}
    </div>
  );
}
