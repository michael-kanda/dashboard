// src/lib/greeting.ts
// Begrüßung im Dashboard-Kopf nach Tageszeit (Ortszeit des Browsers).

/** Zeitfenster ab Minute des Tages; das letzte gilt bis 5 Uhr früh. */
const GREETINGS: ReadonlyArray<{ from: number; text: string }> = [
  { from: 5 * 60, text: 'Guten Morgen' },
  { from: 9 * 60, text: 'Schönen Vormittag' },
  { from: 11 * 60 + 30, text: 'Mahlzeit' },
  { from: 13 * 60 + 30, text: 'Schönen Nachmittag' },
  { from: 17 * 60 + 30, text: 'Guten Abend' },
];

/** Gruß für eine Uhrzeit, etwa „Mahlzeit“ zwischen 11:30 und 13:30. */
export function greetingForTime(date: Date): string {
  const minute = date.getHours() * 60 + date.getMinutes();
  let text = GREETINGS[GREETINGS.length - 1].text; // nachts: Guten Abend
  for (const slot of GREETINGS) {
    if (minute >= slot.from) text = slot.text;
  }
  return text;
}
