// src/components/charts/FollowUpPathsModal.tsx
// Lightbox „Folgepfade“ der Top Landingpages: wohin Besucher nach dem Einstieg weiterklicken.
'use client';

import type { LandingPageFollowUpData } from '@/types/landing-page';
import { PageSpinner } from '@/components/ui/Spinner';
import { ArrowRepeat, ArrowRight, Diagram3Fill, XLg } from 'react-bootstrap-icons';

export default function FollowUpPathsModal({ landingPage, data, isLoading, error, onClose, onReload }: {
  landingPage: string | null;
  data: LandingPageFollowUpData | null;
  isLoading: boolean;
  error: string | null;
  onClose: () => void;
  onReload: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center overlay-backdrop backdrop-blur-sm p-4 sm:p-6 animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dashboard-widget-surface w-full max-w-3xl flex flex-col overflow-hidden max-h-[85vh] rounded-lg animate-in zoom-in-95 duration-200">

        {/* Modal Header */}
        <div className="flex items-start justify-between px-6 py-5 border-b border-border-subtle bg-surface flex-shrink-0">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="w-9 h-9 rounded-md bg-accent-tint flex items-center justify-center flex-shrink-0">
              <Diagram3Fill className="text-accent" size={18} />
            </div>
            <div className="min-w-0">
              <h4 className="widget-title text-heading">
                Folgepfade Analyse
              </h4>
              <div className="mt-1 h-[8px] max-w-[180px]" aria-hidden="true">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 12" width="100%" height="8">
                  <defs>
                    <linearGradient id="google-clean-gradient-followup-paths" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="var(--dp-chart-1)" />
                      <stop offset="25%" stopColor="var(--dp-chart-1)" />
                      <stop offset="25%" stopColor="var(--dp-chart-4)" />
                      <stop offset="50%" stopColor="var(--dp-chart-4)" />
                      <stop offset="50%" stopColor="var(--dp-chart-3)" />
                      <stop offset="75%" stopColor="var(--dp-chart-3)" />
                      <stop offset="75%" stopColor="var(--dp-chart-2)" />
                      <stop offset="100%" stopColor="var(--dp-chart-2)" />
                    </linearGradient>
                  </defs>
                  <rect width="100%" height="12" rx="6" fill="url(#google-clean-gradient-followup-paths)" />
                </svg>
              </div>
              {landingPage && (
                <div className="mt-2 text-xs text-muted truncate" title={landingPage}>
                  {landingPage}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0 ml-4">
            {data && (
              <button
                onClick={() => onReload()}
                className="p-2 text-faint hover:text-body hover:bg-surface-tertiary rounded-lg transition-colors"
                title="Aktualisieren"
              >
                <ArrowRepeat size={18} />
              </button>
            )}
            <button
              onClick={onClose}
              className="p-2 text-faint hover:text-body hover:bg-surface-tertiary rounded-lg transition-colors"
              title="Schließen"
            >
              <XLg size={18} />
            </button>
          </div>
        </div>

        {/* Modal Content */}
        <div className="flex-1 overflow-y-auto p-6 bg-surface custom-scrollbar">

          {/* Loading State */}
          {isLoading && (
            <PageSpinner label="Nutzerverhalten wird analysiert" className="py-12" />
          )}

          {/* Error State */}
          {error && !isLoading && (
            <div className="bg-danger-bg border border-border rounded-xl p-6 text-center">
              <p className="text-danger font-medium mb-2">Fehler beim Laden der Daten</p>
              <p className="text-danger text-sm mb-4">{error}</p>
              <button
                onClick={() => onReload()}
                className="px-4 py-2 bg-surface text-danger text-sm font-medium rounded-lg border border-border hover:bg-danger-bg transition-colors"
              >
                Erneut versuchen
              </button>
            </div>
          )}

          {/* Data State */}
          {data && !isLoading && !error && (
            <div className="space-y-4">
              {/* Summary */}
              <div className="grid grid-cols-2 gap-6 border-b border-border-subtle pb-5 mb-5">
                <div>
                  <div className="text-xs text-muted font-semibold mb-1">Einstiege</div>
                  <div className="widget-metric text-heading">
                    {data.landingPageSessions.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted font-semibold mb-1">Verschiedene Folgepfade</div>
                  <div className="widget-metric text-heading">
                    {data.followUpPaths.length}
                  </div>
                </div>
              </div>

              {data.followUpPaths.length === 0 ? (
                <div className="text-center py-12 bg-surface-secondary rounded-xl border border-dashed border-border">
                  <div className="text-faint mb-2">📉</div>
                  <h5 className="text-body font-medium mb-1">Keine Folgepfade gefunden</h5>
                  <p className="text-muted text-sm max-w-md mx-auto">
                    Nutzer verlassen die Website scheinbar direkt nach dem Besuch dieser Seite oder blockieren das Tracking.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {data.followUpPaths.map((fp, idx) => {
                    const maxSessions = data.followUpPaths[0]?.sessions || 1;
                    const barWidth = Math.max((fp.sessions / maxSessions) * 100, 2);
                    const percentOfLandingPage = data.landingPageSessions > 0
                      ? (fp.sessions / data.landingPageSessions) * 100
                      : 0;

                    return (
                      <div
                        key={idx}
                        className="flex items-center gap-4 p-3 bg-surface-secondary border border-border-subtle rounded-md transition-colors hover:border-theme-border-strong group"
                      >
                        <div className="widget-control w-8 h-8 bg-accent-tint text-accent rounded-md flex items-center justify-center flex-shrink-0">
                          {idx + 1}
                        </div>

                        <ArrowRight className="text-faint flex-shrink-0" size={16} />

                        <div className="flex-1 min-w-0 py-1">
                          <div className="widget-item-title text-strong truncate mb-1.5" title={fp.path}>
                            {fp.path}
                          </div>
                          <div className="h-2 bg-surface-tertiary rounded-full overflow-hidden">
                            <div
                              className="h-full bg-accent-solid rounded-full"
                              style={{ width: `${barWidth}%` }}
                            />
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                          <div className="bg-accent-solid text-white px-3 py-1.5 rounded-md text-xs font-semibold min-w-[80px] text-center">
                            {fp.sessions.toLocaleString()} Sess.
                          </div>
                          <div className="bg-surface-tertiary text-body px-3 py-1.5 rounded-md text-xs font-medium min-w-[65px] text-center" title="Anteil der Landingpage-Besucher">
                            {percentOfLandingPage.toFixed(1)}%
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        {data && !isLoading && !error && (
          <div className="px-6 py-4 border-t border-border-subtle bg-surface-secondary text-12 text-muted">
            Die Prozentangabe rechts zeigt, wie viel Prozent der gesamten Einstiege auf diesen speziellen Folgepfad weitergeklickt haben.
          </div>
        )}

      </div>
    </div>
  );
}
