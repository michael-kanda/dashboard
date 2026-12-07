// src/app/api/admin/theme/project/route.ts
import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { sql } from '@vercel/postgres';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { projectThemeSchema } from '@/lib/theme';
import { isProjectId, saveProjectTheme } from '@/lib/theme-store';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  projectId: z.string().refine(isProjectId, 'Ungültige Projekt-ID'),
  theme: projectThemeSchema,
});

/**
 * PUT: Speichert die Farben eines einzelnen Projekts (Nur für Superadmin).
 * Leere Farben löschen das Projektdesign; dann gilt wieder das allgemeine.
 */
export async function PUT(req: Request) {
  const session = await auth();
  if (session?.user?.role !== 'SUPERADMIN') {
    return NextResponse.json({ message: 'Nur Superadmins können das Design ändern' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ message: 'Ungültige Anfrage' }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: 'Ungültige Werte: Farben bitte als #RRGGBB angeben' }, { status: 400 });
  }
  const { projectId } = parsed.data;
  // Vom Superadmin gespeichert: eine frühere Wahl des Kunden ist damit ersetzt.
  const theme = { light: parsed.data.theme.light, dark: parsed.data.theme.dark };

  try {
    const { rows } = await sql`SELECT 1 FROM users WHERE id = ${projectId}::uuid LIMIT 1`;
    if (rows.length === 0) {
      return NextResponse.json({ message: 'Projekt nicht gefunden' }, { status: 404 });
    }
    await saveProjectTheme(projectId, theme, session.user.email ?? 'superadmin');
  } catch (error) {
    if ((error as { code?: string } | null)?.code === '42P01') {
      return NextResponse.json(
        { message: 'Tabelle app_settings fehlt. Bitte zuerst Migration 008 ausführen.' },
        { status: 500 },
      );
    }
    console.error('[Theme] Projektdesign speichern fehlgeschlagen:', error);
    return NextResponse.json({ message: 'Design konnte nicht gespeichert werden' }, { status: 500 });
  }

  revalidatePath(`/projekt/${projectId}`);
  return NextResponse.json({ projectId, theme });
}
