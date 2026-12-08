-- Abschlüsse & Anfragen: welche GA4-Ereignisse eines Projekts als Abschluss (Kauf, Anfrage, Termin)
-- oder als Kontakt-Signal (Klick auf Telefon oder E-Mail) zählen. Legt die Agentur im Admin-Bereich
-- fest, Kunden sehen es nicht. Aufbau: { "projectType": "shop"|"service"|"both",
-- "events": [{ "name": "generate_lead", "group": "goal"|"contact"|"ignore", "label": "Anfrage" }] }
-- (src/lib/conversion-goals.ts). NULL = nicht eingerichtet, dann gibt es die Sektion nicht.

ALTER TABLE users ADD COLUMN IF NOT EXISTS conversion_setup JSONB;
