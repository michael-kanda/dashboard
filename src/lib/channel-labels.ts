// Deutsche Namen der GA4-Kanäle (Default Channel Group) für Laien. Genutzt von „Abschlüsse & Anfragen“
// und der Aufteilung „Zum ersten Mal gekommen über“ in der Kachel Neue Besucher.
const CHANNEL_LABELS: Record<string, string> = {
  'Organic Search': 'Google & Suche',
  'Paid Search': 'Google Ads',
  Direct: 'Direkt',
  Referral: 'Andere Websites',
  'Organic Social': 'Social Media',
  'Paid Social': 'Social-Anzeigen',
  'AI Assistant': 'KI-Assistenten',
  Email: 'E-Mail',
  'Organic Maps': 'Google Maps',
  'Organic Shopping': 'Shopping',
  'Paid Shopping': 'Shopping-Anzeigen',
  Display: 'Banner-Werbung',
  'Cross-network': 'Google Ads',
  Unassigned: 'Nicht zuordenbar',
};

/** Deutscher Name eines GA4-Kanals; Unbekanntes bleibt wie geliefert. */
export function channelLabel(name: string, excludesGoogleAds = false): string {
  // Ohne Google-Anzeigen bleiben bei „Paid Search“ nur andere Such-Anzeigen übrig, etwa Microsoft Ads.
  if (excludesGoogleAds && (name === 'Paid Search' || name === 'Cross-network')) return 'Andere Such-Anzeigen';
  return CHANNEL_LABELS[name] ?? name;
}
