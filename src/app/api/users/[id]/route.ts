// src/app/api/users/[id]/route.ts
import { NextResponse, NextRequest } from 'next/server';
import { parseGa4PropertyId } from '@/lib/ga4-property-id';
import { enqueueProjectSyncJob } from '@/lib/sync/job-queue';
import { markDashboardSnapshotsStale } from '@/lib/sync/dashboard-snapshot';
import { sql } from '@vercel/postgres';
import bcrypt from 'bcryptjs';
import { getPasswordError } from '@/lib/password-policy';
import { auth } from '@/lib/auth'; 
import { canAccessProject } from '@/lib/project-access';
import { User } from '@/types';
import { normalizeDashboardWidgetVisibility } from '@/lib/dashboard-widget-visibility';
import { logger } from '@/lib/logger';
import { removeAccountLogTraces } from '@/lib/account-log-retention';
import { parseAnalyticsSettingsInput } from '@/lib/vercel-analytics/settings';
import { loadAnalyticsSettingsColumns, saveAnalyticsSettingsColumns } from '@/lib/vercel-analytics/settings-repository';
import { loadCharlotteTenantId, saveCharlotteTenantId } from '@/lib/charlotte/repository';
import { loadConversionSetup, saveConversionSetup } from '@/lib/conversion-goals-repository';
import type { ConversionSetup } from '@/lib/conversion-goals';
import { resolveLabelAndRights, toPgTextArray } from '@/lib/user-update-policy';
export const revalidate = 0;

type ProjectLocationPayload = {
  id?: string;
  name: string;
  postalCode?: string;
  city?: string;
  country?: string;
  lat?: number | null;
  lng?: number | null;
  mapX?: number | null;
  mapY?: number | null;
  googlePlaceId?: string | null;
  googleBusinessProfileUrl?: string | null;
  googleBusinessProfileImageUrl?: string | null;
  landingPages?: string[];
  keywords?: string[];
};

function normalizeProjectLocations(value: unknown): ProjectLocationPayload[] {
  if (!Array.isArray(value)) return [];

  return value.reduce<ProjectLocationPayload[]>((locations, raw, index) => {
    if (!raw || typeof raw !== 'object') return locations;
    const item = raw as Record<string, unknown>;
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!name) return locations;

    const splitList = (listValue: unknown) => {
      if (Array.isArray(listValue)) {
        return listValue.map((entry) => String(entry).trim()).filter(Boolean);
      }
      if (typeof listValue === 'string') {
        return listValue.split(',').map((entry) => entry.trim()).filter(Boolean);
      }
      return [];
    };

    const toNumberOrNull = (numValue: unknown) => {
      if (numValue === null || numValue === undefined || numValue === '') return null;
      const parsed = Number(numValue);
      return Number.isFinite(parsed) ? parsed : null;
    };

    locations.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `location-${index + 1}`,
      name,
      postalCode: typeof item.postalCode === 'string' ? item.postalCode.trim() : '',
      city: typeof item.city === 'string' ? item.city.trim() : '',
      country: typeof item.country === 'string' && item.country.trim() ? item.country.trim() : 'AT',
      lat: toNumberOrNull(item.lat),
      lng: toNumberOrNull(item.lng),
      mapX: toNumberOrNull(item.mapX),
      mapY: toNumberOrNull(item.mapY),
      googlePlaceId: typeof item.googlePlaceId === 'string' && item.googlePlaceId.trim()
        ? item.googlePlaceId.trim()
        : null,
      googleBusinessProfileUrl: typeof item.googleBusinessProfileUrl === 'string' && item.googleBusinessProfileUrl.trim()
        ? item.googleBusinessProfileUrl.trim()
        : null,
      googleBusinessProfileImageUrl: typeof item.googleBusinessProfileImageUrl === 'string' && item.googleBusinessProfileImageUrl.trim()
        ? item.googleBusinessProfileImageUrl.trim()
        : null,
      landingPages: splitList(item.landingPages),
      keywords: splitList(item.keywords),
    });

    return locations;
  }, []);
}

function extractGoogleSpreadsheetId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const sheetUrlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (sheetUrlMatch?.[1]) return sheetUrlMatch[1];

  return trimmed;
}

