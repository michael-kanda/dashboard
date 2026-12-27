// Wählbare Gültigkeit für Gastlinks. Ohne Node-Importe, damit Dialog und API dieselbe Liste nutzen.
export const SHARE_LINK_DURATIONS = [
  { hours: 24, amount: '24', unit: 'Stunden' },
  { hours: 48, amount: '48', unit: 'Stunden' },
  { hours: 3 * 24, amount: '3', unit: 'Tage' },
  { hours: 4 * 7 * 24, amount: '4', unit: 'Wochen' },
] as const;

export type ShareLinkHours = (typeof SHARE_LINK_DURATIONS)[number]['hours'];

export const DEFAULT_SHARE_LINK_HOURS: ShareLinkHours = 24;

/** Nur die angebotenen Werte sind erlaubt, damit niemand über die API länger gültige Links anlegt. */
export function isShareLinkHours(value: unknown): value is ShareLinkHours {
  return SHARE_LINK_DURATIONS.some((duration) => duration.hours === value);
}

export function shareLinkExpiry(hours: ShareLinkHours, from: number = Date.now()): Date {
  return new Date(from + hours * 60 * 60 * 1000);
}
