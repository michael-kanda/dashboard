// src/app/demo-anwalt/demo-fragen-kreislauf.ts
// Fiktiver Fragen-Kreislauf der öffentlichen Demo: offene Chat-Fragen aus Charlotte,
// abgeglichen mit Suchanfragen aus der Search Console, bis zur Wirkung der neuen Seite.
// Die Chat-Fragen passen zu den Beispielfragen in demo-charlotte.ts.
import type { FragenKreislaufData } from '@/lib/charlotte/types';
import { DEMO_DAYS, DEMO_START } from './demo-extras';

const DAY = 24 * 60 * 60 * 1000;
const DEMO_END = DEMO_START + (DEMO_DAYS - 1) * DAY;
const daysBeforeEnd = (n: number) => new Date(DEMO_END - n * DAY).toISOString().slice(0, 10);

export const DEMO_FRAGEN_KREISLAUF: FragenKreislaufData = {
  days: 30,
  summary:
    'Drei Themen fragen Besucher im Chat und suchen sie bei Google, aber Ihre Website beantwortet sie nicht. ' +
    'Am meisten bringt eine Seite zur Verfahrenshilfe bei Kündigungsanfechtung. ' +
    'Die Seite zur Scheidungsdauer wirkt: Die Frage kommt im Chat um zwei Drittel seltener.',
  topics: [
    {
      id: 'verfahrenshilfe',
      title: 'Verfahrenshilfe bei Kündigungsanfechtung',
      chatQuote: 'Gibt es Verfahrenshilfe für eine Kündigungsanfechtung?',
      chatCount: 5,
      google: { query: 'verfahrenshilfe kündigung anfechten', impressions: 410, position: 31 },
      page: { label: 'keine passende Seite', state: 'keine' },
      potential: 'hoch',
      stage: 'erkannt',
      brief: {
        keyword: 'verfahrenshilfe kündigungsanfechtung',
        url: '/arbeitsrecht/kuendigung/verfahrenshilfe/',
        chatQuestions: [
          'Gibt es Verfahrenshilfe für eine Kündigungsanfechtung?',
          'Muss ich die Anfechtung selbst bezahlen?',
          'Zahlt die AK den Anwalt?',
        ],
        queries: ['verfahrenshilfe kündigung anfechten', 'kündigungsanfechtung kosten', 'kündigung anfechten anwalt kosten wien'],
      },
    },
    {
      id: 'erstberatung',
      title: 'Kosten der Erstberatung im Arbeitsrecht',
      chatQuote: 'Was kostet eine Erstberatung im Arbeitsrecht?',
      chatCount: 9,
      google: { query: 'erstberatung arbeitsrecht kosten', impressions: 380, position: 18 },
      page: { label: '/kosten beantwortet es nur allgemein', state: 'teilweise' },
      potential: 'hoch',
      stage: 'erkannt',
      brief: {
        keyword: 'erstberatung arbeitsrecht kosten',
        url: '/kosten/ (Abschnitt Arbeitsrecht ergänzen)',
        chatQuestions: ['Was kostet eine Erstberatung im Arbeitsrecht?', 'Wie hoch ist Ihr Stundensatz?'],
        queries: ['erstberatung arbeitsrecht kosten', 'anwalt arbeitsrecht erstberatung wien'],
      },
    },
    {
      id: 'niederoesterreich',
      title: 'Fälle aus Niederösterreich',
      chatQuote: 'Übernehmen Sie auch Fälle aus Niederösterreich?',
      chatCount: 7,
      google: { query: 'anwalt arbeitsrecht st. pölten', impressions: 260, position: 42 },
      page: { label: 'keine passende Seite', state: 'keine' },
      potential: 'mittel',
      stage: 'erkannt',
      brief: {
        keyword: 'anwalt arbeitsrecht niederösterreich',
        url: '/arbeitsrecht/niederoesterreich/',
        chatQuestions: ['Übernehmen Sie auch Fälle aus Niederösterreich?'],
        queries: ['anwalt arbeitsrecht st. pölten', 'arbeitsrecht anwalt niederösterreich'],
      },
    },
    {
      id: 'samstag',
      title: 'Termine am Samstag',
      chatQuote: 'Kann ich einen Termin am Samstag bekommen?',
      chatCount: 6,
      page: { label: 'keine eigene Seite nötig', state: 'unnoetig' },
      potential: 'kurz',
      stage: 'erkannt',
    },
    {
      id: 'lohn',
      title: 'Arbeitgeber zahlt den Lohn nicht',
      chatQuote: 'Was tun, wenn der Arbeitgeber den Lohn nicht zahlt?',
      chatCount: 3,
      google: { query: 'arbeitgeber zahlt lohn nicht', impressions: 1240, position: 27 },
      page: { label: 'Entwurf liegt zur Freigabe bereit', state: 'neu' },
      potential: 'hoch',
      stage: 'beauftragt',
      draft: { title: 'Lohn nicht bezahlt: Ihre Rechte', since: daysBeforeEnd(3) },
    },
    {
      id: 'englisch',
      title: 'Beratung auf Englisch',
      chatQuote: 'Beraten Sie auch auf Englisch?',
      chatCount: 4,
      google: { query: 'english speaking lawyer vienna', impressions: 690, position: 38 },
      page: { label: '/en/', state: 'neu' },
      potential: 'mittel',
      stage: 'online',
      online: { since: daysBeforeEnd(10), indexedSince: daysBeforeEnd(7), firstResultsAt: daysBeforeEnd(-4) },
    },
    {
      id: 'scheidung',
      title: 'Dauer einer einvernehmlichen Scheidung',
      chatQuote: 'Wie lange dauert eine einvernehmliche Scheidung?',
      chatCount: 4,
      google: { query: 'einvernehmliche scheidung dauer', impressions: 1820, position: 6.4 },
      page: { label: '/familienrecht/scheidung/dauer/', state: 'neu' },
      potential: 'hoch',
      stage: 'wirkung',
      effect: {
        since: daysBeforeEnd(75),
        siteTrendPercent: -3,
        rows: [
          { label: 'Fragen im Chat ohne Antwort', before: '11', after: '4', change: '−64 %' },
          { label: 'Klicks aus Google', before: '0', after: '38', change: 'neu' },
          { label: 'Position bei Google', before: '26', after: '6,4', change: '+19,6' },
          { label: 'Anfragen über die Seite', before: '–', after: '5', change: 'neu' },
        ],
      },
    },
  ],
};
