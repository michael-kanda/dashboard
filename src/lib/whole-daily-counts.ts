// src/lib/whole-daily-counts.ts
// Ganze Abschlüsse pro Tag für Kalender und Verlauf.

/**
 * Macht aus Tageswerten mit Bruchteilen ganze Zahlen, ohne die Summe zu verändern. Google Ads verteilt
 * einen Abschluss auf mehrere Anzeigen-Klicks und bucht jeden Teil am Tag des Klicks (etwa 0,33 und
 * 0,67). Gezählt wird der Reihe nach: Ein Tag bekommt einen ganzen Abschluss, sobald die laufende
 * Summe ihn erreicht. Die Summe aller Tage ist die gerundete Summe der Bruchteile.
 */
export function wholeDailyCounts(byDate: Record<string, number>): Record<string, number> {
  const result: Record<string, number> = {};
  let sum = 0;
  let shown = 0;
  for (const date of Object.keys(byDate).sort()) {
    const value = byDate[date];
    if (!(value > 0)) continue;
    sum += value;
    // Kleine Toleranz: 0,333336 + 0,666664 ergibt in Gleitkomma nicht immer genau 1
    const whole = Math.round(sum + 1e-6) - shown;
    shown += whole;
    if (whole > 0) result[date] = whole;
  }
  return result;
}
