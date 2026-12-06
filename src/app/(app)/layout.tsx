// src/app/(app)/layout.tsx
// Dashboard (app.datapeak.at): Sitzung, Sidebar und das volle Stylesheet (globals.css).
import '../globals.css';
import { Providers } from './providers';
import MainLayout from '@/components/MainLayout';
import { getCachedTheme } from '@/lib/theme-store';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Logo und App-Name aus Admin → Design; gecacht wie die Farben im Root-Layout.
  const { brand } = await getCachedTheme();
  return (
    <Providers>
      <MainLayout brand={brand}>{children}</MainLayout>
    </Providers>
  );
}
