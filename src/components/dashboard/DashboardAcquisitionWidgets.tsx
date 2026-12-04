'use client';

import type { DateRangeOption } from '@/components/DateRangeSelector';
import type { ProjectDashboardViewModel } from './view-model';
import GoogleAdsWidget from '@/components/GoogleAdsWidget';
import SemrushTopKeywords from '@/components/SemrushTopKeywords';
import SemrushTopKeywords02 from '@/components/SemrushTopKeywords02';
import { CharlotteWidget, FragenKreislaufWidget, TableauPieChart } from './dynamic-widgets';

interface DashboardAcquisitionWidgetsProps {
  model: ProjectDashboardViewModel;
  isLoading: boolean;
  dateRange: DateRangeOption;
  projectId?: string;
  isDemo?: boolean;
}

export default function DashboardAcquisitionWidgets({
  model,
  isLoading,
  dateRange,
  projectId,
  isDemo = false,
}: DashboardAcquisitionWidgetsProps) {
  const { trafficBreakdowns, trafficBreakdownCount } = model.render;
  const ga4 = model.modules.ga4.data;

  return (
    <>
      {trafficBreakdownCount > 0 && (
        <div
          id="section-zugriffe"
          className={`grid grid-cols-1 gap-6 mt-8 scroll-mt-20 print-pie-grid ${
            trafficBreakdownCount === 2
              ? 'lg:grid-cols-2'
              : trafficBreakdownCount === 3
                ? 'lg:grid-cols-3'
                : ''
          }`}
        >
          {trafficBreakdowns.channels && (
            <TableauPieChart
              data={ga4.breakdowns.channels}
              title="Zugriffe nach Channel"
              isLoading={isLoading}
              error={ga4.displayError ?? undefined}
              reportingPeriod={model.reportingPeriod}
            />
          )}
          {trafficBreakdowns.countries && (
            <TableauPieChart
              data={ga4.breakdowns.countries}
              title="Zugriffe nach Land"
              isLoading={isLoading}
              error={ga4.displayError ?? undefined}
              reportingPeriod={model.reportingPeriod}
            />
          )}
          {trafficBreakdowns.devices && (
            <TableauPieChart
              data={ga4.breakdowns.devices}
              title="Zugriffe nach Endgerät"
              isLoading={isLoading}
              error={ga4.displayError ?? undefined}
              reportingPeriod={model.reportingPeriod}
            />
          )}
        </div>
      )}

      {model.render.googleAds && model.modules.googleAds.data.report && (
        <div id="section-google-ads" className="mt-8 scroll-mt-20 transition-all duration-300">
          <GoogleAdsWidget
            data={model.modules.googleAds.data.report}
            error={model.modules.googleAds.meta.issues[0]?.message}
            isLoading={isLoading}
            dateRange={dateRange}
            showSourceComparison={model.isAdmin}
          />
        </div>
      )}

      {model.render.charlotte && model.charlotte && (
        <div id="section-charlotte" className="mt-8 scroll-mt-20">
          <CharlotteWidget
            data={model.charlotte}
            projectId={projectId}
            canSeeQuestions={model.render.charlotteQuestions}
            isAdmin={model.isAdmin}
            reportingPeriod={model.reportingPeriod}
          />
        </div>
      )}

      {/* Fragen-Kreislauf: Fragetexte gibt es nur mit Sitzung, nie im Gastlink (charlotteQuestions) */}
      {model.render.charlotte && model.render.charlotteQuestions && model.charlotte?.status === 'available' &&
        (model.charlotte.demoFragenKreislauf || (projectId && !isDemo)) && (
        // Eigener Abschnitt (id section-fragen-kreislauf) im Widget: ohne Inhalt kein toter Eintrag in der Seitenleiste
        <FragenKreislaufWidget
          data={model.charlotte.demoFragenKreislauf}
          projectId={projectId}
          isAdmin={model.isAdmin}
          isDemo={isDemo}
        />
      )}

      {model.render.semrush && (
        <div
          id="section-semrush"
          className={`grid grid-cols-1 gap-6 mt-8 scroll-mt-20 print-semrush-grid ${
            model.render.semrushPrimary && model.render.semrushSecondary ? 'lg:grid-cols-2' : ''
          }`}
        >
          {model.render.semrushPrimary && (
            <div className="dashboard-widget-surface rounded-lg p-4 sm:p-6">
              <SemrushTopKeywords projectId={projectId} />
            </div>
          )}
          {model.render.semrushSecondary && (
            <div className="dashboard-widget-surface rounded-lg p-4 sm:p-6">
              <SemrushTopKeywords02 projectId={projectId} />
            </div>
          )}
        </div>
      )}
    </>
  );
}
