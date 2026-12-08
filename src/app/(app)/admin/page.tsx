// src/app/(app)/admin/page.tsx
import { auth } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { getUsersForManagement } from '@/services/userService';
import UserManagementClient from '@/components/admin/UserManagementClient';
import { readAllProjectThemes, readCustomPresets, readTheme } from '@/lib/theme-store';
import { EMPTY_PROJECT_THEME } from '@/lib/theme';
import { customPresetToPreset, describeProjectDesign, THEME_PRESETS, type ProjectDesignInfo } from '@/lib/theme-presets';

// Diese Seite ist eine Server Component
export default async function AdminPage() {
  const session = await auth();

  if (!session?.user || (session.user.role !== 'ADMIN' && session.user.role !== 'SUPERADMIN')) {
    redirect('/login');
  }

  // Typensicherer Aufruf - gibt Promise<User[]> zurück
  const [users, theme, projectThemes, customPresets] = await Promise.all([
    getUsersForManagement(session.user),
    readTheme(),
    readAllProjectThemes(),
    readCustomPresets(),
  ]);

  // Welches Design jedes Projekt zeigt (Vorlage, eigene Farben oder wie alle Projekte)
  const presets = [...THEME_PRESETS, ...customPresets.map(customPresetToPreset)];
  const designs: Record<string, ProjectDesignInfo> = {};
  for (const user of users) {
    if (user.role !== 'BENUTZER') continue;
    const id = String(user.id).toLowerCase();
    designs[id] = describeProjectDesign(theme, projectThemes[id] ?? EMPTY_PROJECT_THEME, presets);
  }

  return (
    <UserManagementClient
      initialUsers={users}
      sessionUser={session.user}
      designs={designs}
    />
  );
}
