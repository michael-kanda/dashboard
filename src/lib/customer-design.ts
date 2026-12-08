// Konto → Design: welche Vorlagen ein Kunde wählen darf und welche gerade gilt.
import { isProjectThemeEmpty, type ProjectTheme, type ThemeSettings } from './theme';
import {
  customPresetToPreset,
  isProjectLocked,
  matchingProjectPresetId,
  offeredPresets,
  THEME_PRESETS,
  type ThemePreset,
} from './theme-presets';
import { isProjectId, readCustomerDesign, readCustomPresets, readProjectTheme, readTheme } from './theme-store';

type CustomerUser = { id?: string | null; role?: string | null; is_demo?: boolean | null };

// Nur Kunden mit eigenem Projekt, keine Demo-Zugänge (die teilen sich mehrere Personen).
export function customerProjectId(user: CustomerUser | null | undefined): string | null {
  if (!user?.id || user.role !== 'BENUTZER' || user.is_demo) return null;
  return isProjectId(user.id) ? user.id.toLowerCase() : null;
}

// Für die Sidebar: nur die gecachte Freigabe, ohne weitere Abfragen.
export async function isCustomerDesignAvailable(user: CustomerUser | null | undefined): Promise<boolean> {
  const projectId = customerProjectId(user);
  if (!projectId) return false;
  const settings = await readCustomerDesign();
  return settings.presetIds.length > 0 && !isProjectLocked(settings, projectId);
}

export interface CustomerDesignState {
  projectId: string;
  base: ThemeSettings;
  project: ProjectTheme;
  presets: ThemePreset[];
  locked: boolean;
  /** Vorlage, die das Dashboard gerade zeigt, falls eine der freigegebenen passt */
  selectedId: string | null;
  chosenByCustomer: boolean;
}

export async function loadCustomerDesignState(projectId: string): Promise<CustomerDesignState> {
  const [base, project, settings, customPresets] = await Promise.all([
    readTheme(),
    readProjectTheme(projectId),
    readCustomerDesign(),
    readCustomPresets(),
  ]);
  const presets = offeredPresets(settings, [...THEME_PRESETS, ...customPresets.map(customPresetToPreset)]);
  return {
    projectId,
    base,
    project,
    presets,
    locked: isProjectLocked(settings, projectId),
    selectedId: matchingProjectPresetId(base, project, presets),
    chosenByCustomer: project.chosenBy === 'customer' && !isProjectThemeEmpty(project),
  };
}
