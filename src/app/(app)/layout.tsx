// src/app/(app)/layout.tsx
// Dashboard (app.datapeak.at): Sitzung, Sidebar und das volle Stylesheet (globals.css).
import '../globals.css';
import { Providers } from './providers';
import MainLayout from '@/components/MainLayout';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Providers>
      <MainLayout>{children}</MainLayout>
    </Providers>
  );
}
