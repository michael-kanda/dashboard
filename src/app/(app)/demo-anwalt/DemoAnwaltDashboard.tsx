'use client';

import { useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { InfoCircleFill } from 'react-bootstrap-icons';
import ProjectDashboard from '@/components/ProjectDashboard';
import { parseDateRange } from '@/lib/date-range-param';
import { AiTrafficExtendedDemoContext } from '@/hooks/useAiTrafficExtended';
import { getDemoAiTrafficExtended, getDemoData } from './demo-ranges';
import { demoEvents, demoGoals } from './demo-goals-events';
import { demoTechWatch } from './demo-tech-watch';

export default function DemoAnwaltDashboard() {
  // Zeitraum steht im Link (?range=6m): Das Dashboard schreibt ihn beim Umschalten hinein,
  // so öffnen geteilte Links und Zurück/Vor im Browser denselben Zeitraum.
  const searchParams = useSearchParams();
  const dateRange = parseDateRange(searchParams.get('range') ?? undefined);
  // Zahlen passend zum gewählten Zeitraum (30 Tage bis 24 Monate)
  const dashboardData = useMemo(() => getDemoData(dateRange), [dateRange]);
  const aiTrafficExtended = useMemo(() => getDemoAiTrafficExtended(dateRange), [dateRange]);

  return (
    <AiTrafficExtendedDemoContext.Provider value={aiTrafficExtended}>
      <div className="px-[clamp(16px,3vw,40px)] pt-5 print:hidden">
        <div className="flex items-start gap-3 rounded-container border border-border bg-accent-tint px-4 py-3 text-14 leading-[1.5] text-body" role="note">
          <InfoCircleFill size={16} className="mt-0.5 flex-shrink-0 text-accent" aria-hidden="true" />
          <p>
            <span className="font-semibold text-heading">Demo mit Beispieldaten.</span>{' '}
            Unten rechts können Sie DataMax ausprobieren: Der KI-Assistent erklärt die Zahlen in Klartext, in der Testversion bis zu 5 Fragen. Fragen?{' '}
            <a href="mailto:michael@datapeak.at" className="font-medium text-accent hover:underline">michael@datapeak.at</a>
          </p>
        </div>
      </div>
      <ProjectDashboard
        data={dashboardData}
        isLoading={false}
        dateRange={dateRange}
        domain="kanzlei-demo.at"
        userRole="BENUTZER"
        userEmail="demo@datapeak.at"
        userAnsprache="Willkommen in der öffentlichen Demo"
        showLandingPages
        showGoogleAds
        showPromptTracking
        dashboardInfoText="Demo-Hinweis: Diese öffentliche Ansicht verwendet ausschließlich fiktive Werte für eine Rechtsanwaltskanzlei. Es werden keine echten Kunden- oder Google-Daten geladen. DataMax beantwortet in der Testversion bis zu 5 Fragen zu diesen Beispieldaten. Fragen zur Demo: michael@datapeak.at"
        dataMaxEnabled
        isDemo
        events={demoEvents}
        goals={demoGoals}
        techWatch={demoTechWatch}
      />
    </AiTrafficExtendedDemoContext.Provider>
  );
}
