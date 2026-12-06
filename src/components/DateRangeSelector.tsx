// src/components/DateRangeSelector.tsx
'use client';

import React from 'react';
import type { DateRangeOption } from '@/types/date-range';

export type { DateRangeOption } from '@/types/date-range';

interface DateRangeSelectorProps {
  value: DateRangeOption;
  onChange: (value: DateRangeOption) => void;
  className?: string;
  /** 'segmented': eine schmale Leiste wie im Dashboard-Kopf. */
  variant?: 'buttons' | 'segmented';
}

const rangeLabels: Record<DateRangeOption, string> = {
  '30d': 'Letzte 30 Tage',
  '3m': 'Letzte 3 Monate',
  '6m': 'Letzte 6 Monate',
  '12m': 'Letzte 12 Monate',
  '18m': 'Letzte 18 Monate',
  '24m': 'Letzte 24 Monate',
};

const shortLabels: Record<DateRangeOption, string> = {
  '30d': 'Letzte 30 Tage',
  '3m': '3 Monate',
  '6m': '6 Monate',
  '12m': '12 Monate',
  '18m': '18 Monate',
  '24m': '24 Monate',
};

const segmentLabels: Record<DateRangeOption, string> = {
  '30d': '30 Tage',
  '3m': '3 Mon.',
  '6m': '6 Mon.',
  '12m': '12 Mon.',
  '18m': '18 Mon.',
  '24m': '24 Mon.',
};

export function getRangeLabel(range: DateRangeOption): string {
  return rangeLabels[range];
}

export default function DateRangeSelector({ 
  value, 
  onChange, 
  className = '',
  variant = 'buttons',
}: DateRangeSelectorProps) {
  const options: DateRangeOption[] = ['30d', '3m', '6m', '12m', '18m', '24m'];

  if (variant === 'segmented') {
    return (
      <div
        role="radiogroup"
        aria-label="Zeitraum"
        className={`grid grid-cols-3 gap-0.5 rounded-md bg-surface-secondary p-0.5 sm:inline-grid sm:grid-cols-6 ${className}`}
      >
        {options.map((option) => {
          const selected = value === option;
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={selected}
              title={rangeLabels[option]}
              onClick={() => onChange(option)}
              className={`whitespace-nowrap rounded-[5px] px-2.5 py-1 text-center text-xs font-medium transition-colors duration-150 ${
                selected
                  ? 'bg-surface text-heading ring-1 ring-border'
                  : 'text-muted hover:text-heading'
              }`}
            >
              {segmentLabels[option]}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className={`grid grid-cols-3 gap-1.5 ${className}`}>
      {options.map((option) => (
        <button
          key={option}
          onClick={() => onChange(option)}
          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all duration-150 text-center ${
            value === option
              ? 'bg-accent-solid text-white'
              : 'text-body hover:bg-surface-secondary border border-border'
          }`}
        >
          {shortLabels[option]}
        </button>
      ))}
    </div>
  );
}
