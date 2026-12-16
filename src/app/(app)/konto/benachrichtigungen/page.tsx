// src/app/(app)/konto/benachrichtigungen/page.tsx
// Kunden schalten hier die E-Mail des Technik-Wächters ein und legen die Empfänger fest.
import { redirect } from 'next/navigation';
import { auth } from '@/lib/auth';
import { PageContainer, PageHeader } from '@/components/ui/Page';
import ProjectThemeStyle from '@/components/ProjectThemeStyle';
import TechAlertSettings from '@/components/TechAlertSettings';
import { customerProjectId } from '@/lib/customer-design';

export const dynamic = 'force-dynamic';

export default async function NotificationsPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');
  const projectId = customerProjectId(session.user);
  if (!projectId) redirect('/');

  return (
    <PageContainer>
      <ProjectThemeStyle projectId={projectId} />
      <PageHeader
        title="Benachrichtigungen"
        subtitle="Legen Sie fest, ob und an wen wir eine E-Mail schicken, wenn mit Ihrer Website etwas nicht stimmt."
      />
      <div className="rounded-container border border-border bg-surface p-6">
        <TechAlertSettings projectId={projectId} audience="customer" />
      </div>
    </PageContainer>
  );
}
