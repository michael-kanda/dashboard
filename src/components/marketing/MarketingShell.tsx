// src/components/marketing/MarketingShell.tsx
// Rahmen für www.datapeak.at: Kopfzeile, Inhalt, Fußzeile. Ohne Sidebar und ohne Login.
import { headers } from 'next/headers';
import Script from 'next/script';
import { Analytics } from '@vercel/analytics/next';
import ThemeProvider from '@/components/ThemeProvider';
import { appOriginFor } from '@/lib/site-hosts';
import MarketingHeader from './MarketingHeader';
import MarketingFooter from './MarketingFooter';
import CookieHint from './CookieHint';
import ScrollReveal from './ScrollReveal';

export default async function MarketingShell({ children }: { children: React.ReactNode }) {
  const appOrigin = appOriginFor((await headers()).get('host'));

  return (
    <ThemeProvider>
      <div className="dp-marketing flex min-h-screen flex-col bg-page">
        <MarketingHeader appOrigin={appOrigin} />
        <main className="flex-grow">{children}</main>
        <MarketingFooter />
      </div>
      <CookieHint />
      <ScrollReveal />
      {/* Vercel Web Analytics nur auf der Landingpage, ohne Cookies. */}
      <Analytics />
      {/* Chatbot Charlotte (fragcharlotte.at) für Fragen der Besucher. Ohne Cookies, die Gesprächs-ID
          liegt nur im sessionStorage des Tabs. CSP: src/lib/csp.mjs, Datenschutz: Abschnitt 4. */}
      <Script
        src="https://fragcharlotte.at/widget.js"
        data-tenant="datapeak"
        data-color="#2997ff"
        data-position="right"
        data-pageviews="true"
        strategy="lazyOnload"
      />
    </ThemeProvider>
  );
}
