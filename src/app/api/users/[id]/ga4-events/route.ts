// src/app/api/users/[id]/ga4-events/route.ts
// Ereignisse der letzten 90 Tage aus GA4 für die Zuordnung „Abschlüsse & Anfragen“ im Admin-Bereich.
// Die Property-ID kommt aus der Datenbank, nicht aus der Anfrage.
import { NextResponse } from 'next/server';
import { sql } from '@vercel/postgres';
import { auth } from '@/lib/auth';
import { canAccessProject } from '@/lib/project-access';
import { parseGa4PropertyId } from '@/lib/ga4-property-id';
import { listGa4Events } from '@/lib/google/ga4-conversion-goals';
import { getShortGoogleError } from '@/lib/google/ga4-runtime';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const session = await auth();
  if (!session?.user || (session.user.role !== 'ADMIN' && session.user.role !== 'SUPERADMIN')) {
    return NextResponse.json({ message: 'Nur Admins dürfen Ereignisse laden.' }, { status: 403 });
  }
  if (!(await canAccessProject(session.user, projectId))) {
    return NextResponse.json({ message: 'Zugriff auf dieses Projekt verweigert.' }, { status: 403 });
  }

  const { rows } = await sql`SELECT ga4_property_id FROM users WHERE id = ${projectId}::uuid LIMIT 1`;
  const property = parseGa4PropertyId(rows[0]?.ga4_property_id);
  if (!property.ok || !property.value) {
    return NextResponse.json({ message: 'Für dieses Projekt ist keine GA4-Property gespeichert.' }, { status: 400 });
  }

  try {
    const events = await listGa4Events(property.value);
    return NextResponse.json({ events });
  } catch (error) {
    console.warn('[GA4-Ereignisse]', getShortGoogleError(error));
    return NextResponse.json({ message: `GA4 hat keine Ereignisse geliefert: ${getShortGoogleError(error)}` }, { status: 502 });
  }
}
