// src/components/layout/Footer.tsx
// Gemeinsame Fußzeile für Dashboard und Landingpage.
import Link from 'next/link';

/**
 * Eine Zeile: © Jahr entwickelt in Wien von Michael Kanda – Komplize für Web & KI | Impressum | Datenschutzerklärung
 * Links ohne Unterstreichung, auch beim Darüberfahren. colorClassName ersetzt die Textfarbe; dann wird der Link
 * beim Darüberfahren nur etwas heller statt dunkler.
 */
export function FooterLine({ className = '', colorClassName }: { className?: string; colorClassName?: string }) {
  const currentYear = new Date().getFullYear();
  const linkClass = `no-underline transition-[color,opacity] duration-150 ${colorClassName ? 'hover:opacity-75' : 'hover:text-heading'}`;

  return (
    <p className={`text-13 ${colorClassName ?? 'text-muted'} ${className}`}>
      {/* Am Handy steht der Name in einer eigenen Zeile, die Links darunter */}
      <span className="block sm:inline">
        &copy; {currentYear} entwickelt in Wien von{' '}
        <a href="https://designare.at/" target="_blank" rel="noopener noreferrer" className={linkClass}>
          {'Michael Kanda – Komplize für Web\u00A0&\u00A0KI'}
        </a>
      </span>
      <span className="mx-2 hidden sm:inline" aria-hidden="true">|</span>
      <Link href="/impressum" className={linkClass}>Impressum</Link>
      <span className="mx-2" aria-hidden="true">|</span>
      <Link href="/datenschutz" className={linkClass}>Datenschutzerklärung</Link>
    </p>
  );
}

export default function Footer() {
  return (
    // Farben aus /admin/design (Fußzeile); ohne eigene Angabe gelten Seitenhintergrund und Nebentext.
    <footer className="mt-12 w-full border-t border-border-subtle bg-[var(--dp-footer-bg,var(--dp-page))] py-6">
      <FooterLine
        className="w-full px-6 text-center"
        colorClassName="text-[color:var(--dp-footer-text,var(--dp-text-muted))]"
      />
    </footer>
  );
}
