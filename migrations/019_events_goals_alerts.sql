-- Markierungen im Verlauf, Ziele pro Projekt und Warnungen bei Einbrüchen.

-- Markierungen (z. B. „Relaunch“, „Kampagnenstart“): Admins und Kunden des Projekts tragen sie ein,
-- das Verlaufsdiagramm zeigt sie als senkrechte Linie (src/lib/project-events.ts).
CREATE TABLE IF NOT EXISTS project_events (
  id BIGSERIAL PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_date DATE NOT NULL,
  label TEXT NOT NULL CHECK (char_length(label) BETWEEN 1 AND 80),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS project_events_project_idx ON project_events (project_id, event_date);

-- Ziele (z. B. „+15 % Klicks bis Juni“): nur Admins legen sie an. Startwert ist der 30-Tage-Wert
-- beim Anlegen, verglichen wird mit dem aktuellen 30-Tage-Wert (src/lib/project-goals.ts).
CREATE TABLE IF NOT EXISTS project_goals (
  id BIGSERIAL PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  metric TEXT NOT NULL CHECK (metric IN ('clicks', 'impressions', 'totalUsers', 'conversions')),
  baseline_value NUMERIC NOT NULL,
  target_value NUMERIC NOT NULL,
  due_date DATE NOT NULL,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS project_goals_project_idx ON project_goals (project_id);

-- Warnungen an die Betreuer (wöchentlich, src/lib/alerts). Ein Eintrag pro Projekt, Art und Woche
-- verhindert doppelte E-Mails; details hält die Zahlen fest (auch für den Indexierungs-Vergleich).
CREATE TABLE IF NOT EXISTS project_alerts (
  project_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('traffic_drop', 'index_drop', 'sync_stuck', 'index_snapshot')),
  week TEXT NOT NULL,                -- ISO-Woche, z. B. '2026-W49'
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (project_id, kind, week)
);
