// src/components/GlobalHeader.tsx
'use client';

import React, { useState } from 'react';
import { Check2, Clock, Copy } from 'react-bootstrap-icons';
import { StatusPill } from '@/components/ui/Status';
import { Avatar } from '@/components/ui/AvatarStack';
import DateRangeSelector, { type DateRangeOption } from '@/components/DateRangeSelector';
import ComparisonModeToggle from '@/components/ComparisonModeToggle';
import type { ComparisonMode } from '@/lib/comparison';
import { useTimeOfDayGreeting } from '@/hooks/useTimeOfDayGreeting';

// Farben aus /admin/design (Kopfzeile); ohne eigene Angabe gelten die allgemeinen Farben.
const HEADER_BG = 'bg-[var(--dp-header-bg,var(--dp-page))]';
const HEADER_TITLE = 'text-[color:var(--dp-header-title,var(--dp-text-heading))]';
const HEADER_TEXT = 'text-[color:var(--dp-header-text,var(--dp-text-muted))]';
const HEADER_TEXT_FAINT = 'text-[color:var(--dp-header-text,var(--dp-text-faint))]';

interface GlobalHeaderProps {
  domain?: string;
  projectId?: string;
  dateRange: DateRangeOption;
  onDateRangeChange: (range: DateRangeOption) => void;
  /** Ohne Handler erscheint kein Umschalter für die Vergleichsart. */
  comparisonMode?: ComparisonMode;
  onComparisonModeChange?: (mode: ComparisonMode) => void;
  userRole?: string;
  userEmail?: string;
  userAnsprache?: string | null;
}

export default function GlobalHeader({
  domain,
  projectId,
  dateRange,
  onDateRangeChange,
  comparisonMode = 'vorperiode',
  onComparisonModeChange,
  userRole = 'USER',
  userEmail = '',
  userAnsprache = null
}: GlobalHeaderProps) {

  const isAdmin = userRole === 'ADMIN' || userRole === 'SUPERADMIN';
  const isGuest = userRole === 'GAST';
  const greeting = useTimeOfDayGreeting();
  const trimmedAnsprache = userAnsprache?.trim();
  const userGreeting = trimmedAnsprache ? `${greeting ?? 'Guten Tag'}, ${trimmedAnsprache}` : greeting ?? 'Guten Tag';

  return (
    <header className={`z-40 -mx-[clamp(16px,3vw,40px)] mb-[22px] border-b border-border-subtle ${HEADER_BG} px-[clamp(16px,3vw,40px)] pt-1 print:hidden sm:sticky sm:top-0`}>
      {/* Ebene 1: wer das Projekt ist */}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 pb-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className={`truncate text-29 font-bold leading-[1.1] tracking-[-0.02em] ${HEADER_TITLE}`}>{domain || 'Projekt Dashboard'}</h1>
            {isAdmin && <StatusPill>Admin</StatusPill>}
          </div>
          {isAdmin && projectId && <ProjectIdLine projectId={projectId} />}
          {/* Bis die Ortszeit im Browser bekannt ist, bleibt der Platz reserviert, aber leer. */}
          {!isAdmin && !isGuest && (
            <p className={`mt-1 text-14 ${HEADER_TEXT} ${greeting ? '' : 'invisible'}`}>{userGreeting}</p>
          )}
        </div>

        {userEmail && (
          <span className={`inline-flex items-center gap-1.5 text-14 ${HEADER_TEXT}`}>
            <Avatar email={userEmail} size={22} />
            <span>Betreut durch {userEmail.toLowerCase()}</span>
          </span>
        )}
      </div>

      {/* Ebene 2: Werkzeugleiste für Zeitraum und Vergleich */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border-subtle py-2.5">
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center sm:gap-3">
          <DateRangeSelector value={dateRange} onChange={onDateRangeChange} variant="segmented" className="w-full sm:w-auto" />
          {onComparisonModeChange && (
            <ComparisonModeToggle value={comparisonMode} onChange={onComparisonModeChange} variant="segmented" className="w-full sm:w-auto" />
          )}
        </div>
        <span
          className={`inline-flex items-center gap-1.5 text-13 ${HEADER_TEXT_FAINT}`}
          title="Daten bis gestern, die letzten Tage ergänzt Google noch"
        >
          <Clock size={13} aria-hidden="true" />
          Stand: gestern<span className="sr-only">, die letzten Tage ergänzt Google noch</span>
        </span>
      </div>
    </header>
  );
}

// Projekt-ID für Admins, mit Kopier-Knopf (z. B. für Support oder Datenbank).
function ProjectIdLine({ projectId }: { projectId: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(projectId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ohne Zwischenablage-Recht bleibt die ID zum Markieren sichtbar.
    }
  };

  return (
    <div className={`mt-1 flex items-center gap-1.5 text-13 ${HEADER_TEXT_FAINT}`}>
      <span className="font-mono">ID {projectId}</span>
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? 'ID kopiert' : 'ID kopieren'}
        title={copied ? 'Kopiert' : 'ID kopieren'}
        className="inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors hover:bg-surface-secondary hover:text-heading"
      >
        {copied ? <Check2 size={13} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
      </button>
    </div>
  );
}
