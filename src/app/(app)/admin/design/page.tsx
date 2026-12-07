// src/app/(app)/admin/design/page.tsx
import { auth } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { sql } from '@vercel/postgres';
import { readAllProjectThemes, readCustomerDesign, readCustomPresets, readTheme } from '@/lib/theme-store';
import DesignSettingsClient, { type DesignProject } from './DesignSettingsClient';

export const dynamic = 'force-dynamic';

// Projekte für die Auswahl „Gilt für“; ohne Datenbank bleibt nur „Alle Projekte“.
async function readProjects(): Promise<DesignProject[]> {
  try {
    const { rows } = await sql<{ id: string; domain: string | null; is_demo: boolean | null }>`
      SELECT id::text, domain, is_demo
      FROM users
      WHERE role = 'BENUTZER'
      ORDER BY domain NULLS LAST
    `;
    return rows.map((row) => ({
      id: row.id.toLowerCase(),
      label: `${row.domain || 'Projekt ohne Domain'}${row.is_demo ? ' (Demo)' : ''}`,
    }));
  } catch (error) {
    console.error('[Design] Projekte laden fehlgeschlagen:', error);
    return [];
  }
}

export default async function DesignSettingsPage({ searchParams }: { searchParams: Promise<{ projekt?: string | string[] }> }) {
  const session = await auth();
  if (session?.user?.role !== 'SUPERADMIN') {
    redirect('/login');
  }

  const [initialTheme, projectThemes, customPresets, customerDesign, projects] = await Promise.all([
    readTheme(),
    readAllProjectThemes(),
    readCustomPresets(),
    readCustomerDesign(),
    readProjects(),
  ]);
  // Aus der Verwaltung verlinkt: dieses Projekt gleich auswählen
  const { projekt } = await searchParams;
  const wanted = typeof projekt === 'string' ? projekt.toLowerCase() : null;
  const initialScope = wanted && projects.some((p) => p.id === wanted) ? wanted : undefined;

  return (
    <DesignSettingsClient
      initialTheme={initialTheme}
      initialProjectThemes={projectThemes}
      initialCustomPresets={customPresets}
      initialCustomerDesign={customerDesign}
      projects={projects}
      initialScope={initialScope}
    />
  );
}
