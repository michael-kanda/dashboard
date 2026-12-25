// src/lib/google/genai-loader.ts
// Zahlen zu Googles KI-Antworten samt Vergleich, Verdrängungs-Check und manuellem Export als Notlösung
// (aus google-data-loader.ts ausgelagert).
import type { ApiErrorStatus, GoogleGenAiPerformanceData, LandingPageQueries } from '@/lib/dashboard-shared';
import { errorFields } from '@/lib/errors';
import { addDisplacementTips } from '@/lib/genai-displacement-tips';
import { getGoogleGenAiPerformanceData, getGscPageTotals } from '@/lib/google-api';
import { calculateChange } from '@/lib/google-data-helpers';
import { normalizeManualGoogleGenAiData } from '@/lib/google-genai-manual';
import { logger } from '@/lib/logger';
import type { User } from '@/lib/schemas';
import type { getReportingWindow } from '@/lib/sync/cache-policy';
import { buildGenAiDisplacement, selectDisplacementCandidates } from './genai-displacement';
import { emptyGoogleGenAiPerformance, isGenAiRangeFullyCovered } from './gsc-genai';

/** Fehler bricht den Abgleich nicht ab, sondern landet in apiErrors.genAi. */
export async function loadGoogleGenAi(
  user: User,
  siteUrl: string,
  window: ReturnType<typeof getReportingWindow>,
  { gscImpressionsTotal, landingPageQueries }: { gscImpressionsTotal: number; landingPageQueries: LandingPageQueries },
  apiErrors: ApiErrorStatus,
): Promise<GoogleGenAiPerformanceData | undefined> {
  const { startDate: startDateStr, endDate: endDateStr, previousStartDate: prevStartStr, previousEndDate: prevEndStr } = window;
  let googleGenAi: GoogleGenAiPerformanceData | undefined;

  try {
    // Vergleich nur, wenn Google für den ganzen Vorzeitraum GenAI-Daten hat (ab 18.05.2026).
    const [genAiFetched, genAiPrevious] = await Promise.all([
      getGoogleGenAiPerformanceData(siteUrl, startDateStr, endDateStr),
      isGenAiRangeFullyCovered(prevStartStr)
        ? getGoogleGenAiPerformanceData(siteUrl, prevStartStr, prevEndStr)
        : Promise.resolve(null),
    ]);
    let genAiCurrent = genAiFetched;
    // Schutz: Liefert die API mit scope dieselbe Summe wie ohne, wurde scope ignoriert.
    // Dann lieber nichts zeigen als die Gesamtzahlen als KI-Zahlen auszugeben.
    if (
      genAiCurrent.status === 'available'
      && !genAiCurrent.availableFrom
      && gscImpressionsTotal > 0
      && genAiCurrent.totalImpressions === gscImpressionsTotal
    ) {
      console.error('[Google GenAI] scope=generativeAi liefert die Gesamtsumme, Daten verworfen.');
      apiErrors.genAi = 'GenAI-Abfrage lieferte Gesamtzahlen (scope ignoriert)';
      genAiCurrent = emptyGoogleGenAiPerformance(
        'api_unsupported',
        'Google hat die Zahlen zu KI-Antworten für diese Website gerade nicht getrennt geliefert. Beim nächsten Abgleich versuchen wir es erneut.',
      );
    }
    const canCompare = genAiCurrent.status !== 'api_unsupported'
      && genAiPrevious !== null
      && genAiPrevious.status !== 'api_unsupported';
    googleGenAi = {
      ...genAiCurrent,
      impressionsChange: canCompare
        ? calculateChange(genAiCurrent.totalImpressions, genAiPrevious.totalImpressions)
        : undefined,
      clicksChange: canCompare
        ? calculateChange(genAiCurrent.totalClicks ?? 0, genAiPrevious.totalClicks ?? 0)
        : undefined,
    };

    // KI-Verdrängungs-Check: nur mit vollständigem Vorzeitraum und Seitenzahlen beider Zeiträume.
    if (canCompare && genAiCurrent.status === 'available' && genAiCurrent.topPages.length > 0) {
      try {
        const candidates = selectDisplacementCandidates(genAiCurrent.topPages, genAiPrevious.topPages);
        if (candidates.length > 0) {
          const [overall, overallPrevious] = await Promise.all([
            getGscPageTotals(siteUrl, candidates, startDateStr, endDateStr),
            getGscPageTotals(siteUrl, candidates, prevStartStr, prevEndStr),
          ]);
          const displacement = buildGenAiDisplacement({
            genAiPages: genAiCurrent.topPages.filter((page) => candidates.includes(page.key)),
            genAiPagesPrevious: genAiPrevious.topPages,
            overall,
            overallPrevious,
          });
          displacement.items = await addDisplacementTips(displacement.items, landingPageQueries, user.domain);
          googleGenAi.displacement = displacement;
        } else {
          googleGenAi.displacement = { items: [], checkedPages: 0 };
        }
      } catch (e: unknown) {
        console.warn('[KI-Verdrängung] Fehler (ignoriert):', e);
      }
    }
  } catch (e: unknown) {
    console.warn('[Google GenAI] Fehler (ignoriert):', e);
    apiErrors.genAi = errorFields(e).message || 'Google GenAI Report nicht verfügbar';
  }

  const manualGenAi = normalizeManualGoogleGenAiData(user.google_genai_manual_data);
  // Manueller Export nur noch als Notlösung, wenn die API selbst fehlschlägt.
  // Liefert sie keine Zeilen, hatte die Website schlicht keine KI-Einblendungen.
  if (manualGenAi && (!googleGenAi || googleGenAi.status === 'api_unsupported')) {
    googleGenAi = manualGenAi;
    logger.info('[Google GenAI] Nutze manuellen GSC-Export-Fallback.');
  }

  return googleGenAi;
}
