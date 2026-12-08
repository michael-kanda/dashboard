// Ablauf für Passkeys (SimpleWebAuthn): Optionen ausgeben, Antwort des Geräts prüfen.
// Ein Passkey ersetzt beim Login Passwort und Code, daher ist die Freigabe am Gerät
// (Fingerabdruck, Gesicht oder PIN) immer Pflicht.

import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { logger } from '@/lib/logger';
import { RP_NAME, deviceNameFromUserAgent, type RelyingParty } from './relying-party';
import {
  MAX_PASSKEYS_PER_USER,
  consumeChallenge,
  findPasskey,
  listCredentialIds,
  markLoginChallengeUsed,
  markPasskeyUsed,
  savePasskey,
  storeChallenge,
} from './repository';
import { checkLoginChallenge, createLoginChallenge } from './login-challenge';

function loginSecret(): string {
  return process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || '';
}

const TIMEOUT_MS = 2 * 60 * 1000;

export async function createRegistrationOptions(
  user: { id: string; email: string },
  rp: RelyingParty,
): Promise<PublicKeyCredentialCreationOptionsJSON | { error: string }> {
  const existing = await listCredentialIds(user.id);
  if (existing.length >= MAX_PASSKEYS_PER_USER) {
    return { error: `Höchstens ${MAX_PASSKEYS_PER_USER} Passkeys pro Konto. Bitte zuerst einen entfernen.` };
  }
  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: rp.rpID,
    userName: user.email,
    userDisplayName: user.email,
    userID: new TextEncoder().encode(user.id),
    attestationType: 'none',
    timeout: TIMEOUT_MS,
    excludeCredentials: existing,
    authenticatorSelection: {
      residentKey: 'required',
      userVerification: 'required',
    },
  });
  await storeChallenge(options.challenge, 'register', user.id);
  return options;
}

export async function finishRegistration(
  userId: string,
  response: RegistrationResponseJSON,
  rp: RelyingParty,
  userAgent: string | null,
): Promise<{ ok: true; name: string } | { error: string }> {
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response,
      expectedChallenge: (challenge) => consumeChallenge(challenge, 'register', userId),
      expectedOrigin: rp.origin,
      expectedRPID: rp.rpID,
      requireUserVerification: true,
    });
  } catch (error) {
    logger.info('[Passkey] Einrichtung abgelehnt:', error instanceof Error ? error.message : error);
    return { error: 'Der Passkey konnte nicht bestätigt werden. Bitte noch einmal versuchen.' };
  }
  if (!verification.verified) {
    return { error: 'Der Passkey konnte nicht bestätigt werden. Bitte noch einmal versuchen.' };
  }

  const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
  const name = deviceNameFromUserAgent(userAgent);
  try {
    await savePasskey({
      userId,
      id: credential.id,
      publicKey: credential.publicKey,
      counter: credential.counter,
      transports: credential.transports,
      deviceType: credentialDeviceType,
      backedUp: credentialBackedUp,
      name,
    });
  } catch (error) {
    // Primärschlüssel: dasselbe Gerät ist schon eingerichtet.
    if (typeof error === 'object' && error !== null && (error as { code?: unknown }).code === '23505') {
      return { error: 'Dieser Passkey ist bereits eingerichtet.' };
    }
    throw error;
  }
  return { ok: true, name };
}

export async function createLoginOptions(rp: RelyingParty): Promise<PublicKeyCredentialRequestOptionsJSON> {
  // Ohne allowCredentials: der Browser bietet alle Passkeys für diese Adresse an, eine E-Mail braucht es nicht.
  // Die Challenge ist signiert und trägt ihr Ablaufdatum; gespeichert wird hier nichts.
  return generateAuthenticationOptions({
    rpID: rp.rpID,
    timeout: TIMEOUT_MS,
    userVerification: 'required',
    challenge: createLoginChallenge(loginSecret()),
  });
}

/** Prüft die Antwort beim Login. Liefert das Konto oder null (ohne Grund, um nichts zu verraten). */
export async function verifyLogin(
  response: AuthenticationResponseJSON,
  rp: RelyingParty,
): Promise<{ userId: string; email: string } | null> {
  if (typeof response?.id !== 'string' || !response.id) return null;
  const passkey = await findPasskey(response.id);
  if (!passkey) {
    logger.info('[Passkey] Unbekannter Passkey beim Login');
    return null;
  }

  // Das Gerät meldet mit, für welches Konto der Passkey angelegt wurde: muss passen.
  const userHandle = response.response?.userHandle;
  if (userHandle && Buffer.from(userHandle, 'base64url').toString('utf8') !== passkey.userId) {
    logger.info('[Passkey] Konto passt nicht zum Passkey', passkey.id);
    return null;
  }

  // Wird im Rückruf unten gesetzt; die Typangabe per as, damit TypeScript es nicht auf null festlegt.
  let usedChallenge = null as { challenge: string; expiresAt: Date } | null;
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: (challenge) => {
        const checked = checkLoginChallenge(challenge, loginSecret());
        if (!checked.ok) return false;
        usedChallenge = { challenge, expiresAt: checked.expiresAt };
        return true;
      },
      expectedOrigin: rp.origin,
      expectedRPID: rp.rpID,
      credential: { id: passkey.id, publicKey: passkey.publicKey, counter: passkey.counter, transports: passkey.transports },
      requireUserVerification: true,
    });
  } catch (error) {
    logger.info('[Passkey] Login abgelehnt:', error instanceof Error ? error.message : error);
    return null;
  }
  if (!verification.verified || !usedChallenge) return null;

  // Jede Challenge gilt nur einmal: Eine abgefangene Antwort lässt sich nicht wiederholen.
  const { challenge, expiresAt } = usedChallenge;
  if (!(await markLoginChallengeUsed(challenge, expiresAt))) {
    logger.info('[Passkey] Login-Challenge schon benutzt', passkey.id);
    return null;
  }

  await markPasskeyUsed(passkey.id, verification.authenticationInfo.newCounter);
  return { userId: passkey.userId, email: passkey.email };
}
