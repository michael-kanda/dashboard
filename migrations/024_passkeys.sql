-- Anmeldung mit Passkey (WebAuthn, src/lib/passkeys/). Ersetzt beim Login Passwort und
-- Zwei-Faktor-Code: der Passkey liegt auf dem Gerät und wird mit Fingerabdruck, Gesicht
-- oder Geräte-PIN freigegeben. Einrichten geht nur nach einer normalen Anmeldung.

CREATE TABLE IF NOT EXISTS user_passkeys (
  -- Credential-ID des Geräts (base64url)
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- Öffentlicher Schlüssel (COSE, base64url); der private Schlüssel verlässt das Gerät nie.
  public_key TEXT NOT NULL,
  -- Signaturzähler des Geräts; viele Passkeys melden immer 0.
  counter BIGINT NOT NULL DEFAULT 0,
  transports TEXT[],
  -- 'multiDevice' = synchronisiert (z. B. iCloud-Schlüsselbund), 'singleDevice' = nur dieses Gerät
  device_type TEXT,
  backed_up BOOLEAN NOT NULL DEFAULT FALSE,
  -- Bezeichnung für die Liste im Konto, z. B. „iPhone“ oder „Mac“
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS user_passkeys_user_id_idx ON user_passkeys (user_id);

-- Einmal-Challenges zwischen „Optionen holen“ und „Antwort prüfen“ (wenige Minuten gültig).
CREATE TABLE IF NOT EXISTS webauthn_challenges (
  challenge TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK (purpose IN ('register', 'login')),
  -- Nur beim Einrichten: für wen der Passkey angelegt wird.
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS webauthn_challenges_expires_at_idx ON webauthn_challenges (expires_at);
