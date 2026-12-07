// src/app/api/admin/logos/route.ts

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth'; // KORRIGIERT: Import von auth
import { sql } from '@vercel/postgres';
import { isHttpUrl, isLogoDarkMode, parseLogoRow } from '@/lib/mandant-logo';

/**
 * GET: Lädt alle aktuellen Mandanten-Logos (Nur für Superadmin)
 */
export async function GET(_request: NextRequest) {
  const session = await auth(); // KORRIGIERT: auth() aufgerufen
  if (session?.user?.role !== 'SUPERADMIN') {
    return NextResponse.json({ message: 'Nicht autorisiert' }, { status: 403 });
  }

  try {
    // SELECT *: vor Migration 025 fehlen logo_url_dark und dark_mode, dann gilt „unverändert“.
    const { rows } = await sql`
      SELECT * FROM mandanten_logos
      ORDER BY mandant_id ASC
    `;
    return NextResponse.json(rows.map((row) => {
      const logo = parseLogoRow(row);
      return {
        mandant_id: row.mandant_id,
        logo_url: row.logo_url,
        logo_url_dark: logo?.darkUrl ?? null,
        dark_mode: logo?.darkMode ?? 'original',
        updated_at: row.updated_at,
      };
    }));
  } catch (error) {
    return NextResponse.json({ 
      message: 'Fehler beim Laden der Logos', 
      error: error instanceof Error ? error.message : 'DB Fehler'
    }, { status: 500 });
  }
}

/**
 * POST: Speichert oder aktualisiert ein Mandanten-Logo (Nur für Superadmin)
 */
export async function POST(request: NextRequest) {
  const session = await auth(); // KORRIGIERT: auth() aufgerufen
  if (session?.user?.role !== 'SUPERADMIN') {
    return NextResponse.json({ message: 'Nicht autorisiert' }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => null);
    const mandant_id: unknown = body?.mandant_id;
    const logo_url: unknown = body?.logo_url;
    const darkInput: unknown = body?.logo_url_dark;
    const dark_mode: unknown = body?.dark_mode ?? 'original';

    if (typeof mandant_id !== 'string' || mandant_id.trim() === '' || !logo_url) {
      return NextResponse.json({ message: 'mandant_id und logo_url sind erforderlich' }, { status: 400 });
    }
    if (!isHttpUrl(logo_url)) {
      return NextResponse.json({ message: 'Logo-URL muss mit http:// oder https:// beginnen' }, { status: 400 });
    }
    const logo_url_dark = typeof darkInput === 'string' && darkInput.trim() !== '' ? darkInput.trim() : null;
    if (logo_url_dark !== null && !isHttpUrl(logo_url_dark)) {
      return NextResponse.json({ message: 'Logo-URL für Dunkel muss mit http:// oder https:// beginnen' }, { status: 400 });
    }
    if (!isLogoDarkMode(dark_mode)) {
      return NextResponse.json({ message: 'Ungültige Darstellung im Dunkelmodus' }, { status: 400 });
    }

    let rows;
    try {
      ({ rows } = await sql`
        INSERT INTO mandanten_logos (mandant_id, logo_url, logo_url_dark, dark_mode, updated_at)
        VALUES (${mandant_id}, ${logo_url}, ${logo_url_dark}, ${dark_mode}, NOW())
        ON CONFLICT (mandant_id)
        DO UPDATE SET
          logo_url = EXCLUDED.logo_url,
          logo_url_dark = EXCLUDED.logo_url_dark,
          dark_mode = EXCLUDED.dark_mode,
          updated_at = NOW()
        RETURNING *;
      `);
    } catch (error) {
      if ((error as { code?: string } | null)?.code === '42703') {
        return NextResponse.json(
          { message: 'Für das Dunkel-Logo fehlt Migration 025. Bitte zuerst npm run db:migrate ausführen.' },
          { status: 500 },
        );
      }
      throw error;
    }

    return NextResponse.json({ 
      message: 'Logo erfolgreich gespeichert', 
      data: rows[0] 
    }, { status: 200 });

  } catch (error) {
    return NextResponse.json({ 
      message: 'Fehler beim Speichern des Logos', 
      error: error instanceof Error ? error.message : 'DB Fehler'
    }, { status: 500 });
  }
}

/**
 * DELETE: Löscht ein Mandanten-Logo (Nur für Superadmin)
 */
export async function DELETE(request: NextRequest) {
  const session = await auth(); // KORRIGIERT: auth() aufgerufen
  if (session?.user?.role !== 'SUPERADMIN') {
    return NextResponse.json({ message: 'Nicht autorisiert' }, { status: 403 });
  }

  try {
    const { mandant_id } = await request.json();

    if (!mandant_id) {
      return NextResponse.json({ message: 'mandant_id ist erforderlich' }, { status: 400 });
    }

    const { rowCount } = await sql`
      DELETE FROM mandanten_logos WHERE mandant_id = ${mandant_id};
    `;
    
    if (rowCount === 0) {
       return NextResponse.json({ message: 'Logo nicht gefunden' }, { status: 404 });
    }

    return NextResponse.json({ message: 'Logo erfolgreich gelöscht' }, { status: 200 });

  } catch (error) {
    return NextResponse.json({ 
      message: 'Fehler beim Löschen des Logos', 
      error: error instanceof Error ? error.message : 'DB Fehler'
    }, { status: 500 });
  }
}
