-- Sternebewertung im Footer von www.datapeak.at (1 bis 5 Sterne).
-- Pro Besucher eine Bewertung, erkannt an einem gesalzenen, nicht umkehrbaren Hash der IP-Adresse;
-- eine neue Stimme derselben Person ersetzt die alte. Nach 90 Tagen ersetzt der Code den Hash
-- durch eine Zufalls-ID: Die Sterne zählen weiter, ein Bezug zur Person bleibt nicht (src/lib/site-rating.ts).
-- Der Durchschnitt erscheint auf der Seite und als aggregateRating in den strukturierten Daten.

CREATE TABLE IF NOT EXISTS site_ratings (
  voter_hash TEXT PRIMARY KEY,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS site_ratings_updated_at_idx ON site_ratings (updated_at);
