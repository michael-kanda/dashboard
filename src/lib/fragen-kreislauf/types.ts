// src/lib/fragen-kreislauf/types.ts
// Fragen-Kreislauf: offene Chat-Fragen (Charlotte) × Suchanfragen (Search Console) → neue Seite → Wirkung.
// Nur Typen; die Rechenlogik steht in logic.ts, Datenbank und Netz in repository.ts und service.ts.

/** Stand eines Themas, wie das Widget ihn zeigt */
export type FragenKreislaufStage = 'erkannt' | 'beauftragt' | 'online' | 'wirkung';

/** Gespeicherter Stand; „erledigt“ blendet ein Thema aus (z. B. kurz beantwortet oder nicht relevant). */
export type FragenKreislaufStoredStage = FragenKreislaufStage | 'erledigt';

export type FragenKreislaufPotential = 'hoch' | 'mittel' | 'kurz';

/** Warum ein Thema keine eigene Seite braucht */
export type FragenKreislaufKurzReason = 'kaum-gesucht' | 'seite-vorhanden';

export type FragenKreislaufPageState = 'keine' | 'teilweise' | 'neu' | 'unnoetig';

export interface FragenKreislaufEffectRow {
  label: string;
  before: string;
  after: string;
  change: string;
  /** Veränderung in die gewünschte Richtung */
  good: boolean;
}

export interface FragenKreislaufEffect {
  since: string;
  rows: FragenKreislaufEffectRow[];
  /** Veränderung der Klicks aller übrigen Seiten im selben Zeitraum, in Prozent; null ohne Vergleichswerte */
  siteTrendPercent: number | null;
}

export interface FragenKreislaufTopic {
  id: string;
  title: string;
  /** Häufigste Formulierung im Chat, wörtlich (von Charlotte maskiert) */
  chatQuote: string;
  /** So oft in den letzten 30 Tagen ohne (hilfreiche) Antwort gefragt */
  chatCount: number;
  google?: { query: string; impressions: number; position: number };
  page: { label: string; state: FragenKreislaufPageState };
  potential: FragenKreislaufPotential;
  kurzReason?: FragenKreislaufKurzReason;
  stage: FragenKreislaufStage;
  /** Vorschlag für die neue Seite (nur bei Stufe „erkannt“ mit Suchvolumen) */
  brief?: { keyword: string; url: string; chatQuestions: string[]; queries: string[] };
  /** Stufe „beauftragt“: wann übergeben wurde */
  handedOverAt?: string;
  /** Stufe „beauftragt“: Entwurf in der Landingpage-Freigabe */
  draft?: { title: string; since: string };
  /** Zugeordnete Landingpage aus der Freigabe */
  landingpageId?: number | null;
  /** Stufe „online“: Veröffentlichung, Indexierung und ab wann es erste Werte gibt */
  online?: { since: string; indexedSince?: string; firstResultsAt: string };
  /** Stufe „wirkung“: je 30 Tage vor und nach der Veröffentlichung */
  effect?: FragenKreislaufEffect;
}

export interface FragenKreislaufData {
  days: number;
  /** Einordnung in einem bis drei Sätzen */
  summary: string;
  topics: FragenKreislaufTopic[];
}

/** Landingpages des Projekts, die ein Admin einem beauftragten Thema zuordnen kann */
export interface FragenKreislaufLandingpageOption {
  id: number;
  url: string;
  title: string;
  status: string;
}

export type FragenKreislaufResponse =
  | {
      status: 'available';
      data: FragenKreislaufData;
      analyzedAt: string | null;
      /** Ein neuer Abgleich läuft im Hintergrund */
      refreshing: boolean;
      /** Nur für Admins */
      landingpages?: FragenKreislaufLandingpageOption[];
    }
  | { status: 'unavailable'; message: string };

export type FragenKreislaufAction =
  | { action: 'handover'; topicId: string }
  | { action: 'dismiss'; topicId: string }
  | { action: 'restore'; topicId: string }
  | { action: 'link'; topicId: string; landingpageId: number | null }
  | { action: 'publish'; topicId: string; publishedAt: string | null };
