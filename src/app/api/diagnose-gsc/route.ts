// src/app/api/diagnose-gsc/route.ts
// GSC Diagnose-Route - Findet das Problem mit den GSC-Daten

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { canAccessProject } from '@/lib/project-access';
import { sql } from '@vercel/postgres';
import { google, type searchconsole_v1 } from 'googleapis';
import { GOOGLE_SCOPES, tryCreateGoogleAuth } from '@/lib/google-auth';
import { errorFields, getErrorMessage } from '@/lib/errors';

export const dynamic = 'force-dynamic';

interface DiagnoseResult {
  step: string;
  status: 'ok' | 'error' | 'warning';
  message: string;
  details?: Record<string, unknown>;
}

interface GscDiagnosticRow {
  keys?: string[];
  clicks?: number;
  impressions?: number;
  ctr?: number;
  position?: number;
}

interface GscSiteEntry {
  siteUrl: string;
  permissionLevel: string;
}

function getDateParam(searchParams: URLSearchParams, key: string): string | null {
  const value = searchParams.get(key);
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

// `scope` fehlt in den googleapis-Typen (v161), die API kennt ihn seit 09.12.2026.
type GenAiDiagnosticRequest = searchconsole_v1.Schema$SearchAnalyticsQueryRequest & {
  scope?: 'overall' | 'generativeAi';
};

async function queryGscDimensionByScope(
  searchconsole: searchconsole_v1.Searchconsole,
  siteUrl: string,
  startDate: string,
  endDate: string,
  dimension: 'date' | 'page',
  scope: 'overall' | 'generativeAi',
  rowLimit = 25000,
): Promise<GscDiagnosticRow[]> {
  const requestBody: GenAiDiagnosticRequest = {
    startDate,
    endDate,
    dimensions: [dimension],
    rowLimit,
    type: 'web',
    scope,
  };
  const response = await searchconsole.searchanalytics.query({ siteUrl, requestBody });
  return (response.data.rows || []) as GscDiagnosticRow[];
}

function createAuth() {
  return tryCreateGoogleAuth([GOOGLE_SCOPES.searchConsole]);
}

export async function GET(request: NextRequest) {
  const results: DiagnoseResult[] = [];
  
  try {
    // 1. Auth Check
    const session = await auth();
    if (session?.user?.role !== 'SUPERADMIN' && session?.user?.role !== 'ADMIN') {
      return NextResponse.json({ message: 'Nicht autorisiert' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    const shouldRunGenAiDiagnosis = searchParams.get('genAi') !== '0';
    // Die Property-Liste des Dienstkontos umfasst alle Kunden; Admins sehen nur zugewiesene Projekte.
    const isSuperAdmin = session?.user?.role === 'SUPERADMIN';
    if (!isSuperAdmin && (!userId || !(await canAccessProject(session.user, userId)))) {
      return NextResponse.json({ message: 'Nicht autorisiert' }, { status: 403 });
    }

    // ==========================================
    // SCHRITT 1: Credentials prüfen
    // ==========================================
    results.push({
      step: '1. Credentials Check',
      status: process.env.GOOGLE_CREDENTIALS || process.env.GOOGLE_PRIVATE_KEY_BASE64 ? 'ok' : 'error',
      message: process.env.GOOGLE_CREDENTIALS 
        ? 'GOOGLE_CREDENTIALS gefunden' 
        : process.env.GOOGLE_PRIVATE_KEY_BASE64 
          ? 'GOOGLE_PRIVATE_KEY_BASE64 gefunden'
          : '❌ KEINE CREDENTIALS GEFUNDEN!',
      details: {
        hasGoogleCredentials: !!process.env.GOOGLE_CREDENTIALS,
        hasBase64Key: !!process.env.GOOGLE_PRIVATE_KEY_BASE64,
        hasServiceEmail: !!process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      }
    });

    // ==========================================
    // SCHRITT 2: Auth-Objekt erstellen
    // ==========================================
    const authClient = createAuth();
    
    if (!authClient) {
      results.push({
        step: '2. Auth Client',
        status: 'error',
        message: '❌ Konnte Auth-Client nicht erstellen!',
      });
      return NextResponse.json({ results });
    }

    let serviceEmail = '';
    try {
      if (process.env.GOOGLE_CREDENTIALS) {
        const creds = JSON.parse(process.env.GOOGLE_CREDENTIALS);
        serviceEmail = creds.client_email;
      } else {
        serviceEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || '';
      }
    } catch {}

    results.push({
      step: '2. Auth Client',
      status: 'ok',
      message: 'Auth-Client erfolgreich erstellt',
      details: {
        serviceAccountEmail: serviceEmail,
        hint: '⚠️ Diese E-Mail muss in der GSC als Nutzer hinzugefügt werden!'
      }
    });

    // ==========================================
    // SCHRITT 3: GSC API testen - Sites auflisten
    // ==========================================
    const searchconsole = google.searchconsole({ version: 'v1', auth: authClient });
    
    let availableSites: string[] = [];
    let availableSiteEntries: GscSiteEntry[] = [];
    try {
      const sitesResponse = await searchconsole.sites.list();
      availableSiteEntries = (sitesResponse.data.siteEntry || [])
        .filter((site) => Boolean(site.siteUrl))
        .map((site) => ({
          siteUrl: site.siteUrl || '',
          permissionLevel: site.permissionLevel || 'siteUnverifiedUser',
        }));
      availableSites = availableSiteEntries.map((site) => site.siteUrl);
      const accessibleSiteCount = availableSiteEntries.filter(
        (site) => site.permissionLevel !== 'siteUnverifiedUser',
      ).length;
      
      results.push({
        step: '3. GSC Sites Liste',
        status: accessibleSiteCount > 0 ? 'ok' : 'warning',
        message: availableSites.length > 0 
          ? `${availableSites.length} Sites gefunden, ${accessibleSiteCount} mit Datenzugriff`
          : '⚠️ Keine Sites gefunden - Service Account hat keinen Zugriff!',
        details: {
          sites: isSuperAdmin ? availableSiteEntries : undefined,
          hint: availableSites.length === 0 
            ? `Füge "${serviceEmail}" als Nutzer in der GSC hinzu!`
            : null
        }
      });
    } catch (e: unknown) {
      results.push({
        step: '3. GSC Sites Liste',
        status: 'error',
        message: '❌ Fehler beim Abrufen der Sites',
        details: {
          error: getErrorMessage(e),
          code: errorFields(e).code,
          hint: 'Prüfe ob die Search Console API aktiviert ist!'
        }
      });
    }

    // ==========================================
    // SCHRITT 4: User-spezifische Prüfung
    // ==========================================
    if (userId) {
      const { rows: userRows } = await sql`
        SELECT id, email, domain, gsc_site_url 
        FROM users 
        WHERE id::text = ${userId}
      `;

      if (userRows.length === 0) {
        results.push({
          step: '4. User-Daten',
          status: 'error',
          message: '❌ User nicht gefunden',
        });
      } else {
        const user = userRows[0];
        const gscUrl = user.gsc_site_url;

        results.push({
          step: '4. User-Daten',
          status: gscUrl ? 'ok' : 'warning',
          message: gscUrl ? 'GSC URL konfiguriert' : '⚠️ Keine GSC URL konfiguriert!',
          details: {
            email: user.email,
            domain: user.domain,
            gsc_site_url: gscUrl,
            format_hint: gscUrl ? null : 'Erwartet: "sc-domain:example.com" oder "https://www.example.com/"'
          }
        });

        // ==========================================
        // SCHRITT 5: URL-Format prüfen
        // ==========================================
        if (gscUrl) {
          const isDomainProperty = gscUrl.startsWith('sc-domain:');
          const isUrlPrefix = gscUrl.startsWith('http://') || gscUrl.startsWith('https://');
          
          let urlFormatStatus: 'ok' | 'warning' | 'error' = 'ok';
          let urlFormatMessage = '';
          
          if (isDomainProperty) {
            urlFormatMessage = '✅ Domain Property Format (sc-domain:...)';
          } else if (isUrlPrefix) {
            urlFormatMessage = '✅ URL Prefix Format (https://...)';
          } else {
            urlFormatStatus = 'error';
            urlFormatMessage = '❌ Ungültiges Format! Muss mit "sc-domain:" oder "https://" beginnen';
          }

          results.push({
            step: '5. URL-Format',
            status: urlFormatStatus,
            message: urlFormatMessage,
            details: {
              currentValue: gscUrl,
              isDomainProperty,
              isUrlPrefix,
              examples: [
                'sc-domain:example.com',
                'https://www.example.com/',
                'https://example.com/'
              ]
            }
          });

          // ==========================================
          // SCHRITT 6: Zugriff auf diese spezifische Site prüfen
          // ==========================================
          const requestedSiteEntry = availableSiteEntries.find((site) => site.siteUrl === gscUrl);
          const hasAccessToSite = Boolean(
            requestedSiteEntry && requestedSiteEntry.permissionLevel !== 'siteUnverifiedUser',
          );
          let compatibleDomainProperty: string | null = null;
          if (!hasAccessToSite && isUrlPrefix) {
            try {
              const hostname = new URL(gscUrl).hostname.replace(/^www\./, '');
              const candidate = `sc-domain:${hostname}`;
              const domainEntry = availableSiteEntries.find((site) => site.siteUrl === candidate);
              compatibleDomainProperty = domainEntry && domainEntry.permissionLevel !== 'siteUnverifiedUser'
                ? candidate
                : null;
            } catch {
              compatibleDomainProperty = null;
            }
          }

          results.push({
            step: '6. Site-Zugriff',
            status: hasAccessToSite ? 'ok' : compatibleDomainProperty ? 'warning' : 'error',
            message: hasAccessToSite 
              ? '✅ Service Account hat Zugriff auf diese Site'
              : compatibleDomainProperty
                ? `⚠️ Kein Zugriff auf die konfigurierte Property; verfügbar ist ${compatibleDomainProperty}`
                : '❌ Service Account hat KEINEN Zugriff auf diese Site!',
            details: {
              requestedSite: gscUrl,
              requestedPermissionLevel: requestedSiteEntry?.permissionLevel ?? null,
              availableSites: isSuperAdmin ? availableSites : undefined,
              compatibleDomainProperty,
              solution: hasAccessToSite ? null : `
                1. Gehe zu: https://search.google.com/search-console
                2. Wähle die Property: ${gscUrl}
                3. Einstellungen > Nutzer und Berechtigungen
                4. Füge hinzu: ${serviceEmail}
                5. Berechtigung: "Vollständig" oder "Eingeschränkt"
                ${compatibleDomainProperty ? `Alternativ: Hinterlege im Projekt exakt "${compatibleDomainProperty}".` : ''}
              `
            }
          });

          // ==========================================
          // SCHRITT 7: Tatsächliche Datenabfrage testen
          // ==========================================
          if (hasAccessToSite || availableSites.length > 0) {
            try {
              const testEndDate = new Date();
              testEndDate.setDate(testEndDate.getDate() - 3);
              const testStartDate = new Date(testEndDate);
              testStartDate.setDate(testStartDate.getDate() - 7);

              const startStr = testStartDate.toISOString().split('T')[0];
              const endStr = testEndDate.toISOString().split('T')[0];

              const testResponse = await searchconsole.searchanalytics.query({
                siteUrl: gscUrl,
                requestBody: {
                  startDate: startStr,
                  endDate: endStr,
                  dimensions: ['date'],
                  rowLimit: 5,
                },
              });

              const rowCount = testResponse.data.rows?.length || 0;

              results.push({
                step: '7. Datenabfrage Test',
                status: rowCount > 0 ? 'ok' : 'warning',
                message: rowCount > 0 
                  ? `✅ ${rowCount} Datensätze abgerufen!`
                  : '⚠️ Keine Daten für diesen Zeitraum (evtl. keine Rankings)',
                details: {
                  dateRange: `${startStr} bis ${endStr}`,
                  rowsReturned: rowCount,
                  sampleData: testResponse.data.rows?.slice(0, 2)
                }
              });

            } catch (e: unknown) {
              results.push({
                step: '7. Datenabfrage Test',
                status: 'error',
                message: '❌ Fehler bei der Datenabfrage',
                details: {
                  error: getErrorMessage(e),
                  code: errorFields(e).response?.status,
                  reason: errorFields(e).response?.data?.error?.message,
                  possibleCauses: [
                    'Service Account hat keinen Zugriff',
                    'URL-Format stimmt nicht',
                    'Property existiert nicht',
                  ]
                }
              });
            }

            if (shouldRunGenAiDiagnosis) {
              const endDateParam = getDateParam(searchParams, 'endDate');
              const startDateParam = getDateParam(searchParams, 'startDate');
              const genAiEndDate = endDateParam
                ? new Date(`${endDateParam}T00:00:00Z`)
                : new Date();
              if (!endDateParam) genAiEndDate.setDate(genAiEndDate.getDate() - 2);
              const genAiStartDate = startDateParam
                ? new Date(`${startDateParam}T00:00:00Z`)
                : new Date(genAiEndDate);
              if (!startDateParam) genAiStartDate.setDate(genAiStartDate.getDate() - 27);

              const genAiStartStr = genAiStartDate.toISOString().split('T')[0];
              const genAiEndStr = genAiEndDate.toISOString().split('T')[0];

              try {
                const [genAiDateRows, genAiPageRows, overallDateRows] = await Promise.all([
                  queryGscDimensionByScope(searchconsole, gscUrl, genAiStartStr, genAiEndStr, 'date', 'generativeAi'),
                  queryGscDimensionByScope(searchconsole, gscUrl, genAiStartStr, genAiEndStr, 'page', 'generativeAi', 20),
                  queryGscDimensionByScope(searchconsole, gscUrl, genAiStartStr, genAiEndStr, 'date', 'overall'),
                ]);
                const sum = (rows: GscDiagnosticRow[], key: 'clicks' | 'impressions') =>
                  rows.reduce((total, row) => total + (row[key] || 0), 0);
                const genAiImpressions = sum(genAiDateRows, 'impressions');
                const genAiClicks = sum(genAiDateRows, 'clicks');
                const overallImpressions = sum(overallDateRows, 'impressions');
                // Gleiche Summen wie ohne scope heißen: Google hat das Feld nicht beachtet.
                const scopeIgnored = genAiImpressions > 0 && genAiImpressions === overallImpressions;

                results.push({
                  step: '8. GenAI-Leistung (scope generativeAi)',
                  status: scopeIgnored ? 'error' : genAiImpressions > 0 ? 'ok' : 'warning',
                  message: scopeIgnored
                    ? '❌ Die API liefert mit scope=generativeAi dieselben Summen wie ohne. Das Feld wird offenbar ignoriert.'
                    : genAiImpressions > 0
                      ? `✅ GenAI-Daten per API: ${genAiImpressions.toLocaleString('de-DE')} Impr., ${genAiClicks.toLocaleString('de-DE')} Klicks`
                      : '⚠️ Die API liefert für diesen Zeitraum keine GenAI-Zeilen. Die Website wurde in AI Overviews/AI Mode nicht gezeigt, oder der Zeitraum liegt vor dem 18.05.2026.',
                  details: {
                    dateRange: `${genAiStartStr} bis ${genAiEndStr}`,
                    testedProperty: gscUrl,
                    genAiImpressions,
                    genAiClicks,
                    overallImpressions,
                    genAiShareOfImpressions: overallImpressions > 0
                      ? `${((genAiImpressions / overallImpressions) * 100).toFixed(1)}%`
                      : null,
                    genAiDateRows: genAiDateRows.slice(0, 20),
                    genAiPageRows: genAiPageRows.slice(0, 20),
                    rowCounts: {
                      genAiDateRows: genAiDateRows.length,
                      genAiPageRows: genAiPageRows.length,
                      overallDateRows: overallDateRows.length,
                    },
                  }
                });
              } catch (e: unknown) {
                results.push({
                  step: '8. GenAI-Leistung (scope generativeAi)',
                  status: 'error',
                  message: '❌ GenAI-Diagnoseabfrage fehlgeschlagen',
                  details: {
                    dateRange: `${genAiStartStr} bis ${genAiEndStr}`,
                    error: getErrorMessage(e),
                    code: errorFields(e).response?.status,
                    reason: errorFields(e).response?.data?.error?.message,
                  }
                });
              }
            }
          }
        }
      }
    } else {
      results.push({
        step: '4-7. User-Test',
        status: 'warning',
        message: 'Kein userId angegeben - überspringe User-spezifische Tests',
        details: {
          hint: 'Füge ?userId=UUID zur URL hinzu für vollständige Diagnose'
        }
      });
    }

    // ==========================================
    // ZUSAMMENFASSUNG
    // ==========================================
    const hasErrors = results.some(r => r.status === 'error');
    const hasWarnings = results.some(r => r.status === 'warning');
    const hasAccessOrAuthErrors = results.some(r =>
      r.status === 'error' && !r.step.includes('GenAI')
    );

    return NextResponse.json({
      summary: {
        status: hasErrors ? 'FEHLER GEFUNDEN' : hasWarnings ? 'WARNUNGEN' : 'ALLES OK',
        errorCount: results.filter(r => r.status === 'error').length,
        warningCount: results.filter(r => r.status === 'warning').length,
        serviceAccountEmail: serviceEmail,
      },
      results,
      quickFix: hasAccessOrAuthErrors ? `
        === SCHNELLE LÖSUNG ===
        
        1. Service Account berechtigen:
           - Öffne: https://search.google.com/search-console
           - Wähle die gewünschte Property
           - Gehe zu: Einstellungen > Nutzer und Berechtigungen
           - Klicke "Nutzer hinzufügen"
           - Trage ein: ${serviceEmail}
           - Wähle: "Volle" Berechtigung
           - Speichern
        
        2. Warte 5-10 Minuten
        
        3. Rufe diese Diagnose erneut auf
      ` : null
    });

  } catch (error: unknown) {
    return NextResponse.json({
      summary: { status: 'KRITISCHER FEHLER' },
      results,
      error: {
        message: getErrorMessage(error),
        stack: errorFields(error).stack
      }
    }, { status: 500 });
  }
}
