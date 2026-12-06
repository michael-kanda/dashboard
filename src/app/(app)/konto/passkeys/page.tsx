// src/app/(app)/konto/passkeys/page.tsx
import { redirect } from 'next/navigation';
import { auth } from '@/lib/auth';
import { PageContainer, PageHeader } from '@/components/ui/Page';
import PasskeySettings from './PasskeySettings';

export const dynamic = 'force-dynamic';

export default async function PasskeysPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');

  return (
    <PageContainer>
      <PageHeader
        title="Passkeys"
        subtitle="Anmelden ohne Passwort: mit Fingerabdruck, Gesicht oder der PIN Ihres Geräts."
      />
      <PasskeySettings />
    </PageContainer>
  );
}
