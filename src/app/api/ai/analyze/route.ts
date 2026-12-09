// src/app/api/ai/analyze/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { buildGa4GoogleAdsLevelRows } from '@/lib/google-ads-table';
import { auth } from '@/lib/auth';
import { canAccessProject } from '@/lib/project-access';
import { sql } from '@vercel/postgres';
import { getOrFetchGoogleData } from '@/lib/google-data-loader';
import { createGoogle as createGoogleGenerativeAI } from '@ai-sdk/google';
import { streamText } from 'ai';
import crypto from 'node:crypto';
import type { User } from '@/lib/schemas'; 
import { getAiModels, textStreamResponse } from '@/lib/ai-config';
import { getProjectIndexingStatus } from '@/lib/indexing-status';
import { logger } from '@/lib/logger';
import { consumeDataMaxQuota, quotaExceededResponse, quotaHeaders } from '@/lib/datamax-quota';
import { buildAnalysisSystemPrompt } from '@/lib/ai-analysis/system-prompt';
import { analyticsSourceNote } from '@/lib/vercel-analytics/ai-note';

const google = createGoogleGenerativeAI({
  apiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || '',
});

export const runtime = 'nodejs';

// Hilfsfunktionen
const fmt = (val?: number) => (val ? val.toLocaleString('de-DE') : '0');
const change = (val?: number) => {
  if (val === undefined || val === null) return '0';
  const prefix = val > 0 ? '+' : '';
  return `${prefix}${val.toFixed(1)}`;
};

