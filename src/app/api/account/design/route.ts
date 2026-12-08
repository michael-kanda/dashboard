// src/app/api/account/design/route.ts
import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { EMPTY_PROJECT_THEME } from '@/lib/theme';
import { customerChoiceTheme } from '@/lib/theme-presets';
import { saveProjectTheme } from '@/lib/theme-store';
import { customerProjectId, isCustomerDesignAvailable, loadCustomerDesignState } from '@/lib/customer-design';

export const dynamic = 'force-dynamic';

// GET: Gibt es für diesen Kunden Konto → Design? (für die Sidebar)
export async function GET() {
  const session = await auth();
  return NextResponse.json({ available: await isCustomerDesignAvailable(session?.user) });
}

// presetId null: zurück zum vorgegebenen Design
const bodySchema = z.object({ presetId: z.string().max(60).nullable() });

/**
 * PUT: Der Kunde wählt eine der freigegebenen Vorlagen für sein Dashboard.
 */
export async function PUT(req: Request) {
  const session = await auth();
  const projectId = customerProjectId(session?.user);
  if (!session?.user || !projectId) {
    return NextResponse.json({ message: 'Das Design können nur Kunden für ihr eigenes Dashboard wählen' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ message: 'Ungültige Anfrage' }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: 'Ungültige Anfrage' }, { status: 400 });
  }

  try {
    const state = await loadCustomerDesignState(projectId);
    if (state.locked) {
      return NextResponse.json({ message: 'Das Design Ihres Dashboards ist fest eingestellt' }, { status: 403 });
    }

    const { presetId } = parsed.data;
    let theme = EMPTY_PROJECT_THEME;
    if (presetId === null) {
      // Zurücksetzen nur für eine eigene Wahl; vorgegebene Farben bleiben.
      if (!state.chosenByCustomer) {
        return NextResponse.json({ message: 'Ihr Dashboard zeigt bereits das vorgegebene Design' }, { status: 409 });
      }
    } else {
      const preset = state.presets.find((p) => p.id === presetId);
      if (!preset) {
        return NextResponse.json({ message: 'Diese Vorlage steht nicht mehr zur Auswahl' }, { status: 404 });
      }
      theme = customerChoiceTheme(preset, state.base);
    }

    await saveProjectTheme(projectId, theme, session.user.email ?? 'kunde');
    revalidatePath(`/projekt/${projectId}`);
    revalidatePath('/konto/design');
    return NextResponse.json({ presetId });
  } catch (error) {
    console.error('[Theme] Design des Kunden speichern fehlgeschlagen:', error);
    return NextResponse.json({ message: 'Das Design konnte nicht gespeichert werden' }, { status: 500 });
  }
}
