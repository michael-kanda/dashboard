'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowCounterclockwise, Check2, Download, PencilSquare, Plus, Trash, Upload } from 'react-bootstrap-icons';
import { useTheme } from '@/components/ThemeProvider';
import { PageContainer, PageHeader, SectionTitle } from '@/components/ui/Page';
import { GroupedRow, GroupedSection } from '@/components/ui/GroupedList';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Button, IconButton } from '@/components/ui/Button';
import { Toggle } from '@/components/ui/Toggle';
import { StatusDot } from '@/components/ui/Status';
import { inputClasses } from '@/components/ui/Field';
import { Dialog } from '@/components/ui/Dialog';
import {
  BRAND_NAME_MAX,
  CUSTOM_PRESET_MAX,
  CUSTOM_PRESET_NAME_MAX,
  DEFAULT_FONT_SIZE,
  DEFAULT_RADIUS,
  DEFAULT_THEME,
  DENSITY_OPTIONS,
  EMPTY_PROJECT_THEME,
  FONT_SIZE_FIELDS,
  FONT_SIZE_STEP,
  FONT_WEIGHT_FIELDS,
  MAX_FONT_SIZE,
  MAX_RADIUS,
  MIN_FONT_SIZE,
  SHADOW_OPTIONS,
  THEME_COLOR_FIELDS,
  THEME_FOOTER_FIELDS,
  THEME_HEADER_FIELDS,
  THEME_PRESETS,
  THEME_SIDEBAR_FIELDS,
  applyPreset,
  brandInitials,
  createCustomPreset,
  customPresetToPreset,
  isProjectLocked,
  effectiveColor,
  findContrastIssues,
  isProjectThemeEmpty,
  matchingPresetId,
  matchingProjectPresetId,
  mergeProjectTheme,
  normalizeHex,
  presetAsProjectTheme,
  projectThemeSchema,
  themeSchema,
  themeToCss,
  type CustomerDesignSettings,
  type CustomPreset,
  type FontSizeKey,
  type FontWeightKey,
  type ProjectTheme,
  type ThemeBrand,
  type ThemeColorKey,
  type ThemeMode,
  type ThemePreset,
  type ThemeSettings,
} from '@/lib/theme';

const MODE_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: 'light', label: 'Hell' },
  { value: 'dark', label: 'Dunkel' },
];

const MODE_LABEL: Record<ThemeMode, string> = { light: 'Hell', dark: 'Dunkel' };

const GLOBAL_SCOPE = 'global';
const EXPORT_TYPE = 'datapeak-design';
const MAX_IMPORT_BYTES = 100_000;

export interface DesignProject {
  id: string;
  label: string;
}