// Handler zum Abrufen eines einzelnen Benutzers
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: targetUserId } = await params; 
  try {
    const session = await auth(); 
    
    // Berechtigungsprüfung: Admins ODER der Benutzer selbst
    if (!session?.user) {
      return NextResponse.json({ message: 'Nicht autorisiert' }, { status: 401 });
    }

    const { 
      role: sessionRole, 
      id: sessionId, 
      mandant_id: sessionMandantId, 
      permissions: sessionPermissions
    } = session.user;
    
    const isAdmin = sessionRole === 'ADMIN' || sessionRole === 'SUPERADMIN';
    const isOwnProfile = sessionId === targetUserId;

    if (!isAdmin && !isOwnProfile) {
      return NextResponse.json({ message: 'Zugriff verweigert' }, { status: 403 });
    }

    // Lade Zieldaten - INKL. maintenance_mode
    const { rows } = await sql<User>`
      SELECT
        id::text as id,
        email,
        role,
        domain,
        ansprache,
        gsc_site_url,
        sitemap_url,
        ga4_property_id,
        semrush_project_id,
        semrush_tracking_id,
        semrush_tracking_id_02,
        google_ads_sheet_id,
        mandant_id,
        permissions,
        favicon_url,
        project_start_date,      
        project_duration_months,
        project_timeline_active::boolean as project_timeline_active,
        maintenance_mode::boolean as maintenance_mode,
        brand_keywords,
        settings_show_landingpages::boolean as settings_show_landingpages,
        settings_show_google_ads::boolean as settings_show_google_ads,
        settings_show_prompt_tracking::boolean as settings_show_prompt_tracking,
        COALESCE(dashboard_widget_visibility, '{}'::jsonb) as dashboard_widget_visibility,
        COALESCE(project_locations, '[]'::jsonb) as project_locations
      FROM users
      WHERE id = ${targetUserId}::uuid;
    `;

    if (rows.length === 0) {
      return NextResponse.json({ message: 'Benutzer nicht gefunden' }, { status: 404 });
    }
    
    const userToGet = rows[0];

    // --- BERECHTIGUNGSPRÜFUNG ---
    if (sessionRole === 'ADMIN') {
      if (userToGet.mandant_id !== sessionMandantId) {
         return NextResponse.json({ message: 'Zugriff auf diesen Mandanten verweigert' }, { status: 403 });
      }
      if (userToGet.role === 'BENUTZER' && !(await canAccessProject(session.user, targetUserId))) {
         return NextResponse.json({ message: 'Dieses Projekt ist Ihnen nicht zugewiesen' }, { status: 403 });
      }
      const kannAdminsVerwalten = sessionPermissions?.includes('kann_admins_verwalten');
      if (userToGet.role === 'ADMIN' && !isOwnProfile && !kannAdminsVerwalten) {
          return NextResponse.json({ message: 'Sie haben keine Berechtigung, diesen Admin anzuzeigen' }, { status: 403 });
      }
    }
    
    return NextResponse.json({ ...userToGet, ...(await loadAnalyticsSettingsColumns(targetUserId)) });
  } catch {
    return NextResponse.json({ message: 'Interner Serverfehler' }, { status: 500 });
  }
}

