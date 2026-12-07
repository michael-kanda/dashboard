// src/lib/fragen-kreislauf/types.ts
// Widget „Was Ihre Kunden wissen wollen“ (Fragen-Kreislauf): offene Chat-Fragen (Charlotte) × Suchanfragen
// (Search Console) → Empfehlung in Alltagssprache → „Habe ich umgesetzt“ → Vorher-nachher-Vergleich.
// Gebaut für KMUs ohne Betreuung; die Übergabe an eine Betreuung gibt es nur, wenn eine zugewiesen ist.
// Nur Typen; die Rechenlogik steht in logic.ts, Datenbank und Netz in repository.ts und service.ts.

/** Stand eines Themas, wie das Widget ihn zeigt */
export type FragenKreislaufStage = 'offen' | 'umgesetzt' | 'wirkung' | 'ausgeblendet';

/**
 * Gespeicherter Stand (Migration 022): 'erkannt' = offen, 'online' = umgesetzt, 'wirkung', 'erledigt' = ausgeblendet.
 * 'beauftragt' stammt aus der ersten Fassung und gilt als offen.
 */
export type FragenKreislaufStoredStage = 'erkannt' | 'beauftragt' | 'online' | 'wirkung' | 'erledigt';

/** Einordnung der KI: betrifft die Frage das Angebot oder eine Information? */
export type FragenKreislaufAskKind = 'angebot' | 'info';

/** Empfehlung, wie das Widget sie zeigt */
export type FragenKreislaufCategory = 'angebot' | 'website' | 'seite' | 'chatbot';

export interface FragenKreislaufEffectStat {
  label: string;
  before: number;
  after: number;
  /** Ein Satz zur Veränderung, z. B. „mehr als doppelt so viele“ */
  note: string;
  /** Veränderung in die gewünschte Richtung */
  good: boolean;
}

export interface FragenKreislaufEffect {
  /** Tag von „Habe ich umgesetzt“ */
  since: string;
  stats: FragenKreislaufEffectStat[];
  /** Veränderung der Google-Besucher der übrigen Website im selben Zeitraum, in Prozent; null ohne Vergleichswerte */
  siteTrendPercent: number | null;
}

export interface FragenKreislaufTopic {
  id: string;
  title: string;
  /** Häufigste Formulierung im Chat, wörtlich (von Charlotte maskiert) */
  chatQuote: string;
  /** So oft in den letzten 30 Tagen ohne (hilfreiche) Antwort gefragt */
  chatCount: number;
  /** Suchen bei Google pro Monat (Einblendungen der passenden Suchanfragen in 28 Tagen); 0 = kaum gesucht */
  googleImpressions: number;
  category: FragenKreislaufCategory;
  /** Ein bis zwei Sätze, was zu tun ist */
  advice: string;
  stage: FragenKreislaufStage;
  /** Wörtliche Fragen und Suchanfragen, für „Mehr anzeigen“ */
  examples?: { chatQuestions: string[]; queries: string[] };
  /** Übergabe an die Betreuung (nur Projekte mit zugewiesener Betreuung) */
  handedOverAt?: string;
  /** Stand „umgesetzt“: Tag von „Habe ich umgesetzt“ und ab wann es Vorher-nachher-Werte gibt */
  implemented?: { since: string; firstResultsAt: string };
  /** Stand „wirkung“ */
  effect?: FragenKreislaufEffect;
}

export interface FragenKreislaufData {
  days: number;
  /** Einordnung in einem bis zwei Sätzen */
  summary: string;
  topics: FragenKreislaufTopic[];
  /** Für dieses Projekt ist eine Betreuung zugewiesen: Übergabe möglich */
  canHandOver?: boolean;
  /** Nur Demo: Stichtag, der bei „Habe ich umgesetzt“ als heute gilt */
  demoToday?: string;
}

export type FragenKreislaufResponse =
  | {
      status: 'available';
      data: FragenKreislaufData;
      analyzedAt: string | null;
      /** Ein neuer Abgleich läuft im Hintergrund */
      refreshing: boolean;
    }
  | { status: 'unavailable'; message: string };

export type FragenKreislaufAction =
  | { action: 'implemented'; topicId: string }
  | { action: 'reopen'; topicId: string }
  | { action: 'dismiss'; topicId: string }
  | { action: 'restore'; topicId: string }
  | { action: 'handover'; topicId: string };
