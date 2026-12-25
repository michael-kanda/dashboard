// src/app/(marketing)/willkommen/page.tsx
// Landingpage für www.datapeak.at. Die Middleware schreibt "/" der Marketing-Domain hierher um.
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import {
  ArrowRight,
  Bullseye,
  CalendarRange,
  ChatQuoteFill,
  CheckCircleFill,
  EnvelopeCheckFill,
  EnvelopePaperFill,
  FileEarmarkBarGraphFill,
  GeoAltFill,
  Google,
  Grid1x2Fill,
  Link45deg,
  LightbulbFill,
  ListCheck,
  Search,
  ShieldFillCheck,
  Stars,
} from 'react-bootstrap-icons';
import AccessRequestButton from '@/components/marketing/AccessRequestButton';
import CharlotteMark from '@/components/marketing/CharlotteMark';
import ClosingCta from '@/components/marketing/ClosingCta';
import DashboardTour from '@/components/marketing/DashboardTour';
import DataMaxChatPreview from '@/components/marketing/DataMaxChatPreview';
import HeroLaptop from '@/components/marketing/HeroLaptop';
import { ACCESS_REQUEST_HASH, MARKETING_ORIGIN, appOriginFor } from '@/lib/site-hosts';
import { getRatingSummary, type RatingSummary } from '@/lib/site-rating';

const PAGE_TITLE = 'DataPeak – SEO- und KI-Sichtbarkeit in einem Dashboard';
const PAGE_DESCRIPTION =
  'DataPeak bündelt Search Console, Analytics, Google Ads, Googles KI-Antworten und KI-Traffic aus ChatGPT & Co. in einem Dashboard. DataMax erklärt die Zahlen in Klartext.';
const OG_IMAGE = `${MARKETING_ORIGIN}/og-datapeak.png`;

export const metadata: Metadata = {
  metadataBase: new URL(MARKETING_ORIGIN),
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  applicationName: 'DataPeak',
  alternates: { canonical: '/' },
  robots: { index: true, follow: true, 'max-image-preview': 'large' },
  openGraph: {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    url: '/',
    siteName: 'DataPeak',
    locale: 'de_AT',
    type: 'website',
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: 'DataPeak – Ihre Daten. Endlich verständlich.' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    images: [OG_IMAGE],
  },
};

const CONTACT_MAIL = 'michael@datapeak.at';

// Beispielfragen für die Charlotte-Karte (erfunden, passend zur Demo-Kanzlei)
const CHARLOTTE_QUESTIONS = [
  { question: 'Was kostet ein Erstgespräch?', count: 23, open: false },
  { question: 'Übernehmen Sie auch Fälle in Graz?', count: 14, open: true },
  { question: 'Wie schnell bekomme ich einen Termin?', count: 9, open: false },
];
const SOURCES = ['Search Console', 'Analytics 4', 'Google Ads', 'Unternehmensprofile', 'Charlotte (optional)'];

const PILLARS = [
  {
    title: 'Alles an einem Ort',
    text: 'Search Console, Analytics, Google Ads und Unternehmensprofile in einem Dashboard. Statt vieler offener Tabs sehen Sie auf einen Blick, was sich gegenüber dem Zeitraum davor verändert hat.',
  },
  {
    title: 'KI-Suche messbar',
    text: 'DataPeak zeigt, wie oft Google Ihre Seiten in AI Overviews und im AI Mode einblendet, ob Ihnen das auf einzelnen Seiten Klicks kostet und wie viele Besucher über ChatGPT, Perplexity, Gemini und Claude kommen. Lange, fragenartige Google-Suchen zeigt das Fragen-Radar.',
  },
  {
    title: 'In Klartext erklärt',
    text: 'Der KI-Assistent DataMax erklärt Trends in verständlichen Sätzen und schlägt konkrete nächste Schritte vor. Ohne Fachbegriffe, ohne Pivot-Tabellen.',
  },
];

