// src/components/fragen-kreislauf/parts.tsx
// Gemeinsame Bausteine des Widgets „Offene Fragen“ (Fragen-Kreislauf).
'use client';

import { CheckCircleFill, HourglassSplit, Lightbulb, PencilSquare } from 'react-bootstrap-icons';
import type { FragenKreislaufAction, FragenKreislaufStage } from '@/lib/fragen-kreislauf/types';

/** Führt eine Aktion aus; gibt bei Fehlern den Hinweis zurück, sonst null */
export type RunAction = (action: FragenKreislaufAction) => Promise<string | null>;

export const STAGES: { key: FragenKreislaufStage; label: string; hint: string; icon: typeof Lightbulb }[] = [
  { key: 'erkannt', label: 'Erkannt', hint: 'Frage ohne Antwort', icon: Lightbulb },
  { key: 'beauftragt', label: 'Beauftragt', hint: 'Ihre Betreuung schreibt die Seite', icon: PencilSquare },
  { key: 'online', label: 'Online', hint: 'Seite veröffentlicht', icon: HourglassSplit },
  { key: 'wirkung', label: 'Wirkung', hint: 'Vorher und nachher', icon: CheckCircleFill },
];

export const POTENTIAL = {
  hoch: { label: 'Potenzial hoch', className: 'bg-[#10b981]/12 text-[#047857] dark:text-[#34d399]' },
  mittel: { label: 'Potenzial mittel', className: 'bg-[#f59e0b]/15 text-[#b45309] dark:text-[#fbbf24]' },
  kurz: { label: 'Kurz beantworten', className: 'bg-surface-tertiary text-muted' },
} as const;

export const PAGE_COLOR = {
  keine: 'text-[#C2672A] dark:text-[#F4A261]',
  teilweise: 'text-[#b45309] dark:text-[#fbbf24]',
  neu: 'text-muted',
  unnoetig: 'text-muted',
} as const;

export const PRIMARY_BUTTON =
  'inline-flex h-9 items-center gap-1.5 rounded-full bg-accent px-4 text-13 font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
export const SECONDARY_BUTTON =
  'inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-4 text-13 font-semibold text-heading transition-colors hover:bg-surface-tertiary/60 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

export function formatNumber(value: number) {
  return value.toLocaleString('de-AT');
}

export function formatDate(value: string) {
  const date = new Date(`${value.slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('de-AT', { day: 'numeric', month: 'long' });
}

export function Signal({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="flex items-start gap-1.5 text-12 leading-snug text-muted">
      <span className="mt-[1px] flex-shrink-0" aria-hidden="true">{icon}</span>
      <span>{children}</span>
    </span>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="text-12 font-semibold uppercase tracking-[0.06em] text-muted">{children}</p>;
}
