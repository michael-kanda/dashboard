// Bausteine der Design-Seite: Farbfeld, Vorlagenkarte, Namensdialog, Live-Vorschau und Datei-Export.
import { useEffect, useState } from 'react';
import { ArrowCounterclockwise, Check2, PencilSquare, Trash } from 'react-bootstrap-icons';
import { Button, IconButton } from '@/components/ui/Button';
import { inputClasses } from '@/components/ui/Field';
import { Dialog } from '@/components/ui/Dialog';
import { effectiveColor, normalizeHex, themeToCss, type ThemeColorKey, type ThemeMode, type ThemeSettings } from '@/lib/theme';
import { CUSTOM_PRESET_NAME_MAX, type ThemePreset } from '@/lib/theme-presets';

export const MODE_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: 'light', label: 'Hell' },
  { value: 'dark', label: 'Dunkel' },
];

export const MODE_LABEL: Record<ThemeMode, string> = { light: 'Hell', dark: 'Dunkel' };

export const ratioFormat = new Intl.NumberFormat('de-AT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// Farbfeld aus Farbwähler und Hex-Eingabe; ungültige Eingaben werden beim Verlassen verworfen.
export function ColorInput({
  id,
  label,
  value,
  isDefault,
  onChange,
  onReset,
}: {
  id: string;
  label: string;
  value: string;
  isDefault: boolean;
  onChange: (hex: string) => void;
  onReset: () => void;
}) {
  const [draft, setDraft] = useState(value);
  // Neue Vorgabe von außen (z. B. Zurücksetzen): Entwurf beim Rendern angleichen
  const [syncedValue, setSyncedValue] = useState(value);
  if (value !== syncedValue) {
    setSyncedValue(value);
    setDraft(value);
  }
  const invalid = normalizeHex(draft) === null;

  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        aria-label={`${label}: Farbe auswählen`}
        value={value.toLowerCase()}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        className="h-9 w-11 cursor-pointer rounded-control border border-border bg-surface p-1"
      />
      <input
        id={id}
        type="text"
        inputMode="text"
        spellCheck={false}
        autoComplete="off"
        maxLength={7}
        value={draft}
        aria-invalid={invalid}
        onChange={(e) => {
          setDraft(e.target.value);
          // Sechsstellige Werte sofort übernehmen, Kurzformen wie #FFF erst beim Verlassen.
          if (e.target.value.replace('#', '').length === 6) {
            const hex = normalizeHex(e.target.value);
            if (hex) onChange(hex);
          }
        }}
        onBlur={() => {
          const hex = normalizeHex(draft);
          if (hex) onChange(hex);
          setDraft(hex ?? value);
        }}
        className={`h-9 w-[104px] rounded-control border bg-surface px-2.5 font-mono text-14 uppercase text-heading
          focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${invalid ? 'border-danger' : 'border-border'}`}
      />
      <IconButton label={`${label} auf Standard zurücksetzen`} onClick={onReset} disabled={isDefault} className="disabled:invisible">
        <ArrowCounterclockwise size={15} aria-hidden="true" />
      </IconButton>
    </div>
  );
}

// Zeigt Änderungen sofort in der ganzen App; das gespeicherte Design ist solange abgeschaltet.
export function useLivePreview(theme: ThemeSettings) {
  useEffect(() => {
    const preview = document.createElement('style');
    preview.id = 'app-theme-preview';
    document.head.appendChild(preview);
    return () => {
      preview.remove();
      // Nach dem Speichern kann das Layout ein neues Element gerendert haben, daher neu suchen.
      const saved = document.getElementById('app-theme') as HTMLStyleElement | null;
      if (saved) saved.disabled = false;
    };
  }, []);

  useEffect(() => {
    const saved = document.getElementById('app-theme') as HTMLStyleElement | null;
    if (saved) saved.disabled = true;
    const preview = document.getElementById('app-theme-preview');
    if (preview) preview.textContent = themeToCss(theme);
  }, [theme]);
}

