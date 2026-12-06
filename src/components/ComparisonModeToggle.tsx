'use client';

import { COMPARISON_LABELS, type ComparisonMode } from '@/lib/comparison';

interface ComparisonModeToggleProps {
  value: ComparisonMode;
  onChange: (value: ComparisonMode) => void;
  className?: string;
  /** 'segmented': schmale Leiste mit „Vergleich mit“, wie im Dashboard-Kopf. */
  variant?: 'buttons' | 'segmented';
}

const OPTIONS: Array<{ value: ComparisonMode; title: string }> = [
  { value: 'vorperiode', title: 'Mit dem direkt davor liegenden, gleich langen Zeitraum vergleichen' },
  { value: 'vorjahr', title: 'Mit demselben Zeitraum ein Jahr früher vergleichen' },
];

// Wählt, womit Veränderungen und Vorher-Werte verglichen werden.
export default function ComparisonModeToggle({ value, onChange, className = '', variant = 'buttons' }: ComparisonModeToggleProps) {
  if (variant === 'segmented') {
    return (
      <div className={`flex items-center gap-2 ${className}`}>
        <span className="whitespace-nowrap text-13 text-[color:var(--dp-header-text,var(--dp-text-muted))]">Vergleich mit</span>
        <div role="radiogroup" aria-label="Vergleich mit" className="grid flex-1 grid-cols-2 gap-0.5 rounded-md bg-surface-secondary p-0.5 sm:flex-none">
          {OPTIONS.map((option) => {
            const selected = value === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={selected}
                title={option.title}
                onClick={() => onChange(option.value)}
                className={`whitespace-nowrap rounded-[5px] px-2.5 py-1 text-center text-xs font-medium transition-colors duration-150 ${
                  selected
                    ? 'bg-surface text-heading ring-1 ring-border'
                    : 'text-muted hover:text-heading'
                }`}
              >
                {COMPARISON_LABELS[option.value]}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <span id="comparison-mode-label" className="text-13 text-muted">Vergleich:</span>
      <div role="radiogroup" aria-labelledby="comparison-mode-label" className="grid flex-1 grid-cols-2 gap-1.5 sm:flex-none">
        {OPTIONS.map((option) => {
          const selected = value === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              title={option.title}
              onClick={() => onChange(option.value)}
              className={`rounded-md px-3 py-1.5 text-center text-xs font-medium transition-all duration-150 ${
                selected
                  ? 'bg-accent-solid text-white'
                  : 'border border-border text-body hover:bg-surface-secondary'
              }`}
            >
              {COMPARISON_LABELS[option.value]}
            </button>
          );
        })}
      </div>
    </div>
  );
}