const STEPS = [
  {
    title: 'Datenquellen verbinden',
    text: 'Wir verknüpfen Ihr Projekt einmalig mit Search Console, Analytics und den übrigen Quellen. Sie müssen dafür nichts installieren.',
  },
  {
    title: 'Automatisch aktuell',
    text: 'DataPeak holt die Zahlen der letzten 30 Tage einmal täglich im Hintergrund. Beim Öffnen sehen Sie sofort den letzten Stand, ohne zu warten.',
  },
  {
    title: 'Verstehen und handeln',
    text: 'Auffälligkeiten werden markiert, DataMax erklärt die Ursachen, und bei deutlichen Einbrüchen erfährt Ihre Betreuung es automatisch. Auf Wunsch kommt jeden Monat ein Bericht per E-Mail; für Geschäftsführung gibt es den PDF-Bericht oder einen Gastlink.',
  },
];

const FEATURES = [
  { icon: Search, title: 'Top 100 Suchanfragen.', text: 'Mit der Seite, die jeweils dafür rankt.' },
  { icon: EnvelopeCheckFill, title: 'Abschlüsse & Anfragen.', text: 'Anfragen, Buchungen und Käufe, getrennt von Klicks auf Telefon oder E-Mail.' },
  { icon: Google, title: 'Google-KI-Antworten.', text: 'Wie oft Google Ihre Seiten in AI Overviews und im AI Mode zeigt, wie oft darauf geklickt wird und welche Seiten dadurch Klicks verlieren.' },
  { icon: Stars, title: 'KI-Traffic pro Modell.', text: 'Sitzungen, Conversions und Verlauf für jede KI-Quelle.' },
  { icon: ShieldFillCheck, title: 'Technik-Wächter.', text: 'Jeden Morgen geprüft: Website erreichbar, SSL-Zertifikat gültig, Google-Zugriff, Top-10-Seiten, Tracking. Bei Problemen auf Wunsch per E-Mail.' },
  { icon: GeoAltFill, title: 'Lokale Sichtbarkeit.', text: 'Standorte auf der Karte, mit Unternehmensprofil und Vergleich.' },
  { icon: ChatQuoteFill, title: 'Fragen-Radar.', text: 'Lange, fragenartige Suchanfragen aus der Search Console.' },
  { icon: ListCheck, title: 'Indexierungsstatus.', text: 'Welche Seiten Google kennt und wo es hakt.' },
  { icon: FileEarmarkBarGraphFill, title: 'PDF-Bericht.', text: 'Eine saubere Zusammenfassung auf Knopfdruck.' },
  { icon: EnvelopePaperFill, title: 'Monatsbericht per E-Mail.', text: 'Am 1. jedes Monats die wichtigsten Zahlen, kurz eingeordnet von DataMax.' },
  { icon: Bullseye, title: 'Ziele mit Fortschritt.', text: 'Etwa +15 % Klicks bis Juni, mit Balken und Status im Dashboard.' },
  { icon: CalendarRange, title: 'Verlauf mit Vorjahr.', text: 'Vorjahreslinie, Wetter, Feiertage und eigene Markierungen wie ein Relaunch im Diagramm.' },
];

const TRUST = [
  'Zugang nur auf Einladung, ohne öffentliche Registrierung.',
  'Zwei-Faktor-Anmeldung für alle Admins verpflichtend.',
  'Jeder Kunde sieht ausschließlich die Daten seines eigenen Projekts.',
  'Gastlinks laufen automatisch ab und lassen sich jederzeit widerrufen.',
  'Daten kommen direkt aus den offiziellen Schnittstellen von Google und Co.',
];