// Kleine Farbproben einer Vorlage im aktuellen Modus.
const PRESET_SWATCHES: ThemeColorKey[] = ['sidebar', 'page', 'surface', 'accent', 'headerBg'];

export function PresetCard({
  preset,
  mode,
  selected,
  onSelect,
  onRename,
  onDelete,
}: {
  preset: ThemePreset;
  mode: ThemeMode;
  selected: boolean;
  onSelect: () => void;
  onRename?: () => void;
  onDelete?: () => void;
}) {
  return (
    <div
      // Auswahl als Umrandung: Rahmen und Schatten von Karten setzt foundation.css einheitlich.
      className={`flex flex-col overflow-hidden rounded-container border bg-surface transition-colors
        ${selected ? 'outline-2 -outline-offset-1 outline-accent' : ''}`}
    >
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        className="flex flex-1 flex-col gap-2 p-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
      >
        <span className="flex overflow-hidden rounded-md border border-border-subtle" aria-hidden="true">
          {PRESET_SWATCHES.map((key) => (
            <span key={key} className="h-6 flex-1" style={{ background: effectiveColor(preset.theme, mode, key) }} />
          ))}
        </span>
        <span className="flex items-center justify-between gap-2">
          <span className="min-w-0 break-words text-15 font-semibold text-heading">{preset.label}</span>
          {selected && <Check2 size={16} className="flex-shrink-0 text-accent" aria-hidden="true" />}
        </span>
        <span className="text-13 text-muted">{preset.description}</span>
      </button>
      {(onRename || onDelete) && (
        <div className="flex justify-end gap-0.5 border-t border-border-subtle px-1 py-0.5">
          {onRename && (
            <IconButton label={`Vorlage „${preset.label}“ umbenennen`} onClick={onRename}>
              <PencilSquare size={14} aria-hidden="true" />
            </IconButton>
          )}
          {onDelete && (
            <IconButton label={`Vorlage „${preset.label}“ löschen`} onClick={onDelete}>
              <Trash size={14} aria-hidden="true" />
            </IconButton>
          )}
        </div>
      )}
    </div>
  );
}

export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function fileSlug(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'projekt';
}

// Dialog zum Anlegen (id null) oder Umbenennen einer eigenen Vorlage.
export function PresetNameDialog({
  dialog,
  error,
  saving,
  onNameChange,
  onClose,
  onSubmit,
}: {
  dialog: { id: string | null; name: string } | null;
  error: string | null;
  saving: boolean;
  onNameChange: (name: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  const empty = (dialog?.name.trim() ?? '') === '';
  return (
    <Dialog
      open={dialog !== null}
      onClose={() => !saving && onClose()}
      title={dialog?.id ? 'Vorlage umbenennen' : 'Als Vorlage speichern'}
      footer={
        <>
          <Button variant="plain" onClick={onClose} disabled={saving}>
            Abbrechen
          </Button>
          <Button type="submit" form="preset-form" disabled={empty || error !== null || saving}>
            {saving ? 'Speichert …' : 'Speichern'}
          </Button>
        </>
      }
    >
      <form
        id="preset-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <label htmlFor="preset-name" className="block text-15 text-heading">Name der Vorlage</label>
        <input
          id="preset-name"
          type="text"
          autoFocus
          autoComplete="off"
          maxLength={CUSTOM_PRESET_NAME_MAX}
          placeholder="z. B. Kanzlei Grün"
          value={dialog?.name ?? ''}
          aria-invalid={error !== null}
          aria-describedby="preset-name-hint"
          onChange={(e) => onNameChange(e.target.value)}
          className={`${inputClasses} mt-1.5`}
        />
        <p id="preset-name-hint" className={`mt-1.5 text-13 ${error ? 'text-danger' : 'text-muted'}`}>
          {error ?? (dialog?.id
            ? 'Die Farben der Vorlage bleiben gleich.'
            : 'Speichert Farben, Rahmen, Schatten und Ecken so, wie die Vorschau sie gerade zeigt. Schrift, Abstände, Logo und Name gehören nicht dazu.')}
        </p>
      </form>
    </Dialog>
  );
}
