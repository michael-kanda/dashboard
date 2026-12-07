'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Check2 } from 'react-bootstrap-icons';
import { useTheme } from '@/components/ThemeProvider';
import { Button } from '@/components/ui/Button';
import { PresetThumbnail } from '@/components/design/PresetThumbnail';
import type { ThemePreset } from '@/lib/theme';

export default function AppearanceSettings({
  presets,
  selectedId,
  chosenByCustomer,
  locked,
}: {
  presets: ThemePreset[];
  selectedId: string | null;
  chosenByCustomer: boolean;
  locked: boolean;
}) {
  const router = useRouter();
  const { theme: mode } = useTheme();
  const [savingId, setSavingId] = useState<string | null | undefined>(undefined);
  const isSaving = savingId !== undefined;

  if (locked || presets.length === 0) {
    return (
      <p className="max-w-prose rounded-container border bg-surface px-5 py-4 text-15 text-body">
        {locked
          ? 'Das Aussehen Ihres Dashboards ist fest eingestellt und lässt sich hier nicht ändern.'
          : 'Im Moment stehen keine Farben zur Auswahl.'}
      </p>
    );
  }

  const choose = async (presetId: string | null) => {
    setSavingId(presetId);
    try {
      const res = await fetch('/api/account/design', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ presetId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Das Aussehen konnte nicht gespeichert werden');
      toast.success(presetId === null ? 'Vorgegebenes Aussehen wiederhergestellt' : 'Aussehen gespeichert');
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Das Aussehen konnte nicht gespeichert werden');
    } finally {
      setSavingId(undefined);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {presets.map((preset) => {
          const selected = preset.id === selectedId;
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={selected}
              disabled={isSaving}
              onClick={() => !selected && void choose(preset.id)}
              // Auswahl als Umrandung: Rahmen und Schatten von Karten setzt foundation.css einheitlich.
              className={`flex flex-col gap-3 rounded-container border bg-surface p-3 text-left transition-colors
                focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-accent disabled:cursor-wait
                ${selected ? 'outline-2 -outline-offset-1 outline-accent' : 'hover:bg-fill'}`}
            >
              <PresetThumbnail preset={preset} mode={mode} />
              <span className="flex items-center justify-between gap-2 px-1">
                <span className="min-w-0 break-words text-15 font-semibold text-heading">{preset.label}</span>
                {selected && (
                  <span className="flex flex-shrink-0 items-center gap-1 text-13 font-medium text-accent">
                    <Check2 size={16} aria-hidden="true" />
                    Aktiv
                  </span>
                )}
                {savingId === preset.id && <span className="flex-shrink-0 text-13 text-muted">Speichert …</span>}
              </span>
              {!preset.id.startsWith('custom-') && <span className="-mt-2 px-1 text-13 text-muted">{preset.description}</span>}
            </button>
          );
        })}
      </div>
      <p className="max-w-prose text-14 text-muted">
        Hell und Dunkel stellen Sie wie gewohnt unten in der Sidebar um. Die Farben passen sich beiden Modi an.
      </p>
      {chosenByCustomer && (
        <Button variant="secondary" onClick={() => void choose(null)} disabled={isSaving}>
          {savingId === null ? 'Speichert …' : 'Vorgegebenes Aussehen wiederherstellen'}
        </Button>
      )}
    </div>
  );
}
