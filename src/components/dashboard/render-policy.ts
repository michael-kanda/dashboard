import type {
  DashboardWidgetKey,
  DashboardWidgetVisibility,
} from '../../lib/dashboard-widget-visibility';

interface DashboardRenderPolicyInput {
  userRole: string;
  visibility: DashboardWidgetVisibility;
  hasGoogleAds: boolean;
  hasLocalSeo: boolean;
  hasIndexingStatus: boolean;
  hasPromptTracking: boolean;
  /** Status des Charlotte-Teils im Snapshot; fehlt, wenn kein Bot eingetragen ist */
  charlotteStatus?: 'available' | 'not_linked' | 'unavailable';
  /** Abschlüsse & Anfragen sind eingerichtet und im Snapshot */
  hasConversionGoals?: boolean;
  semrushTrackingId?: string | null;
  semrushTrackingId02?: string | null;
}

const GUEST_HIDDEN_WIDGETS = new Set<DashboardWidgetKey>(['aiAnalysis', 'dataMaxChat']);

export function buildDashboardRenderPolicy({
  userRole,
  visibility,
  hasGoogleAds,
  hasLocalSeo,
  hasIndexingStatus,
  hasPromptTracking,
  charlotteStatus,
  hasConversionGoals = false,
  semrushTrackingId,
  semrushTrackingId02,
}: DashboardRenderPolicyInput) {
  const isAdmin = userRole === 'ADMIN' || userRole === 'SUPERADMIN';
  // Gäste (Gastlink) haben keine Sitzung; Widgets, die erst beim Klicken Daten holen, entfallen.
  const isGuest = userRole === 'GAST';
  const canShow = (key: DashboardWidgetKey) =>
    isGuest && GUEST_HIDDEN_WIDGETS.has(key) ? false : isAdmin || visibility[key];
  const semrushPrimary = Boolean(semrushTrackingId) && canShow('semrushPrimary');
  const semrushSecondary = Boolean(semrushTrackingId02) && canShow('semrushSecondary');
  const trafficBreakdowns = {
    channels: canShow('channelTraffic'),
    countries: canShow('countryTraffic'),
    devices: canShow('deviceTraffic'),
  };

  return {
    isAdmin,
    canShow,
    render: {
      topQueries: canShow('topQueries'),
      landingPages: canShow('landingPages'),
      googleAds: hasGoogleAds && canShow('googleAds'),
      localSeo: hasLocalSeo && canShow('localSeo'),
      indexing: hasIndexingStatus && canShow('indexingStatus'),
      conversionGoals: hasConversionGoals && canShow('conversionGoals'),
      promptTracking: hasPromptTracking
        && canShow('aiTraffic')
        && canShow('promptTracking'),
      // Ohne Daten (Freigabe fehlt, nicht erreichbar) sehen nur Admins das Widget, mit Anleitung
      charlotte: Boolean(charlotteStatus) && (isAdmin || charlotteStatus === 'available') && canShow('charlotte'),
      // Fragetexte stammen von Website-Besuchern: in der Gastansicht nur die Zahlen
      charlotteQuestions: !isGuest,
      semrushPrimary,
      semrushSecondary,
      semrush: semrushPrimary || semrushSecondary,
      trafficBreakdowns,
      trafficBreakdownCount: Object.values(trafficBreakdowns).filter(Boolean).length,
    },
  };
}
