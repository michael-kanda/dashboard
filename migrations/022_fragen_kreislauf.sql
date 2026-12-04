-- Fragen-Kreislauf: offene Fragen an den Charlotte-Chatbot, abgeglichen mit Suchanfragen aus der
-- Search Console, über die neue Seite bis zur gemessenen Wirkung (src/lib/fragen-kreislauf/).
--
-- Datenschutz: chat_quote und chat_questions sind Besucherfragen, die Charlotte vor der Übermittlung
-- maskiert. Sie werden bei jedem Abgleich ersetzt, nach 30 Tagen ohne neue Frage geleert (so lange
-- bewahrt Charlotte sie selbst auf) und beim Entfernen der Charlotte-Freigabe sofort gelöscht.
-- Titel, Keyword, Suchanfragen und Kennzahlen enthalten keine Besucherdaten.

CREATE TABLE IF NOT EXISTS fragen_kreislauf_topics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  keyword TEXT,
  suggested_url TEXT,
  chat_quote TEXT,
  chat_questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  chat_count INTEGER NOT NULL DEFAULT 0,
  -- [{ query, clicks, impressions, position, page }] aus der Search Console (letzte 28 Tage)
  queries JSONB NOT NULL DEFAULT '[]'::jsonb,
  stage TEXT NOT NULL DEFAULT 'erkannt'
    CHECK (stage IN ('erkannt', 'beauftragt', 'online', 'wirkung', 'erledigt')),
  handed_over_at TIMESTAMPTZ,
  handed_over_by UUID REFERENCES users(id) ON DELETE SET NULL,
  landingpage_id INTEGER REFERENCES landingpages(id) ON DELETE SET NULL,
  page_url TEXT,
  published_at DATE,
  -- Stand bei Veröffentlichung, z. B. { "chatCount": 11 }
  baseline JSONB,
  -- Vorher-nachher-Vergleich, einmal berechnet 30 Tage nach der Veröffentlichung
  effect JSONB,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS fragen_kreislauf_topics_project_idx ON fragen_kreislauf_topics (project_id);

-- Ein Abgleich pro Projekt und Tag; running_since verhindert doppelte Läufe.
CREATE TABLE IF NOT EXISTS fragen_kreislauf_runs (
  project_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  input_hash TEXT,
  analyzed_at TIMESTAMPTZ,
  running_since TIMESTAMPTZ,
  last_error TEXT
);