const FAQ = [
  {
    group: 'Daten und Funktionen',
    items: [
      {
        q: 'Was kostet DataPeak?',
        a: 'Ab 39 € pro Monat (zzgl. USt.). Der Preis richtet sich nach Ihrer Website: Eine Firmenwebsite eines kleinen Unternehmens braucht weniger als ein Webshop mit vielen Produkten und Datenquellen. Den genauen Preis nennen wir Ihnen gerne nach Ihrer Anfrage.',
      },
      {
        q: 'Welche Datenquellen bindet DataPeak an?',
        a: 'Google Search Console, Google Analytics 4, Google Ads und Google-Unternehmensprofile. Optional lässt sich der KI-Chatbot Charlotte (fragcharlotte.at) anbinden; dann zeigt das Dashboard auch, was Besucher den Chatbot fragen und welche Fragen offen blieben. Welche Bereiche im Dashboard erscheinen, lässt sich pro Projekt einstellen.',
      },
      {
        q: 'Wie aktuell sind die Zahlen?',
        a: 'Die Zahlen der letzten 30 Tage aktualisiert DataPeak einmal täglich im Hintergrund, längere Zeiträume alle zwei bis sieben Tage. Alle Zeiträume reichen bis gestern; die Werte der letzten zwei bis drei Tage ergänzt Google oft noch. Beim Öffnen sehen Sie sofort den zuletzt gespeicherten Stand.',
      },
      {
        q: 'Sehe ich, ob Google meine Website in KI-Antworten zeigt?',
        a: 'Ja. Der Bereich „Google GenAI Sichtbarkeit“ zeigt, wie oft Google Ihre Seiten in AI Overviews und im AI Mode eingeblendet hat, wie oft darauf geklickt wurde und welche Seiten das waren. Die Zahlen kommen direkt aus der Search Console, ab dem 18. Mai 2026. Eine Position oder die Suchbegriffe gibt Google dafür nicht heraus.',
      },
      {
        q: 'Nimmt mir Googles KI Besucher weg?',
        a: 'Das zeigt DataPeak für jede Seite einzeln. Es vergleicht, wie oft Google eine Seite in KI-Antworten zeigt, mit den Klicks aus den normalen Suchergebnissen und ihrer Platzierung. Zeigt Google die Seite öfter in der KI-Übersicht, während seltener geklickt wird, obwohl sie gleich gut platziert ist, steht dort „Wahrscheinlich KI“, mit einem Tipp von DataMax für genau diese Seite. Ist die Seite dagegen in Google abgerutscht, sagt DataPeak auch das. Die Einstufung beruht auf Ihren eigenen Search-Console-Daten und ist ein Hinweis, kein Beweis.',
      },
      {
        q: 'Woher weiß DataPeak, wie viele Besucher von ChatGPT kommen?',
        a: 'Aus Google Analytics 4. Besuche, die von ChatGPT, Perplexity, Gemini, Claude und weiteren KI-Diensten kommen, werden erkannt und pro Quelle ausgewertet, inklusive Conversions und Folgeseiten.',
      },
      {
        q: 'Sehe ich, wie viele Anfragen über die Website kommen?',
        a: 'Ja, im Bereich „Abschlüsse & Anfragen“. Gezählt werden echte Abschlüsse wie Formular-Anfragen, Terminbuchungen oder Online-Käufe, bei Onlineshops mit Umsatz und den meistgekauften Artikeln. Schalten Sie Google-Anzeigen, kommen die Conversions laut Google Ads dazu, ohne doppelt zu zählen. Welche Ereignisse dazu zählen, legen wir für Ihr Projekt fest. Klicks auf Telefon oder E-Mail stehen getrennt darunter, weil sie nur die Absicht zeigen. Wie alle Analytics-Werte zählen sie nur bei Zustimmung im Cookie-Banner.',
      },
      {
        q: 'Was zeigt das Fragen-Radar?',
        a: 'DataPeak filtert lange, fragenartige Suchanfragen ab sechs Wörtern aus der Search Console. So sehen Sie, wie Menschen ihre Fragen formulieren, und finden Themen, die auf Ihrer Website noch fehlen.',
      },
      {
        q: 'Kann ich mit dem Vorjahr vergleichen?',
        a: 'Ja. Unter dem Zeitraum wählen Sie „Vorperiode“ oder „Vorjahr“. Beim Vorjahr vergleicht DataPeak dieselben Kalendertage ein Jahr zuvor und zeigt im Verlauf eine Vorjahreslinie. Die Search Console reicht 16 Monate zurück, für längere Zeiträume fehlt dort der Vorjahreswert.',
      },
    ],
  },
  {
    group: 'Berichte und Zusammenarbeit',
    items: [
      {
        q: 'Kann ich Ergebnisse mit anderen teilen?',
        a: 'Ja, als PDF-Bericht, als Gastlink oder als Bild. Ein Gastlink zeigt das Dashboard ohne Konto, läuft automatisch ab und lässt sich jederzeit widerrufen. Wichtige Bereiche wie „Abschlüsse & Anfragen“ teilen Sie mit einem Klick als Bild, etwa per WhatsApp an die Geschäftsführung.',
      },
      {
        q: 'Bekomme ich die Zahlen auch per E-Mail?',
        a: 'Auf Wunsch ja: Am 1. jedes Monats kommt der Monatsbericht mit den wichtigsten Kennzahlen der letzten 30 Tage, der Veränderung zum Zeitraum davor und einer kurzen Einordnung von DataMax, auf Wunsch auch an weitere Adressen wie die Geschäftsführung. Den vollständigen Bericht öffnen Sie nach der Anmeldung, abmelden können Sie sich mit einem Klick. Schalten Sie Google-Anzeigen, gibt es zusätzlich einen eigenen Google Ads Bericht.',
      },
      {
        q: 'Kann ich Ziele festlegen?',
        a: 'Ja, gemeinsam mit uns. Ziele wie „+15 % Klicks bis Juni“ zeigt das Dashboard mit Fortschrittsbalken, der Monatsbericht greift sie auf. Eigene Ereignisse wie einen Relaunch oder eine Kampagne tragen Sie selbst als Markierung im Verlauf ein.',
      },
      {
        q: 'Wer merkt, wenn die Zahlen einbrechen?',
        a: 'DataPeak prüft jeden Montag, ob Klicks oder Besucher deutlich eingebrochen sind, Seiten aus dem Google-Index fallen oder die Daten nicht mehr aktualisiert werden. Ihre Betreuung bekommt dann automatisch eine Warnung und kann reagieren.',
      },
      {
        q: 'Merkt DataPeak, wenn meine Website nicht erreichbar ist?',
        a: 'Ja. Der Technik-Wächter prüft jeden Morgen, ob Ihre Website erreichbar ist, das SSL-Zertifikat gilt, Google Ihre Seiten lesen darf, die Top-10-Seiten fehlerfrei laden und das Tracking zählt. Zu jedem Problem steht im Dashboard, was zu tun ist; auf Wunsch kommt eine E-Mail an Sie, Ihre Betreuung erfährt es ebenfalls. Geprüft wird einmal am Tag, ein kurzer Ausfall zwischen zwei Prüfungen fällt also nicht auf.',
      },
      {
        q: 'Kann ich die Daten exportieren?',
        a: 'Ja. Suchanfragen, Landingpages, Fragen aus dem Fragen-Radar und der Indexierungsstatus lassen sich als CSV herunterladen, etwa als Grundlage für eine Keyword- oder Content-Strategie. Für Berichte gibt es zusätzlich den PDF-Export.',
      },
      {
        q: 'Was macht DataMax genau?',
        a: 'DataMax ist der KI-Assistent im Dashboard. Er liest die Zahlen Ihres Projekts, erklärt Veränderungen in Klartext und schlägt konkrete Verbesserungen vor, etwa für einzelne Seiten oder Standorte.',
      },
      {
        q: 'Funktioniert DataPeak auch am Handy?',
        a: 'Ja. Das Dashboard passt sich an Bildschirmgröße an und lässt sich am Smartphone, Tablet und Computer nutzen, hell oder dunkel.',
      },
      {
        q: 'Kann ich die Farben des Dashboards anpassen?',
        a: 'Ja. Auf Wunsch stellen wir Ihr Dashboard auf Ihre Firmenfarben ein. Ist die Auswahl für Sie freigeschaltet, wählen Sie unter „Design“ selbst aus fertigen Farbvorlagen, die hell und dunkel gut lesbar bleiben.',
      },
    ],
  },
  {
    group: 'Zugang und Sicherheit',
    items: [
      {
        q: 'Wie bekomme ich Zugang?',
        a: `DataPeak ist nicht frei registrierbar. Fragen Sie über „Zugang anfragen“ unten auf dieser Seite einen Zugang an oder schreiben Sie an ${CONTACT_MAIL}. Wir richten Ihr Projekt ein und schicken Ihnen die Zugangsdaten.`,
      },
      {
        q: 'Wer sieht meine Daten?',
        a: 'Nur Sie und die Personen, die Ihr Projekt betreuen. Kundenkonten sehen ausschließlich ihr eigenes Projekt, Admins melden sich zusätzlich mit einem zweiten Faktor an.',
      },
      {
        q: 'Kann ich DataPeak vorher ansehen?',
        a: 'Ja. Die Demo zeigt das DataPeak-Dashboard mit einer erfundenen Kanzlei als Beispiel, ohne Anmeldung. DataMax können Sie dort mit bis zu fünf Fragen ausprobieren.',
      },
    ],
  },
];

