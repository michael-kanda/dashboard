# Technik-Wächter – Umsetzungsplan Stufe 1

Stand: 16.12.2026

## Ziel

Ein neues Widget zeigt dem Kunden auf einen Blick, ob mit seiner Website technisch alles in Ordnung ist. Die Prüfung läuft einmal täglich. Auf Wunsch bekommt der Kunde eine E-Mail, sobald ein neues Problem auftaucht. Das ist ausgeschaltet, bis jemand es einschaltet.

Die Texte sind für Laien geschrieben: Jede Meldung sagt, was los ist und was zu tun ist. Fachbegriffe gibt es nur in den Details für Admins.

## Umfang Stufe 1

| Prüfung | Woher kommen die Daten | Problem, wenn … |
|---|---|---|
| Website erreichbar | Abruf der Startseite (`users.domain`) | kein Status 2xx/3xx, Zeitüberschreitung, leere Seite (kein `<title>`, sehr wenig Inhalt) |
| Sicherheitszertifikat (SSL) | TLS-Verbindung zu Port 443 (`node:tls`), für die eingetippte Domain und die Adresse nach der Weiterleitung (mit und ohne www können verschiedene Zertifikate haben) | ungültig, oder es läuft in weniger als 14 Tagen ab (Hinweis ab 21 Tagen) |
| Google darf die Website lesen | `robots.txt` der Domain | `Disallow: /` für `*` oder `Googlebot`, ohne `Allow`, das es aufhebt |
| Startseite nicht gesperrt | derselbe Abruf wie bei der Erreichbarkeit | `noindex` im Meta-Tag `robots`/`googlebot` oder im Header `X-Robots-Tag` |
| Wichtigste Seiten funktionieren | 10 Seiten mit den meisten Klicks der letzten 28 Tage (Search Console, Dimension `page`) | Status 404, 410 oder 5xx |
| Besucherzählung funktioniert | Datenstand 30 Tage in `google_data_cache` (Reihen `totalUsers` und `clicks`) | GA4 meldet an mindestens 2 der letzten 3 auswertbaren Tage 0 Besucher, obwohl die Search Console an diesen Tagen Klicks hat (siehe Regel unten) |

Nicht in Stufe 1: Einbruch bei Anfragen (Stufe 2), E-Mail-Einstellungen wie SPF/DMARC (Stufe 3), Ablauf der Domain (für .at nicht verlässlich abfragbar).

## Ablauf der täglichen Prüfung

**Cron:** `/api/cron/tech-watch`, Schedule `0,30 6-7 * * *` (UTC), also 07:00, 07:30, 08:00 und 08:30 Uhr in Wien. `maxDuration: 300` in `vercel.json`.

- Der erste Lauf prüft alle Projekte, die heute noch nicht geprüft wurden. Ist das Zeitbudget aus, macht der nächste Lauf weiter (wie beim Monatsbericht mit mehreren Zeitfenstern).
- **Schutz vor Fehlalarmen:** Ist eine Website im ersten Lauf nicht erreichbar, bekommt sie den Status `verdacht`. Der nächste Lauf 30 Minuten später prüft sie erneut. Erst wenn sie wieder nicht erreichbar ist, gilt sie als Problem und es geht eine E-Mail raus. Dasselbe gilt für die wichtigsten Seiten. Damit bleibt es bei einer Prüfung am Tag, ein kurzer Aussetzer löst aber keinen Alarm aus.
- Er läuft nach dem Morgenlauf der Synchronisierung (`*/20 4-6`), damit die GA4- und Search-Console-Zahlen frisch sind.
- Geprüft werden Projekte mit `role = 'BENUTZER'`, ohne Demo-Projekte, mit gesetzter Domain. Fehlt die Search Console oder GA4, fallen nur die Prüfungen weg, die diese Daten brauchen.
- Bis zu 5 Projekte gleichzeitig. Pro Abruf 15 Sekunden Zeitlimit, höchstens 5 Weiterleitungen, höchstens 1 MB der Antwort lesen.
- Eigener User-Agent: `DataPeak-Technikwaechter/1.0 (+https://www.datapeak.at)`. So erkennen Hoster die Anfragen.

### Gesperrte Abrufe sind kein Ausfall

Cloudflare, Wordfence und manche Hoster sperren Anfragen aus Rechenzentren. Dann würde die Seite fälschlich als „offline“ gelten.

