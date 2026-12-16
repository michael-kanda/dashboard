import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Datenschutzerklärung | Data Peak',
  description: 'Datenschutzerklärung für das Data Peak Dashboard.',
  alternates: { canonical: 'https://www.datapeak.at/datenschutz' },
};

export default function DatenschutzPage() {
  return (
    <div className="bg-page px-[clamp(16px,3vw,40px)] pt-7 pb-12">
      <div className="max-w-[680px] space-y-6 text-16 leading-[1.6]">
        <h1 className="text-29 font-bold leading-[1.1] tracking-[-0.02em] text-heading">
          Datenschutzerklärung
        </h1>

        <section>
          <p className="text-body">
            Verantwortlicher im Sinne der Datenschutzgesetze, insbesondere der
            EU-Datenschutzgrundverordnung (DSGVO), ist:
          </p>
          <p className="text-body mt-4">
            Michael Kanda
            <br />
            Schlachthammerstraße 86/6
            <br />
            1220 Wien, Österreich
          </p>
          <p className="text-body mt-4">
            E-Mail: michael@datapeak.at
            <br />
            Telefon: +43 664 94 60 890
          </p>
        </section>

        <section>
          <h2 className="text-23 font-semibold tracking-[-0.015em] text-heading mt-8 mb-3">
            1. Allgemeines
          </h2>
          <p className="text-body">
            Der Schutz Ihrer persönlichen Daten ist mir ein besonderes Anliegen.
            Ich verarbeite Ihre Daten daher ausschließlich auf Grundlage der
            gesetzlichen Bestimmungen (DSGVO, TKG 2021). Diese
            Datenschutzerklärung informiert Sie über die Verarbeitung Ihrer
            personenbezogenen Daten im Rahmen der Nutzung des &quot;Data Peak&quot;
            Dashboards.
          </p>
        </section>

        <section>
          <h2 className="text-23 font-semibold tracking-[-0.015em] text-heading mt-8 mb-3">
            2. Art der verarbeiteten Daten
          </h2>
          <p className="text-body mb-4">
            Im Rahmen der Nutzung dieses Dienstes werden folgende Datenkategorien
            verarbeitet:
          </p>
          <ul className="list-disc list-outside space-y-2 pl-6 text-body">
            <li>
              <strong>Bestandsdaten:</strong> E-Mail-Adresse, Passwort
              (verschlüsselt gespeichert), zugewiesene Rolle (z.B. ADMIN,
              BENUTZER), Mandanten-ID und Berechtigungen. Nutzen Sie die
              Zwei-Faktor-Anmeldung, speichern wir den dazugehörigen Schlüssel
              verschlüsselt und die Wiederherstellungscodes nur als Hashwert.
            </li>
            <li>
              <strong>Konfigurationsdaten:</strong> Von Ihnen oder einem
              Administrator hinterlegte Daten zu Ihren Projekten, wie Domain,
              Google Search Console (GSC) Site-URL, Google Analytics 4 (GA4)
              Property ID, die ID der Google-Tabelle mit den Google-Ads-Daten
              sowie Standorte mit Google-Unternehmensprofil (Place ID) und,
              falls angebunden, die Bot-ID des Chatbots Charlotte.
            </li>
            <li>
              <strong>Inhaltsdaten:</strong> Daten, die Sie im Rahmen des
              Redaktionsplans anlegen, wie Landingpage-URLs, Keywords und Status.
            </li>
            <li>
              <strong>Nutzungsdaten / Metadaten:</strong> Zum Zweck der
              Authentifizierung und Sitzungsverwaltung im Dashboard
              (app.datapeak.at) werden notwendige Cookies (Session-Cookies) von
              `next-auth` auf Ihrem Gerät gespeichert.
            </li>
            <li>
              <strong>Protokolldaten:</strong> Aktionen von Benutzern (z.B.
              Statusänderungen von Landingpages) werden zur Nachvollziehbarkeit
              protokolliert. Zu jeder Anmeldung, Passwortänderung und
              Passwort-Zurücksetzung sowie zu jedem angeforderten Link zum
              Zurücksetzen speichern wir Zeitpunkt, Art des Ereignisses,
              E-Mail-Adresse und Rolle, nie das Passwort selbst. Zu
              fehlgeschlagenen Anmeldeversuchen speichern wir zum Schutz vor
              Missbrauch nur den Zeitpunkt sowie E-Mail-Adresse und IP-Adresse
              als nicht umkehrbaren Hashwert.
            </li>
            <li>
              <strong>Passwort vergessen:</strong> Fordern Sie auf der
              Login-Seite einen Link zum Zurücksetzen an, speichern wir zur
              Begrenzung wiederholter Anfragen die eingegebene E-Mail-Adresse und
              Ihre IP-Adresse nur als nicht umkehrbaren Hashwert, auch wenn zur
              Adresse kein Konto besteht. Besteht ein Konto, speichern wir den
              Link nur als Hashwert; er ist 60 Minuten gültig und funktioniert
              einmal.
            </li>
            <li>
              <strong>Eingaben in KI-Funktionen:</strong> Fragen, die Sie an
              den KI-Assistenten DataMax stellen, sowie die Anzahl Ihrer
              DataMax-Anfragen pro Tag (für das Tageslimit). Ihren Chatverlauf
              mit DataMax (Ihre Fragen und die Antworten) speichern wir pro
              Person und Projekt, damit Sie das Gespräch beim nächsten Öffnen
              fortsetzen können. Mit „Chat leeren“ löschen Sie ihn sofort;
              sonst löschen wir die Nachrichten nach 90 Tagen.
            </li>
            <li>
              <strong>Testversion von DataMax in der öffentlichen Demo:</strong>
              Auch ohne Anmeldung können Sie DataMax in der Demo bis zu fünf
              Fragen pro Tag stellen. Um das zu zählen, speichern wir einen
              nicht umkehrbaren Hash Ihrer IP-Adresse, das Datum und die Anzahl
              der Fragen, höchstens sieben Tage lang. Die Fragen selbst
              speichern wir nicht; DataMax merkt sich das Gespräch nur, solange
              die Seite geöffnet ist. Die Antworten beziehen sich nur auf die
              erfundenen Beispieldaten der Demo.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="text-23 font-semibold tracking-[-0.015em] text-heading mt-8 mb-3">
            3. Zweck und Rechtsgrundlage der Verarbeitung
          </h2>
          <p className="text-body mb-4">
            Die Verarbeitung Ihrer Daten dient folgenden Zwecken:
          </p>
          <ul className="list-disc list-outside space-y-2 pl-6 text-body">
            <li>
              <strong>Zurverfügungstellung des Dienstes:</strong> Um Ihnen den
              Login und die Nutzung der Dashboard-Funktionen zu ermöglichen
              (Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO -
              Vertragserfüllung).
            </li>
            <li>
              <strong>Abruf von Drittanbieter-Daten:</strong> Die von Ihnen
              hinterlegten Konfigurationsdaten (GSC- und GA4-IDs, Google-Ads-
              Tabelle, Place IDs) werden ausschließlich dazu verwendet, Daten
              von den Google-APIs abzurufen und in diesem Dashboard
              darzustellen. Diese Daten werden zur Performance-Verbesserung
              zwischengespeichert.
            </li>
            <li>
              <strong>Benachrichtigungsfunktion:</strong> Um Administratoren und
              Benutzer per E-Mail (über den Dienst Brevo) und intern über
              Statusänderungen im Redaktionsplan zu informieren.
            </li>
            <li>
              <strong>KI-Funktionen:</strong> Um Ihre Fragen an DataMax zu
              beantworten, Auswertungen zu erstellen und Suchanfragen zu Themen
              zu gruppieren (Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO).
            </li>
            <li>
              <strong>Fehleranalyse:</strong> Um Fehler im Dashboard zu erkennen
              und zu beheben (Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO -
              Berechtigtes Interesse an einem stabilen Dienst).
            </li>
            <li>
              <strong>Sicherheit und Administration:</strong> Zur Verwaltung von
              Benutzerkonten und Berechtigungen, zum Zurücksetzen vergessener
              Passwörter und zur Abwehr von Missbrauch (Rechtsgrundlage: Art. 6
              Abs. 1 lit. f DSGVO - Berechtigtes Interesse an der Verwaltung des
              Dienstes).
            </li>
          </ul>
        </section>

        <section>
          <h2 className="text-23 font-semibold tracking-[-0.015em] text-heading mt-8 mb-3">
            4. Empfänger der Daten / Drittanbieter
          </h2>
          <p className="text-body mb-4">
            Ihre Daten werden nur weitergegeben, wenn dies zur Erbringung des
            Dienstes technisch notwendig ist.
          </p>
          <ul className="list-disc list-outside space-y-2 pl-6 text-body">
            <li>
              <strong>Vercel (Hosting & Datenbank):</strong> Diese Webseite und
              die dazugehörige Datenbank (`@vercel/postgres`) werden bei Vercel
              Inc. (USA) gehostet. Vercel ist unter dem EU-U.S. Data Privacy
              Framework zertifiziert, wodurch ein angemessenes
              Datenschutzniveau sichergestellt wird.
            </li>
            <li>
              <strong>Formular „Zugang anfragen“ (www.datapeak.at):</strong>{' '}
              Wenn Sie über das Formular einen Zugang anfragen, verarbeiten wir
              Name, E-Mail-Adresse und Website sowie freiwillig Telefonnummer und Nachricht,
              um Ihre Anfrage zu beantworten (Rechtsgrundlage: Art. 6 Abs. 1 lit.
              b DSGVO). Die Angaben werden per E-Mail über Brevo an uns
              weitergeleitet und zusätzlich bei Vercel gespeichert; zur Abwehr von
              Missbrauch speichern wir Ihre IP-Adresse nur als Hashwert. Die
              gespeicherten Anfragen werden nach 180 Tagen gelöscht.
            </li>
            <li>
              <strong>Sternebewertung (www.datapeak.at):</strong> Im Footer
              können Sie DataPeak mit 1 bis 5 Sternen bewerten. Wir speichern
              die Sternezahl und, damit jede Person nur einmal zählt, einen nicht
              umkehrbaren Hashwert Ihrer IP-Adresse, nicht die IP-Adresse selbst
              (Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO, berechtigtes
              Interesse an einer unverfälschten Bewertung). Nach 90 Tagen
              ersetzen wir den Hashwert durch eine Zufallskennung; danach bleibt
              nur die Sternezahl ohne Bezug zu Ihnen. Der Durchschnitt aller
              Bewertungen wird auf der Seite und in den strukturierten Daten für
              Suchmaschinen angezeigt. Ihre eigene Wahl merkt sich nur Ihr
              Browser (lokaler Speicher), es wird kein Cookie gesetzt.
            </li>
            <li>
              <strong>Vercel Web Analytics (nur www.datapeak.at):</strong> Auf
              der öffentlichen Startseite messen wir mit Vercel Web Analytics
              anonymisiert, wie oft Seiten aufgerufen werden und woher Besucher
              kommen (z.B. Suchmaschine, Land, Gerätetyp). Es werden keine
              Cookies gesetzt und keine IP-Adressen gespeichert; Besuche werden
              nur über einen täglich wechselnden Hashwert gezählt und nicht
              websiteübergreifend verfolgt. Außerdem zählen wir, wie oft das
              Formular „Zugang anfragen“ geöffnet und abgeschickt wird; dabei
              wird nichts von dem übertragen, was Sie ins Formular eintragen.
              Im Dashboard selbst ist Web Analytics nicht aktiv
              (Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO).
            </li>
            <li>
              <strong>Chatbot Charlotte (nur www.datapeak.at):</strong> Auf der
              öffentlichen Website können Sie Fragen an unseren Chatbot Charlotte
              (fragcharlotte.at) stellen. Das Fenster wird von fragcharlotte.at
              geladen. Was Sie in den Chat schreiben, geht samt bisherigem Verlauf
              und der aufgerufenen Seite an Charlotte, damit eine Antwort erstellt
              werden kann. Gezählt werden außerdem Seitenaufrufe (nur der Pfad der
              Seite), geöffnete Chats, angeklickte Quellen und Ihre Bewertung
              einer Antwort. Es werden keine Cookies gesetzt; eine zufällige
              Gesprächskennung liegt nur im Speicher des Browser-Tabs
              (sessionStorage) und verschwindet mit dem Schließen des Tabs. Bitte
              geben Sie im Chat keine sensiblen Daten ein (Rechtsgrundlage: Art. 6
              Abs. 1 lit. f DSGVO, unser Interesse, Fragen von Besuchern rasch zu
              beantworten).
            </li>
            <li>
              <strong>Brevo (E-Mail-Versand):</strong> Für den Versand von
              Systembenachrichtigungen (z.B. bei Statusänderungen), der
              E-Mail mit dem Link zum Zurücksetzen des Passworts, des
              Monatsberichts, des Google Ads Berichts, der Meldungen des Technik-Wächters und der Übergabe eines Themas an die Betreuung wird der Dienst Brevo (ehemals Sendinblue)
              genutzt. Hierzu wird Ihre E-Mail-Adresse sowie der Inhalt der
              Nachricht an Brevo übermittelt.
            </li>
            <li>
              <strong>Markierungen, Ziele und Warnungen:</strong> Markierungen
              im Verlaufsdiagramm (z.B. „Relaunch“) und Ziele speichern wir mit
              Datum und dem Konto, das sie angelegt hat, solange das Projekt
              besteht. Montags prüfen wir die Kennzahlen des Projekts automatisch
              auf deutliche Einbrüche; Warnungen gehen per E-Mail (über Brevo)
              nur an die zuständigen Betreuer und enthalten Domain und
              zusammengefasste Kennzahlen.
            </li>
            <li>
              <strong>Monatsbericht per E-Mail:</strong> Ist er für ein Projekt
              eingeschaltet, senden wir am 1. jedes Monats die wichtigsten
              Kennzahlen der letzten 30 Tage an die Adressen, die für das Projekt
              hinterlegt sind. Anfangs sind das die Login-Adresse des Projekts und
              die zugewiesenen Betreuer; auf Ihren Wunsch ändern wir die Liste oder
              ergänzen weitere Adressen. Auf Wunsch senden wir denselben Bericht
              auch zwischendurch sofort. Eine kurze
              Einordnung schreibt DataMax; dafür gehen nur die
              zusammengefassten Kennzahlen, vereinbarte Ziele und die Domain an
              Google Gemini.
              Über den Link in jeder E-Mail können Sie sich abmelden; wir
              speichern dann nur einen nicht umkehrbaren Hashwert Ihrer
              Adresse, damit Sie keine weiteren Berichte erhalten. Den Bericht
              selbst öffnen Sie nur nach Anmeldung (Rechtsgrundlage: Art. 6
              Abs. 1 lit. b DSGVO).
            </li>
            <li>
              <strong>Google Ads Bericht per E-Mail:</strong> Ist er für ein
              Projekt mit Google Ads eingeschaltet, senden wir am 1. jedes
              Monats eine eigene E-Mail mit Kosten, Klicks und Conversions der
              letzten 30 Tage, den stärksten Kampagnen und den häufigsten
              Suchanfragen, nur an die Adressen, die Sie uns dafür nennen. Auf
              Wunsch senden wir ihn auch zwischendurch sofort. Für die
              Vergleichswerte lesen wir die Zahlen des Vorzeitraums aus
              derselben Quelle (Google Analytics oder Ihre Google-Tabelle). Eine
              kurze Einordnung schreibt DataMax; dafür gehen nur die
              zusammengefassten Zahlen, Kampagnennamen, Suchanfragen und die
              Domain an Google Gemini. Die Abmeldung über den Link in der E-Mail
              gilt nur für diesen Bericht und wird ebenfalls nur als Hashwert
              gespeichert (Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO).
            </li>
            <li>
              <strong>Technik-Wächter:</strong> Einmal am Tag ruft DataPeak die
              Startseite, die robots.txt und die meistbesuchten Seiten der
              Website des Projekts ab und liest das Sicherheitszertifikat aus,
              so wie ein Browser. Gespeichert wird nur das Ergebnis jeder
              Prüfung, etwa Statuscode, Ablaufdatum des Zertifikats und Adressen
              fehlerhafter Seiten, keine Daten von Besucherinnen und Besuchern
              der Website. Bei einem Problem, einer Erinnerung nach einer Woche
              und der Entwarnung senden wir eine E-Mail (über Brevo) an die
              zuständigen Betreuer und, wenn Sie das eingeschaltet haben, an die
              Adressen, die Sie dafür hinterlegen. Die Abmeldung über den Link
              in der E-Mail gilt nur für diese Meldungen und wird ebenfalls nur
              als Hashwert gespeichert (Rechtsgrundlage: Art. 6 Abs. 1 lit. b
              DSGVO).
            </li>
            <li>
              <strong>Google APIs:</strong> Ihre Konfigurations-IDs werden
              verwendet, um Anfragen an die Server von Google (USA) zu senden:
              Google Search Console, Google Analytics 4, Google Ads (über eine
              freigegebene Google-Tabelle bzw. die Verknüpfung in GA4) und die
              Google Places API für Unternehmensprofile (Name, Bewertung,
              Öffnungsstatus, Foto). So werden die Dashboard-Daten
              abgerufen. Dabei werden keine personenbezogenen Daten *an* diese
              Dienste gesendet, sondern nur Daten *von* diesen abgerufen.
            </li>
            <li>
              <strong>Charlotte (optionaler Chatbot):</strong> Die Anbindung ist
              optional. Nur wenn ein Projekt mit dem Chatbot Charlotte
              (fragcharlotte.at) verknüpft ist und die Freigabe auf beiden Seiten
              eingetragen wurde, ruft DataPeak bei Charlotte die Tageszahlen des
              Chatbots und die Fragen ab, die er nicht beantworten konnte oder die
              als nicht hilfreich markiert wurden. E-Mail-Adressen, Telefon-,
              Konto- und Kartennummern sowie längere Zahlen macht Charlotte vor
              der Übermittlung unkenntlich. Die Zahlen speichern wir mit den
              übrigen Dashboard-Daten, die Fragetexte höchstens 48 Stunden in
              einem eigenen Zwischenspeicher. Für das Widget „Was Ihre Kunden wissen wollen“
              fassen wir die Fragen mit den Suchanfragen aus der Search Console
              zu Themen zusammen und speichern dazu bis zu fünf Formulierungen je
              Thema höchstens 30 Tage; danach bleiben nur Thema, Anzahl und
              Kennzahlen. Ist dem Projekt eine Betreuung zugewiesen und übergibt
              ein Nutzer ein Thema an sie, gehen diese Formulierungen per E-Mail
              an die zugewiesenen Betreuer. Wird
              die Freigabe entfernt oder der Bot gewechselt, löschen wir alle
              Fragetexte. Die Fragen sehen nur angemeldete Nutzer des Projekts,
              über einen Gastlink sind sie nicht sichtbar (Rechtsgrundlage:
              Art. 6 Abs. 1 lit. b DSGVO).
            </li>
            <li>
              <strong>Google Gemini (KI-Assistent DataMax):</strong> Für den
              Chat, die KI-Analyse und das Gruppieren von Suchanfragen senden
              wir Ihre Frage zusammen mit zusammengefassten Kennzahlen Ihres
              Projekts (z.B. Domain, Klicks, Suchbegriffe, Seiten, Standorte)
              an die Gemini API von Google (USA). Im Chat gehen außerdem die
              letzten Nachrichten des laufenden Gesprächs mit, damit DataMax
              Folgefragen versteht. In der Testversion der Demo sind das Ihre
              Fragen, die bisherigen Antworten und die erfundenen Beispieldaten. Daten
              einzelner Website-Besucher sind darin nicht enthalten. Einzige
              Ausnahme ist das Widget „Was Ihre Kunden wissen wollen“: Um sie zu
              Themen zu bündeln und eine Empfehlung zu formulieren, senden wir die von Charlotte bereits unkenntlich
              gemachten Fragetexte ohne Antwort zusammen mit Suchanfragen aus der
              Search Console an Gemini, höchstens einmal am Tag. Bitte
              geben Sie im Chat keine personenbezogenen Daten ein.
            </li>
            <li>
              <strong>Sentry (Fehlerüberwachung):</strong> Treten auf dieser
              Website oder im Dashboard Fehler auf, senden wir einen
              Fehlerbericht an Sentry (Functional Software, Inc.),
              Datenspeicherung in der EU. Der Bericht enthält Browser- und
              Gerätedaten, die aufgerufene Seite und technische Angaben zum
              Fehler, aber keine IP-Adresse, keine Cookies und keine
              Benutzerdaten. Nur bei einem Fehler wird zusätzlich der Ablauf
              kurz vor dem Fehler aufgezeichnet; Texte, Eingaben, Bilder und
              Videos werden dabei unkenntlich gemacht. Für Ladezeiten werten
              wir stichprobenartig etwa jeden zehnten Seitenaufruf aus. Verstößt
              ein Inhalt gegen unsere Sicherheitsrichtlinie (Content Security
              Policy), meldet Ihr Browser das ebenfalls an Sentry, mit der
              aufgerufenen Seite, der blockierten Adresse und Browserdaten.
            </li>
            <li>
              <strong>Open-Meteo (Wetterdaten):</strong> Für die Wetteranzeige
              im Verlauf fragen wir beim Dienst Open-Meteo historische
              Wetterdaten für Wien oder Berlin ab. Übermittelt werden nur Ort
              und Zeitraum, keine personenbezogenen Daten.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="text-23 font-semibold tracking-[-0.015em] text-heading mt-8 mb-3">
            5. Cookies
          </h2>
          <p className="text-body">
            <strong>Startseite (www.datapeak.at):</strong> Hier werden keine
            Cookies gesetzt, auch nicht für die anonyme Reichweitenmessung
            (siehe Abschnitt 4).
          </p>
          <p className="text-body mt-4">
            <strong>Dashboard (app.datapeak.at):</strong> Für die Anmeldung
            verwenden wir `next-auth`. `next-auth` setzt technisch notwendige
            Cookies (Session-Cookies und ein Schutz-Cookie gegen gefälschte
            Anfragen), um Ihre Sitzung aufrechtzuerhalten und Sie als
            eingeloggten Benutzer zu erkennen. Diese Cookies sind für die
            Funktion des Dashboards zwingend erforderlich (Rechtsgrundlage:
            Art. 6 Abs. 1 lit. f DSGVO). Darüber hinaus werden keine Cookies
            gesetzt.
          </p>
          <p className="text-body mt-4">
            <strong>Einstellungen im Browser:</strong> Ob Sie die Seite hell,
            dunkel oder wie Ihr Gerät sehen möchten, und die gewählte
            Schriftgröße speichern wir nur lokal in Ihrem Browser (Local
            Storage). Ebenso merkt sich der Browser für die laufende Sitzung,
            dass Sie den Hinweis zu Cookies gesehen haben (Session Storage).
            Diese Angaben werden nicht an uns übertragen. Sie können sie
            jederzeit in den Einstellungen Ihres Browsers löschen.
          </p>
        </section>

        <section>
          <h2 className="text-23 font-semibold tracking-[-0.015em] text-heading mt-8 mb-3">
            6. Speicherdauer
          </h2>
          <p className="text-body">
            Ihre Bestands- und Konfigurationsdaten werden gespeichert, solange
            Ihr Benutzerkonto für das &quot;Data Peak&quot; Dashboard besteht. Die
            zwischengespeicherten Google-Daten werden je nach Zeitraum nach zwei
            bis sieben Tagen erneuert. Das Protokoll der Anmeldungen und
            Passwortänderungen löschen wir nach 12 Monaten. KI-Auswertungen und
            Protokolle zu Landingpages bleiben gespeichert, solange Ihr
            Benutzerkonto besteht; wird ein Konto gelöscht, löschen wir sein
            Anmeldeprotokoll sofort und ersetzen seine E-Mail-Adresse in den
            Landingpage-Protokollen durch „Gelöschtes Konto“. Die Hashwerte fehlgeschlagener Anmeldeversuche löschen wir
            nach einem Tag, ebenso die Hashwerte aus Anfragen zum Zurücksetzen
            des Passworts und abgelaufene Links. Versanddatum und -status der
            Monatsberichte und Google Ads Berichte, die Empfänger-Adressen dafür und für den Technik-Wächter, das jeweils letzte Ergebnis seiner Prüfungen sowie Abmeldungen (als Hashwert) speichern wir, solange
            das Projekt besteht oder bis Sie eine Adresse entfernen lassen. Den DataMax-Chatverlauf löschen
            wir nach 90 Tagen, mit „Chat leeren“ sofort. Fehlerberichte bei Sentry werden nach Ablauf der dort
            geltenden Aufbewahrungsfrist automatisch gelöscht. Auf Wunsch löschen
            wir Ihr Konto und alle zugehörigen Daten.
          </p>
        </section>

        <section>
          <h2 className="text-23 font-semibold tracking-[-0.015em] text-heading mt-8 mb-3">
            7. Ihre Rechte
          </h2>
          <p className="text-body">
            Ihnen stehen grundsätzlich die Rechte auf Auskunft, Berichtigung,
            Löschung, Einschränkung, Datenübertragbarkeit, Widerruf und
            Widerspruch zu. Wenn Sie glauben, dass die Verarbeitung Ihrer Daten
            gegen das Datenschutzrecht verstößt, können Sie sich bei mir
            (Kontaktdaten siehe oben) oder bei der Datenschutzbehörde (in
            Österreich: dsb.gv.at) beschweren.
          </p>
        </section>

        <p className="text-14 text-muted mt-8">Stand: 16. Dezember 2026</p>
      </div>
    </div>
  );
}
