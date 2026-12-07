-- Mandanten-Logos im Dunkelmodus (Admin → Logos): eine eigene Datei für Dunkel oder eine Darstellung
-- für das normale Logo. 'original' zeigt es unverändert, 'white' färbt es weiß, 'plate' setzt es auf
-- eine helle Fläche. Ein Dunkel-Logo hat Vorrang vor der Darstellung. Berichte nutzen weiter logo_url.

ALTER TABLE mandanten_logos ADD COLUMN IF NOT EXISTS logo_url_dark TEXT;
ALTER TABLE mandanten_logos ADD COLUMN IF NOT EXISTS dark_mode VARCHAR(10) NOT NULL DEFAULT 'original';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mandanten_logos_dark_mode_check') THEN
    ALTER TABLE mandanten_logos
      ADD CONSTRAINT mandanten_logos_dark_mode_check CHECK (dark_mode IN ('original', 'white', 'plate'));
  END IF;
END $$;
