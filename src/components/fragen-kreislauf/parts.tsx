// src/components/fragen-kreislauf/parts.tsx
// Gemeinsame Bausteine des Widgets „Was Ihre Kunden wissen wollen“ (Fragen-Kreislauf).
'use client';

import { Briefcase, ChatDots, FileEarmarkPlus, PencilSquare } from 'react-bootstrap-icons';
import type { FragenKreislaufAction, FragenKreislaufCategory } from '@/lib/fragen-kreislauf/types';

/** Führt eine Aktion aus; gibt bei Fehlern den Hinweis zurück, sonst null */
export type RunAction = (action: FragenKreislaufAction) => Promise<string | null>;

/** Die vier Empfehlungen; Farben mit Gegenstück für den dunklen Modus */
export const CATEGORY: Record<FragenKreislaufCategory, { label: string; icon: typeof Briefcase; className: string }> = {
  angebot: { label: 'Angebot prüfen', icon: Briefcase, className: 'bg-[#7c3aed]/12 text-[#6d28d9] dark:text-[#c4b5fd]' },
  website: { label: 'Auf der Website ergänzen', icon: PencilSquare, className: 'bg-[#0d9488]/12 text-[#0f766e] dark:text-[#5eead4]' },
  seite: { label: 'Eigene Seite lohnt sich', icon: FileEarmarkPlus, className: 'bg-[#ea580c]/12 text-[#c2410c] dark:text-[#fdba74]' },
  chatbot: { label: 'Dem Chatbot beibringen', icon: ChatDots, className: 'bg-[#2563eb]/12 text-[#1d4ed8] dark:text-[#93c5fd]' },
};

export const PRIMARY_BUTTON =
  'inline-flex h-9 items-center gap-1.5 rounded-full bg-accent px-4 text-13 font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
export const SECONDARY_BUTTON =
  'inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-4 text-13 font-semibold text-heading transition-colors hover:bg-surface-tertiary/60 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
export const GHOST_BUTTON =
  'inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-13 font-medium text-muted transition-colors hover:bg-surface-tertiary/60 hover:text-heading disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
export const LINK_BUTTON = 'text-12 font-medium text-accent hover:underline disabled:opacity-60';

export function formatNumber(value: number) {
  return value.toLocaleString('de-AT');
}

export function formatDate(value: string) {
  const date = new Date(`${value.slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('de-AT', { day: 'numeric', month: 'long' });
}

export function CategoryBadge({ category }: { category: FragenKreislaufCategory }) {
  const { label, icon: Icon, className } = CATEGORY[category];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-12 font-medium ${className}`}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {label}
    </span>
  );
}

export function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h4 className="mb-2 mt-6 text-13 font-medium text-muted first:mt-0">{children}</h4>;
}