// Handler zum Aktualisieren eines Benutzers
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: targetUserId } = await params;
  try {
    const session = await auth(); 
    
    if (!session?.user) {
      return NextResponse.json({ message: 'Nicht autorisiert' }, { status: 401 });
    }

    const { 
      role: sessionRole, 
      id: sessionId, 
      mandant_id: sessionMandantId,
      permissions: sessionPermissions
    } = session.user;
    
    const isOwnProfile = sessionId === targetUserId;

    if (sessionRole !== 'ADMIN' && sessionRole !== 'SUPERADMIN') {
      return NextResponse.json({ message: 'Zugriff verweigert' }, { status: 403 });
    }
    
    const body = await request.json();

    const {
        email,
        ansprache,
        domain,
        gsc_site_url,
        sitemap_url,
        ga4_property_id,
        semrush_project_id,
        semrush_tracking_id,
        semrush_tracking_id_02,
        google_ads_sheet_id,
        password,
        favicon_url,
        project_start_date,
        project_duration_months,
        project_timeline_active,
        maintenance_mode, // NEU
        settings_show_landingpages,
        settings_show_google_ads,
        settings_show_prompt_tracking,
        dashboard_widget_visibility,
        project_locations
    } = body;

    if (!email) {
      return NextResponse.json({ message: 'E-Mail ist erforderlich' }, { status: 400 });
    }
    const ga4Property = parseGa4PropertyId(ga4_property_id);
    if (!ga4Property.ok) {
      return NextResponse.json({ message: ga4Property.message }, { status: 400 });
    }
    // Analytics-Quelle nur ändern, wenn das Formular sie mitschickt.
    const analyticsSettings = 'analytics_source' in body ? parseAnalyticsSettingsInput(body) : null;
    if (analyticsSettings && !analyticsSettings.ok) {
      return NextResponse.json({ message: analyticsSettings.message }, { status: 400 });
    }

    const { rows: existingUsers } = await sql`
      SELECT
        role,
        mandant_id,
        permissions,
        settings_show_landingpages,
        settings_show_google_ads,
        settings_show_prompt_tracking,
        dashboard_widget_visibility
      FROM users
      WHERE id = ${targetUserId}::uuid
    `;
    if (existingUsers.length === 0) {
      return NextResponse.json({ message: "Benutzer nicht gefunden" }, { status: 404 });
    }
    const targetUser = existingUsers[0];

    // --- BERECHTIGUNGSPRÜFUNG ---
    if (sessionRole === 'ADMIN') {
      if (targetUser.role === 'SUPERADMIN') {
        return NextResponse.json({ message: 'Admins dürfen keine Superadmins bearbeiten' }, { status: 403 });
      }
      if (targetUser.mandant_id !== sessionMandantId) {
        return NextResponse.json({ message: 'Sie dürfen nur Benutzer Ihres eigenen Mandanten bearbeiten' }, { status: 403 });
      }
      if (targetUser.role === 'BENUTZER' && !(await canAccessProject(session.user, targetUserId))) {
        return NextResponse.json({ message: 'Dieses Projekt ist Ihnen nicht zugewiesen' }, { status: 403 });
      }
      const kannAdminsVerwalten = sessionPermissions?.includes('kann_admins_verwalten');
      if (targetUser.role === 'ADMIN' && !isOwnProfile && !kannAdminsVerwalten) {
         return NextResponse.json({ message: 'Sie haben keine Berechtigung, andere Admins zu bearbeiten' }, { status: 403 });
      }
    }
    if (sessionRole === 'SUPERADMIN') {
      if (targetUser.role !== 'SUPERADMIN' && body.role === 'SUPERADMIN') {
         return NextResponse.json({ message: 'Die Zuweisung der SUPERADMIN-Rolle ist über die API nicht gestattet.' }, { status: 403 });
      }
      if (isOwnProfile) {
         return NextResponse.json({ message: 'Superadmins können sich nicht selbst über die API bearbeiten.' }, { status: 403 });
      }
    }
    // Label und Rechte ändern nur Superadmins; fehlende Felder bleiben, wie sie sind.
    const labelAndRights = resolveLabelAndRights({
      editorRole: sessionRole,
      isOwnProfile,
      target: { mandant_id: targetUser.mandant_id ?? null, permissions: targetUser.permissions ?? null },
      body,
    });
    if (!labelAndRights.ok) {
      return NextResponse.json({ message: labelAndRights.message }, { status: labelAndRights.status });
    }
    if (typeof password === 'string' && password.trim().length > 0) {
      const passwordError = getPasswordError(password);
      if (passwordError) {
        return NextResponse.json({ message: passwordError }, { status: 400 });
      }
    }

    // SUPERADMIN darf nicht in Wartungsmodus gesetzt werden
    if (targetUser.role === 'SUPERADMIN' && maintenance_mode === true) {
      return NextResponse.json({ 
        message: 'Superadmins können nicht in den Wartungsmodus gesetzt werden' 
      }, { status: 403 });
    }
    // --- ENDE BERECHTIGUNGSPRÜFUNG ---

    const normalizedEmail = email.toLowerCase().trim();

    const { rows: emailCheck } = await sql`
      SELECT id FROM users
      WHERE email = ${normalizedEmail} AND id::text != ${targetUserId};
    `;
    if (emailCheck.length > 0) {
      return NextResponse.json({
        message: 'Diese E-Mail-Adresse wird bereits von einem anderen Benutzer verwendet'
      }, { status: 409 });
    }
    
    logger.debug(`[PUT /api/users/${targetUserId}] Update-Anfrage...`);
    
    const permissionsPgString = toPgTextArray(labelAndRights.permissions);

    const duration = project_duration_months ? parseInt(String(project_duration_months), 10) : null;
    const startDate = project_start_date ? new Date(project_start_date).toISOString() : null;
    const timelineActive = typeof project_timeline_active === 'boolean' ? project_timeline_active : false;
    // NEU: maintenance_mode
    const maintenanceActive = typeof maintenance_mode === 'boolean' ? maintenance_mode : false;
    const landingPagesVisible = typeof settings_show_landingpages === 'boolean'
      ? settings_show_landingpages
      : targetUser.settings_show_landingpages !== false;
    const googleAdsVisible = typeof settings_show_google_ads === 'boolean'
      ? settings_show_google_ads
      : targetUser.settings_show_google_ads === true;
    const promptTrackingVisible = typeof settings_show_prompt_tracking === 'boolean'
      ? settings_show_prompt_tracking
      : targetUser.settings_show_prompt_tracking === true;
    const normalizedWidgetVisibility = normalizeDashboardWidgetVisibility(
      dashboard_widget_visibility ?? targetUser.dashboard_widget_visibility,
      {
        landingPages: landingPagesVisible,
        googleAds: googleAdsVisible,
        promptTracking: promptTrackingVisible,
      }
    );
    const normalizedProjectLocations = normalizeProjectLocations(project_locations);
    const normalizedGoogleAdsSheetId = extractGoogleSpreadsheetId(google_ads_sheet_id);
    if (analyticsSettings?.ok) {
      const saved = await saveAnalyticsSettingsColumns(targetUserId, analyticsSettings.columns);
      if (!saved.ok) return NextResponse.json({ message: saved.message }, { status: 409 });
    }
    // Charlotte-Bot nur ändern, wenn das Formular das Feld mitschickt (Migration 021).
    let charlotteTenantId: string | null | undefined;
    if ('charlotte_tenant_id' in body) {
      const saved = await saveCharlotteTenantId(targetUserId, body.charlotte_tenant_id);
      if (!saved.ok) return NextResponse.json({ message: saved.message }, { status: 400 });
      charlotteTenantId = saved.tenantId;
    }
    // Abschlüsse & Anfragen nur ändern, wenn das Formular die Zuordnung mitschickt (Migration 026).
    let conversionSetup: ConversionSetup | null | undefined;
    if ('conversion_setup' in body) {
      const saved = await saveConversionSetup(targetUserId, body.conversion_setup);
      if (!saved.ok) return NextResponse.json({ message: saved.message }, { status: 409 });
      conversionSetup = saved.setup;
    }

    const { rows } = password && password.trim().length > 0
      ? // Query MIT Passwort
        await sql<User>`
          UPDATE users
          SET 
            email = ${normalizedEmail},
            ansprache = ${typeof ansprache === 'string' && ansprache.trim() ? ansprache.trim() : null},
            domain = ${domain || null},
            gsc_site_url = ${gsc_site_url || null},
            sitemap_url = ${sitemap_url || null},
            ga4_property_id = ${ga4Property.value},
            semrush_project_id = ${semrush_project_id || null},
            semrush_tracking_id = ${semrush_tracking_id || null},
            semrush_tracking_id_02 = ${semrush_tracking_id_02 || null},
            google_ads_sheet_id = ${normalizedGoogleAdsSheetId},
            mandant_id = ${labelAndRights.mandantId},
            permissions = ${permissionsPgString},
            favicon_url = ${favicon_url || null},
            project_start_date = ${startDate},
            project_duration_months = ${duration},
            project_timeline_active = ${timelineActive},
            maintenance_mode = ${maintenanceActive},
            settings_show_landingpages = ${landingPagesVisible},
            settings_show_google_ads = ${googleAdsVisible},
            settings_show_prompt_tracking = ${promptTrackingVisible},
            dashboard_widget_visibility = ${JSON.stringify(normalizedWidgetVisibility)}::jsonb,
            project_locations = ${JSON.stringify(normalizedProjectLocations)}::jsonb,
            password = ${await bcrypt.hash(password, 10)}
          WHERE id = ${targetUserId}::uuid
          RETURNING
            id::text as id, email, role, domain, ansprache,
            gsc_site_url, sitemap_url, ga4_property_id,
            semrush_project_id, semrush_tracking_id, semrush_tracking_id_02,
            google_ads_sheet_id,
            mandant_id, permissions, favicon_url,
            project_start_date, project_duration_months, project_timeline_active,
            maintenance_mode, brand_keywords,
            settings_show_landingpages, settings_show_google_ads, settings_show_prompt_tracking,
            dashboard_widget_visibility,
            COALESCE(project_locations, '[]'::jsonb) as project_locations;
        `
      : // Query OHNE Passwort
        await sql<User>`
          UPDATE users
          SET 
            email = ${normalizedEmail},
            ansprache = ${typeof ansprache === 'string' && ansprache.trim() ? ansprache.trim() : null},
            domain = ${domain || null},
            gsc_site_url = ${gsc_site_url || null},
            sitemap_url = ${sitemap_url || null},
            ga4_property_id = ${ga4Property.value},
            semrush_project_id = ${semrush_project_id || null},
            semrush_tracking_id = ${semrush_tracking_id || null},
            semrush_tracking_id_02 = ${semrush_tracking_id_02 || null},
            google_ads_sheet_id = ${normalizedGoogleAdsSheetId},
            mandant_id = ${labelAndRights.mandantId},
            permissions = ${permissionsPgString},
            favicon_url = ${favicon_url || null},
            project_start_date = ${startDate},
            project_duration_months = ${duration},
            project_timeline_active = ${timelineActive},
            maintenance_mode = ${maintenanceActive},
            settings_show_landingpages = ${landingPagesVisible},
            settings_show_google_ads = ${googleAdsVisible},
            settings_show_prompt_tracking = ${promptTrackingVisible},
            dashboard_widget_visibility = ${JSON.stringify(normalizedWidgetVisibility)}::jsonb,
            project_locations = ${JSON.stringify(normalizedProjectLocations)}::jsonb
          WHERE id = ${targetUserId}::uuid
          RETURNING
            id::text as id, email, role, domain, ansprache,
            gsc_site_url, sitemap_url, ga4_property_id,
            semrush_project_id, semrush_tracking_id, semrush_tracking_id_02,
            google_ads_sheet_id,
            mandant_id, permissions, favicon_url,
            project_start_date, project_duration_months, project_timeline_active,
            maintenance_mode, brand_keywords,
            settings_show_landingpages, settings_show_google_ads, settings_show_prompt_tracking,
            dashboard_widget_visibility,
            COALESCE(project_locations, '[]'::jsonb) as project_locations;
        `;

    if (rows.length === 0) {
      return NextResponse.json({ message: "Update fehlgeschlagen. Benutzer nicht gefunden." }, { status: 404 });
    }

    try {
      await Promise.all([
        markDashboardSnapshotsStale({ userId: targetUserId }),
        ...(rows[0].role === 'BENUTZER' ? [
          enqueueProjectSyncJob({
            userId: targetUserId,
            jobType: 'dashboard',
            dateRange: '30d',
            payload: { dateRange: '30d', reason: 'project-settings-updated' },
            priority: 100,
          }),
          enqueueProjectSyncJob({
            userId: targetUserId,
            jobType: 'indexing',
            payload: { force: true, reason: 'project-settings-updated' },
            priority: 80,
          }),
        ] : []),
      ]);
    } catch (cacheError) {
      console.warn(`[PUT /api/users/${targetUserId}] Cache/Sync-Auftrag konnte nicht aktualisiert werden:`, cacheError);
    }

    logger.info(`✅ [PUT /api/users/${targetUserId}] Benutzer erfolgreich aktualisiert`);
    
    return NextResponse.json({
      ...rows[0],
      ...(analyticsSettings?.ok ? analyticsSettings.columns : await loadAnalyticsSettingsColumns(targetUserId)),
      charlotte_tenant_id: charlotteTenantId !== undefined ? charlotteTenantId : await loadCharlotteTenantId(targetUserId),
      conversion_setup: conversionSetup !== undefined ? conversionSetup : await loadConversionSetup(targetUserId),
      message: 'Benutzer erfolgreich aktualisiert'
    });

  } catch (error) {
    console.error(`[PUT /api/users/${targetUserId}] Fehler:`, error);
    return NextResponse.json({
      message: 'Interner Serverfehler',
      error: 'Unbekannter Fehler'
    }, { status: 500 });
  }
}

