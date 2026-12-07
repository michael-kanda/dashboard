// src/app/(app)/konto/aussehen/page.tsx
import { redirect } from 'next/navigation';
import { auth } from '@/lib/auth';
import { PageContainer, PageHeader } from '@/components/ui/Page';
import ProjectThemeStyle from '@/components/ProjectThemeStyle';
import { customerProjectId, loadCustomerDesignState } from '@/lib/customer-design';
import AppearanceSettings from './AppearanceSettings';

export const dynamic = 'force-dynamic';

export default async function AppearancePage() {
  const session = await auth();
  if (!session?.user) redirect('/login');
  const projectId = customerProjectId(session.user);
  if (!projectId) redirect('/');

  const state = await loadCustomerDesignState(projectId);

  return (
    <PageContainer>
      {/* Damit diese Seite schon in den gewählten Farben erscheint, wie das Dashboard */}
      <ProjectThemeStyle projectId={projectId} />
      <PageHeader
        title="Aussehen"
        subtitle="Wählen Sie die Farben für Ihr Dashboard. Sie gelten nur für Sie und für Links, die Sie teilen."
      />
      <AppearanceSettings
        presets={state.presets}
        selectedId={state.selectedId}
        chosenByCustomer={state.chosenByCustomer}
        locked={state.locked}
      />
    </PageContainer>
  );
}
