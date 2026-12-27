'use client';

import { useState } from 'react';
import { SHARE_LINK_DURATIONS, shareLinkExpiry, type ShareLinkHours } from '@/lib/share-link-duration';

function expiryDay(hours: ShareLinkHours, from: number) {
  return shareLinkExpiry(hours, from).toLocaleDateString('de-AT', { weekday: 'short', day: 'numeric', month: 'numeric' });
}

// Gültigkeit des Gastlinks als vier Kacheln: Dauer groß, darunter der Tag des Ablaufs.
// Echte Radiobuttons, damit Pfeiltasten und Screenreader wie gewohnt funktionieren.
export default function ShareDurationPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: ShareLinkHours;
  onChange: (hours: ShareLinkHours) => void;
  disabled?: boolean;
}) {
  const [now] = useState(() => Date.now());

  return (
    <fieldset disabled={disabled}>
      <legend className="mb-1.5 text-13 font-semibold text-muted">Wie lange soll der Link gelten?</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {SHARE_LINK_DURATIONS.map(({ hours, amount, unit }) => {
          const active = hours === value;
          return (
            <label
              key={hours}
              className={`flex cursor-pointer flex-col items-center rounded-control border px-2 py-3 text-center
                transition-[background-color,border-color,box-shadow] duration-150 ease-out
                has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent
                has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50
                ${active ? 'border-accent bg-accent-tint ring-1 ring-inset ring-accent' : 'border-border bg-surface hover:bg-fill'}`}
            >
              <input
                type="radio"
                name="share-link-duration"
                value={hours}
                checked={active}
                onChange={() => onChange(hours)}
                className="sr-only"
              />
              <span className={`text-22 font-semibold leading-none tabular-nums ${active ? 'text-accent' : 'text-heading'}`}>{amount}</span>
              <span className="mt-1 text-13 font-medium text-heading">{unit}</span>
              <span className="mt-1.5 text-12 text-muted">bis {expiryDay(hours, now)}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