// Handler zum Löschen eines Benutzers (unverändert)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: targetUserId } = await params;
  try {
    const session = await auth(); 
    
    if (!session?.user) {
      return NextResponse.json({ message: 'Nicht autorisiert' }, { status: 401 });
    }

    const { 
      role: sessionRole, 
      id: sessionId, 
      mandant_id: sessionMandantId,
      permissions: sessionPermissions
    } = session.user;
    
    const isOwnProfile = sessionId === targetUserId;


    if (sessionRole !== 'ADMIN' && sessionRole !== 'SUPERADMIN') {
      return NextResponse.json({ message: 'Zugriff verweigert' }, { status: 403 });
    }

    logger.debug(`[DELETE /api/users/${targetUserId}] Lösche Benutzer...`);

    const { rows: existingUsers } = await sql`
      SELECT role, mandant_id FROM users WHERE id = ${targetUserId}::uuid
    `;
    if (existingUsers.length === 0) {
      return NextResponse.json({ message: "Benutzer nicht gefunden" }, { status: 404 });
    }
    const targetUser = existingUsers[0];

    // --- BERECHTIGUNGSPRÜFUNG ---
    if (sessionRole === 'ADMIN') {
      if (targetUser.role === 'SUPERADMIN') {
        return NextResponse.json({ message: 'Admins dürfen keine Superadmins löschen' }, { status: 403 });
      }
      if (targetUser.mandant_id !== sessionMandantId) {
        return NextResponse.json({ message: 'Sie dürfen nur Benutzer Ihres eigenen Mandanten löschen' }, { status: 403 });
      }
      if (targetUser.role === 'BENUTZER' && !(await canAccessProject(session.user, targetUserId))) {
        return NextResponse.json({ message: 'Dieses Projekt ist Ihnen nicht zugewiesen' }, { status: 403 });
      }
      const kannAdminsVerwalten = sessionPermissions?.includes('kann_admins_verwalten');
      if (targetUser.role === 'ADMIN' && !isOwnProfile && !kannAdminsVerwalten) {
         return NextResponse.json({ message: 'Sie haben keine Berechtigung, andere Admins zu löschen' }, { status: 403 });
      }
      if (isOwnProfile) {
         return NextResponse.json({ message: 'Admins können sich nicht selbst löschen.' }, { status: 403 });
      }
    }

    if (sessionRole === 'SUPERADMIN') {
      if (targetUser.role === 'SUPERADMIN' || isOwnProfile) {
         return NextResponse.json({ message: 'Superadmins können nicht sich selbst oder andere Superadmins löschen.' }, { status: 403 });
      }
    }
    // --- ENDE BERECHTIGUNGSPRÜFUNG ---

    // Protokolle behalten sonst die E-Mail-Adresse (user_id wird nur auf NULL gesetzt).
    await removeAccountLogTraces(targetUserId);

    const result = await sql`
      DELETE FROM users WHERE id = ${targetUserId}::uuid;
    `;

    if (result.rowCount === 0) {
      return NextResponse.json({ message: "Benutzer nicht gefunden" }, { status: 404 });
    }

    logger.info(`✅ [DELETE /api/users/${targetUserId}] Benutzer erfolgreich gelöscht`);
    return NextResponse.json({ message: 'Benutzer erfolgreich gelöscht' });
  } catch (error) {
    console.error(`[DELETE /api/users/${targetUserId}] Fehler:`, error);
    return NextResponse.json({ message: 'Interner Serverfehler' }, { status: 500 });
  }
}
