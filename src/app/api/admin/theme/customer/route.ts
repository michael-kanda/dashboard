// src/app/api/admin/theme/customer/route.ts
import { NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { auth } from '@/lib/auth';
import { customerDesignSchema } from '@/lib/theme-presets';
import { saveCustomerDesign, THEME_CACHE_TAG } from '@/lib/theme-store';

export const dynamic = 'force-dynamic';

/**
 * PUT: Welche Vorlagen Kunden selbst wählen dürfen und welche Projekte gesperrt sind (Nur für Superadmin).
 */
export async function PUT(req: Request) {
  const session = await auth();
  if (session?.user?.role !== 'SUPERADMIN') {
    return NextResponse.json({ message: 'Nur Superadmins können die Auswahl für Kunden ändern' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ message: 'Ungültige Anfrage' }, { status: 400 });
  }

  const parsed = customerDesignSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: 'Ungültige Auswahl' }, { status: 400 });
  }

  try {
    const settings = await saveCustomerDesign(parsed.data, session.user.email ?? 'superadmin');
    revalidateTag(THEME_CACHE_TAG, { expire: 0 });
    revalidatePath('/konto/design');
    return NextResponse.json({ settings });
  } catch (error) {
    if ((error as { code?: string } | null)?.code === '42P01') {
      return NextResponse.json(
        { message: 'Tabelle app_settings fehlt. Bitte zuerst Migration 008 ausführen.' },
        { status: 500 },
      );
    }
    console.error('[Theme] Auswahl für Kunden speichern fehlgeschlagen:', error);
    return NextResponse.json({ message: 'Auswahl konnte nicht gespeichert werden' }, { status: 500 });
  }
}
