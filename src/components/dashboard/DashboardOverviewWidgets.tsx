'use client';

import type { RefObject } from 'react';
import type { DateRangeOption } from '@/components/DateRangeSelector';
import type { ActiveKpi, ProjectDashboardData } from '@/lib/dashboard-shared';
import type { ProjectDashboardViewModel } from './view-model';
import ProjectTimelineWidget from '@/components/ProjectTimelineWidget';
import AiAnalysisWidget from '@/components/AiAnalysisWidget';
import LocalSeoMapWidget from '@/components/LocalSeoMapWidget';
import ChartEventsPanel from './ChartEventsPanel';
import ProjectGoalsWidget from './ProjectGoalsWidget';
import TechWatchWidget from './TechWatchWidget';
import ConversionGoalsWidget from '@/components/ConversionGoalsWidget';
import DailyActivityCard from '@/components/DailyActivityCard';
import type { ProjectEvent } from '@/lib/project-events';
import type { GoalView } from '@/lib/project-goals';
import type { TechWatchView } from '@/lib/tech-watch/view';
import {
  GoogleGenAiVisibilityCard,
  KpiTrendChart,
  TableauKpiGrid,
} from './dynamic-widgets';

interface DashboardOverviewWidgetsProps {
  data: ProjectDashboardData;
  model: ProjectDashboardViewModel;
  isLoading: boolean;
  dateRange: DateRangeOption;
  projectId?: string;
  domain?: string;
  userRole: string;
  projectTimelineActive: boolean;
  activeKpi: ActiveKpi;
  onActiveKpiChange: (kpi: ActiveKpi) => void;
  chartRef: RefObject<HTMLDivElement | null>;
  events?: ProjectEvent[];
  goals?: GoalView[];
  canEditEvents?: boolean;
  canEditGoals?: boolean;
  techWatch?: TechWatchView | null;
  canCheckTech?: boolean;
  techSettingsHref?: string;
}

export default function DashboardOverviewWidgets({
  data,
  model,
  isLoading,
  dateRange,
  projectId,
  domain,
  userRole,
  projectTimelineActive,
  activeKpi,
  onActiveKpiChange,
  chartRef,
  events = [],
  goals = [],
  canEditEvents = false,
  canEditGoals = false,
  techWatch = null,
  canCheckTech = false,
  techSettingsHref,
}: DashboardOverviewWidgetsProps) {
  return (
    <>
      {projectId && projectTimelineActive && model.canShow('projectTimeline') && (
        <div className="mb-6 print-timeline">
          <ProjectTimelineWidget projectId={projectId} />
        </div>
      )}

      {techWatch && model.canShow('technikWaechter') && (
        <TechWatchWidget view={techWatch} projectId={projectId} canCheck={canCheckTech} isAdmin={model.isAdmin} settingsHref={techSettingsHref} />
      )}

      {projectId && model.canShow('aiAnalysis') && (
        <div id="section-ai-analyse" className="mt-8 scroll-mt-20 print:hidden">
          <AiAnalysisWidget
            projectId={projectId}
            domain={domain}
            dateRange={dateRange}
            chartRef={chartRef}
            kpis={model.exportKpis}
            googleAdsData={model.modules.googleAds.data.report ?? undefined}
          />
        </div>
      )}

      {model.canShow('kpis') && (
        <div id="section-kpis" className="mt-8 scroll-mt-20 print-kpi-grid">
          {model.extendedKpis && (
            <TableauKpiGrid
              kpis={model.extendedKpis}
              isLoading={isLoading}
              allChartData={model.allChartData}
              apiErrors={model.errors}
              dateRange={dateRange}
              reportingPeriod={model.reportingPeriod}
              analyticsSource={model.analyticsSource}
              comparison={model.comparison}
              brandSplit={data.brandSplit}
              visitorBreakdown={data.visitorBreakdown}
              conversionGoalsActive={Boolean(model.conversionGoals)}
              conversionGoalsWithAds={Boolean(model.conversionGoalsWithAds)}
            />
          )}
        </div>
      )}

      <ProjectGoalsWidget projectId={projectId} goals={goals} canEdit={canEditGoals} />

      {model.conversionGoals && (
        <div id="section-abschluesse" className="mt-8 scroll-mt-20">
          <ConversionGoalsWidget
            data={model.conversionGoals}
            reportingPeriod={model.reportingPeriod}
            comparisonMode={model.comparison?.mode}
            previousYearAvailable={model.conversionGoalsPreviousYear}
            searchTermsByPath={data.landingPageQueries}
            googleAdsVisible={model.render.googleAds}
            googleAdsConversions={model.modules.googleAds.data.conversions}
            googleAdsConversionValue={model.modules.googleAds.data.conversionValue}
          />
        </div>
      )}

      {model.canShow('trend') && (
        <div id="section-verlauf" className="mt-8 scroll-mt-20 print-trend-chart" ref={chartRef}>
          <KpiTrendChart
            activeKpi={activeKpi}
            onKpiChange={(kpi) => onActiveKpiChange(kpi as ActiveKpi)}
            allChartData={model.allChartData}
            weatherData={data.weatherData}
            reportingPeriod={model.reportingPeriod}
            kpiKeys={model.trendKpis}
            webSourceLabel={model.analyticsSource === 'vercel' ? 'Vercel' : undefined}
            comparison={model.comparison}
            kpiLabels={model.trendKpiLabels}
            events={events}
          />
          <ChartEventsPanel projectId={projectId} events={events} canEdit={canEditEvents} />
        </div>
      )}

      {model.canShow('dailyActivity') && model.dailyActivity?.days.some((day) => day.visitors > 0) && (
        <div id="section-tagesmuster" className="mt-8 scroll-mt-20">
          <DailyActivityCard data={model.dailyActivity} />
        </div>
      )}

      {model.render.localSeo && model.modules.localSeo.data.report && (
        <div id="section-local-seo" className="mt-8 scroll-mt-20 print:hidden">
          <LocalSeoMapWidget
            data={model.modules.localSeo.data.report}
            projectId={projectId}
            userRole={userRole}
            reportingPeriod={model.reportingPeriod}
          />
        </div>
      )}

      {model.canShow('googleGenAi') && (
        <div id="section-google-genai" className="mt-8 scroll-mt-20 print:hidden">
          <GoogleGenAiVisibilityCard
            data={data.googleGenAi}
            projectId={projectId}
            userRole={userRole}
          />
        </div>
      )}
    </>
  );
}
