-- Google Ads Bericht per E-Mail (src/lib/google-ads-report): eigene Mail neben dem Monatsbericht.
-- Pro Projekt einschaltbar (standardmäßig aus) und nur für Projekte mit Google Ads im Dashboard.
-- Empfänger sind nur die im Admin-Bereich eingetragenen Adressen (anfangs keine). Am 1. jedes Monats
-- gehen Kosten, Klicks, Conversions mit Vergleich zur Vorperiode, die stärksten Kampagnen und die
-- häufigsten Suchanfragen raus. Abmelden geht pro Empfänger nur für diesen Bericht.

ALTER TABLE users ADD COLUMN IF NOT EXISTS google_ads_report_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_ads_report_recipients JSONB NOT NULL DEFAULT '[]'::jsonb;
-- Letzter Sofortversand aus dem Admin-Bereich; ein zweiter ist erst nach 5 Minuten möglich.
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_ads_report_sent_now_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_ads_report_sent_now_count INTEGER;

-- Ein Eintrag pro Projekt und Monat: verhindert doppelten Versand, wenn der Cron mehrfach läuft.
CREATE TABLE IF NOT EXISTS google_ads_report_runs (
  project_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  period TEXT NOT NULL,              -- 'YYYY-MM' des berichteten Monats
  status TEXT NOT NULL CHECK (status IN ('sent', 'no_data', 'no_recipients', 'failed')),
  recipient_count INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (project_id, period)
);

-- Abmeldungen vom Google Ads Bericht pro Empfänger und Projekt. Die Adresse liegt nur als HMAC vor.
CREATE TABLE IF NOT EXISTS google_ads_report_optouts (
  project_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (project_id, email_hash)
);
