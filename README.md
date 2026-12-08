# DataPeak

SEO- und KI-Sichtbarkeit in einem Dashboard: Search Console, Analytics 4, Google Ads und KI-Traffic an einem Ort, verständlich erklärt vom KI-Assistenten DataMax. Gebaut für kleine und mittlere Unternehmen ohne eigene Marketing-Abteilung.

- **Website:** [www.datapeak.at](https://www.datapeak.at)
- **Live-Demo ohne Anmeldung:** [app.datapeak.at/demo-anwalt](https://app.datapeak.at/demo-anwalt)
- **Handbuch (PDF, für Kunden):** [`public/downloads/datapeak-handbuch.pdf`](public/downloads/datapeak-handbuch.pdf), Quelle in [`docs/handbuch/`](docs/handbuch/)

## Was DataPeak kann

**Kennzahlen und Verlauf**
- Impressionen, Klicks, Besucher, neue Besucher, Interaktionsrate, Abschlüsse, Verweildauer und Absprungrate, jeweils im Vergleich zur Vorperiode oder zum Vorjahr.
- Aufteilungen direkt in den Kacheln: Klicks und Impressionen nach Suche mit dem eigenen Namen oder nach Themen, neue Besucher nach dem Kanal ihres ersten Besuchs, Besucher nach Gerät.
- Verlauf Tag für Tag mit Wetter, Feiertagen und eigenen Markierungen (z. B. Relaunch).
- Ziele pro Projekt und wöchentliche Warnung bei deutlichen Einbrüchen.

**Abschlüsse & Anfragen**
- GA4-Ereignisse werden im Admin-Bereich Anfragen, Buchungen oder Käufen zugeordnet. Das Dashboard zeigt sie mit Herkunft, Einstiegsseiten und Suchbegriffen. Klicks auf Telefon oder E-Mail stehen getrennt.

**KI-Sichtbarkeit**
- KI-Traffic: Besuche über ChatGPT, Perplexity, Gemini, Claude und Copilot aus GA4, mit Vergleich, Folgepfaden und Hinweis bei auffälligen Ausschlägen.
- Google GenAI: Sichtbarkeit in AI Overviews und AI Mode, sobald Google die Daten liefert (sonst Import eines Search-Console-Exports).
- Fragen-Radar: lange, fragenartige Suchen aus der Search Console als Hinweis, wie Menschen fragen.

**Suche, Seiten und Standorte**
- Top-Suchanfragen mit Landingpage, Top-Landingpages, Zugriffe nach Quelle, Land und Gerät.
- Lokale Sichtbarkeit mit Karte, mehreren Standorten und Google-Unternehmensprofilen.
- Indexierungsstatus der Sitemap-URLs über die URL Inspection API.
- Google Ads aus GA4 oder aus einem Google Sheet.

**Berichte und Zugang**
- Monatsbericht und eigener Google Ads Bericht per E-Mail, mit Abmeldelink pro Empfänger.
- Gastlink zum Teilen ohne Anmeldung, PDF-Export.
- DataMax: KI-Assistent mit Kontext aus allen Bereichen und gespeichertem Gesprächsverlauf.
- Optional: Chatbot Charlotte (offene Fragen von Website-Besuchern).
- Anmeldung mit Passwort, Passkey und Zwei-Faktor-Code (Pflicht für Admins).
- Design über freigegebene Vorlagen, eigene Logos für hell und dunkel.
- Rollen: Superadmin, Admin, Kunde. Pro Projekt einstellbar, welche Bereiche sichtbar sind.

## Technik

- Next.js 16 (App Router) und React 19, TypeScript, Tailwind CSS 4
- Neon Postgres über `@vercel/postgres`
- Google APIs mit Dienstkonto: Search Console, Analytics Data API, URL Inspection, Places
- KI: Vercel AI SDK 7 mit Google Gemini (Modelle im Admin-Bereich wählbar)
- E-Mail: Brevo · Fehler: Sentry · Hosting: Vercel (nur `main` wird gebaut)
- Optional statt GA4: Vercel Web Analytics je Projekt

Domains: `www.datapeak.at` zeigt die Landingpage, `app.datapeak.at` das Dashboard (siehe `src/lib/site-hosts.ts`). Lokal ist die Landingpage unter `marketing.localhost` erreichbar.

## Entwicklung

```bash
npm install
npm run dev
```

Prüfungen (laufen auch in GitHub Actions bei jedem Push auf `main`):

```bash
npm run lint
npm run typecheck
npm run test:data-modules
npm run audit:code
```

`audit:code` prüft unter anderem Dateigrößen (höchstens 600 Zeilen), Schemaänderungen zur Laufzeit und verwaiste Module.

Handbuch neu bauen (HTML zu PDF, beide Kopien):

```bash
sh scripts/build-handbook.sh
```

Screenshots der Dashboard-Tour für die Landingpage neu aufnehmen: `node scripts/capture-dashboard-tour.mjs`.

### Umgebungsvariablen

Werte liegen in Vercel und lokal in `.env.local` (nie committen). Wichtig sind vor allem:

| Bereich | Variablen |
|---|---|
| Datenbank | `POSTGRES_URL` (von der Neon-Integration gesetzt) |
| Anmeldung | `AUTH_SECRET` |
| Google | `GOOGLE_CREDENTIALS` oder `GOOGLE_SERVICE_ACCOUNT_EMAIL` + `GOOGLE_PRIVATE_KEY_BASE64`, `GOOGLE_PLACES_API_KEY` |
| KI | `GOOGLE_GENERATIVE_AI_API_KEY` |
| E-Mail | `BREVO_API_KEY`, `BREVO_SYSTEM_EMAIL`, `ACCESS_REQUEST_EMAIL` |
| Cronjobs | `CRON_SECRET` |
| Optional | `BING_API_KEY`, `SEMRUSH_API_KEY`, `VERCEL_ANALYTICS_TOKEN`, `VERCEL_ANALYTICS_TEAM_ID`, `LOG_LEVEL` |

### Datenbank

Änderungen liegen versioniert in `migrations/` und werden **vor** dem Deploy einmal ausgeführt:

```bash
npm run db:migrate
```

Der Vercel-Build führt keine Migration aus. Seiten und API-Routen ändern das Schema nie zur Laufzeit.

### Datenabruf

Das Dashboard zeigt immer den zuletzt gespeicherten Stand und aktualisiert im Hintergrund. Google wird nicht bei jedem Seitenaufruf gefragt. Fehlt ein Abruf, bleibt der letzte gute Stand sichtbar. Details stehen in [`docs/DATENAKTUALISIERUNG.md`](docs/DATENAKTUALISIERUNG.md).

Cronjobs (`vercel.json`):

| Pfad | Wann | Zweck |
|---|---|---|
| `/api/cron/sync-project-data` | alle 12 Stunden | Dashboards, GSC-Verlauf, Indexierung |
| `/api/cron/sync-project-data?only=dashboard` | früh morgens alle 20 Min. | Daten bis gestern schon beim ersten Öffnen |
| `/api/cron/monthly-report` | am 1. des Monats | Monatsbericht per E-Mail |
| `/api/cron/google-ads-report` | am 1. des Monats | Google Ads Bericht per E-Mail |
| `/api/cron/weekly-alerts` | montags | Warnungen bei Einbrüchen |

### Aufbau

| Ordner | Inhalt |
|---|---|
| `src/app/(app)` | Dashboard, Admin-Bereich, Konto, Demo, Gastlink |
| `src/app/(marketing)` | Landingpage, Impressum, Datenschutz |
| `src/app/api` | API-Routen und Cronjobs |
| `src/lib/google` | Abrufe aus GSC, GA4, Ads und Places |
| `src/lib/sync` | Snapshots, Warteschlange, Abrufsteuerung |
| `src/lib/ai-chat` | DataMax: Kontext und Chat |
| `src/components` | Oberfläche, Widgets und Kennzahl-Kacheln |
| `tests/data-modules` | Tests der Datenmodule (Node-Testrunner) |
| `docs/` | Handbuch und technische Doku |

## Autor

**Michael Kanda** – Komplize für Web & KI · [designare.at](https://designare.at/)

© Michael Kanda. Alle Rechte vorbehalten. [Impressum](https://www.datapeak.at/impressum) · [Datenschutz](https://www.datapeak.at/datenschutz)
