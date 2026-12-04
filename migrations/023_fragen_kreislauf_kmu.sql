-- Fragen-Kreislauf für KMUs ohne Betreuung (src/lib/fragen-kreislauf/):
-- Statt Übergabe und Landingpage-Freigabe bekommt jedes Thema eine Empfehlung in Alltagssprache,
-- und der Kunde meldet selbst „Habe ich umgesetzt“.
--
-- ask_kind: Einordnung der KI, ob die Frage das Angebot betrifft ('angebot', z. B. Samstagstermine,
--   Region, Sprache) oder eine Information ist, die auf die Website gehört ('info', z. B. Preis, Ablauf).
--   Ob eine eigene Seite lohnt oder nur der Chatbot die Antwort lernen muss, rechnet DataPeak aus den
--   Suchdaten (logic.ts), nicht die KI.
-- advice: ein Satz der KI, was zu tun ist (ohne Zahlen und ohne Aussagen über den Inhalt der Website).
--
-- published_at bedeutet ab jetzt: Tag, an dem der Kunde „Habe ich umgesetzt“ geklickt hat.
-- landingpage_id und page_url werden nicht mehr gesetzt; bestehende Werte bleiben unberührt.

ALTER TABLE fragen_kreislauf_topics ADD COLUMN IF NOT EXISTS ask_kind TEXT;
ALTER TABLE fragen_kreislauf_topics ADD COLUMN IF NOT EXISTS advice TEXT;

COMMENT ON COLUMN fragen_kreislauf_topics.published_at IS 'Tag, an dem der Kunde „Habe ich umgesetzt“ geklickt hat (Beginn der Wirkungsmessung)';

-- Bestehende Themen haben noch keine Einordnung: nächster Abgleich (frühestens 24 Stunden nach dem letzten)
-- soll sie nachholen, auch wenn sich die Fragen nicht geändert haben.
UPDATE fragen_kreislauf_runs SET input_hash = NULL;