- Status 403 oder 429, Header `cf-mitigated`, oder eine Cloudflare-Prüfseite (`cf-chl`, „Just a moment…“) ergeben den Status `blockiert` (grau), nicht rot.
- Dazu gibt es keine E-Mail an den Kunden. Im Widget steht: „Wir können Ihre Website nicht prüfen, weil sie automatische Abrufe sperrt.“ Für Admins steht in den Details, welche Freigabe nötig ist.

### Regel für die Besucherzählung

Wir prüfen nur Projekte mit GA4, nicht mit Vercel Analytics.

1. Die Tage der Search Console sind der Kalender. GA4 lässt Tage ohne Besucher ganz weg, statt sie mit 0 zu liefern; ein fehlender GA4-Tag zählt deshalb als 0 Besucher. Gestern und vorgestern fallen weg. Diese Tage tragen GA4 und die Search Console noch nach. Ein Ausfall fällt deshalb frühestens nach 4 Tagen auf.
2. Davon nehmen wir die letzten 3 Tage.
3. Problem, wenn alle drei Bedingungen gelten:
   - GA4 meldet an mindestens 2 dieser Tage 0 Besucher, darunter am jüngsten Tag (die Zählung fehlt also noch immer).
   - Die Search Console hat an diesen Tagen zusammen mindestens 5 Klicks.
   - In den 14 Tagen davor hatte GA4 im Schnitt mindestens 5 Besucher pro Tag.
4. Zusatzhinweis: Findet der Abruf der Startseite keinen Google-Tag (`G-…`, `GTM-…`, `googletagmanager.com`), steht in den Details „Auf der Startseite haben wir keinen Google-Tag gefunden“. Das ist kein eigener Alarm, denn manche Cookie-Banner laden den Tag erst nach der Zustimmung.
5. Meldet GA4 einen fehlenden Zugriff (403, Berechtigung entzogen), ist das eine eigene Meldung: „Wir haben keinen Zugriff mehr auf Ihre Besucherstatistik.“ In der Umsetzung prüfen, wo die Synchronisierung diesen Fehler ablegt (`classifyGoogleApiError`, `project_data_sync_state`).

## Datenbank (Migration `030_technik_waechter.sql`)

Siehe `migrations/030_technik_waechter.sql`. Gegenüber dem ersten Entwurf: Spalte `reason`, `notify_count` (1 = Problem gemeldet, 2 = erinnert) und `users.tech_watch_daily_at` für den täglichen Lauf.

## E-Mail an den Kunden

- Vorbild ist der Google Ads Bericht (`src/lib/google-ads-report`): Schalter pro Projekt, Empfängerliste (höchstens 10, `parseRecipientList` aus `src/lib/monthly-report/recipients.ts`), Abmelden per Link ohne Login.
- `OptOutKind` in `src/lib/monthly-report/token.ts` bekommt `'tech'`. Die Abmeldeseite gibt es schon.
- **Wann eine E-Mail rausgeht:**
  - Eine Prüfung wechselt auf `problem`.
  - Das Problem besteht nach 7 Tagen noch: eine einzige Erinnerung.
  - Das Problem ist behoben: eine kurze Entwarnung, aber nur, wenn vorher eine Problem-Mail ging. Für Laien ist das beruhigend. Wird das zu viel, kann man es weglassen.
- `hinweis` (zum Beispiel ein Zertifikat, das in 21 Tagen abläuft) kommt nur ins Widget. Eine E-Mail geht erst, wenn es 14 Tage sind und der Status damit auf `problem` wechselt.
- Alle Probleme eines Projekts aus einem Lauf gehen in einer einzigen E-Mail raus.
- Zugewiesene Betreuer bekommen dieselbe E-Mail, auch wenn der Kunde sie nicht eingeschaltet hat. Die Superadmins bekommen sie nicht als Ersatz, sonst kämen bei vielen Projekten zu viele E-Mails. Die wöchentlichen Warnungen in `src/lib/alerts` bleiben unverändert.
- Versand über `sendBrevoMail`. Die Vorlage folgt `src/lib/alerts/digest.ts` (ohne Datenbank, damit sie sich testen lässt).

**Einschalten:**
- Kunde: neue Seite `/konto/benachrichtigungen` mit Schalter und weiteren Empfängern. Das Projekt ist der Kunden-Login, deshalb gehört es ins Konto.
- Admin: im Admin-Bereich beim Projekt, gleiche Felder wie beim Google Ads Bericht.
- Im Widget: Ist die E-Mail aus, steht unten ein kleiner Link „Bei Problemen per E-Mail benachrichtigen“, der zur Kontoseite führt.

## Widget

