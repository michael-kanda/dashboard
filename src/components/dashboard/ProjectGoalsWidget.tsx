// src/components/dashboard/ProjectGoalsWidget.tsx
// Ziele pro Projekt mit Fortschrittsbalken (30-Tage-Werte). Admins legen Ziele an und löschen sie.
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bullseye, X } from 'react-bootstrap-icons';
import { Button } from '@/components/ui/Button';
import { inputClasses } from '@/components/ui/Field';
import { StatusPill, type StatusTone } from '@/components/ui/Status';
import { GOAL_METRIC_LABELS, GOAL_METRICS, type GoalStatus, type GoalView } from '@/lib/project-goals';

const STATUS: Record<GoalStatus, { label: string; tone: StatusTone; bar: string }> = {
  reached: { label: 'Erreicht', tone: 'success', bar: 'bg-success-bar' },
  on_track: { label: 'Im Plan', tone: 'accent', bar: 'bg-accent-solid' },
  behind: { label: 'Hinter Plan', tone: 'warning', bar: 'bg-warning-bar' },
  missed: { label: 'Nicht erreicht', tone: 'danger', bar: 'bg-danger-bar' },
  no_data: { label: 'Keine Daten', tone: 'neutral', bar: 'bg-fill' },
};

const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });

function defaultDueDate() {
  const date = new Date();
  date.setUTCMonth(date.getUTCMonth() + 6, 0);
  return date.toISOString().slice(0, 10);
}

export default function ProjectGoalsWidget({ projectId, goals, canEdit: canEditProp }: { projectId?: string; goals: GoalView[]; canEdit: boolean }) {
  // Bearbeiten nur mit Projekt (die Demo zeigt Beispielziele nur zum Ansehen)
  const canEdit = canEditProp && Boolean(projectId);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [metric, setMetric] = useState<string>('clicks');
  const [percent, setPercent] = useState('15');
  const [dueDate, setDueDate] = useState(defaultDueDate);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (goals.length === 0 && !canEdit) return null;

  const save = async () => {
    setBusy(true);
    setError('');
    const response = await fetch(`/api/projects/${projectId}/goals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ metric, percent: Number(percent.replace(',', '.')), dueDate }),
    }).catch(() => null);
    const body = await response?.json().catch(() => ({}));
    setBusy(false);
    if (!response?.ok) { setError(body?.message || 'Speichern fehlgeschlagen'); return; }
    setOpen(false);
    router.refresh();
  };

  const remove = async (goalId: number) => {
    setBusy(true);
    const response = await fetch(`/api/projects/${projectId}/goals?goalId=${goalId}`, { method: 'DELETE' }).catch(() => null);
    setBusy(false);
    if (response?.ok) router.refresh();
    else setError((await response?.json().catch(() => ({})))?.message || 'Löschen fehlgeschlagen');
  };

  return (
    <div id="section-goals" className="mt-8 scroll-mt-20">
      <div className="dashboard-widget-surface rounded-lg p-4 sm:p-5">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 className="widget-section-title flex items-center gap-2 text-heading"><Bullseye size={16} aria-hidden="true" className="text-accent" /> Ziele</h3>
            <p className="widget-meta mt-0.5 text-muted">Gemessen an den letzten 30 Tagen, verglichen mit dem Wert beim Festlegen.</p>
          </div>
          {canEdit && !open && <Button variant="tonal" size="sm" onClick={() => setOpen(true)} className="print:hidden">Ziel hinzufügen</Button>}
        </div>

        {goals.length === 0 && !open && <p className="text-14 text-muted">Noch keine Ziele festgelegt.</p>}

        <ul className="space-y-4">
          {goals.map((goal) => {
            const status = STATUS[goal.status];
            return (
              <li key={goal.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-15 font-medium text-heading">{goal.label}</span>
                  <span className="flex items-center gap-2">
                    <StatusPill tone={status.tone}>{status.label}</StatusPill>
                    {canEdit && (
                      <button type="button" onClick={() => remove(goal.id)} disabled={busy} aria-label={`Ziel „${goal.label}“ löschen`} className="rounded-full p-1 text-faint hover:text-danger print:hidden">
                        <X size={16} />
                      </button>
                    )}
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-fill" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(goal.progress * 100)} aria-label={goal.label}>
                  <div className={`h-full rounded-full ${status.bar}`} style={{ width: `${Math.max(goal.progress * 100, goal.progress > 0 ? 2 : 0)}%` }} />
                </div>
                <p className="mt-1 text-13 tabular-nums text-muted">
                  Start {number.format(goal.baselineValue)} · aktuell {goal.currentValue === null ? '–' : number.format(goal.currentValue)} · Ziel {number.format(goal.targetValue)}
                </p>
              </li>
            );
          })}
        </ul>

        {canEdit && open && (
          <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-border-subtle pt-4 print:hidden">
            <label className="flex flex-col gap-1 text-13 text-muted">Kennzahl
              <select value={metric} onChange={(e) => setMetric(e.target.value)} className={inputClasses}>
                {GOAL_METRICS.map((key) => <option key={key} value={key}>{GOAL_METRIC_LABELS[key]}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-13 text-muted">Steigerung in %
              <input type="number" min={1} max={1000} value={percent} onChange={(e) => setPercent(e.target.value)} className={`${inputClasses} w-28`} />
            </label>
            <label className="flex flex-col gap-1 text-13 text-muted">Bis
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={`${inputClasses} w-auto`} />
            </label>
            <Button size="sm" onClick={save} disabled={busy}>Speichern</Button>
            <Button variant="plain" size="sm" onClick={() => { setOpen(false); setError(''); }}>Abbrechen</Button>
            <p className="w-full text-13 text-faint">Startwert ist der aktuelle 30-Tage-Wert der Kennzahl.</p>
          </div>
        )}
        {error && <p className="mt-2 text-13 text-danger" role="alert">{error}</p>}
      </div>
    </div>
  );
}
