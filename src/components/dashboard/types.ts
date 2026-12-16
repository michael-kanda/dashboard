import type { DateRangeOption } from '@/components/DateRangeSelector';
import type {
  ChartEntry,
  ProjectDashboardData,
} from '@/lib/dashboard-shared';
import type { ProjectIndexingStatus } from '@/lib/indexing-status';
import type { DashboardWidgetVisibility } from '@/lib/dashboard-widget-visibility';
import type { ProjectEvent } from '@/lib/project-events';
import type { GoalView } from '@/lib/project-goals';
import type { TechWatchView } from '@/lib/tech-watch/view';

export interface ProjectDashboardProps {
  data: ProjectDashboardData;
  isLoading: boolean;
  dateRange: DateRangeOption;
  onDateRangeChange?: (range: DateRangeOption) => void;
  projectId?: string;
  domain?: string;
  faviconUrl?: string | null;
  semrushTrackingId?: string | null;
  semrushTrackingId02?: string | null;
  projectTimelineActive?: boolean;
  countryData?: ChartEntry[];
  channelData?: ChartEntry[];
  deviceData?: ChartEntry[];
  bingData?: unknown[];
  /** Rolle, mit der das Dashboard gerendert wird (in der Kundenansicht 'BENUTZER'). */
  userRole?: string;
  /** Rolle der angemeldeten Person; steuert, ob der Umschalter Admin/Kunde erscheint. */
  viewerRole?: string;
  userEmail?: string;
  userAnsprache?: string | null;
  showLandingPages?: boolean;
  showGoogleAds?: boolean;
  showPromptTracking?: boolean;
  widgetVisibility?: Partial<DashboardWidgetVisibility> | null;
  dashboardInfoText?: string | null;
  dataMaxEnabled?: boolean;
  /** Öffentliche Demo: DataMax als Testversion mit 5 Fragen, keine KI-Knöpfe, die ein Projekt brauchen. */
  isDemo?: boolean;
  indexingStatus?: ProjectIndexingStatus;
  /** Markierungen im Verlauf (Relaunch, Kampagnenstart …). */
  events?: ProjectEvent[];
  /** Ziele pro Projekt mit Fortschritt (30-Tage-Werte). */
  goals?: GoalView[];
  /** Technik-Wächter (tägliche Prüfung der Website); fehlt, wenn nicht geladen. */
  techWatch?: TechWatchView | null;
}
