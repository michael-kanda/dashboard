// src/lib/auth.ts
import NextAuth, { CredentialsSignin } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import { sql } from '@vercel/postgres';
import bcrypt from 'bcryptjs';
import { unstable_noStore as noStore } from 'next/cache';
import { baseAuthConfig } from '@/lib/auth-config';
import { clearLoginFailures, isLoginLocked, readClientIp, recordLoginFailure } from '@/lib/login-throttle';
import { fingerprintPasswordHash } from '@/lib/session-state';
import { logger } from '@/lib/logger';
import { parseLogoRow, type MandantLogo } from '@/lib/mandant-logo';
import { pruneLoginLogs } from '@/lib/account-log-retention';
import { loadTwoFactorState, verifySecondFactor } from '@/lib/two-factor/repository';
import { relyingPartyFor } from '@/lib/passkeys/relying-party';
import { PasskeysUnavailableError } from '@/lib/passkeys/repository';
import { verifyLogin as verifyPasskeyLogin } from '@/lib/passkeys/webauthn';

// Code erscheint im Login-Formular als Hinweis auf die vorübergehende Sperre.
class LoginLockedError extends CredentialsSignin {
  code = 'locked';
}

// Passwort stimmt, die Zwei-Faktor-Anmeldung ist aktiv: das Formular fragt nach dem Code.
class TwoFactorRequiredError extends CredentialsSignin {
  code = 'totp_required';
}

// Code aus der App bzw. Wiederherstellungscode falsch oder schon benutzt.
class TwoFactorInvalidError extends CredentialsSignin {
  code = 'totp_invalid';
}

// Vergleichs-Hash für unbekannte E-Mails, damit die Antwortzeit nichts über existierende Konten verrät.
const DUMMY_PASSWORD_HASH = '$2b$10$PgAbWWYUzkCE/lvp8gSy3ub6ePjMlFnzjxbVosls5z10oVG1ru4n6';

// Passkey ersetzt Passwort und Code; Fehlversuche verraten nicht, ob es den Passkey gibt.
class PasskeyInvalidError extends CredentialsSignin {
  code = 'passkey_invalid';
}

class PasskeyUnavailableError extends CredentialsSignin {
  code = 'passkey_unavailable';
}

type LoginUser = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * Benutzerdaten für den Login — mit Fallback, falls Prompt-Tracking-Spalten
 * in einer bestehenden DB noch nicht migriert wurden.
 */
async function loadLoginUser(email: string): Promise<LoginUser | undefined> {
  let rows;
  try {
    const result = await sql`
      SELECT
        id, email, password, role, mandant_id, ansprache, permissions, domain,
        gsc_site_url, ga4_property_id, google_ads_sheet_id,
        brand_keywords, settings_show_prompt_tracking, is_demo
      FROM users
      WHERE email = ${email}
    `;
    rows = result.rows;
  } catch (dbError) {
    const message = dbError instanceof Error ? dbError.message : String(dbError);
    if (!message.includes('brand_keywords') && !message.includes('settings_show_prompt_tracking') && !message.includes('ansprache') && !message.includes('is_demo')) {
      throw dbError;
    }

    console.warn('[Authorize] Optionale User-Spalten fehlen noch, nutze Login-Fallback.');
    const fallback = await sql`
      SELECT
        id, email, password, role, mandant_id,
        NULL::varchar as ansprache,
        permissions, domain,
        gsc_site_url, ga4_property_id,
        NULL::varchar as google_ads_sheet_id,
        NULL::text[] as brand_keywords,
        FALSE as settings_show_prompt_tracking,
        FALSE as is_demo
      FROM users
      WHERE email = ${email}
    `;
    rows = fallback.rows;
  }
  return rows[0];
}

/** Gemeinsamer Abschluss aller Login-Wege: protokollieren, Logo holen, Sitzungsdaten liefern. */
async function completeLogin(user: LoginUser, twoFactor: Awaited<ReturnType<typeof loadTwoFactorState>> | undefined) {
  // Login-Ereignis protokollieren
  try {
    await sql`
      INSERT INTO login_logs (user_id, user_email, user_role)
      VALUES (${user.id}, ${user.email}, ${user.role});
    `;
  } catch (logError) {
    console.error('[Authorize] FEHLER beim Protokollieren des Logins (nicht-fatal):', logError);
  }
  // Anmeldeprotokolle älter als 12 Monate löschen (höchstens einmal pro Stunde)
  await pruneLoginLogs();

  // Logo des Mandanten, samt Darstellung im Dunkelmodus (SELECT *: auch vor Migration 025 gültig)
  let logo: MandantLogo | null = null;
  if (user.mandant_id) {
    try {
      const { rows: logoRows } = await sql`
        SELECT * FROM mandanten_logos WHERE mandant_id = ${user.mandant_id}
      `;
      logo = parseLogoRow(logoRows[0]);
    } catch (logoError) {
      console.error('[Authorize] Fehler beim Abrufen des Logos (nicht-fatal):', logoError);
    }
  }

  // 3. Auth-Objekt zurückgeben — alle App-relevanten Felder mitgeben
  return {
    id: String(user.id),
    email: user.email,
    role: user.role,
    mandant_id: user.mandant_id,
    ansprache: user.ansprache || null,
    permissions: user.permissions || [],
    logo_url: logo?.url ?? null,
    logo_url_dark: logo?.darkUrl ?? null,
    logo_dark_mode: logo?.darkMode ?? null,
    domain: user.domain || null,
    gsc_site_url: user.gsc_site_url || null,
    ga4_property_id: user.ga4_property_id || null,
    google_ads_sheet_id: user.google_ads_sheet_id || null,
    brand_keywords: user.brand_keywords || null,
    settings_show_prompt_tracking: user.settings_show_prompt_tracking ?? false,
    password_fingerprint: await fingerprintPasswordHash(user.password),
    // undefined (Migration 011 fehlt) erzwingt keine Einrichtung.
    two_factor_enabled: twoFactor?.available ? twoFactor.enabled : undefined,
  };
}