// Strukturierte Daten für Suchmaschinen: Organisation, Website, Software (mit den Sternen aus dem Footer) und FAQ.
const buildStructuredData = (rating: RatingSummary | null) => ({
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${MARKETING_ORIGIN}/#organization`,
      name: 'DataPeak',
      url: `${MARKETING_ORIGIN}/`,
      logo: `${MARKETING_ORIGIN}/logo-data-peak.webp`,
      email: CONTACT_MAIL,
      founder: { '@type': 'Person', name: 'Michael Kanda' },
    },
    {
      '@type': 'WebSite',
      '@id': `${MARKETING_ORIGIN}/#website`,
      url: `${MARKETING_ORIGIN}/`,
      name: 'DataPeak',
      inLanguage: 'de-AT',
      publisher: { '@id': `${MARKETING_ORIGIN}/#organization` },
    },
    {
      '@type': 'SoftwareApplication',
      '@id': `${MARKETING_ORIGIN}/#software`,
      name: 'DataPeak',
      image: OG_IMAGE,
      screenshot: OG_IMAGE,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      url: `${MARKETING_ORIGIN}/`,
      description: PAGE_DESCRIPTION,
      inLanguage: 'de-AT',
      publisher: { '@id': `${MARKETING_ORIGIN}/#organization` },
      featureList: FEATURES.map((feature) => feature.title.replace(/\.$/, '')),
      // Preis wie sichtbar in den FAQ („Was kostet DataPeak?“)
      offers: {
        '@type': 'Offer',
        price: 39,
        priceCurrency: 'EUR',
        description: 'Ab 39 € pro Monat (zzgl. USt.), je nach Website',
        availability: 'https://schema.org/InStock',
        url: `${MARKETING_ORIGIN}/#faq`,
        priceSpecification: {
          '@type': 'UnitPriceSpecification',
          price: 39,
          priceCurrency: 'EUR',
          valueAddedTaxIncluded: false,
          referenceQuantity: { '@type': 'QuantitativeValue', value: 1, unitCode: 'MON' },
        },
      },
      ...(rating && {
        aggregateRating: {
          '@type': 'AggregateRating',
          ratingValue: rating.average,
          ratingCount: rating.count,
          bestRating: 5,
          worstRating: 1,
        },
      }),
    },
    {
      '@type': 'FAQPage',
      mainEntity: FAQ.flatMap((group) => group.items).map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: { '@type': 'Answer', text: item.a },
      })),
    },
  ],
});

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-3 flex items-center gap-3 text-12 font-semibold uppercase tracking-[0.08em] text-accent">
      <span className="h-px w-6 bg-accent" aria-hidden="true" />
      {children}
    </p>
  );
}

