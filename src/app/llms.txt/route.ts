// src/app/llms.txt/route.ts
// Kurzfassung von www.datapeak.at für KI-Assistenten und KI-Suchmaschinen (llms.txt, https://llmstxt.org).
// Nur auf der Marketing-Domain; das Dashboard (app.datapeak.at) soll nicht beschrieben werden.
// Inhalte bitte mit der Landingpage (src/app/(marketing)/willkommen/page.tsx) abgleichen, wenn sich dort etwas ändert.
import { HANDBOOK_PATH } from '@/lib/handbook';
import { APP_ORIGIN, isMarketingHost, MARKETING_ORIGIN } from '@/lib/site-hosts';

export const dynamic = 'force-dynamic';

const BODY = `# DataPeak

> DataPeak ist ein Dashboard für SEO- und KI-Sichtbarkeit aus Österreich. Es bündelt Google Search Console, Google Analytics 4, Google Ads und Google-Unternehmensprofile an einem Ort. Es zeigt, wie oft Google die Seiten in seinen KI-Antworten (AI Overviews, AI Mode) einblendet und wie viele Besucher über KI-Assistenten wie ChatGPT, Perplexity, Gemini und Claude kommen. Der KI-Assistent DataMax erklärt die Zahlen in Klartext und schlägt nächste Schritte vor.

DataPeak ist nicht frei registrierbar: Zugänge werden auf Anfrage eingerichtet, das Projekt wird von uns betreut. Anbieter: Michael Kanda, Wien. Sprache: Deutsch.

Kosten: ab 39 € pro Monat (zzgl. USt.), je nach Website (Firmenwebsite oder Webshop). Den genauen Preis gibt es nach der Anfrage.

## Funktionen

- Top 100 Suchanfragen aus der Search Console, jeweils mit der Seite, die dafür rankt
- Google GenAI Sichtbarkeit: Einblendungen und Klicks in AI Overviews und AI Mode aus der Search Console (ab 18.05.2026), mit Verlauf und den genannten Seiten
- KI-Verdrängungs-Check: pro Seite der Vergleich von KI-Einblendungen mit Klicks und Position in den normalen Suchergebnissen; Einstufung „Wahrscheinlich KI“, „Eher Platzierung“ oder „KI bringt Besucher“, mit einem Tipp von DataMax je Seite
- KI-Traffic pro Quelle (ChatGPT, Perplexity, Gemini, Claude u. a.) aus Google Analytics 4, mit Sitzungen, Conversions und Folgeseiten
- Abschlüsse & Anfragen: Formular-Anfragen, Buchungen und Käufe aus Google Analytics 4, getrennt von Klicks auf Telefon oder E-Mail; bei Onlineshops mit Umsatz und meistgekauften Artikeln; mit Google Ads zusätzlich die Conversions laut Google Ads, ohne Doppelzählung
- Fragen-Radar: lange, fragenartige Suchanfragen ab sechs Wörtern
- Frühwarnung: wöchentliche Prüfung auf Einbrüche bei Klicks oder Besuchern, Indexverluste und hängende Datenaktualisierung
- Technik-Wächter: tägliche Prüfung, ob die Website erreichbar ist, das SSL-Zertifikat gilt, robots.txt oder noindex Google aussperren, die meistbesuchten Seiten Fehler liefern und Google Analytics noch zählt; mit Hinweis, was zu tun ist, und auf Wunsch E-Mail an den Kunden
- Lokale Sichtbarkeit: Standorte auf der Karte mit Unternehmensprofil
- Indexierungsstatus der Sitemap-Seiten
- Vergleich mit Vorperiode oder Vorjahr, Wetter und Feiertage im Verlauf
- Kalender „Wann kommen Ihre Besucher?“: ein Punkt pro Tag über 26 Wochen, umschaltbar zwischen Besuchern und Abschlüssen & Anfragen (mit Google Ads inklusive der Conversions laut Google Ads pro Tag), mit bestem Wochentag
- Ziele mit Fortschrittsbalken und eigene Markierungen (z. B. Relaunch) im Verlauf
- PDF-Bericht, Gastlinks, Teilen einzelner Bereiche als Bild, CSV-Export und Monatsbericht per E-Mail
- Tägliche Aktualisierung der letzten 30 Tage im Hintergrund

## Datenschutz

- Kundenkonten sehen nur ihr eigenes Projekt; Admins melden sich mit zweitem Faktor an
- Fehlerüberwachung ohne personenbezogene Daten, Login-Protokolle werden nach 12 Monaten gelöscht

## Links

- [Startseite](${MARKETING_ORIGIN}/): Überblick, Funktionen und häufige Fragen
- [Demo](${APP_ORIGIN}/demo-anwalt): das DataPeak-Dashboard mit einer erfundenen Kanzlei, ohne Anmeldung
- [Handbuch (PDF)](${MARKETING_ORIGIN}${HANDBOOK_PATH}): Bedienung aller Bereiche
- [Datenschutzerklärung](${MARKETING_ORIGIN}/datenschutz)
- [Impressum](${MARKETING_ORIGIN}/impressum)
`;

export function GET(request: Request) {
  if (!isMarketingHost(request.headers.get('host'))) {
    return new Response('Not found', { status: 404 });
  }
  return new Response(BODY, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
