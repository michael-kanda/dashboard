-- Technik-Wächter (src/lib/tech-watch, Plan: docs/TECHNIK_WAECHTER_PLAN.md): tägliche Prüfung, ob die
-- Website erreichbar ist, das Zertifikat gilt, Google sie lesen darf, die meistbesuchten Seiten
-- funktionieren und GA4 noch Besucher zählt.

-- Ergebnis jeder Prüfung pro Projekt. Eine Zeile pro Projekt und Prüfung, jeder Lauf überschreibt sie.
-- status_since: seit wann der Status gilt. notified_at und notify_count merken sich die E-Mails zum
-- aktuellen Problem: 1 = Problem gemeldet, 2 = auch erinnert. Die Entwarnung setzt beides zurück.
CREATE TABLE IF NOT EXISTS project_tech_checks (
  project_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  check_key TEXT NOT NULL CHECK (check_key IN ('reachable', 'ssl', 'robots', 'noindex', 'top_pages', 'tracking')),
  status TEXT NOT NULL CHECK (status IN ('ok', 'hinweis', 'problem', 'verdacht', 'blockiert', 'nicht_pruefbar')),
  reason TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  status_since TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notified_at TIMESTAMPTZ,
  notify_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (project_id, check_key)
);

-- Projekte mit einem Verdacht findet der nächste Lauf schnell.
CREATE INDEX IF NOT EXISTS project_tech_checks_verdacht_idx ON project_tech_checks (project_id) WHERE status = 'verdacht';

-- tech_watch_daily_at: letzter täglicher Lauf für das Projekt. Weitere Läufe am selben Tag prüfen nur
-- noch Verdachtsfälle. tech_check_requested_at: letztes „Jetzt prüfen“; ein neues erst nach 15 Minuten.
ALTER TABLE users ADD COLUMN IF NOT EXISTS tech_watch_daily_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS tech_check_requested_at TIMESTAMPTZ;

-- Benachrichtigung per E-Mail: standardmäßig aus. Empfänger wie beim Google Ads Bericht (höchstens 10).
-- Zugewiesene Betreuer bekommen die E-Mail unabhängig von diesem Schalter.
ALTER TABLE users ADD COLUMN IF NOT EXISTS tech_alert_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS tech_alert_recipients JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Abmeldungen pro Empfänger und Projekt. Die Adresse liegt nur als HMAC vor.
CREATE TABLE IF NOT EXISTS tech_alert_optouts (
  project_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (project_id, email_hash)
);
