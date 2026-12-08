'use client';

import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Download, Plus, Upload } from 'react-bootstrap-icons';
import { useTheme } from '@/components/ThemeProvider';
import { PageContainer, PageHeader, SectionTitle } from '@/components/ui/Page';
import { GroupedRow, GroupedSection } from '@/components/ui/GroupedList';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Button } from '@/components/ui/Button';
import { Toggle } from '@/components/ui/Toggle';
import { inputClasses } from '@/components/ui/Field';
import {
  DEFAULT_THEME,
  EMPTY_PROJECT_THEME,
  THEME_COLOR_FIELDS,
  THEME_FOOTER_FIELDS,
  THEME_HEADER_FIELDS,
  THEME_SIDEBAR_FIELDS,
  effectiveColor,
  findContrastIssues,
  isProjectThemeEmpty,
  mergeProjectTheme,
  projectThemeSchema,
  themeSchema,
  type ProjectTheme,
  type ThemeColorKey,
  type ThemeSettings,
} from '@/lib/theme';
import {
  CUSTOM_PRESET_MAX,
  THEME_PRESETS,
  applyPreset,
  createCustomPreset,
  customPresetToPreset,
  isProjectLocked,
  matchingPresetId,
  matchingProjectPresetId,
  presetAsProjectTheme,
  type CustomerDesignSettings,
  type CustomPreset,
  type ThemePreset,
} from '@/lib/theme-presets';
import { ColorInput, downloadJson, fileSlug, MODE_LABEL, MODE_OPTIONS, PresetCard, PresetNameDialog, useLivePreview } from './DesignParts';
import { DesignPreviewAside } from './DesignPreviewAside';
import { GlobalDesignSections } from './GlobalDesignSections';

const GLOBAL_SCOPE = 'global';
const EXPORT_TYPE = 'datapeak-design';
const MAX_IMPORT_BYTES = 100_000;

export interface DesignProject {
  id: string;
  label: string;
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
  // Welche Vorlagen Kunden unter Konto → Design selbst wählen dürfen; wird sofort gespeichert.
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
              help="Der Kunde wählt unter Konto → Design eine der freigegebenen Vorlagen. Seine Wahl ersetzt die Farben dieses Projekts. Für ein festes Corporate Design hier ausschalten."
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
            <PresetNameDialog
              dialog={presetDialog}
              error={presetNameError}
              saving={isSavingPresets}
              onNameChange={(name) => setPresetDialog((prev) => (prev ? { ...prev, name } : prev))}
              onClose={() => setPresetDialog(null)}
              onSubmit={() => void submitPresetDialog()}
            />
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
              help="Freigegebene Vorlagen finden Kunden unter Konto → Design und wählen eine davon für ihr Dashboard. Es zählen nur die Farben. Ohne Freigabe sehen Kunden den Punkt nicht."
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
            <GlobalDesignSections theme={theme} setTheme={setTheme} brandError={brandError} resetDisabled={isDefault || isSaving} />
          )}
        </div>

        <DesignPreviewAside brand={brand} logoValid={validation.success} projectLabel={project?.label} contrastIssues={contrastIssues} />
      </div>
    </PageContainer>
  );
}
