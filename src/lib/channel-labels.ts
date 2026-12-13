// Deutsche Namen der GA4-Kanäle (Default Channel Group) für Laien. Genutzt von „Abschlüsse & Anfragen“
// und der Aufteilung „Zum ersten Mal gekommen über“ in der Kachel Neue Besucher.
// Bezahlte Kanäle heißen nach der Art der Anzeige, nicht nach einem Anbieter: „Such-Anzeigen“ sind
// Google Ads und Microsoft Ads, „Social Media Ads“ Facebook, Instagram, LinkedIn und Co.
const CHANNEL_LABELS: Record<string, string> = {
  'Organic Search': 'Google & Suche',
  'Paid Search': 'Such-Anzeigen',
  Direct: 'Direkt',
  Referral: 'Andere Websites',
  'Organic Social': 'Social Media',
  'Paid Social': 'Social Media Ads',
  'AI Assistant': 'KI-Assistenten',
  Email: 'E-Mail',
  'Organic Maps': 'Google Maps',
  'Organic Shopping': 'Shopping',
  'Paid Shopping': 'Shopping-Anzeigen',
  Display: 'Banner-Werbung',
  'Cross-network': 'Google-Anzeigen (übergreifend)',
  Unassigned: 'Nicht zuordenbar',
};

/** Bezahlte Kanäle: GA4 sieht dort nur Besucher mit Zustimmung im Cookie-Banner. */
const PAID_CHANNELS = new Set(['Paid Search', 'Cross-network', 'Paid Social', 'Paid Shopping', 'Paid Video', 'Paid Other', 'Display']);

export function isPaidChannel(name: string): boolean {
  return PAID_CHANNELS.has(name);
}

/** Deutscher Name eines GA4-Kanals; Unbekanntes bleibt wie geliefert. */
export function channelLabel(name: string, excludesGoogleAds = false): string {
  // Ohne Google-Anzeigen bleiben bei „Paid Search“ nur andere Such-Anzeigen übrig, etwa Microsoft Ads.
  if (excludesGoogleAds && (name === 'Paid Search' || name === 'Cross-network')) return 'Andere Such-Anzeigen';
  return CHANNEL_LABELS[name] ?? name;
}
