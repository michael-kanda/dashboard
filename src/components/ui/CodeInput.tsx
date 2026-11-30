'use client';
// src/components/ui/CodeInput.tsx
// Bestätigungscode in einzelnen Kästchen. Darunter liegt ein einziges echtes Eingabefeld, damit
// Einfügen, Autofill aus Passwort-Manager/SMS (one-time-code), Löschen und Screenreader normal funktionieren.

import { useState } from 'react';

interface CodeInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  /** Wird aufgerufen, sobald alle Stellen ausgefüllt sind (z. B. zum automatischen Absenden). */
  onComplete?: (value: string) => void;
  length?: number;
  disabled?: boolean;
  autoFocus?: boolean;
  invalid?: boolean;
  'aria-describedby'?: string;
}

export function CodeInput({
  id,
  value,
  onChange,
  onComplete,
  length = 6,
  disabled = false,
  autoFocus = false,
  invalid = false,
  'aria-describedby': describedBy,
}: CodeInputProps) {
  const [focused, setFocused] = useState(false);
  const activeIndex = Math.min(value.length, length - 1);

  const handleChange = (raw: string) => {
    const next = raw.replace(/\D/g, '').slice(0, length);
    onChange(next);
    if (next.length === length && next !== value) onComplete?.(next);
  };

  return (
    <div className="relative inline-flex gap-1.5 sm:gap-2">
      {Array.from({ length }, (_, index) => {
        const isActive = focused && index === activeIndex;
        return (
          <div
            key={index}
            aria-hidden="true"
            className={`flex h-11 w-9 items-center sm:w-10 justify-center rounded-control border bg-surface-secondary font-mono text-20 font-semibold text-heading transition-colors duration-150 ease-out
              ${invalid ? 'border-danger' : isActive ? 'border-accent ring-2 ring-accent/25' : 'border-border-strong'}
              ${disabled ? 'opacity-60' : ''}`}
          >
            {value[index] ?? ''}
          </div>
        );
      })}
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern={`\\d{${length}}`}
        required
        autoFocus={autoFocus}
        disabled={disabled}
        value={value}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onChange={(event) => handleChange(event.target.value)}
        onFocus={(event) => {
          setFocused(true);
          // Cursor immer ans Ende, damit Tippen und Löschen zur Kästchen-Markierung passen
          const end = event.target.value.length;
          event.target.setSelectionRange(end, end);
        }}
        onBlur={() => setFocused(false)}
        className="absolute inset-0 h-full w-full cursor-text bg-transparent text-[16px] text-transparent caret-transparent opacity-0 outline-none disabled:cursor-not-allowed"
      />
    </div>
  );
}
