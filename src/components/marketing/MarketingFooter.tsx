// src/components/marketing/MarketingFooter.tsx
// Zentrierter Footer: Logo, Links, Darstellung und Bewertung, Copyright mit Impressum und Datenschutz.
import { FooterLine } from '@/components/layout/Footer';
import ThemeSwitch from '@/components/ThemeSwitch';
import { HANDBOOK_FILENAME, HANDBOOK_PATH } from '@/lib/handbook';
import { getRatingSummary } from '@/lib/site-rating';
import DataPeakLogo from './DataPeakLogo';
import { MARKETING_NAV } from './nav';
import SiteRating from './SiteRating';

// Links im Footer ohne Unterstreichung, auch beim Darüberfahren; nur die Farbe wird dunkler.
const linkClass = 'text-14 text-body no-underline transition-colors duration-150 hover:text-heading';

export default async function MarketingFooter() {
  const ratingSummary = await getRatingSummary();

  return (
    <footer className="border-t border-border-subtle">
      <div className="mx-auto flex max-w-[1120px] flex-col items-center gap-6 px-4 py-12 text-center sm:px-6">
        <DataPeakLogo className="h-10 w-auto md:h-12" />
        <nav aria-label="Footer" className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
          {MARKETING_NAV.map((item) => (
            <a key={item.id} href={`/#${item.id}`} className={linkClass}>{item.label}</a>
          ))}
          <a href={HANDBOOK_PATH} download={HANDBOOK_FILENAME} className={linkClass}>Handbuch</a>
          <a href="https://www.ki-markencheck.at/" target="_blank" rel="noopener" className={linkClass}>KI-Markencheck</a>
        </nav>
        <div className="flex flex-wrap items-start justify-center gap-x-4 gap-y-3">
          <ThemeSwitch />
          <SiteRating initialSummary={ratingSummary} />
        </div>
        <FooterLine className="text-center" />
      </div>
    </footer>
  );
}
