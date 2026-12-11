-- Monatsbericht: eine einzige Empfängerliste wie beim Google Ads Bericht.
-- Bisher gingen Login-Adresse und Betreuer immer mit; monthly_report_recipients enthielt nur die
-- weiteren Adressen. monthly_report_recipients_custom = FALSE heißt: noch nie angepasst, es gilt die
-- alte Liste (Login-Adresse, Betreuer, weitere). Wird die Liste im Admin-Bereich gespeichert, steht sie
-- vollständig in monthly_report_recipients und der Schalter ist TRUE. So ändert sich für bestehende
-- Projekte nichts, bis jemand die Liste bearbeitet.

ALTER TABLE users ADD COLUMN IF NOT EXISTS monthly_report_recipients_custom BOOLEAN NOT NULL DEFAULT FALSE;