- Neuer Schlüssel `technikWaechter` in `src/lib/dashboard-widget-visibility.ts`, Gruppe „Projekt“, standardmäßig sichtbar. Label „Technik-Wächter“, Beschreibung „Tägliche Prüfung: Website erreichbar, Zertifikat, Sperren für Google, Besucherzählung.“
- Platz: oben bei den Projekt-Widgets. Läuft alles, ist es eine schmale Zeile („Alles in Ordnung · geprüft heute 07:00“), die sich aufklappen lässt. Bei Problemen ist es aufgeklappt und rot oder gelb.
- Daten kommen mit der Seite (`src/lib/project-extras.ts` → `tech-watch/load-view.ts`), wie Markierungen und Ziele; eine eigene GET-Route ist nicht nötig. Beim Öffnen des Dashboards wird nichts live geprüft. Teilen-Links zeigen den Stand nur zum Lesen.
- Ohne Domain: Admins sehen den Hinweis „keine Website-Adresse eingetragen“, Kunden sehen das Widget nicht. Vor der ersten Prüfung: „Die erste Prüfung folgt morgen früh.“
- Nicht eingerichtete Prüfungen (kein GA4, keine Search Console) erscheinen nicht in der Liste.
- Knopf „Jetzt prüfen“: `POST` auf dieselbe Route. Prüft nur dieses Projekt, höchstens einmal in 15 Minuten. Er verschickt keine E-Mail und erzeugt keinen `verdacht`-Durchlauf, er zeigt nur den aktuellen Stand. Mit Teilen-Links ist er nicht verfügbar.
- Demo-Projekt: feste Beispieldaten in `src/app/(app)/demo-anwalt/demo-tech-watch.ts` (alles grün, ein Zertifikat als Hinweis).
- PDF-Export und Monatsbericht: in Stufe 1 nicht enthalten.

### Texte (Vorschlag)

> **Ersetzt am 16.12.2026:** Das Widget zeigt Auffälliges einzeln als „Hinweis:“ oder „Problem:“ mit Überschrift und einer Zeile zu Ursache und Vorgehen, alles Bestandene in einer Sammelzeile („✓ Alle weiteren Prüfungen erfolgreich: Website erreichbar · Google-Zugriff OK · Startseite auffindbar · Top-10-Seiten fehlerfrei · Tracking aktiv“). Maßgeblich sind die Texte in `src/lib/tech-watch/view.ts`; die Tabelle unten ist nur noch der ursprüngliche Entwurf.

| Prüfung | OK | Problem | Was tun? |
|---|---|---|---|
| Erreichbar | Ihre Website ist erreichbar. | Ihre Website war heute Morgen nicht erreichbar. | Bitte melden Sie sich bei Ihrem Webhoster oder Ihrer Webagentur. |
| Zertifikat | Sicherheitszertifikat gültig bis 12.03.2027. | Das Sicherheitszertifikat läuft am 28.12. ab. Danach zeigen Browser eine Warnung. | Ihr Webhoster kann das Zertifikat verlängern, meist kostenlos. |
| robots.txt | Google darf Ihre Website lesen. | Ihre Website sperrt Google aus. Neue Inhalte erscheinen dann nicht mehr in der Suche. | Ihre Webagentur sollte die Datei robots.txt prüfen. Das passiert oft nach einem Relaunch. |
| noindex | Ihre Startseite darf bei Google erscheinen. | Ihre Startseite ist für Google gesperrt. | In WordPress: Einstellungen → Lesen → Häkchen bei „Suchmaschinen davon abhalten …“ entfernen. |
| Top-Seiten | Ihre 10 meistbesuchten Seiten funktionieren. | 2 Ihrer meistbesuchten Seiten zeigen einen Fehler. (Liste der Adressen) | Seite wiederherstellen oder auf eine passende Seite weiterleiten. |
| Tracking | Die Besucherzählung funktioniert. | Seit dem 12.12. werden keine Besucher mehr gezählt, obwohl Besucher über Google kommen. | Meist fehlt nach einer Änderung an der Website oder am Cookie-Banner der Google-Tag. Bitte Ihre Webagentur prüfen lassen. |
| blockiert | – | Wir können Ihre Website nicht prüfen, weil sie automatische Abrufe sperrt. | Kein Grund zur Sorge. Wenn Sie die Prüfung möchten, kann Ihr Webhoster unseren Abruf freigeben. |

## Code-Aufbau

