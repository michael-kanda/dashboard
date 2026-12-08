// Rechte Spalte der Design-Seite: Vorschau von Widget, Sidebar, Kopf- und Fußzeile sowie die Kontrastprüfung.
import { SectionTitle } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { StatusDot } from '@/components/ui/Status';
import { inputClasses } from '@/components/ui/Field';
import { brandInitials, type ContrastIssue, type ThemeBrand } from '@/lib/theme';
import { MODE_LABEL, ratioFormat } from './DesignParts';

export function DesignPreviewAside({
  brand,
  logoValid,
  projectLabel,
  contrastIssues,
}: {
  brand: ThemeBrand;
  /** Logo nur zeigen, wenn die Eingaben gültig sind */
  logoValid: boolean;
  projectLabel?: string;
  contrastIssues: ContrastIssue[];
}) {
  return (
    <aside className="min-w-0 space-y-8 lg:sticky lg:top-6 lg:self-start">
      <section>
        <SectionTitle title="Vorschau" help="So sehen ein Widget und ein Eingabefeld aus." />
        <div className="dashboard-widget-surface p-5">
          <p className="widget-eyebrow font-semibold uppercase tracking-wide text-muted">Traffic</p>
          <p className="mt-1 text-18 font-semibold text-heading">Klicks letzte 30 Tage</p>
          <p className="mt-1 text-28 font-bold tabular-nums text-heading">12.480</p>
          <p className="mt-2 text-15 text-body">Fließtext im Widget, gut lesbar auf dem Hintergrund.</p>
          <p className="mt-1 text-13 text-muted">Aktualisiert vor 5 Minuten</p>
          <input
            type="text"
            tabIndex={-1}
            readOnly
            aria-label="Beispiel-Eingabefeld"
            placeholder="Platzhaltertext im Eingabefeld"
            className={`${inputClasses} mt-4`}
          />
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button size="sm" tabIndex={-1}>Button</Button>
            <span className="text-14 font-medium text-accent">Link</span>
          </div>
        </div>
      </section>

      <section>
        <SectionTitle title="Sidebar" help="Name, Gruppe und aktiver Eintrag." />
        <div data-sidebar-theme className="overflow-hidden rounded-container border border-card-border bg-sidebar p-3" aria-hidden="true">
          <div className="flex items-center gap-2.5 px-1 pb-2">
            {brand.logoUrl && logoValid ? (
              // Gleiche Darstellung wie in der Sidebar (beliebige https-Adresse, daher kein next/image).
              // eslint-disable-next-line @next/next/no-img-element
              <img src={brand.logoUrl} alt="" className="h-[26px] w-[26px] flex-shrink-0 rounded-[7px] object-contain" />
            ) : (
              <span className="flex h-[26px] w-[26px] flex-shrink-0 items-center justify-center rounded-[7px] bg-accent-solid text-12 font-bold text-white">
                {brand.name ? brandInitials(brand.name) : 'DP'}
              </span>
            )}
            <span className="truncate text-16 font-semibold text-heading">{brand.name?.trim() || 'DataPeak'}</span>
          </div>
          <p className="px-3 pt-2 pb-1.5 text-12 font-semibold text-muted">Projekt</p>
          <p className="flex h-9 items-center rounded-lg bg-accent-solid px-3 text-14 font-semibold text-white">Übersicht</p>
          <p className="flex h-9 items-center px-3 text-14 font-medium text-secondary">Suchanfragen</p>
        </div>
      </section>

      <section>
        <SectionTitle title="Kopf- und Fußzeile" help="Verkleinert, wie im Projekt-Dashboard." />
        <div className="dashboard-widget-surface overflow-hidden p-0" aria-hidden="true">
          <div className="border-b border-border-subtle px-4 py-3" style={{ background: 'var(--dp-header-bg, var(--dp-page))' }}>
            <p className="text-18 font-bold" style={{ color: 'var(--dp-header-title, var(--dp-text-heading))' }}>{projectLabel ?? 'kanzlei-beispiel.at'}</p>
            <p className="mt-0.5 text-12" style={{ color: 'var(--dp-header-text, var(--dp-text-muted))' }}>Guten Tag, Frau Muster · Stand: gestern</p>
          </div>
          <div className="h-14 bg-page" />
          <div className="border-t border-border-subtle px-4 py-2.5 text-center text-12" style={{ background: 'var(--dp-footer-bg, var(--dp-page))', color: 'var(--dp-footer-text, var(--dp-text-muted))' }}>
            © 2026 · Impressum · Datenschutzerklärung
          </div>
        </div>
      </section>

      <section aria-live="polite">
        <SectionTitle title="Lesbarkeit" help="Kontrast nach WCAG, mindestens 4,5:1." />
        {contrastIssues.length === 0 ? (
          <StatusDot tone="success">Alle Kontraste reichen in Hell und Dunkel</StatusDot>
        ) : (
          <ul className="space-y-1.5">
            {contrastIssues.map((issue) => (
              <li key={`${issue.mode}-${issue.label}`}>
                <StatusDot tone="warning">
                  {MODE_LABEL[issue.mode]}: {issue.label} ({ratioFormat.format(issue.ratio)}:1)
                </StatusDot>
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );
}
