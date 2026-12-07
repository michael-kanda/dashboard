// src/app/(app)/demo-anwalt/demo-fragen-kreislauf.ts
// Fiktive Daten für das Widget „Was Ihre Kunden wissen wollen“ in der öffentlichen Demo: offene Chat-Fragen aus
// Charlotte, abgeglichen mit Suchanfragen aus der Search Console, mit Empfehlung und gemessener Wirkung.
// Die Chat-Fragen und ihre Anzahl passen zu den Beispielfragen in demo-charlotte.ts; die Empfehlungen
// folgen denselben Regeln wie im echten Widget (recommend in src/lib/fragen-kreislauf/logic.ts).
import type { FragenKreislaufData, FragenKreislaufTopic } from '@/lib/fragen-kreislauf/types';
import { buildSummary, firstResultsAt, sortTopics } from '@/lib/fragen-kreislauf/logic';
import { DEMO_DAYS, DEMO_START } from './demo-extras';

const DAY = 24 * 60 * 60 * 1000;
const DEMO_END = DEMO_START + (DEMO_DAYS - 1) * DAY;
const daysBeforeEnd = (n: number) => new Date(DEMO_END - n * DAY).toISOString().slice(0, 10);

const LOHN_SINCE = daysBeforeEnd(10);

const topics: FragenKreislaufTopic[] = [
  {
    id: 'erstberatung',
    title: 'Kosten der Erstberatung',
    chatQuote: 'Was kostet eine Erstberatung im Arbeitsrecht?',
    chatCount: 9,
    googleImpressions: 380,
    category: 'website',
    advice:
      'Ergänzen Sie die Antwort auf Ihrer Seite /kosten/. Über Google kommen schon Menschen mit dieser Frage dorthin, finden die Antwort aber nicht.',
    stage: 'offen',
    examples: {
      chatQuestions: ['Was kostet eine Erstberatung im Arbeitsrecht?', 'Wie hoch ist Ihr Stundensatz?'],
      queries: ['erstberatung arbeitsrecht kosten', 'anwalt arbeitsrecht erstberatung wien'],
    },
  },
  {
    id: 'verfahrenshilfe',
    title: 'Verfahrenshilfe bei Kündigungsanfechtung',
    chatQuote: 'Gibt es Verfahrenshilfe für eine Kündigungsanfechtung?',
    chatCount: 5,
    googleImpressions: 410,
    category: 'seite',
    advice: 'Viele Menschen suchen danach bei Google, finden Sie aber nicht. Eine eigene Seite zu diesem Thema kann Ihnen neue Anfragen bringen.',
    stage: 'offen',
    examples: {
      chatQuestions: ['Gibt es Verfahrenshilfe für eine Kündigungsanfechtung?', 'Muss ich die Anfechtung selbst bezahlen?', 'Zahlt die AK den Anwalt?'],
      queries: ['verfahrenshilfe kündigung anfechten', 'kündigungsanfechtung kosten', 'kündigung anfechten anwalt kosten wien'],
    },
  },
  {
    id: 'niederoesterreich',
    title: 'Fälle aus Niederösterreich',
    chatQuote: 'Übernehmen Sie auch Fälle aus Niederösterreich?',
    chatCount: 7,
    googleImpressions: 260,
    category: 'angebot',
    advice:
      'Kunden aus Niederösterreich fragen, ob Sie auch sie vertreten. Überlegen Sie, ob Sie das anbieten. Wenn ja, sagen Sie es auf der Kontaktseite. Bei Google wird auch danach gesucht: Bieten Sie es an, lohnt sich eine eigene Seite dazu.',
    stage: 'offen',
    examples: {
      chatQuestions: ['Übernehmen Sie auch Fälle aus Niederösterreich?'],
      queries: ['anwalt arbeitsrecht st. pölten', 'arbeitsrecht anwalt niederösterreich'],
    },
  },
  {
    id: 'samstag',
    title: 'Termine am Samstag',
    chatQuote: 'Kann ich einen Termin am Samstag bekommen?',
    chatCount: 6,
    googleImpressions: 0,
    category: 'angebot',
    advice: 'Kunden wünschen sich Termine am Samstag. Überlegen Sie, ob Sie das anbieten können. Wenn ja, schreiben Sie es auf die Kontaktseite.',
    stage: 'offen',
  },
  {
    id: 'englisch',
    title: 'Beratung auf Englisch',
    chatQuote: 'Beraten Sie auch auf Englisch?',
    chatCount: 4,
    googleImpressions: 690,
    category: 'chatbot',
    advice: 'Die Antwort steht schon auf Ihrer Seite /en/, aber der Chatbot kennt sie nicht. Ergänzen Sie die Antwort im Wissen Ihres Chatbots.',
    stage: 'offen',
    examples: { chatQuestions: [], queries: ['english speaking lawyer vienna', 'employment lawyer vienna english'] },
  },
  {
    id: 'lohn',
    title: 'Arbeitgeber zahlt den Lohn nicht',
    chatQuote: 'Was tun, wenn der Arbeitgeber den Lohn nicht zahlt?',
    chatCount: 3,
    googleImpressions: 1240,
    category: 'seite',
    advice: 'Viele Menschen suchen danach bei Google, finden Sie aber nicht. Eine eigene Seite zu diesem Thema kann Ihnen neue Anfragen bringen.',
    stage: 'umgesetzt',
    implemented: { since: LOHN_SINCE, firstResultsAt: firstResultsAt(LOHN_SINCE) },
  },
  {
    id: 'scheidung',
    title: 'Dauer einer einvernehmlichen Scheidung',
    chatQuote: 'Wie lange dauert eine einvernehmliche Scheidung?',
    chatCount: 4,
    googleImpressions: 1820,
    category: 'seite',
    advice: 'Viele Menschen suchen danach bei Google, finden Sie aber nicht. Eine eigene Seite zu diesem Thema kann Ihnen neue Anfragen bringen.',
    stage: 'wirkung',
    effect: {
      since: daysBeforeEnd(75),
      siteTrendPercent: -3,
      stats: [
        { label: 'Fragen im Chat dazu', before: 11, after: 4, note: '64 % seltener gefragt', good: true },
        { label: 'Besucher von Google', before: 0, after: 38, note: 'neu dazugekommen', good: true },
      ],
    },
  },
  {
    id: 'parken',
    title: 'Parken bei der Kanzlei',
    chatQuote: 'Wo kann ich in der Nähe der Kanzlei parken?',
    chatCount: 2,
    googleImpressions: 0,
    category: 'website',
    advice: 'Beschreiben Sie auf der Kontaktseite, wo man in der Nähe parken kann oder welche Öffis halten.',
    stage: 'ausgeblendet',
  },
];

const sorted = sortTopics(topics);

export const DEMO_FRAGEN_KREISLAUF: FragenKreislaufData = {
  days: 30,
  summary: buildSummary(sorted),
  topics: sorted,
  canHandOver: false,
  demoToday: daysBeforeEnd(0),
};
