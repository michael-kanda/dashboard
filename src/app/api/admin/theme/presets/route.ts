// src/app/api/admin/theme/presets/route.ts
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { customPresetListSchema } from '@/lib/theme-presets';
import { saveCustomPresets } from '@/lib/theme-store';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({ presets: customPresetListSchema });

/**
 * PUT: Speichert die Liste der eigenen Vorlagen (Nur für Superadmin).
 * Anlegen, Umbenennen und Löschen schicken jeweils die ganze Liste.
 */
export async function PUT(req: Request) {
  const session = await auth();
  if (session?.user?.role !== 'SUPERADMIN') {
    return NextResponse.json({ message: 'Nur Superadmins können Vorlagen ändern' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ message: 'Ungültige Anfrage' }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message;
    return NextResponse.json({ message: message ? `Vorlage ungültig: ${message}` : 'Vorlage ungültig' }, { status: 400 });
  }

  try {
    const presets = await saveCustomPresets(parsed.data.presets, session.user.email ?? 'superadmin');
    return NextResponse.json({ presets });
  } catch (error) {
    if ((error as { code?: string } | null)?.code === '42P01') {
      return NextResponse.json(
        { message: 'Tabelle app_settings fehlt. Bitte zuerst Migration 008 ausführen.' },
        { status: 500 },
      );
    }
    console.error('[Theme] Eigene Vorlagen speichern fehlgeschlagen:', error);
    return NextResponse.json({ message: 'Vorlagen konnten nicht gespeichert werden' }, { status: 500 });
  }
}
