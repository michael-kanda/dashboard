// Verständliche Meldungen für Fehler aus dem Browser beim Passkey (Einrichten und Anmelden).

export function passkeyErrorMessage(error: unknown, purpose: 'register' | 'login'): string {
  const name = typeof error === 'object' && error !== null ? (error as { name?: unknown }).name : undefined;
  const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;

  if (code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' || name === 'InvalidStateError') {
    return 'Auf diesem Gerät ist bereits ein Passkey für Ihr Konto eingerichtet.';
  }
  if (name === 'NotAllowedError' || code === 'ERROR_CEREMONY_ABORTED') {
    return purpose === 'login'
      ? 'Anmeldung mit Passkey abgebrochen oder kein passender Passkey gefunden.'
      : 'Einrichtung abgebrochen. Sie können es jederzeit noch einmal versuchen.';
  }
  if (code === 'ERROR_INVALID_DOMAIN' || code === 'ERROR_INVALID_RP_ID' || name === 'SecurityError') {
    return 'Passkeys funktionieren nur unter der Dashboard-Adresse mit sicherer Verbindung.';
  }
  // Meldungen des Servers kommen als einfacher Error und sind schon verständlich formuliert.
  if (error instanceof Error && name === 'Error' && error.message) return error.message;
  return purpose === 'login'
    ? 'Die Anmeldung mit Passkey hat nicht geklappt. Bitte erneut versuchen oder mit Passwort anmelden.'
    : 'Der Passkey konnte nicht eingerichtet werden. Bitte erneut versuchen.';
}
