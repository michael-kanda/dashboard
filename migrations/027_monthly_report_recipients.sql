-- Monatsbericht: weitere Empfänger je Projekt und Protokoll für „Jetzt senden“.
-- monthly_report_recipients: zusätzliche Adressen neben Login-Adresse und Betreuern, als JSON-Liste
-- (["chefin@firma.at", …], src/lib/monthly-report/recipients.ts). Abmelden geht auch für sie über den Link.
-- monthly_report_sent_now_*: letzter Sofortversand aus dem Admin-Bereich. Er zählt nicht als Monatsversand,
-- der Bericht am 1. geht trotzdem raus; ein zweiter Sofortversand ist erst nach 5 Minuten möglich.

ALTER TABLE users ADD COLUMN IF NOT EXISTS monthly_report_recipients JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE users ADD COLUMN IF NOT EXISTS monthly_report_sent_now_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS monthly_report_sent_now_count INTEGER;