function createHash(data: string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ message: 'Nicht autorisiert' }, { status: 401 });
    }

    // Demo-Modus: simulierte Antwort ohne KI-Aufruf
    const isDemo = session.user.is_demo === true;
    
    if (isDemo) {
      logger.debug('[AI Analyze] Demo-User erkannt. Simuliere Antwort...');
      
      await new Promise(resolve => setTimeout(resolve, 2000));

      const demoResponse = `<h4 class="font-bold text-indigo-900 mb-3 text-base">Zeitplan:</h4>
<p class="mb-4 text-body">Status: Laufende Betreuung<br>Monat: Fortlaufend / Offen</p>
<h4 class="font-bold text-indigo-900 mt-6 mb-3 text-base">Performance Kennzahlen:</h4>
<ul class="space-y-2 mb-4 text-sm text-secondary list-none pl-1">
<li class="flex gap-2"><span class="text-indigo-400 mt-1">•</span><span>Nutzer (Gesamt): <span class="font-semibold text-heading">2.847</span> (<span class="text-emerald-600 font-bold">+19,2%</span>)</span></li>
<li class="flex gap-2"><span class="text-indigo-400 mt-1">•</span><span>Klassische Besucher: <span class="font-semibold text-heading">2.713</span></span></li>
<li class="flex gap-2"><span class="text-indigo-400 mt-1">•</span><span>Sichtbarkeit in KI-Systemen: <span class="font-semibold text-heading">134</span></span></li>
<li class="flex gap-2"><span class="text-indigo-400 mt-1">•</span><span>Impressionen: <span class="font-semibold text-heading">28.934</span> (<span class="text-emerald-600 font-bold">+22,3%</span>)</span></li>
<li class="flex gap-2"><span class="text-indigo-400 mt-1">•</span><span>Klicks: <span class="font-semibold text-heading">1.247</span> (<span class="text-emerald-600 font-bold">+18,5%</span>)</span></li>
<li class="flex gap-2"><span class="text-indigo-400 mt-1">•</span><span>Conversions: <span class="font-semibold text-heading">127</span> (<span class="text-emerald-600 font-bold">+31,5%</span>)</span></li>
<li class="flex gap-2"><span class="text-indigo-400 mt-1">•</span><span>Interaktionsrate: <span class="font-semibold text-heading">68,5%</span></span></li>
</ul>
<div class="mt-6 p-4 bg-emerald-50 rounded-xl border border-emerald-100 flex items-start gap-4 shadow-sm">
<div class="bg-surface p-2.5 rounded-full text-emerald-600 shadow-sm mt-1">🏆</div>
<div><div class="text-10 font-bold text-emerald-700 uppercase tracking-wider mb-1">Top Erfolg</div>
<div class="text-sm font-semibold text-emerald-900 leading-relaxed">Starker Zuwachs bei Conversions (+31,5%) und stabile Engagement-Rate</div></div>
</div>[[SPLIT]]<p class="mb-4 font-medium">Sehr geehrte Kundin, sehr geehrter Kunde,</p>
<h4 class="font-bold text-indigo-900 mt-6 mb-3 text-base">Zusammenfassung:</h4>
<p class="mb-4 leading-relaxed text-body">Ihr Demo-Shop entwickelt sich hervorragend! Die Besucherzahlen zeigen einen starken Aufwärtstrend (+24% im Vergleich zum Zeitraum davor). Besonders erfreulich: Die Conversion-Rate ist auf stabile 3,2% gestiegen.</p>
<h4 class="font-bold text-indigo-900 mt-6 mb-3 text-base">Top Seiten (Umsatz):</h4>
<ul class="space-y-2 mb-4 text-sm text-secondary list-none pl-1">
<li class="flex gap-2"><span class="text-indigo-400 mt-1">•</span><span>/produkte/sneaker-collection (52 Conversions)</span></li>
<li class="flex gap-2"><span class="text-indigo-400 mt-1">•</span><span>/sale/sommer-special (38 Conversions)</span></li>
<li class="flex gap-2"><span class="text-indigo-400 mt-1">•</span><span>/landingpage/newsletter-anmeldung (21 Conversions)</span></li>
</ul>
<h4 class="font-bold text-indigo-900 mt-6 mb-3 text-base">Ihr Wachstumspotenzial:</h4>
<p class="mb-4 leading-relaxed text-body">Wir haben tolles Potenzial entdeckt! Viele Menschen suchen nach "sneaker online kaufen", und Sie sind schon fast ganz vorne dabei (Position 4.2). Kleine Anpassungen an Ihren Meta-Beschreibungen und internen Verlinkungen können hier noch mehr Besucher bringen.</p>`;

      return new NextResponse(demoResponse, {
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }

    const body = await req.json();
    const { projectId, dateRange, googleAdsData, customerView } = body;
    const userRole = customerView === true ? 'BENUTZER' : session.user.role; // Kundenansicht: Rolle nur herabsetzen

    if (!projectId || !dateRange) {
      return NextResponse.json({ message: 'Fehlende Parameter' }, { status: 400 });
    }
    if (!(await canAccessProject(session.user, projectId))) {
      return NextResponse.json({ message: 'Zugriff verweigert' }, { status: 403 });
    }

    // 1. Daten laden
    const { rows } = await sql`
      SELECT *
      FROM users WHERE id::text = ${projectId}
    `;

    if (rows.length === 0) return NextResponse.json({ message: 'Projekt nicht gefunden' }, { status: 404 });
    
    // Expliziter Cast zu User
    const project = rows[0] as unknown as User;
    const data = await getOrFetchGoogleData(project, dateRange);
    if (!data || !data.kpis) return NextResponse.json({ message: 'Keine Daten' }, { status: 400 });
    const indexingStatus = await getProjectIndexingStatus(projectId);
    const effectiveGoogleAdsData = googleAdsData?.totals
      ? googleAdsData
      : data.googleAdsData;
    const googleAdsEnabled = Boolean(
      effectiveGoogleAdsData?.totals
      && (
        effectiveGoogleAdsData.source === 'sheet'
        || (effectiveGoogleAdsData.rows?.length ?? 0) > 0
        || (effectiveGoogleAdsData.campaignRows?.length ?? 0) > 0
      )
    );

    const kpis = data.kpis;

    // Timeline Logik
    let timelineInfo = "";
    let startDateStr = "";
    let endDateStr = "";
    
    if (project.project_timeline_active) {
        const start = new Date(project.project_start_date || project.createdAt || new Date());
        const now = new Date();
        const duration = project.project_duration_months || 6;
        const diffMonths = Math.ceil(Math.abs(now.getTime() - start.getTime()) / (1000 * 60 * 60 * 24 * 30)); 
        const currentMonth = Math.min(diffMonths, duration);
        
        const end = new Date(start);
        end.setMonth(start.getMonth() + duration);
        
        timelineInfo = `Aktiver Monat: ${currentMonth} von ${duration}`;
        startDateStr = start.toLocaleDateString('de-DE');
        endDateStr = end.toLocaleDateString('de-DE');
    } else {
        timelineInfo = "Laufende Betreuung";
        startDateStr = "Fortlaufend";
        endDateStr = "Offen";
    }

    // Datenaufbereitung
    const aiShare = data.aiTraffic && kpis.sessions?.value
      ? (data.aiTraffic.totalSessions / kpis.sessions.value * 100).toFixed(1)
      : '0';

    const topKeywords = data.topQueries?.slice(0, 5)
      .map((q) => `- "${q.query}" (Pos: ${q.position.toFixed(1)}, Klicks: ${q.clicks})`)
      .join('\n') || 'Keine Keywords';

    // ✅ SEO CHANCEN (Striking Distance Keywords - Position 4-20)
    const seoOpportunities = data.topQueries
      ?.filter((q) => q.position >= 4 && q.position <= 20)
      .sort((a, b) => b.impressions - a.impressions)
      .slice(0, 5)
      .map((q) => `- "${q.query}" (Pos: ${q.position.toFixed(1)}, Impr: ${q.impressions})`)
      .join('\n') || 'Keine SEO-Chancen identifiziert';

    // ✅ Erweiterter Filter für Data Max
    const topConverters = data.topConvertingPages
      ?.filter((p) => {
         const path = p.path.toLowerCase();
         const isStandardExcluded = 
            path.includes('danke') || 
            path.includes('thank') || 
            path.includes('success') || 
            path.includes('confirmation') ||
            path.includes('impressum') ||
            path.includes('datenschutz') ||
            path.includes('widerruf') ||
            path.includes('agb');
         const isTechnical = 
            path.includes('search') ||
            path.includes('suche') ||
            path.includes('404') ||
            path.includes('undefined');
         return !isStandardExcluded && !isTechnical;
      })
      .map((p) => {
         if (p.conversions > 0) {
           return `- "${p.path}": ${p.conversions} Conv. (Rate: ${p.conversionRate}%, Eng: ${p.engagementRate}%)`;
         } else {
           return `- "${p.path}": ${p.engagementRate}% Engagement (bei 0 Conversions)`;
         }
      })
      .slice(0, 10)
      .join('\n') || 'Keine relevanten Content-Daten verfügbar.';
      
    const topChannels = data.channelData?.slice(0, 3)
      .map((c) => `${c.name} (${fmt(c.value)})`)
      .join(', ') || 'Keine Kanal-Daten';

    // ✅ NEU: Google Ads Daten (aus Frontend/Sheet)
    let googleAdsSection = '';
    if (googleAdsEnabled && effectiveGoogleAdsData?.totals) {
      const adsTotals = effectiveGoogleAdsData.totals;
      const fmtCur = (v: number) => v?.toFixed(2).replace('.', ',') + ' €';
      const adsCpc = adsTotals.clicks > 0 ? adsTotals.cost / adsTotals.clicks : 0;
      
      googleAdsSection = `
      ===== GOOGLE ADS (Bezahlte Werbung) =====
      Gesamtkosten: ${fmtCur(adsTotals.cost || 0)}
      Klicks (Ads): ${fmt(adsTotals.clicks || 0)}
      Ø CPC: ${fmtCur(adsCpc)}
      Conversions (Ads): ${fmt(adsTotals.conversions || 0)}
      CTR/Interaktionsrate: ${(adsTotals.interactionRate || 0).toFixed(1)}%`;
      
      // Kampagnen-Breakdown
      const campaigns = effectiveGoogleAdsData.campaignRows || [];
      if (campaigns.length > 0) {
        // Aggregiere nach Kampagnenname
        const campMap = new Map<string, { cost: number; clicks: number; conversions: number }>();
        for (const r of campaigns) {
          const key = r.campaign || '(unbekannt)';
          const existing = campMap.get(key) || { cost: 0, clicks: 0, conversions: 0 };
          existing.cost += r.cost || 0;
          existing.clicks += r.clicks || 0;
          existing.conversions += r.conversions || 0;
          campMap.set(key, existing);
        }
        
        googleAdsSection += `\n\n      KAMPAGNEN:`;
        for (const [name, v] of campMap) {
          const campCpc = v.clicks > 0 ? v.cost / v.clicks : 0;
          googleAdsSection += `\n      - ${name}: ${fmtCur(v.cost)} | ${v.clicks} Klicks | CPC ${fmtCur(campCpc)} | ${v.conversions} Conv.`;
        }
      } else if (effectiveGoogleAdsData.source !== 'sheet') {
        const ga4Campaigns = buildGa4GoogleAdsLevelRows(effectiveGoogleAdsData, 'campaign');
        if (ga4Campaigns.length > 0) {
          googleAdsSection += `\n\n      KAMPAGNEN:`;
          for (const c of ga4Campaigns.sort((a, b) => b.cost - a.cost)) {
            googleAdsSection += `\n      - ${c.label}: ${fmtCur(c.cost)} | ${c.clicks} Klicks | CPC ${fmtCur(c.cpc)} | ${c.conversions} Conv.`;
          }
        }
      }
    }

    // ✅ NEU: KI-Traffic Analyse mit Quellen und Top-Seiten
    const aiTrafficSources = data.aiTraffic?.topAiSources
      ?.slice(0, 5)
      .map((s) => `- ${s.source}: ${s.sessions} Sitzungen (${s.percentage.toFixed(1)}%)`)
      .join('\n') || 'Keine KI-Quellen erkannt';

    // KI-Traffic Trend-Analyse
    const aiTrend = data.aiTraffic?.trend;
    let aiTrendInfo = 'Keine Trenddaten';
    if (aiTrend && aiTrend.length >= 7) {
      const recentWeek = aiTrend.slice(-7).reduce((sum: number, t: { sessions?: number; value?: number }) => sum + (t.sessions || t.value || 0), 0);
      const previousWeek = aiTrend.slice(-14, -7).reduce((sum: number, t: { sessions?: number; value?: number }) => sum + (t.sessions || t.value || 0), 0);
      if (previousWeek > 0) {
        const trendChange = ((recentWeek - previousWeek) / previousWeek * 100).toFixed(1);
        aiTrendInfo = `Letzte 7 Tage: ${recentWeek} Sitzungen (${Number(trendChange) >= 0 ? '+' : ''}${trendChange}% vs. Vorwoche)`;
      } else {
        aiTrendInfo = `Letzte 7 Tage: ${recentWeek} Sitzungen`;
      }
    }

    const genAi = data.googleGenAi;
    const genAiTrend = genAi?.trend || [];
    let genAiTrendInfo = genAi?.message || 'Keine Google-GenAI-Daten verfügbar';
    if (genAiTrend.length >= 7) {
      const recentWeek = genAiTrend.slice(-7).reduce((sum: number, t: { impressions?: number; value?: number }) => sum + (t.impressions || t.value || 0), 0);
      const previousWeek = genAiTrend.slice(-14, -7).reduce((sum: number, t: { impressions?: number; value?: number }) => sum + (t.impressions || t.value || 0), 0);
      if (previousWeek > 0) {
        const trendChange = ((recentWeek - previousWeek) / previousWeek * 100).toFixed(1);
        genAiTrendInfo = `Letzte 7 Tage: ${recentWeek} GenAI-Impressions (${Number(trendChange) >= 0 ? '+' : ''}${trendChange}% vs. Vorwoche)`;
      } else {
        genAiTrendInfo = `Letzte 7 Tage: ${recentWeek} GenAI-Impressions`;
      }
    }

    const genAiTopPages = genAi?.topPages?.length
      ? genAi.topPages.slice(0, 5).map((page) => `- ${page.key}: ${fmt(page.impressions)} GenAI-Impressions${typeof page.clicks === 'number' ? `, ${fmt(page.clicks)} Klicks` : ''}`).join('\n')
      : 'Keine Top-Seiten verfügbar';

    const genAiStatusLabel = genAi?.status === 'available'
      ? 'verfügbar'
      : genAi?.status === 'api_unsupported'
        ? 'Abruf bei Google gerade fehlgeschlagen'
        : 'nicht verfügbar oder zu wenig Daten';

    let localSeoSection = '';
    if (data.localSeo?.locations?.length) {
      const localTotals = data.localSeo.totals;
      const localLocations = data.localSeo.locations
        .slice()
        .sort((a, b) => (b.conversions - a.conversions) || (b.sessions - a.sessions) || (b.impressions - a.impressions))
        .slice(0, 8)
        .map((location, index) => {
          const topQueries = location.topQueries?.slice(0, 3)
            .map((q) => `"${q.query}" (${fmt(q.impressions)} Impr., ${fmt(q.clicks)} Klicks, Pos. ${q.position?.toFixed(1) ?? 'k.A.'})`)
            .join('; ') || 'keine passenden lokalen GSC-Queries';
          const landingPages = location.topLandingPages?.slice(0, 3)
            .map((p) => `${p.path} (${fmt(p.newUsers || 0)} neue Besucher, ${fmt(p.sessions || 0)} Sessions, ${fmt(p.conversions || 0)} Conv.)`)
            .join('; ') || 'keine Standort-Landingpage-Daten';

          return `${index + 1}. ${location.name} (${[location.postalCode, location.city, location.country].filter(Boolean).join(', ') || 'ohne Standortangabe'})
         GSC: ${fmt(location.clicks)} Klicks, ${fmt(location.impressions)} Impr., CTR ${location.ctr.toFixed(1)}%, Ø Pos. ${location.position?.toFixed(1) ?? 'k.A.'}
         GA4: ${fmt(location.newUsers)} neue Besucher, ${fmt(location.sessions)} Sessions, ${fmt(location.conversions)} Conversions
         Top-Queries: ${topQueries}
         Landingpages: ${landingPages}`;
        })
        .join('\n');

      localSeoSection = `
      ===== LOKALE SICHTBARKEIT =====
      Summen: ${fmt(localTotals.clicks)} GSC-Klicks | ${fmt(localTotals.impressions)} GSC-Impressionen | ${fmt(localTotals.newUsers || 0)} neue Besucher | ${fmt(localTotals.sessions)} Sessions | ${fmt(localTotals.conversions)} Conversions

      STANDORTE:
      ${localLocations}

      DATENLOGIK LOKALE SICHTBARKEIT:
      - GSC: Matching über Standortname, PLZ, Stadt, Keywords/Aliase und Standort-Landingpages.
      - GA4: Neue Besucher, Sessions und Conversions kommen primär aus konfigurierten Standort-Landingpages.
      - GA4-Stadtwerte sind nur Fallback, wenn keine Standort-Landingpages gepflegt sind.
      - Nicht pauschal Stadt-Traffic als Standortleistung interpretieren.
      `;
    }

    let indexingSection = '';
    if (indexingStatus.configured) {
      const indexedShare = indexingStatus.verifiedUrls > 0
        ? (indexingStatus.indexedUrls / indexingStatus.verifiedUrls * 100).toFixed(1)
        : '0.0';
      const priorityUrls = indexingStatus.rows
        .filter((row) => row.status !== 'indexed' || row.hasCanonicalIssue)
        .sort((a, b) => (b.impressions - a.impressions) || (b.clicks - a.clicks))
        .slice(0, 8)
        .map((row) => {
          const reasons = [
            row.coverageState,
            row.hasCanonicalIssue ? 'abweichende Canonical-URL' : null,
            row.inspectionError,
          ].filter(Boolean).join('; ') || row.status;
          return `- ${row.url}: ${reasons} | ${fmt(row.impressions)} Impr. | ${fmt(row.clicks)} Klicks`;
        })
        .join('\n') || 'Kein aktueller Handlungsbedarf erkannt';

      indexingSection = `
      ===== INDEXIERUNGSSTATUS =====
      Sitemap: ${indexingStatus.sitemapUrl || 'nicht angegeben'}
      Synchronisationsstatus: ${indexingStatus.status}
      Sitemap-URLs: ${fmt(indexingStatus.totalUrls)}
      Erfolgreich klassifiziert: ${fmt(indexingStatus.verifiedUrls)} von ${fmt(indexingStatus.totalUrls)} (${fmt(indexingStatus.verificationCoverage)}% Prüfabdeckung)
      Datenstand: ${indexingStatus.isVerificationComplete ? 'vollständig' : 'vorläufig; keine vollständige Bestandsaussage treffen'}
      Indexiert: ${fmt(indexingStatus.indexedUrls)} (${indexedShare}% der erfolgreich klassifizierten URLs)
      Nicht indexiert: ${fmt(indexingStatus.notIndexedUrls)}
      Noch nicht erfolgreich klassifiziert: ${fmt(indexingStatus.unverifiedUrls)}
      Turnusmäßige Nachprüfungen ausstehend: ${fmt(indexingStatus.recheckPendingUrls)}
      Handlungsbedarf: ${fmt(indexingStatus.issueUrls)}
      Letzte Synchronisierung: ${indexingStatus.lastSyncedAt || 'noch nicht synchronisiert'}

      PRIORITÄTS-URLS:
      ${priorityUrls}
      `;
    }

    const summaryData = `
      DOMAIN: ${project.domain}
      ${analyticsSourceNote(data)}
      ZEITPLAN STATUS: ${timelineInfo}
      START: ${startDateStr}
      ENDE: ${endDateStr}
      
      KPIs (Format: Wert (Veränderung%)):
      - Nutzer (Gesamt): ${fmt(kpis.totalUsers?.value)} (${change(kpis.totalUsers?.change)}%)
      - Klassische Besucher: ${fmt(Math.max(0, (kpis.totalUsers?.value || 0) - (data.aiTraffic?.totalUsers || 0)))}
      - Sichtbarkeit in KI-Systemen: ${fmt(data.aiTraffic?.totalUsers || 0)}
      - Impressionen: ${fmt(kpis.impressions?.value)} (${change(kpis.impressions?.change)}%)
      - Klicks: ${fmt(kpis.clicks?.value)} (${change(kpis.clicks?.change)}%)
      - Sitzungen: ${fmt(kpis.sessions?.value)} (${change(kpis.sessions?.change)}%)
      - Conversions: ${fmt(kpis.conversions?.value)} (${change(kpis.conversions?.change)}%)
      - Interaktionsrate: ${fmt(kpis.engagementRate?.value)}%
      - KI-Anteil am Traffic: ${aiShare}%
      - Google GenAI-Impressions: ${fmt(genAi?.totalImpressions || 0)} (${change(genAi?.impressionsChange)}%)
      
      TOP KEYWORDS (Traffic):
      ${topKeywords}

      SEO CHANCEN (Verstecktes Potenzial - Hohe Nachfrage, Ranking verbesserungswürdig):
      ${seoOpportunities}

      TOP CONVERSION TREIBER (RELEVANTE LANDINGPAGES):
      ${topConverters}
      
      KANÄLE:
      ${topChannels}

      ===== KI-TRAFFIC ANALYSE =====
      Gesamt KI-Traffic: ${fmt(data.aiTraffic?.totalSessions || 0)} Sitzungen von ${fmt(data.aiTraffic?.totalUsers || 0)} Nutzern
      Anteil am Gesamttraffic: ${aiShare}%
      Trend: ${aiTrendInfo}
      
      KI-QUELLEN (Woher kommen die Besucher?):
      ${aiTrafficSources}

      ===== GOOGLE GENAI SICHTBARKEIT (Search Console) =====
      Status: ${genAiStatusLabel}
      Offizielle GenAI-Impressions: ${fmt(genAi?.totalImpressions || 0)} (${change(genAi?.impressionsChange)}%)
      GenAI-Klicks: ${typeof genAi?.totalClicks === 'number' ? `${fmt(genAi.totalClicks)} (${change(genAi.clicksChange)}%), Klickrate ${((genAi.ctr ?? 0) * 100).toFixed(1)}%` : 'nicht verfügbar'}
      Quelle: Search Console API (scope generativeAi), AI Overviews und AI Mode, Daten ab 18.05.2026, ohne Position und ohne Suchanfragen
      Trend: ${genAiTrendInfo}
      Top-Seiten in Google GenAI:
      ${genAiTopPages}

      ${indexingSection}

      METHODIK-HINWEIS:
      Google GenAI Sichtbarkeit = offizielle Search-Console-Impressions in generativen Google-Sucherlebnissen.
      KI-Traffic = echte Website-Besuche in GA4 von KI-Quellen.
      Prompt Tracking = Research/Proxy auf Basis von GSC-Queries und simulierten Decision-Prompts.
      ${localSeoSection}
      
      INTERPRETATION:
      - ChatGPT/OpenAI = Nutzer haben in ChatGPT nach Infos gesucht und wurden auf diese Seite verwiesen
      - Perplexity = KI-Suchmaschine hat diese Seite als Quelle zitiert
      - Gemini/Bard = Google's KI hat auf diese Inhalte verwiesen
      - Copilot = Microsoft's KI-Assistent hat hierher verlinkt
      ${googleAdsSection}
    `;

    // --- CACHE LOGIK ---
    const cacheInputString = `${summaryData}|ROLE:${userRole}|ADS_ENABLED:${googleAdsEnabled}|V11_INDEXING_CONTEXT`;
    const inputHash = createHash(cacheInputString);

    const { rows: cacheRows } = await sql`
      SELECT response 
      FROM ai_analysis_cache
      WHERE 
        user_id = ${projectId}::uuid 
        AND date_range = ${dateRange}
        AND input_hash = ${inputHash}
        AND created_at > NOW() - INTERVAL '48 hours'
      ORDER BY created_at DESC
      LIMIT 1
    `;

    if (cacheRows.length > 0) {
      logger.debug('[AI Cache] ✅ HIT! Liefere gespeicherte Antwort.');
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(cacheRows[0].response));
          controller.close();
        },
      });
      return new Response(stream, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    // --- ENDE CACHE ---

    // 2. PROMPT SETUP (src/lib/ai-analysis/system-prompt.ts)
    const systemPrompt = buildAnalysisSystemPrompt({
      userRole,
      indexingSection,
      googleAdsSection,
      localSeoSection,
      aiTrafficUsers: data.aiTraffic?.totalUsers || 0,
    });

    // Tageslimit: nur echte KI-Aufrufe zählen, gespeicherte Analysen (Cache) sind frei.
    const quotaState = await consumeDataMaxQuota(session.user.id, session.user.role);
    if (!quotaState.allowed) return quotaExceededResponse(quotaState);

    const result = streamText({
      model: google((await getAiModels()).primary),
      instructions: systemPrompt,
      prompt: `Analysiere diese Daten für den Zeitraum ${dateRange}:\n${summaryData}`,
      temperature: 0.4, 
      onEnd: async ({ text }) => {
        if (text && text.length > 50) {
          try {
            await sql`
              INSERT INTO ai_analysis_cache (user_id, date_range, input_hash, response)
              VALUES (${projectId}::uuid, ${dateRange}, ${inputHash}, ${text})
            `;
          } catch (e) { console.error('Cache Error', e); }
        }
      }
    });

    return textStreamResponse(result, { headers: quotaHeaders(quotaState) });

  } catch (error) {
    console.error('[AI Analyze] Fehler:', error);
    return NextResponse.json({ message: 'Analyse fehlgeschlagen' }, { status: 500 });
  }
}