function SectionHeading({ eyebrow, title, lead }: { eyebrow: string; title: string; lead?: string }) {
  return (
    <div className="dp-reveal max-w-[640px]">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="text-[calc(clamp(30px,4.2vw,44px)*var(--dp-fs-heading))] font-bold leading-[1.08] tracking-[-0.025em] text-heading">
        {title.replace(/\.$/, '')}<span className="text-accent">.</span>
      </h2>
      {lead && <p className="mt-4 text-17 leading-[1.55] text-body">{lead}</p>}
    </div>
  );
}

function SourceBadges({ className }: { className: string }) {
  return (
    <ul className={`flex-wrap gap-2 ${className}`} aria-label="Datenquellen">
      {SOURCES.map((source) => (
        <li key={source} className="rounded-full border border-border-subtle bg-surface px-3 py-1 text-12 font-medium text-body">
          {source}
        </li>
      ))}
    </ul>
  );
}

export default async function LandingPage() {
  const appOrigin = appOriginFor((await headers()).get('host'));
  const demoHref = `${appOrigin}/demo-anwalt`;
  const structuredData = buildStructuredData(await getRatingSummary());

  return (
    <div className="text-body">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }}
      />
      {/* ── Hero ─────────────────────────────────────────── */}
      <section className="mx-auto grid min-h-[80vh] max-w-[1120px] content-center items-center gap-12 px-4 py-14 sm:px-6 md:py-20 lg:grid-cols-[1fr_1.05fr]">
        <div>
          <Eyebrow>SEO- und KI-Sichtbarkeit</Eyebrow>
          <h1 className="text-[calc(clamp(42px,6.4vw,72px)*var(--dp-fs-heading))] font-bold leading-[1.02] tracking-[-0.035em] text-heading">
            Ihre Daten. Endlich verständlich<span className="text-accent">.</span>
          </h1>
          <p className="mt-6 max-w-[520px] text-18 leading-[1.55] text-body">
            DataPeak bündelt Search Console, Analytics, Google Ads, Googles KI-Antworten und KI-Traffic in einem Dashboard. Der KI-Assistent
            DataMax erklärt, was die Zahlen bedeuten und was als Nächstes zu tun ist.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a
              href={demoHref}
              target="_blank"
              rel="noopener"
              className="inline-flex h-11 items-center gap-2 rounded-full bg-accent-solid px-6 text-15 font-semibold text-white transition-opacity duration-150 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Live Demo
            </a>
            <AccessRequestButton source="hero" openOnHash={ACCESS_REQUEST_HASH} className="inline-flex h-11 items-center rounded-full border border-border px-6 text-15 font-semibold text-heading transition-colors duration-150 hover:bg-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" />
          </div>
          {/* Handy und Tablet: Datenquellen unter den Knöpfen, am Desktop unter dem Laptop */}
          <SourceBadges className="mt-10 flex lg:hidden" />
        </div>
        <div>
          <HeroLaptop demoHref={demoHref} />
          <SourceBadges className="mt-6 hidden justify-center lg:flex" />
        </div>
      </section>

      {/* ── Drei Säulen ──────────────────────────────────── */}
      <section id="funktionen" className="scroll-mt-[72px] border-y border-border-subtle bg-section-alt">
        <div className="mx-auto max-w-[1120px] px-4 py-20 sm:px-6">
          <SectionHeading eyebrow="Warum DataPeak" title="Zahlen, die Sie wirklich lesen." />
          <div className="mt-12 grid gap-10 md:grid-cols-3">
            {PILLARS.map((pillar, index) => (
              <div key={pillar.title} className="dp-reveal border-t border-border pt-5" data-reveal-delay={index * 100}>
                <p className="text-13 font-semibold tabular-nums text-accent">0{index + 1}</p>
                <h3 className="mt-2 text-20 font-semibold tracking-[-0.015em] text-heading">{pillar.title}</h3>
                <p className="mt-2 text-15 leading-[1.6]">{pillar.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── So funktioniert's ────────────────────────────── */}
      <section id="ablauf" className="mx-auto max-w-[1120px] scroll-mt-[72px] px-4 py-20 sm:px-6">
        <SectionHeading
          eyebrow="So funktioniert’s"
          title="Einmal verbinden. Dann läuft es."
          lead="Sie arbeiten an Ihrer Website wie bisher. DataPeak sammelt die Zahlen, und Sie sehen jederzeit im Dashboard, was sich verändert hat, oder fragen einfach DataMax."
        />

        <div className="dp-reveal mt-12 grid items-stretch gap-3 lg:grid-cols-[1fr_auto_1fr_auto_1fr]" aria-hidden="true">
          <div className="rounded-container border border-border bg-surface p-5">
            <p className="text-12 font-semibold uppercase tracking-[0.06em] text-muted">Quellen</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {SOURCES.slice(0, 5).map((source) => (
                <span key={source} className="rounded-[6px] bg-fill px-2 py-1 text-12 font-medium text-body">{source}</span>
              ))}
            </div>
          </div>
          <div className="hidden items-center text-muted lg:flex"><ArrowRight size={18} /></div>
          <div className="rounded-container border border-accent/40 bg-accent-tint p-5">
            <p className="text-12 font-semibold uppercase tracking-[0.06em] text-accent">DataPeak</p>
            <p className="mt-3 text-15 font-semibold text-heading">Einmal täglich aktualisiert</p>
            <p className="mt-1 text-13 text-body">Gespeichert, verglichen und auf Auffälligkeiten geprüft.</p>
          </div>
          <div className="hidden items-center text-muted lg:flex"><ArrowRight size={18} /></div>
          <div className="rounded-container border border-border bg-surface p-5">
            <p className="text-12 font-semibold uppercase tracking-[0.06em] text-muted">Ergebnis</p>
            <ul className="mt-3 space-y-1.5 text-14 text-heading">
              <li className="flex items-center gap-2"><Grid1x2Fill size={12} className="text-accent" /> Dashboard</li>
              <li className="flex items-center gap-2"><ChatQuoteFill size={12} className="text-accent" /> Erklärung von DataMax</li>
              <li className="flex items-center gap-2"><Link45deg size={14} className="text-accent" /> PDF-Bericht, Gastlink und Teilen als Bild</li>
            </ul>
          </div>
        </div>

        <ol className="mt-12 grid gap-4 md:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className="dp-reveal rounded-container border border-border bg-surface p-5" data-reveal-delay={index * 100}>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-solid text-14 font-bold text-white">{index + 1}</span>
              <h3 className="mt-4 text-18 font-semibold tracking-[-0.015em] text-heading">{step.title}</h3>
              <p className="mt-2 text-15 leading-[1.6]">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* ── Funktionen ───────────────────────────────────── */}
      <section className="border-y border-border-subtle bg-section-alt">
        <div className="mx-auto max-w-[1120px] px-4 py-20 sm:px-6">
          <SectionHeading
            eyebrow="Dashboard"
            title="Alles im Blick."
            lead="Von der Google-Suche über Googles KI-Antworten bis zur Anfrage über ChatGPT: DataPeak zeigt, wo Ihre Website auftaucht, woher Ihre Besucher kommen und was sie suchen."
          />
          <div className="dp-reveal mt-12">
            <DashboardTour />
          </div>
          <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map(({ icon: Icon, title, text }, index) => (
              <li key={title} className="dp-reveal rounded-container border border-border bg-surface p-5" data-reveal-delay={(index % 4) * 80}>
                <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-accent-tint text-accent">
                  <Icon size={16} aria-hidden="true" />
                </span>
                <p className="mt-3 text-15 leading-[1.55]">
                  <span className="font-semibold text-heading">{title}</span> {text}
                </p>
              </li>
            ))}
          </ul>

          <div className="dp-reveal mt-4 flex gap-4 rounded-container border border-accent/30 bg-accent-tint p-5">
            <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-[10px] bg-accent-solid text-white">
              <LightbulbFill size={16} aria-hidden="true" />
            </span>
            <p className="text-15 leading-[1.6]">
              <span className="font-semibold text-heading">SEO-Tipp: Daten als CSV.</span>{' '}
              Suchanfragen, Landingpages, die Fragen aus dem Fragen-Radar und den Indexierungsstatus laden Sie mit einem Klick
              als CSV herunter. So haben Sie die Grundlage für Ihre Keyword- und Content-Strategie direkt in Excel oder Google Sheets.
            </p>
          </div>

          <div className="dp-reveal mt-4 grid gap-6 rounded-container border border-border bg-surface p-6 md:grid-cols-[1fr_1.1fr] md:items-center">
            <div>
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-[12px] bg-accent-tint">
                  <CharlotteMark className="h-6 w-6" />
                </span>
                <p className="text-12 font-semibold uppercase tracking-[0.12em] text-accent">Optional · Charlotte</p>
              </div>
              <h3 className="mt-3 text-18 font-semibold tracking-[-0.015em] text-heading">Fragen an Ihren Chatbot, direkt im Dashboard.</h3>
              <p className="mt-2 text-15 leading-[1.6]">
                Läuft auf Ihrer Website der{' '}
                <a href="https://fragcharlotte.at" target="_blank" rel="noopener noreferrer" className="dp-underline font-medium text-accent focus-visible:outline-none">KI-Chatbot Charlotte</a>,
                zeigt DataPeak, was Besucher fragen und welche Fragen offen blieben. Beide Produkte funktionieren auch einzeln.
              </p>
            </div>
            <div className="rounded-[12px] border border-border-subtle bg-section-alt p-4" aria-hidden="true">
              <div className="flex items-center justify-between text-12 text-muted">
                <span className="font-semibold text-heading">Fragen an Charlotte</span>
                <span>Beispiel · letzte 30 Tage</span>
              </div>
              <ul className="mt-3 space-y-2">
                {CHARLOTTE_QUESTIONS.map(({ question, count, open }) => (
                  <li key={question} className="flex items-center gap-3 rounded-[8px] bg-surface px-3 py-2 text-13">
                    <span className="flex-1 text-heading">{question}</span>
                    {open && (
                      <span className="rounded-full bg-[#F4A261]/15 px-2 py-0.5 text-11 font-semibold text-[#C2672A] dark:text-[#F4A261]">offen</span>
                    )}
                    <span className="w-6 text-right font-semibold tabular-nums text-body">{count}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* ── DataMax ──────────────────────────────────────── */}
      <section className="mx-auto grid max-w-[1120px] items-center gap-12 px-4 py-20 sm:px-6 md:grid-cols-2">
        <div>
          <SectionHeading
            eyebrow="DataMax"
            title="Ein Analyst, der nie Feierabend hat."
            lead="DataMax kennt die Zahlen Ihres Projekts und beantwortet Fragen dazu in ganzen Sätzen. Warum ist der Traffic gestiegen? Welche Seite verliert? Was bringt am meisten?"
          />
          <ul className="dp-reveal mt-6 space-y-3 text-15" data-reveal-delay={100}>
            {[
              'Erklärt Trends und Ausreißer in Klartext.',
              'Schlägt konkrete Verbesserungen für einzelne Seiten vor.',
              'Vergleicht Standorte und weist auf Datenlücken hin.',
            ].map((line) => (
              <li key={line} className="flex gap-3">
                <CheckCircleFill size={16} className="mt-0.5 flex-shrink-0 text-accent" aria-hidden="true" />
                {line}
              </li>
            ))}
          </ul>
        </div>
        <div className="dp-reveal" data-reveal-delay={150}>
          <DataMaxChatPreview />
        </div>
      </section>

      {/* ── Sicherheit ───────────────────────────────────── */}
      <section className="border-y border-border-subtle bg-section-alt">
        <div className="mx-auto grid max-w-[1120px] gap-12 px-4 py-20 sm:px-6 md:grid-cols-2">
          <SectionHeading
            eyebrow="Sicherheit"
            title="Ihre Daten bleiben Ihre Daten."
            lead="Analysedaten sind Geschäftsdaten. DataPeak ist von Grund auf darauf ausgelegt, dass jeder nur sieht, was er sehen soll."
          />
          <ul className="dp-reveal space-y-4 self-center" data-reveal-delay={100}>
            {TRUST.map((line) => (
              <li key={line} className="flex gap-3 text-15 leading-[1.55]">
                <CheckCircleFill size={16} className="mt-0.5 flex-shrink-0 text-success-bar" aria-hidden="true" />
                {line}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────── */}
      <section id="faq" className="mx-auto max-w-[1120px] scroll-mt-[72px] px-4 py-20 sm:px-6">
        <SectionHeading eyebrow="FAQ" title="Häufige Fragen." lead={`Noch etwas offen? Schreiben Sie an ${CONTACT_MAIL}.`} />
        <div className="mt-12 grid gap-10 lg:grid-cols-3">
          {FAQ.map((group, index) => (
            <div key={group.group} className="dp-reveal" data-reveal-delay={index * 100}>
              <h3 className="dp-section-title">{group.group}</h3>
              <div className="overflow-hidden rounded-container border border-border bg-surface">
                {group.items.map((item) => (
                  <details key={item.q} className="group border-b border-border-subtle last:border-b-0">
                    <summary className="flex cursor-pointer list-none items-start justify-between gap-4 px-4 py-3.5 text-15 font-semibold text-heading hover:bg-fill [&::-webkit-details-marker]:hidden">
                      {item.q}
                      <span className="mt-0.5 text-18 leading-none text-muted transition-transform duration-150 group-open:rotate-45" aria-hidden="true">+</span>
                    </summary>
                    <p className="px-4 pb-4 text-14 leading-[1.6] text-body">{item.a}</p>
                  </details>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── Abschluss ────────────────────────────────────── */}
      <ClosingCta demoHref={demoHref} />
    </div>
  );
}