export const authConfig = {
  ...baseAuthConfig,
  providers: [
    CredentialsProvider({
      name: 'Credentials',
      credentials: {
        email: { label: "Email", type: "text" },
        password: { label: "Password", type: "password" },
        code: { label: "Code", type: "text" }
      },
      async authorize(credentials, request) {
        noStore();

        if (!credentials?.email || !credentials.password) {
          throw new Error('E-Mail oder Passwort fehlt');
        }

        const normalizedEmail = (credentials.email as string).toLowerCase().trim();
        const clientIp = readClientIp(request);
        if (await isLoginLocked(normalizedEmail, clientIp)) {
          console.warn('[Authorize] Login wegen wiederholter Fehlversuche gesperrt:', normalizedEmail);
          throw new LoginLockedError();
        }
        logger.debug('[Authorize] Suche Benutzer:', normalizedEmail);

        let user;
        let twoFactor: Awaited<ReturnType<typeof loadTwoFactorState>> | undefined;
        try {
          // 1. Benutzerdaten holen — mit Fallback, falls Prompt-Tracking-Spalten
          // in einer bestehenden DB noch nicht migriert wurden.
          user = await loadLoginUser(normalizedEmail);

          if (!user) {
            await bcrypt.compare(credentials.password as string, DUMMY_PASSWORD_HASH);
            await recordLoginFailure(normalizedEmail, clientIp);
            logger.info('[Authorize] Benutzer nicht gefunden:', normalizedEmail);
            throw new Error('Diese E-Mail-Adresse ist nicht registriert');
          }

          logger.debug('[Authorize] Benutzer gefunden:', user.id);

          if (!user.password) {
            console.error('[Authorize] KRITISCHER FEHLER: Benutzer hat kein Passwort-Hash in der DB!');
            throw new Error('Serverkonfigurationsfehler');
          }

          // 2. Passwort vergleichen
          const passwordsMatch = await bcrypt.compare(credentials.password as string, user.password);

          if (!passwordsMatch) {
            await recordLoginFailure(normalizedEmail, clientIp);
            logger.debug('[Authorize] Passwort-Vergleich fehlgeschlagen für:', normalizedEmail);
            throw new Error('Das Passwort ist nicht korrekt');
          }

          // 3. Zweiter Faktor, wenn aktiv (Pflicht für Admins wird nach dem Login erzwungen)
          twoFactor = await loadTwoFactorState(String(user.id));
          if (twoFactor.enabled) {
            const code = typeof credentials.code === 'string' ? credentials.code.trim() : '';
            if (!code) throw new TwoFactorRequiredError();
            const method = await verifySecondFactor(String(user.id), code);
            if (!method) {
              await recordLoginFailure(normalizedEmail, clientIp);
              throw new TwoFactorInvalidError();
            }
            if (method === 'recovery') logger.info('[Authorize] Wiederherstellungscode benutzt von Benutzer', user.id);
          }

          logger.info('[Authorize] Login erfolgreich für Benutzer', user.id);
          await clearLoginFailures(normalizedEmail);

        } catch (authError) {
          if (authError instanceof Error) {
            console.warn(`[Authorize] Authentifizierungsfehler: ${authError.message}`);
            throw authError;
          }
          console.error("[Authorize] Unerwarteter Authentifizierungsfehler:", authError);
          throw new Error('Authentifizierungsfehler');
        }

        return completeLogin(user, twoFactor);
      }
    }),
    // Anmeldung mit Passkey: ersetzt Passwort und Code. Die Freigabe am Gerät
    // (Fingerabdruck, Gesicht oder PIN) prüft src/lib/passkeys/webauthn.ts.
    CredentialsProvider({
      id: 'passkey',
      name: 'Passkey',
      credentials: {
        response: { label: 'Passkey', type: 'text' },
      },
      async authorize(credentials, request) {
        noStore();
        const rp = relyingPartyFor(request?.headers?.get('host'));
        if (!rp || typeof credentials?.response !== 'string') throw new PasskeyInvalidError();

        let parsed;
        try {
          parsed = JSON.parse(credentials.response);
        } catch {
          throw new PasskeyInvalidError();
        }

        let account;
        try {
          account = await verifyPasskeyLogin(parsed, rp);
        } catch (error) {
          if (error instanceof PasskeysUnavailableError) throw new PasskeyUnavailableError();
          throw error;
        }
        if (!account) throw new PasskeyInvalidError();

        const user = await loadLoginUser(account.email);
        if (!user?.password) throw new PasskeyInvalidError();

        // Keine Fehlversuchs-Sperre: Einen Passkey kann niemand erraten, und sonst könnte jeder,
        // der die E-Mail kennt, mit falschen Passwörtern auch die Passkey-Anmeldung sperren.
        // Der Erfolg hebt die Sperre für das Passwort wieder auf.
        const twoFactor = await loadTwoFactorState(String(user.id));
        logger.info('[Authorize] Login mit Passkey erfolgreich für Benutzer', user.id);
        await clearLoginFailures(account.email);
        return completeLogin(user, twoFactor);
      }
    })
  ],
};

export const { handlers, auth, signIn, signOut, unstable_update } = NextAuth(authConfig);