const ratioFormat = new Intl.NumberFormat('de-AT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// Farbfeld aus Farbwähler und Hex-Eingabe; ungültige Eingaben werden beim Verlassen verworfen.
function ColorInput({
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
function useLivePreview(theme: ThemeSettings) {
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

function PresetCard({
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

function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function fileSlug(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'projekt';
}

export default function DesignSettingsClient({
  initialTheme,
  initialProjectThemes,
  initialCustomPresets,
  initialCustomerDesign,
  projects,
  initialScope,
}: {
  initialTheme: ThemeSettings;
  initialProjectThemes: Record<string, ProjectTheme>;
  initialCustomPresets: CustomPreset[];
  initialCustomerDesign: CustomerDesignSettings;
  projects: DesignProject[];
  initialScope?: string;
}) {
  const router = useRouter();
  const { theme: mode, setTheme: setMode } = useTheme();
  const [scope, setScope] = useState<string>(initialScope ?? GLOBAL_SCOPE);
  const [saved, setSaved] = useState(initialTheme);
  const [theme, setTheme] = useState(initialTheme);
  const [projectThemes, setProjectThemes] = useState(initialProjectThemes);
  const [projectDraft, setProjectDraft] = useState<ProjectTheme>(
    (initialScope && initialProjectThemes[initialScope]) || EMPTY_PROJECT_THEME,
  );
  const [isSaving, setIsSaving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [customPresets, setCustomPresets] = useState(initialCustomPresets);
  // Dialog zum Anlegen oder Umbenennen einer eigenen Vorlage
  const [presetDialog, setPresetDialog] = useState<{ id: string | null; name: string } | null>(null);
  const [isSavingPresets, setIsSavingPresets] = useState(false);
  // Zuletzt gewählte eigene Vorlage: Änderungen am Design lassen sich in sie übernehmen.
  const [activeCustomId, setActiveCustomId] = useState<string | null>(null);
  const allPresets = useMemo(() => [...THEME_PRESETS, ...customPresets.map(customPresetToPreset)], [customPresets]);
  // Welche Vorlagen Kunden unter Konto → Aussehen selbst wählen dürfen; wird sofort gespeichert.
  const [customerDesign, setCustomerDesign] = useState(initialCustomerDesign);
  const [isSavingCustomer, setIsSavingCustomer] = useState(false);
  const offeredIds = useMemo(
    () => customerDesign.presetIds.filter((id) => allPresets.some((preset) => preset.id === id)),
    [customerDesign.presetIds, allPresets],
  );

  const isProject = scope !== GLOBAL_SCOPE;
  const project = projects.find((p) => p.id === scope);
  const savedProject = isProject ? projectThemes[scope] ?? EMPTY_PROJECT_THEME : EMPTY_PROJECT_THEME;
  // Was gerade zu sehen ist: das allgemeine Design oder es samt Projektfarben.
  const view = useMemo(() => (isProject ? mergeProjectTheme(saved, projectDraft) : theme), [isProject, saved, projectDraft, theme]);

  useLivePreview(view);

  const isDirty = isProject
    ? JSON.stringify(projectDraft) !== JSON.stringify(savedProject)
    : JSON.stringify(theme) !== JSON.stringify(saved);
  const isDefault = isProject ? isProjectThemeEmpty(projectDraft) : JSON.stringify(theme) === JSON.stringify(DEFAULT_THEME);
  const contrastIssues = useMemo(() => findContrastIssues(view), [view]);
  const validation = useMemo(() => themeSchema.safeParse(theme), [theme]);
  const brandError = validation.success ? null : validation.error.issues.find((issue) => issue.path[0] === 'brand')?.message ?? null;
  const activeCustom = customPresets.find((p) => p.id === activeCustomId) ?? null;
  // Weicht die Vorschau von der gewählten Vorlage ab? (Farben, Rahmen, Schatten, Ecken)
  const activeCustomChanged =
    activeCustom !== null &&
    (isProject
      ? matchingProjectPresetId(saved, projectDraft, [customPresetToPreset(activeCustom)])
      : matchingPresetId(theme, [customPresetToPreset(activeCustom)])) === null;
  const selectedPreset = isProject ? matchingProjectPresetId(saved, projectDraft, allPresets) : matchingPresetId(theme, allPresets);

  const changeScope = (next: string) => {
    if (next === scope) return;
    if (isDirty && !window.confirm('Ungespeicherte Änderungen verwerfen?')) return;
    setTheme(saved);
    setProjectDraft(next === GLOBAL_SCOPE ? EMPTY_PROJECT_THEME : projectThemes[next] ?? EMPTY_PROJECT_THEME);
    setScope(next);
    setActiveCustomId(null);
  };

  // Ein Wert gleich der Farbe, die ohne ihn gelten würde, ist keine Änderung und wird nicht gespeichert.
  const setColor = (key: ThemeColorKey, hex: string | null) => {
    const update = <T extends ProjectTheme>(prev: T, inherited: (colors: T) => ProjectTheme): T => {
      const colors = { ...prev[mode] };
      delete colors[key];
      const next = { ...prev, [mode]: colors };
      if (hex !== null && hex !== effectiveColor(inherited(next), mode, key)) colors[key] = hex;
      return next;
    };
    if (isProject) setProjectDraft((prev) => update(prev, (next) => mergeProjectTheme(saved, next)));
    else setTheme((prev) => update(prev, (next) => next));
  };

  const applyPresetHere = (preset: ThemePreset) => {
    setActiveCustomId(preset.id.startsWith('custom-') ? preset.id : null);
    if (isProject) setProjectDraft(presetAsProjectTheme(preset, saved));
    else setTheme((prev) => applyPreset(prev, preset));
  };

  const setBrand = (key: keyof ThemeBrand, value: string) => {
    setTheme((prev) => {
      const brand = { ...prev.brand };
      if (value.trim() === '') delete brand[key];
      else brand[key] = value;
      return { ...prev, brand };
    });
  };

  const setWeight = (key: FontWeightKey, value: string) => {
    setTheme((prev) => {
      const weights = { ...prev.weights };
      if (value === '') delete weights[key];
      else weights[key] = Number(value);
      return { ...prev, weights };
    });
  };

  const setSize = (key: FontSizeKey, value: number) => {
    setTheme((prev) => {
      const sizes = { ...prev.sizes };
      if (value === DEFAULT_FONT_SIZE) delete sizes[key];
      else sizes[key] = value;
      return { ...prev, sizes };
    });
  };

  // Speichert die ganze Liste eigener Vorlagen; gibt bei Erfolg true zurück.
  const persistPresets = async (next: CustomPreset[], success: string): Promise<boolean> => {
    setIsSavingPresets(true);
    try {
      const res = await fetch('/api/admin/theme/presets', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ presets: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Vorlagen konnten nicht gespeichert werden');
      setCustomPresets(data.presets);
      toast.success(success);
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Vorlagen konnten nicht gespeichert werden');
      return false;
    } finally {
      setIsSavingPresets(false);
    }
  };

  const presetName = presetDialog?.name.trim() ?? '';
  const presetNameTaken = allPresets.some(
    (preset) => preset.id !== presetDialog?.id && preset.label.toLocaleLowerCase('de') === presetName.toLocaleLowerCase('de'),
  );
  const presetNameError = presetName === ''
    ? null
    : /[<>]/.test(presetName)
      ? 'Bitte ohne spitze Klammern'
      : presetNameTaken
        ? 'Diesen Namen gibt es schon'
        : null;

  const submitPresetDialog = async () => {
    if (!presetDialog || presetName === '' || presetNameError) return;
    let ok: boolean;
    if (presetDialog.id === null) {
      // So, wie die Vorschau es gerade zeigt, auch mit ungespeicherten Änderungen.
      const created = createCustomPreset(presetName, view, `custom-${crypto.randomUUID()}`);
      ok = await persistPresets([...customPresets, created], `Vorlage „${presetName}“ gespeichert`);
      if (ok) setActiveCustomId(created.id);
    } else {
      const next = customPresets.map((preset) => (preset.id === presetDialog.id ? { ...preset, label: presetName } : preset));
      ok = await persistPresets(next, `Vorlage heißt jetzt „${presetName}“`);
    }
    if (ok) setPresetDialog(null);
  };

  // Überschreibt die gewählte eigene Vorlage mit dem, was die Vorschau gerade zeigt.
  const updateActivePreset = () => {
    const current = customPresets.find((p) => p.id === activeCustomId);
    if (!current) return;
    const next = customPresets.map((p) => (p.id === current.id ? createCustomPreset(current.label, view, current.id) : p));
    void persistPresets(next, `Vorlage „${current.label}“ aktualisiert`);
  };

  const deletePreset = (preset: CustomPreset) => {
    if (!window.confirm(`Vorlage „${preset.label}“ löschen? Das Design selbst bleibt, wie es ist.`)) return;
    if (activeCustomId === preset.id) setActiveCustomId(null);
    void persistPresets(customPresets.filter((p) => p.id !== preset.id), `Vorlage „${preset.label}“ gelöscht`);
  };

  const handleExport = () => {
    if (isProject) {
      downloadJson(`design-${fileSlug(project?.label ?? 'projekt')}.json`, { type: EXPORT_TYPE, version: 1, scope: 'project', theme: projectDraft });
    } else {
      downloadJson('design-alle-projekte.json', { type: EXPORT_TYPE, version: 1, scope: 'global', theme });
    }
  };

  // Übernimmt eine exportierte Datei als ungespeicherte Änderung. Im Projekt zählen nur die Farben.
  const handleImport = async (file: File) => {
    try {
      if (file.size > MAX_IMPORT_BYTES) throw new Error('Datei ist zu groß');
      const raw: unknown = JSON.parse(await file.text());
      const data = (raw && typeof raw === 'object' && 'theme' in raw ? (raw as { theme: unknown }).theme : raw) as Record<string, unknown> | null;
      if (!data || typeof data !== 'object') throw new Error('Keine Design-Datei');
      if (isProject) {
        const parsed = projectThemeSchema.safeParse({ light: data.light ?? {}, dark: data.dark ?? {} });
        if (!parsed.success) throw new Error('Farben in der Datei sind ungültig');
        setProjectDraft(parsed.data);
      } else {
        const parsed = themeSchema.safeParse({ ...theme, ...data });
        if (!parsed.success) throw new Error('Werte in der Datei sind ungültig');
        setTheme(parsed.data);
      }
      toast.success('Datei übernommen. Prüfen und dann speichern.');
    } catch (error) {
      toast.error(error instanceof SyntaxError ? 'Datei ist kein gültiges JSON' : error instanceof Error ? error.message : 'Datei konnte nicht gelesen werden');
    }
  };

  const renderColorRows = (fields: { key: ThemeColorKey; label: string; description: string }[], area?: string) =>
    fields.map(({ key, label, description }) => {
      const override = isProject ? projectDraft[mode][key] : theme[mode][key];
      const disabled = key === 'border' && !view.border;
      const fullLabel = area ? `${area}: ${label}` : label;
      return (
        <GroupedRow
          key={key}
          label={label}
          description={disabled ? 'Rahmen sind ausgeschaltet' : description}
          htmlFor={`color-${key}`}
        >
          <fieldset disabled={disabled} className={disabled ? 'opacity-50' : undefined}>
            <ColorInput
              id={`color-${key}`}
              label={fullLabel}
              value={effectiveColor(view, mode, key)}
              isDefault={!override}
              onChange={(hex) => setColor(key, hex)}
              onReset={() => setColor(key, null)}
            />
          </fieldset>
        </GroupedRow>
      );
    });

  const saveCustomerDesign = async (next: CustomerDesignSettings, message: string) => {
    setIsSavingCustomer(true);
    try {
      const res = await fetch('/api/admin/theme/customer', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        // Gelöschte eigene Vorlagen fallen dabei aus der Freigabe.
        body: JSON.stringify({ ...next, presetIds: next.presetIds.filter((id) => allPresets.some((preset) => preset.id === id)) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Auswahl konnte nicht gespeichert werden');
      setCustomerDesign(data.settings);
      toast.success(message);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Auswahl konnte nicht gespeichert werden');
    } finally {
      setIsSavingCustomer(false);
    }
  };

  const toggleOffered = (preset: ThemePreset, offered: boolean) => {
    const presetIds = offered ? [...offeredIds, preset.id] : offeredIds.filter((id) => id !== preset.id);
    void saveCustomerDesign(
      { ...customerDesign, presetIds },
      offered ? `Kunden können „${preset.label}“ jetzt selbst wählen` : `„${preset.label}“ steht Kunden nicht mehr zur Wahl`,
    );
  };

  const toggleProjectChoice = (allowed: boolean) => {
    const others = customerDesign.lockedProjects.filter((id) => id !== scope);
    void saveCustomerDesign(
      { ...customerDesign, lockedProjects: allowed ? others : [...others, scope] },
      allowed ? `${project?.label ?? 'Der Kunde'} kann die Farben selbst wählen` : `Farben für ${project?.label ?? 'dieses Projekt'} sind fest eingestellt`,
    );
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = await fetch(isProject ? '/api/admin/theme/project' : '/api/admin/theme', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isProject ? { projectId: scope, theme: projectDraft } : theme),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Design konnte nicht gespeichert werden');
      if (isProject) {
        const next: ProjectTheme = data.theme;
        setProjectThemes((prev) => {
          const all = { ...prev };
          if (isProjectThemeEmpty(next)) delete all[scope];
          else all[scope] = next;
          return all;
        });
        setProjectDraft(next);
        toast.success(isProjectThemeEmpty(next) ? `${project?.label ?? 'Projekt'} folgt wieder dem Design für alle Projekte` : `Farben für ${project?.label ?? 'das Projekt'} gespeichert`);
      } else {
        setSaved(data.theme);
        setTheme(data.theme);
        toast.success('Design gespeichert, gilt ab sofort für alle Nutzer');
        router.refresh();
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Design konnte nicht gespeichert werden');
    } finally {
      setIsSaving(false);
    }
  };

  const modeHelp = `Modus „${MODE_LABEL[mode]}“.`;
  const inheritHelp = isProject ? 'Ohne eigene Farbe gilt die Farbe für alle Projekte.' : 'Ohne eigene Farbe gilt die allgemeine.';
  const brand = view.brand;

  return (
    <PageContainer>
      <PageHeader
        title="Design"
        subtitle={
          isDirty
            ? 'Ungespeicherte Änderungen, die Vorschau zeigt sie bereits'
            : isProject
              ? `Eigene Farben für ${project?.label ?? 'dieses Projekt'}, alles andere wie für alle Projekte`
              : 'Farben, Sidebar, Kopf- und Fußzeile, Schrift, Abstände und Logo für alle Nutzer, auch auf der Landingpage'
        }
      >
        <Button variant="plain" onClick={() => (isProject ? setProjectDraft(savedProject) : setTheme(saved))} disabled={!isDirty || isSaving}>
          Verwerfen
        </Button>
        <Button onClick={handleSave} disabled={!isDirty || isSaving || !validation.success}>
          {isSaving ? 'Speichert …' : 'Speichern'}
        </Button>
      </PageHeader>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-8">
          <GroupedSection
            title="Gilt für"
            help={isProject ? 'Nur Farben lassen sich pro Projekt ändern. Sie wirken im Dashboard und auf geteilten Links dieses Projekts.' : 'Allgemeines Design oder eigene Farben für ein einzelnes Projekt.'}
          >
            <GroupedRow label="Bereich" description={projects.length === 0 ? 'Keine Projekte gefunden' : undefined} htmlFor="design-scope">
              <select
                id="design-scope"
                value={scope}
                onChange={(e) => changeScope(e.target.value)}
                className={`${inputClasses} w-auto min-w-[240px] max-w-full`}
              >
                <option value={GLOBAL_SCOPE}>Alle Projekte</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                    {projectThemes[p.id] && !isProjectThemeEmpty(projectThemes[p.id])
                      ? projectThemes[p.id].chosenBy === 'customer' ? ' · vom Kunden gewählt' : ' · eigene Farben'
                      : ''}
                  </option>
                ))}
              </select>
            </GroupedRow>
          </GroupedSection>

          {isProject && (
            <GroupedSection
              title="Wahl durch den Kunden"
              help="Der Kunde wählt unter Konto → Aussehen eine der freigegebenen Vorlagen. Seine Wahl ersetzt die Farben dieses Projekts. Für ein festes Corporate Design hier ausschalten."
            >
              <GroupedRow
                label="Kunde darf Farben selbst wählen"
                description={
                  offeredIds.length === 0
                    ? 'Noch keine Vorlage für Kunden freigegeben (unter „Alle Projekte“).'
                    : savedProject.chosenBy === 'customer'
                      ? 'Die aktuellen Farben hat der Kunde selbst gewählt.'
                      : undefined
                }
              >
                <Toggle
                  label="Kunde darf Farben selbst wählen"
                  checked={!isProjectLocked(customerDesign, scope)}
                  onChange={toggleProjectChoice}
                  disabled={isSavingCustomer}
                />
              </GroupedRow>
            </GroupedSection>
          )}

          <section>
            <SectionTitle
              title="Vorlagen"
              help={isProject ? 'Übernimmt nur die Farben der Vorlage für dieses Projekt.' : 'Setzt Farben, Rahmen, Schatten und Ecken. Schrift, Abstände, Logo und Name bleiben.'}
              actions={
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setPresetDialog({ id: null, name: '' })}
                    disabled={customPresets.length >= CUSTOM_PRESET_MAX || isSavingPresets}
                    title={customPresets.length >= CUSTOM_PRESET_MAX ? `Höchstens ${CUSTOM_PRESET_MAX} eigene Vorlagen` : undefined}
                  >
                    <Plus size={15} aria-hidden="true" className="mr-1" />
                    Als Vorlage speichern
                  </Button>
                  <Button variant="secondary" size="sm" onClick={handleExport}>
                    <Download size={13} aria-hidden="true" className="mr-1.5" />
                    Exportieren
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => fileInput.current?.click()}>
                    <Upload size={13} aria-hidden="true" className="mr-1.5" />
                    Importieren
                  </Button>
                  <input
                    ref={fileInput}
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) void handleImport(file);
                    }}
                  />
                </>
              }
            />
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              {THEME_PRESETS.map((preset) => (
                <PresetCard
                  key={preset.id}
                  preset={preset}
                  mode={mode}
                  selected={selectedPreset === preset.id}
                  onSelect={() => applyPresetHere(preset)}
                />
              ))}
              {customPresets.map((custom) => {
                const preset = customPresetToPreset(custom);
                return (
                  <PresetCard
                    key={preset.id}
                    preset={preset}
                    mode={mode}
                    selected={selectedPreset === preset.id}
                    onSelect={() => applyPresetHere(preset)}
                    onRename={() => setPresetDialog({ id: custom.id, name: custom.label })}
                    onDelete={() => deletePreset(custom)}
                  />
                );
              })}
            </div>
            <Dialog
              open={presetDialog !== null}
              onClose={() => !isSavingPresets && setPresetDialog(null)}
              title={presetDialog?.id ? 'Vorlage umbenennen' : 'Als Vorlage speichern'}
              footer={
                <>
                  <Button variant="plain" onClick={() => setPresetDialog(null)} disabled={isSavingPresets}>
                    Abbrechen
                  </Button>
                  <Button type="submit" form="preset-form" disabled={presetName === '' || presetNameError !== null || isSavingPresets}>
                    {isSavingPresets ? 'Speichert …' : 'Speichern'}
                  </Button>
                </>
              }
            >
              <form
                id="preset-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitPresetDialog();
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
                  value={presetDialog?.name ?? ''}
                  aria-invalid={presetNameError !== null}
                  aria-describedby="preset-name-hint"
                  onChange={(e) => setPresetDialog((prev) => (prev ? { ...prev, name: e.target.value } : prev))}
                  className={`${inputClasses} mt-1.5`}
                />
                <p id="preset-name-hint" className={`mt-1.5 text-13 ${presetNameError ? 'text-danger' : 'text-muted'}`}>
                  {presetNameError ?? (presetDialog?.id
                    ? 'Die Farben der Vorlage bleiben gleich.'
                    : 'Speichert Farben, Rahmen, Schatten und Ecken so, wie die Vorschau sie gerade zeigt. Schrift, Abstände, Logo und Name gehören nicht dazu.')}
                </p>
              </form>
            </Dialog>
            {activeCustom && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-container border border-border-subtle bg-surface-secondary px-4 py-3" role="status">
                <p className="min-w-0 text-14 text-body">
                  {activeCustomChanged ? (
                    <>Du hast die Vorlage <strong className="font-semibold text-heading">„{activeCustom.label}“</strong> geändert. Übernehmen, damit sie beim nächsten Auswählen so aussieht.</>
                  ) : (
                    <>Vorlage <strong className="font-semibold text-heading">„{activeCustom.label}“</strong> ist gewählt. Zum Bearbeiten unten Farben{isProject ? '' : ', Rahmen, Schatten oder Ecken'} ändern und dann hier übernehmen.</>
                  )}
                </p>
                <div className="flex gap-2">
                  <Button variant="plain" size="sm" onClick={() => setActiveCustomId(null)}>
                    Fertig
                  </Button>
                  <Button size="sm" onClick={updateActivePreset} disabled={!activeCustomChanged || isSavingPresets}>
                    {isSavingPresets ? 'Speichert …' : 'In Vorlage übernehmen'}
                  </Button>
                </div>
              </div>
            )}
            {isProject && isProjectThemeEmpty(projectDraft) && (
              <p className="mt-2 text-13 text-muted">Dieses Projekt hat keine eigenen Farben und folgt dem Design für alle Projekte.</p>
            )}
          </section>

          {!isProject && (
            <GroupedSection
              title="Auswahl für Kunden"
              help="Freigegebene Vorlagen finden Kunden unter Konto → Aussehen und wählen eine davon für ihr Dashboard. Es zählen nur die Farben. Ohne Freigabe sehen Kunden den Punkt nicht."
            >
              {allPresets.map((preset) => (
                <GroupedRow key={preset.id} label={preset.label} description={preset.description}>
                  <Toggle
                    label={`„${preset.label}“ für Kunden freigeben`}
                    checked={offeredIds.includes(preset.id)}
                    onChange={(next) => toggleOffered(preset, next)}
                    disabled={isSavingCustomer}
                  />
                </GroupedRow>
              ))}
            </GroupedSection>
          )}

          <section>
            <SectionTitle
              title="Farben"
              help={`${modeHelp} ${isProject ? 'Ohne eigene Farbe gilt die Farbe für alle Projekte.' : 'Leere Werte nutzen den Standard.'}`}
              actions={<SegmentedControl label="Modus" options={MODE_OPTIONS} value={mode} onChange={setMode} />}
            />
            <GroupedSection>{renderColorRows(THEME_COLOR_FIELDS)}</GroupedSection>
          </section>

          <GroupedSection title="Sidebar" help={`Navigation links, ${modeHelp} ${inheritHelp}`}>
            {renderColorRows(THEME_SIDEBAR_FIELDS, 'Sidebar')}
          </GroupedSection>

          <GroupedSection title="Kopfzeile" help={`Oberer Bereich im Projekt-Dashboard, ${modeHelp} ${inheritHelp}`}>
            {renderColorRows(THEME_HEADER_FIELDS, 'Kopfzeile')}
          </GroupedSection>

          <GroupedSection title="Fußzeile" help={`Unter jeder Seite, ${modeHelp} ${inheritHelp}`}>
            {renderColorRows(THEME_FOOTER_FIELDS, 'Fußzeile')}
          </GroupedSection>

          {isProject ? (
            <div>
              <Button variant="destructive" onClick={() => setProjectDraft(EMPTY_PROJECT_THEME)} disabled={isDefault || isSaving}>
                Eigene Farben dieses Projekts entfernen
              </Button>
              <p className="mt-1 text-13 text-muted">Danach gilt wieder das Design für alle Projekte. Wirkt erst nach „Speichern“.</p>
              <p className="mt-4 text-13 text-muted">Logo, Name, Abstände, Rahmen und Schrift gelten für alle Projekte. Dafür oben „Alle Projekte“ wählen.</p>
            </div>
          ) : (
            <>
              <GroupedSection title="Logo und Name" help="Oben in der Sidebar, statt „DataPeak“. Ein Kundenlogo aus Admin → Logos hat Vorrang.">
                <GroupedRow label="App-Name" description={`Höchstens ${BRAND_NAME_MAX} Zeichen`} htmlFor="brand-name">
                  <input
                    id="brand-name"
                    type="text"
                    maxLength={BRAND_NAME_MAX}
                    placeholder="DataPeak"
                    value={theme.brand.name ?? ''}
                    onChange={(e) => setBrand('name', e.target.value)}
                    className={`${inputClasses} w-[240px] max-w-full`}
                  />
                </GroupedRow>
                <GroupedRow label="Logo-Adresse" description="Quadratisches Bild, Adresse mit https://" htmlFor="brand-logo">
                  <input
                    id="brand-logo"
                    type="url"
                    inputMode="url"
                    spellCheck={false}
                    placeholder="https://…/logo.png"
                    value={theme.brand.logoUrl ?? ''}
                    aria-invalid={brandError !== null}
                    aria-describedby={brandError ? 'brand-error' : undefined}
                    onChange={(e) => setBrand('logoUrl', e.target.value)}
                    className={`${inputClasses} w-[240px] max-w-full`}
                  />
                </GroupedRow>
              </GroupedSection>
              {brandError && (
                <p id="brand-error" role="alert" className="-mt-6 text-13 text-danger">{brandError}</p>
              )}

              <GroupedSection title="Abstände" help="Platz zwischen und in den Widgets, in beiden Modi. Die Sidebar bleibt gleich.">
                <GroupedRow label="Dichte" description="Kompakt zeigt mehr auf einen Blick, Luftig wirkt ruhiger">
                  <SegmentedControl
                    label="Dichte"
                    options={DENSITY_OPTIONS}
                    value={theme.density}
                    onChange={(density) => setTheme((prev) => ({ ...prev, density }))}
                  />
                </GroupedRow>
              </GroupedSection>

              <GroupedSection title="Rahmen und Form" help="Gilt für Widgets, Listen und Kacheln in beiden Modi.">
                <GroupedRow label="Rahmen anzeigen" description="Feine Linie um jedes Widget">
                  <Toggle
                    label="Rahmen anzeigen"
                    checked={theme.border}
                    onChange={(border) => setTheme((prev) => ({ ...prev, border }))}
                  />
                </GroupedRow>
                <GroupedRow label="Schatten" description="Hebt Widgets vom Hintergrund ab">
                  <SegmentedControl
                    label="Schatten"
                    options={SHADOW_OPTIONS}
                    value={theme.shadow}
                    onChange={(shadow) => setTheme((prev) => ({ ...prev, shadow }))}
                  />
                </GroupedRow>
                <GroupedRow label="Eckenradius" description={`Standard: ${DEFAULT_RADIUS} px`} htmlFor="radius">
                  <input
                    id="radius"
                    type="range"
                    min={0}
                    max={MAX_RADIUS}
                    step={1}
                    value={theme.radius}
                    onChange={(e) => setTheme((prev) => ({ ...prev, radius: Number(e.target.value) }))}
                    className="w-40 accent-[var(--dp-accent)]"
                  />
                  <span className="w-12 text-right tabular-nums text-heading">{theme.radius} px</span>
                </GroupedRow>
              </GroupedSection>

              <GroupedSection title="Schriftgröße" help="Gilt in beiden Modi. 100 % ist der Standard. Die persönliche Schriftgröße in der Sidebar kommt noch dazu.">
                {FONT_SIZE_FIELDS.map(({ key, label, description }) => {
                  const size = theme.sizes[key] ?? DEFAULT_FONT_SIZE;
                  return (
                    <GroupedRow key={key} label={label} description={description} htmlFor={`size-${key}`}>
                      <input
                        id={`size-${key}`}
                        type="range"
                        min={MIN_FONT_SIZE}
                        max={MAX_FONT_SIZE}
                        step={FONT_SIZE_STEP}
                        value={size}
                        aria-valuetext={`${size} Prozent`}
                        onChange={(e) => setSize(key, Number(e.target.value))}
                        className="w-40 accent-[var(--dp-accent)]"
                      />
                      <span className="w-14 whitespace-nowrap text-right tabular-nums text-heading">{size} %</span>
                      <IconButton
                        label={`${label} auf Standard zurücksetzen`}
                        onClick={() => setSize(key, DEFAULT_FONT_SIZE)}
                        disabled={size === DEFAULT_FONT_SIZE}
                        className="disabled:invisible"
                      >
                        <ArrowCounterclockwise size={15} aria-hidden="true" />
                      </IconButton>
                    </GroupedRow>
                  );
                })}
              </GroupedSection>

              <GroupedSection title="Schriftstärke" help="Gilt in beiden Modi. 400 ist normal, 700 ist fett.">
                {FONT_WEIGHT_FIELDS.map(({ key, label, description, defaultLabel, options }) => (
                  <GroupedRow key={key} label={label} description={description} htmlFor={`weight-${key}`}>
                    <span className="w-10 text-right text-17 text-heading" style={{ fontWeight: theme.weights[key] ?? `var(--dp-weight-${key})` }} aria-hidden="true">
                      Aa
                    </span>
                    <select
                      id={`weight-${key}`}
                      value={theme.weights[key] ?? ''}
                      onChange={(e) => setWeight(key, e.target.value)}
                      className={`${inputClasses} w-auto min-w-[200px]`}
                    >
                      <option value="">{defaultLabel}</option>
                      {options.map((weight) => (
                        <option key={weight} value={weight}>{weight}</option>
                      ))}
                    </select>
                  </GroupedRow>
                ))}
              </GroupedSection>

              <div>
                <Button variant="destructive" onClick={() => setTheme(DEFAULT_THEME)} disabled={isDefault || isSaving}>
                  Alles auf Standard zurücksetzen
                </Button>
                <p className="mt-1 text-13 text-muted">Wirkt erst nach „Speichern“.</p>
              </div>
            </>
          )}
        </div>

        <aside className="min-w-0 space-y-8 lg:sticky lg:top-6 lg:self-start">
          <section>
            <SectionTitle title="Vorschau" help="So sehen ein Widget und ein Eingabefeld aus." />
            <div className="dashboard-widget-surface p-5">
              <p className="widget-eyebrow font-semibold uppercase tracking-wide text-muted">Traffic</p>
              <p className="mt-1 text-18 font-semibold text-heading">Klicks letzte 30 Tage</p>
              <p className="mt-1 text-28 font-bold tabular-nums text-heading">12.480</p>
              <p className="mt-2 text-15 text-body">Fließtext im Widget, gut lesbar auf dem Hintergrund.</p>
              <p className="mt-1 text-13 text-muted">Aktualisiert vor 5 Minuten</p>
              <input
                type="text"
                tabIndex={-1}
                readOnly
                aria-label="Beispiel-Eingabefeld"
                placeholder="Platzhaltertext im Eingabefeld"
                className={`${inputClasses} mt-4`}
              />
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button size="sm" tabIndex={-1}>Button</Button>
                <span className="text-14 font-medium text-accent">Link</span>
              </div>
            </div>
          </section>

          <section>
            <SectionTitle title="Sidebar" help="Name, Gruppe und aktiver Eintrag." />
            <div data-sidebar-theme className="overflow-hidden rounded-container border border-card-border bg-sidebar p-3" aria-hidden="true">
              <div className="flex items-center gap-2.5 px-1 pb-2">
                {brand.logoUrl && validation.success ? (
                  // Gleiche Darstellung wie in der Sidebar (beliebige https-Adresse, daher kein next/image).
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={brand.logoUrl} alt="" className="h-[26px] w-[26px] flex-shrink-0 rounded-[7px] object-contain" />
                ) : (
                  <span className="flex h-[26px] w-[26px] flex-shrink-0 items-center justify-center rounded-[7px] bg-accent-solid text-12 font-bold text-white">
                    {brand.name ? brandInitials(brand.name) : 'DP'}
                  </span>
                )}
                <span className="truncate text-16 font-semibold text-heading">{brand.name?.trim() || 'DataPeak'}</span>
              </div>
              <p className="px-3 pt-2 pb-1.5 text-12 font-semibold text-muted">Projekt</p>
              <p className="flex h-9 items-center rounded-lg bg-accent-solid px-3 text-14 font-semibold text-white">Übersicht</p>
              <p className="flex h-9 items-center px-3 text-14 font-medium text-secondary">Suchanfragen</p>
            </div>
          </section>

          <section>
            <SectionTitle title="Kopf- und Fußzeile" help="Verkleinert, wie im Projekt-Dashboard." />
            <div className="dashboard-widget-surface overflow-hidden p-0" aria-hidden="true">
              <div className="border-b border-border-subtle px-4 py-3" style={{ background: 'var(--dp-header-bg, var(--dp-page))' }}>
                <p className="text-18 font-bold" style={{ color: 'var(--dp-header-title, var(--dp-text-heading))' }}>{project?.label ?? 'kanzlei-beispiel.at'}</p>
                <p className="mt-0.5 text-12" style={{ color: 'var(--dp-header-text, var(--dp-text-muted))' }}>Guten Tag, Frau Muster · Stand: gestern</p>
              </div>
              <div className="h-14 bg-page" />
              <div className="border-t border-border-subtle px-4 py-2.5 text-center text-12" style={{ background: 'var(--dp-footer-bg, var(--dp-page))', color: 'var(--dp-footer-text, var(--dp-text-muted))' }}>
                © 2026 · Impressum · Datenschutzerklärung
              </div>
            </div>
          </section>

          <section aria-live="polite">
            <SectionTitle title="Lesbarkeit" help="Kontrast nach WCAG, mindestens 4,5:1." />
            {contrastIssues.length === 0 ? (
              <StatusDot tone="success">Alle Kontraste reichen in Hell und Dunkel</StatusDot>
            ) : (
              <ul className="space-y-1.5">
                {contrastIssues.map((issue) => (
                  <li key={`${issue.mode}-${issue.label}`}>
                    <StatusDot tone="warning">
                      {MODE_LABEL[issue.mode]}: {issue.label} ({ratioFormat.format(issue.ratio)}:1)
                    </StatusDot>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </PageContainer>
  );
}
