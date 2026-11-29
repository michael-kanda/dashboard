'use client';
// src/components/marketing/SiteRating.tsx
// Sternebewertung im Footer neben dem Darstellungs-Schalter. Die eigene Stimme merkt sich der Browser
// (localStorage), gezählt wird serverseitig: eine Stimme pro Besucher, eine neue ersetzt die alte.

import { useState, useSyncExternalStore } from 'react';
import { Star, StarFill } from 'react-bootstrap-icons';
import type { RatingSummary } from '@/lib/site-rating';

const STORAGE_KEY = 'dp-site-rating';
const listeners = new Set<() => void>();

function readOwnRating(): number | null {
  try {
    const value = Number(window.localStorage.getItem(STORAGE_KEY));
    return Number.isInteger(value) && value >= 1 && value <= 5 ? value : null;
  } catch {
    return null;
  }
}

function writeOwnRating(value: number) {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(value));
  } catch {
    // Ohne Speicher bleibt die Markierung nur bis zum Neuladen
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

const ratingFormat = new Intl.NumberFormat('de-AT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function formatRatingSummary(summary: RatingSummary) {
  return `${ratingFormat.format(summary.average)} von 5 · ${summary.count} ${summary.count === 1 ? 'Bewertung' : 'Bewertungen'}`;
}

export default function SiteRating({ initialSummary }: { initialSummary: RatingSummary | null }) {
  const storedRating = useSyncExternalStore(subscribe, readOwnRating, () => null);
  const [summary, setSummary] = useState(initialSummary);
  const [hovered, setHovered] = useState<number | null>(null);
  const [status, setStatus] = useState<'idle' | 'sending' | 'thanks' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const shown = hovered ?? storedRating ?? 0;

  async function rate(value: number) {
    if (status === 'sending') return;
    setStatus('sending');
    try {
      const response = await fetch('/api/bewertung', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating: value }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || 'Bewertung gerade nicht möglich.');
      writeOwnRating(value);
      if (data?.summary) setSummary(data.summary);
      setStatus('thanks');
      setMessage('Danke für Ihre Bewertung!');
    } catch (error) {
      setStatus('error');
      setMessage(error instanceof Error ? error.message : 'Bewertung gerade nicht möglich.');
    }
  }

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface py-[3px] pl-3.5 pr-[3px]">
        <span id="site-rating-label" className="text-13 text-body">Wie gefällt Ihnen DataPeak?</span>
        <div role="group" aria-labelledby="site-rating-label" className="flex items-center" onMouseLeave={() => setHovered(null)}>
          {[1, 2, 3, 4, 5].map((value) => {
            const filled = value <= shown;
            const Icon = filled ? StarFill : Star;
            return (
              <button
                key={value}
                type="button"
                aria-label={`${value} von 5 Sternen`}
                aria-pressed={storedRating === value}
                disabled={status === 'sending'}
                onMouseEnter={() => setHovered(value)}
                onFocus={() => setHovered(value)}
                onBlur={() => setHovered(null)}
                onClick={() => rate(value)}
                className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:cursor-wait
                  ${filled ? 'text-amber-500' : 'text-muted hover:text-heading'}`}
              >
                <Icon size={15} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>
      <p className="min-h-[1.25rem] text-12 text-muted" aria-live="polite">
        {status === 'error' ? message : [status === 'thanks' ? message : '', summary ? formatRatingSummary(summary) : ''].filter(Boolean).join(' · ')}
      </p>
    </div>
  );
}
