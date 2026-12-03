-- Charlotte (fragcharlotte.at): Chatbot-Zahlen und Fragen ohne Antwort im Projekt-Dashboard.
-- Zuordnung in beide Richtungen: Hier steht die Bot-ID von Charlotte, im Charlotte-Bot die ID dieses
-- Projekts (users.id). Charlotte liefert nur, wenn beide Seiten übereinstimmen (src/lib/charlotte/).
-- Die Zahlen liegen im Dashboard-Snapshot (google_data_cache). Die Fragetexte liegen NICHT dort,
-- sondern hier, eine Zeile pro Projekt: kurz gültig, beim Entfernen der Freigabe sofort gelöscht,
-- nie älter als die 30 Tage, die Charlotte sie selbst aufbewahrt.

ALTER TABLE users ADD COLUMN IF NOT EXISTS charlotte_tenant_id TEXT;

CREATE TABLE IF NOT EXISTS charlotte_questions_cache (
  project_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL,
  data JSONB NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