```
src/lib/tech-watch/
  checks.ts        reine Regeln ohne Datenbank: robots.txt auswerten, noindex finden, leere Seite erkennen,
                   Sperrseite erkennen, Tracking-Regel, Zertifikat-Tage → Status (testbar wie alerts/detect.ts)
  probe.ts         Abrufe: Startseite (fetch mit Limits, nur öffentliche Adressen), robots.txt, Top-Seiten,
                   TLS-Zertifikate; Probelauf ohne Datenbank: npm run probe:tech-watch -- muster.at
  top-pages.ts     10 Seiten mit den meisten Klicks aus der Search Console (createGscAuth aus indexing/inspection.ts)
  state.ts         Statuswechsel und E-Mail-Anlässe (problem, reminder, resolved), ohne Datenbank
  repository.ts    project_tech_checks lesen und schreiben, fällige Projekte, „Jetzt prüfen“-Sperre
  digest.ts        E-Mail-Text (ohne Datenbank, testbar)
  recipients.ts    wer die E-Mail bekommt (Kunde, Betreuer, Abmeldungen), ohne Datenbank
  notify.ts        E-Mails verschicken, Abmeldungen speichern
  evaluate.ts      alle Abrufe eines Projekts zu den sechs Ergebnissen zusammenführen, ohne Datenbank
  service.ts       runTechWatch(): Projekte holen, prüfen, speichern, E-Mails senden; runManualCheck()
  view.ts          Ampel-Liste in Alltagssprache für das Widget, ohne Datenbank
  load-view.ts     Widget-Ansicht eines Projekts aus der Datenbank
src/app/api/cron/tech-watch/route.ts        CRON_SECRET wie bei weekly-alerts
src/app/api/projects/[id]/tech-alert/route.ts   E-Mail-Einstellungen (Kunde und Admins), Test-E-Mail
src/app/api/projects/[id]/tech-checks/route.ts  „Jetzt prüfen“
src/components/TechAlertSettings.tsx          Einstellungen für Kontoseite und Admin-Bereich
src/app/(app)/konto/benachrichtigungen/page.tsx
src/components/dashboard/TechWatchWidget.tsx
tests/data-modules/tech-watch.test.ts
```

## Arbeitsschritte

1. *(erledigt)* **Regeln und Tests:** `checks.ts` mit Tests (robots.txt-Varianten, noindex in Meta und Header, Cloudflare-Seite, Tracking-Regel mit Grenzfällen, Zertifikat-Schwellen).
2. *(erledigt)* **Abrufe:** `probe.ts`, `top-pages.ts`. Lokal gegen 5–10 echte Kundendomains laufen lassen, darunter eine hinter Cloudflare. *Erledigt am 16.12.2026: 8 Kundendomains und badssl.com-Testseiten. Eine Domain hinter Cloudflare-Prüfung war nicht dabei, die Erkennung ist nur mit Tests abgedeckt.*
3. *(erledigt, Migration am 16.12.2026 angewendet)* **Migration 030**, `state.ts` (Statuswechsel und E-Mail-Anlässe) und `repository.ts`.
4. *(erledigt, lokal einmal gelaufen)* **Cron und Service** inklusive `verdacht`-Durchlauf, Eintrag in `vercel.json`. Ohne E-Mail ein paar Tage mitlaufen lassen und die Fehlalarme ansehen.
5. *(erledigt)* **Widget und API-Route**, Sichtbarkeitsschlüssel, Demo-Daten.
6. *(erledigt, Versand noch aus)* **E-Mail:** Vorlage, Opt-out `'tech'`, Kontoseite, Admin-Einstellungen. Erst danach den Versand einschalten.
7. **Doku:** Handbuch (`docs/handbuch`), Dashboard-Tour, `src/app/llms.txt`, Landingpage. *Erledigt: neue Handbuchseite 6 „Technik-Wächter“, Tour-Schritt „technik“ (Bilder neu aufgenommen, für Vorschau und Laptop zugeklappt), Funktion und Frage auf der Landingpage, Eintrag in llms.txt, Abschnitt in der Datenschutzerklärung.*

`npm run typecheck`, `npm run lint` und `npm run test:data-modules` nach jedem Schritt.

## Offene Punkte

- *Entschieden 16.12.2026:* Entwarnungs-Mail ja, nur nach einer Problem-Mail. Zugewiesene Betreuer bekommen die Mail immer (ohne Abmeldelink), der Kunde nur mit eingeschalteter Benachrichtigung.
- Versand einschalten: Umgebungsvariable `TECH_WATCH_SEND_EMAILS=true` auf Vercel. Ohne sie prüft der Cron weiter, verschickt aber nichts; fällige Meldungen gehen raus, sobald der Schalter an ist.
