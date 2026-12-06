// src/app/(app)/demo-anwalt/demo-charlotte.ts
// Fiktive Charlotte-Daten der öffentlichen Demo (Chatbot auf der Kanzlei-Website).
// Charlotte läuft dort seit Anfang November 2025; davor gibt es keine Zahlen.
// Deterministisch: Wochentag und Tagesindex bestimmen die Werte, keine Zufallszahlen.
import type { CharlotteDashboardData, CharlotteQuestions } from '@/lib/charlotte/types';
import { DEMO_DAYS, DEMO_START } from './demo-extras';
import { DEMO_FRAGEN_KREISLAUF } from './demo-fragen-kreislauf';

const DAY = 24 * 60 * 60 * 1000;
const DEMO_END = DEMO_START + (DEMO_DAYS - 1) * DAY;
const CHARLOTTE_LIVE_SINCE = Date.UTC(2025, 10, 3);
const isoDate = (time: number) => new Date(time).toISOString().slice(0, 10);
const daysBeforeEnd = (n: number) => `${isoDate(DEMO_END - n * DAY)}T10:00:00.000Z`;

// Wochentag-Faktor: Mo–Do mehr Fragen, Wochenende ruhig
const WEEKDAY = [0.45, 1.15, 1.1, 1.05, 1.0, 0.85, 0.4];

const DEMO_QUESTIONS: CharlotteQuestions = {
  days: 30,
  unanswered: {
    total: 41,
    groups: [
      { text: 'Was kostet eine Erstberatung im Arbeitsrecht?', count: 9, lastAt: daysBeforeEnd(1), pages: ['/arbeitsrecht', '/kosten'] },
      { text: 'Übernehmen Sie auch Fälle aus Niederösterreich?', count: 7, lastAt: daysBeforeEnd(2), pages: ['/kontakt'] },
      { text: 'Kann ich einen Termin am Samstag bekommen?', count: 6, lastAt: daysBeforeEnd(0), pages: ['/kontakt'] },
      { text: 'Gibt es Verfahrenshilfe für eine Kündigungsanfechtung?', count: 5, lastAt: daysBeforeEnd(4), pages: ['/arbeitsrecht'] },
      { text: 'Beraten Sie auch auf Englisch?', count: 4, lastAt: daysBeforeEnd(6), pages: ['/'] },
      { text: 'Wie lange dauert eine einvernehmliche Scheidung?', count: 4, lastAt: daysBeforeEnd(3), pages: ['/familienrecht'] },
      { text: 'Was tun, wenn der Arbeitgeber den Lohn nicht zahlt?', count: 3, lastAt: daysBeforeEnd(9), pages: ['/arbeitsrecht'] },
      { text: 'Kann ich Unterlagen vorab per [E-Mail] schicken?', count: 3, lastAt: daysBeforeEnd(5), pages: ['/kontakt'] },
    ],
  },
  unhelpful: {
    total: 6,
    groups: [
      { text: 'Wie hoch ist Ihr Stundensatz?', count: 3, lastAt: daysBeforeEnd(2), pages: ['/kosten'] },
      { text: 'Wo kann ich in der Nähe der Kanzlei parken?', count: 2, lastAt: daysBeforeEnd(7), pages: ['/kontakt'] },
      { text: 'Muss ich zur Erstberatung persönlich kommen?', count: 1, lastAt: daysBeforeEnd(11), pages: ['/'] },
    ],
  },
};

/** Charlotte-Teil der Demo für einen Zeitraum mit `days` Tagen, der am letzten Demotag endet. */
export function buildDemoCharlotte(days: number): CharlotteDashboardData {
  const daily = Array.from({ length: days }, (_, i) => {
    const time = DEMO_END - (days - 1 - i) * DAY;
    if (time < CHARLOTTE_LIVE_SINCE) return { date: isoDate(time), messages: 0, answered: 0, noContext: 0 };
    // langsam wachsend seit dem Start, leichte Wellen über den Tagesindex
    const weeks = (time - CHARLOTTE_LIVE_SINCE) / (7 * DAY);
    const base = (9 + Math.min(weeks, 26) * 0.35) * WEEKDAY[new Date(time).getUTCDay()];
    const messages = Math.max(0, Math.round(base + ((i * 7) % 5) - 2));
    const noContext = Math.round(messages * (0.09 + ((i * 3) % 4) * 0.015));
    const smalltalk = Math.round(messages * 0.08);
    return { date: isoDate(time), messages, answered: Math.max(0, messages - noContext - smalltalk), noContext };
  });
  const sum = (key: 'messages' | 'answered' | 'noContext') => daily.reduce((total, row) => total + row[key], 0);
  const answered = sum('answered');
  const noContext = sum('noContext');
  const messages = sum('messages');
  // Die Fragenliste gilt für die letzten 30 Tage: in der 30-Tage-Ansicht dieselbe Zahl wie die Kachel
  const last30 = daily.slice(-30);
  const questions: CharlotteQuestions = {
    ...DEMO_QUESTIONS,
    unanswered: { ...DEMO_QUESTIONS.unanswered, total: last30.reduce((total, row) => total + row.noContext, 0) },
    unhelpful: { ...DEMO_QUESTIONS.unhelpful, total: Math.round(last30.reduce((total, row) => total + row.answered, 0) * 0.03) },
  };
  return {
    status: 'available',
    tenantId: 'kanzlei-demo',
    botName: 'Kanzlei Demo',
    feedbackEnabled: true,
    totals: {
      messages,
      answered,
      noContext,
      conversations: Math.round(messages / 2.6),
      helpful: Math.round(answered * 0.21),
      unhelpful: Math.round(answered * 0.03),
      answeredRate: answered + noContext ? Math.round((answered / (answered + noContext)) * 1000) / 10 : null,
    },
    daily,
    fetchedAt: `${isoDate(DEMO_END + DAY)}T06:00:00.000Z`,
    demoQuestions: questions,
    demoFragenKreislauf: DEMO_FRAGEN_KREISLAUF,
  };
}
