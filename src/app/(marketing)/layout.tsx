// src/app/(marketing)/layout.tsx
// Landingpage (www.datapeak.at): Startseite, Impressum, Datenschutz.
// Eigenes, kleines Stylesheet (marketing.css) statt des Dashboard-CSS; Rahmen ohne Sidebar und Login.
import '../marketing.css';
import MarketingShell from '@/components/marketing/MarketingShell';

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return <MarketingShell>{children}</MarketingShell>;
}
