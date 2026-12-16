// src/lib/tech-watch/view.ts
// Technik-Wächter: gespeicherte Prüfergebnisse → Auffälliges einzeln, Bestandenes in einer Sammelzeile.
// Ohne Datenbank und ohne @/-Importe, damit die Tests es direkt prüfen können.
import { STATUS_RANK, TECH_CHECK_KEYS, type TechCheckKey, type TechCheckStatus } from './checks.ts';
import type { StoredCheck } from './state.ts';

export type TechWatchTone = 'success' | 'warning' | 'danger' | 'neutral';

export interface TechWatchItem {
  key: TechCheckKey;
  tone: TechWatchTone;
  /** „Problem“, „Hinweis“, „Wird nachgeprüft“ oder „Nicht prüfbar“ */
  label: string;
  /** Was los ist, z. B. „SSL-Zertifikat läuft am 30.05.2026 ab (in 18 Tagen)“ */
  headline: string;
  /** Einordnung und was zu tun ist */
  text?: string;
  /** Betroffene Adressen, z. B. kaputte Top-Seiten */
  urls?: Array<{ url: string; label: string }>;
}

export type TechWatchView = (
  | { state: 'no_domain' }
  | { state: 'pending' }
  | {
    state: 'ready';
    tone: TechWatchTone;
    summary: string;
    /** z. B. „geprüft heute um 07:02 Uhr“ */
    checkedLabel: string;
    /** Nur Auffälliges, das Schlimmste zuerst */
    items: TechWatchItem[];
    /** Bestandene Prüfungen in fester Reihenfolge, z. B. „Website erreichbar“ */
    passed: string[];
  }
) & {
  /** E-Mail an den Kunden eingeschaltet (fehlt in der Demo) */
  alertsEnabled?: boolean;
};

const TITLES: Record<TechCheckKey, string> = {
  reachable: 'Erreichbarkeit',
  ssl: 'SSL-Zertifikat',
  robots: 'Google-Zugriff',
  noindex: 'Startseite bei Google',
  top_pages: 'Top-Seiten',
  tracking: 'Tracking',
};

const TONE_BY_STATUS: Record<TechCheckStatus, TechWatchTone> = {
  ok: 'success',
  hinweis: 'warning',
  verdacht: 'warning',
  problem: 'danger',
  blockiert: 'neutral',
  nicht_pruefbar: 'neutral',
};

const LABEL_BY_STATUS: Record<TechCheckStatus, string> = {
  ok: 'OK',
  hinweis: 'Hinweis',
  verdacht: 'Wird nachgeprüft',
  problem: 'Problem',
  blockiert: 'Nicht prüfbar',
  nicht_pruefbar: 'Nicht prüfbar',
};

/** Nicht eingerichtet: Die Zeile erscheint gar nicht erst. */
const HIDDEN_REASONS = new Set(['no_gsc', 'no_ga4']);

const BLOCKED_TEXT = 'Die Website sperrt automatische Abrufe, etwa über eine Firewall. Das ist kein Fehler der Website. Bei Bedarf kann der Webhoster unseren Abruf freigeben.';
const SUSPICION_TEXT = 'Erster Fehlversuch. Wir prüfen in Kürze erneut, bevor wir Alarm geben.';
const RETRY_TEXT = 'Wir versuchen es bei der nächsten Prüfung erneut.';
const ASK_HOSTER = 'Bitte Webhoster oder Webagentur informieren.';
const WARNING = 'Browser zeigen Besuchern eine Sicherheitswarnung.';
const RENEW_CERT = 'Bitte Zertifikat beim Webhoster umgehend verlängern lassen.';
const RELAUNCH = 'Bitte robots.txt von der Webagentur prüfen lassen. Das passiert häufig nach einem Relaunch.';

const VIENNA = 'Europe/Vienna';
const dayFormat = new Intl.DateTimeFormat('de-AT', { timeZone: VIENNA, day: '2-digit', month: '2-digit', year: 'numeric' });
const shortDayFormat = new Intl.DateTimeFormat('de-AT', { timeZone: VIENNA, day: '2-digit', month: '2-digit' });
const timeFormat = new Intl.DateTimeFormat('de-AT', { timeZone: VIENNA, hour: '2-digit', minute: '2-digit' });
const dayKeyFormat = new Intl.DateTimeFormat('en-CA', { timeZone: VIENNA, year: 'numeric', month: '2-digit', day: '2-digit' });

/** YYYY-MM-DD → 12.03.2027; ungültige Werte bleiben, wie sie sind. */
function formatIsoDay(value: unknown, short = false): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return String(value ?? '');
  const date = new Date(`${value}T12:00:00Z`);
  return (short ? shortDayFormat : dayFormat).format(date);
}

/** „heute um 07:02 Uhr“, „gestern um …“ oder „am 14.12. um …“, in Wiener Zeit. */
export function formatCheckedLabel(checkedAt: Date, now: Date): string {
  const time = `${timeFormat.format(checkedAt)} Uhr`;
  const day = dayKeyFormat.format(checkedAt);
  if (day === dayKeyFormat.format(now)) return `geprüft heute um ${time}`;
  if (day === dayKeyFormat.format(new Date(now.getTime() - 86_400_000))) return `geprüft gestern um ${time}`;
  return `geprüft am ${shortDayFormat.format(checkedAt)} um ${time}`;
}

function brokenUrls(details: Record<string, unknown>): Array<{ url: string; label: string }> {
  const broken = Array.isArray(details.broken) ? details.broken : [];
  return broken.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const { url, httpStatus } = entry as { url?: unknown; httpStatus?: unknown };
    if (typeof url !== 'string') return [];
    const label = httpStatus === 404 || httpStatus === 410 ? 'nicht gefunden' : typeof httpStatus === 'number' ? `Fehler ${httpStatus}` : 'Fehler';
    return [{ url, label }];
  });
}

/** Name einer Prüfung („SSL-Zertifikat“ …), etwa für „nicht prüfbar“. */
export function techCheckTitle(key: TechCheckKey): string {
  return TITLES[key];
}

/** Kurzform einer bestandenen Prüfung für die Sammelzeile, z. B. „Top-10-Seiten fehlerfrei“. */
export function techCheckPassedLabel(key: TechCheckKey, check: Pick<StoredCheck, 'details'>): string {
  switch (key) {
    case 'reachable': return 'Website erreichbar';
    case 'ssl': return 'SSL-Zertifikat gültig';
    case 'robots': return 'Google-Zugriff OK';
    case 'noindex': return 'Startseite auffindbar';
    case 'top_pages': {
      const checked = typeof check.details.checked === 'number' ? check.details.checked : 10;
      return checked === 1 ? 'Meistbesuchte Seite fehlerfrei' : `Top-${checked || 10}-Seiten fehlerfrei`;
    }
    case 'tracking': return 'Tracking aktiv';
  }
}

type Described = Pick<TechWatchItem, 'headline' | 'text' | 'urls'>;

/** Überschrift, Einordnung und betroffene Adressen zu einem Ergebnis; Widget und E-Mail nutzen dieselben Texte. */
export function describeTechCheck(key: TechCheckKey, check: StoredCheck): Described {
  const { status, reason, details } = check;
  if (status === 'ok') return { headline: techCheckPassedLabel(key, check) };
  if (status === 'blockiert') return { headline: `${TITLES[key]} nicht prüfbar`, text: BLOCKED_TEXT };

  switch (key) {
    case 'reachable': {
      if (status === 'nicht_pruefbar') return { headline: 'Erreichbarkeit konnte nicht geprüft werden', text: RETRY_TEXT };
      const headlines: Record<string, string> = {
        dns: 'Domain wird im Internet nicht gefunden',
        timeout: 'Website antwortet nicht',
        connection: 'Website nicht erreichbar',
        redirect_loop: 'Website leitet endlos weiter',
        http_error: `Website zeigt eine Fehlerseite${typeof details.httpStatus === 'number' ? ` (Fehler ${details.httpStatus})` : ''}`,
        error_page: 'Website zeigt eine Fehlermeldung statt Inhalt',
        empty_page: 'Startseite ist leer',
      };
      const headline = headlines[reason] ?? 'Website nicht erreichbar';
      if (status === 'verdacht') return { headline, text: SUSPICION_TEXT };
      if (reason === 'dns') return { headline, text: 'Bitte beim Webhoster prüfen lassen, ob die Domain bezahlt und richtig eingestellt ist.' };
      if (reason === 'redirect_loop') return { headline, text: `Besucher sehen eine Fehlermeldung. ${ASK_HOSTER}` };
      return { headline, text: ASK_HOSTER };
    }

    case 'ssl': {
      if (status === 'nicht_pruefbar') return { headline: 'SSL-Zertifikat konnte nicht geprüft werden', text: RETRY_TEXT };
      const date = formatIsoDay(details.validTo);
      const days = typeof details.daysLeft === 'number' ? ` (in ${details.daysLeft} ${details.daysLeft === 1 ? 'Tag' : 'Tagen'})` : '';
      if (status === 'hinweis') {
        return {
          headline: `SSL-Zertifikat läuft am ${date} ab${days}`,
          text: 'Die übliche automatische Erneuerung (30 Tage vor Ablauf) ist bislang ausgeblieben. Bitte automatische Verlängerung beim Webhoster prüfen lassen.',
        };
      }
      switch (reason) {
        case 'expiring': return { headline: `SSL-Zertifikat läuft am ${date} ab${days}`, text: `Danach zeigen Browser Besuchern eine Sicherheitswarnung. ${RENEW_CERT}` };
        case 'expired': return { headline: 'SSL-Zertifikat ist abgelaufen', text: `${WARNING} ${RENEW_CERT}` };
        case 'hostname': return { headline: 'SSL-Zertifikat passt nicht zur Domain', text: `${WARNING} Bitte beim Webhoster ein Zertifikat für diese Domain einrichten lassen.` };
        case 'no_https': return { headline: 'Website ist nicht verschlüsselt (kein HTTPS)', text: 'Browser kennzeichnen sie als „nicht sicher“. Bitte beim Webhoster ein SSL-Zertifikat einrichten lassen, meist kostenlos.' };
        default: return { headline: 'SSL-Zertifikat ist ungültig', text: `${WARNING} Bitte beim Webhoster ein gültiges Zertifikat einrichten lassen.` };
      }
    }

    case 'robots': {
      if (status === 'nicht_pruefbar') return { headline: 'Google-Zugriff konnte nicht geprüft werden', text: RETRY_TEXT };
      if (reason === 'server_error') {
        return { headline: 'robots.txt liefert einen Serverfehler', text: 'Google liest die Website dann vorerst nicht. Bitte Webhoster informieren.' };
      }
      if (reason === 'blocks_homepage') return { headline: 'robots.txt sperrt Google für die Startseite aus', text: RELAUNCH };
      return { headline: 'robots.txt sperrt Google aus', text: `Neue Inhalte erscheinen nicht mehr in der Suche. ${RELAUNCH}` };
    }

    case 'noindex': {
      if (status === 'nicht_pruefbar') return { headline: 'Startseite konnte nicht geprüft werden', text: RETRY_TEXT };
      return {
        headline: 'Startseite für Google gesperrt (noindex)',
        text: reason === 'header'
          ? 'Sie verschwindet aus der Suche. Die Sperre kommt vom Server (X-Robots-Tag). Bitte Webagentur oder Webhoster informieren.'
          : 'Sie verschwindet aus der Suche. In WordPress: Einstellungen → Lesen → „Suchmaschinen davon abhalten …“ deaktivieren. Sonst Webagentur informieren.',
      };
    }

    case 'top_pages': {
      if (status === 'nicht_pruefbar') {
        return reason === 'site_down'
          ? { headline: 'Top-Seiten nicht geprüft', text: 'Die Website war nicht erreichbar.' }
          : { headline: 'Top-Seiten konnten nicht geprüft werden', text: RETRY_TEXT };
      }
      const urls = brokenUrls(details);
      const count = urls.length || 1;
      const checked = typeof details.checked === 'number' && details.checked >= count ? details.checked : null;
      const headline = `${count}${checked ? ` von ${checked}` : ''} Top-Seiten ${count === 1 ? 'liefert' : 'liefern'} einen Fehler`;
      if (status === 'verdacht') return { headline, text: SUSPICION_TEXT, urls };
      return { headline, text: 'Bitte Seite wiederherstellen oder auf eine passende Seite weiterleiten lassen.', urls };
    }

    case 'tracking': {
      if (status === 'nicht_pruefbar') {
        return reason === 'no_data'
          ? { headline: 'Tracking noch nicht prüfbar', text: 'Es gibt noch zu wenige Daten.' }
          : { headline: 'Tracking konnte nicht geprüft werden', text: RETRY_TEXT };
      }
      const since = formatIsoDay(details.since, true);
      const noTag = details.googleTagFound === false ? ' Auf der Startseite fehlt der Google-Tag.' : '';
      return {
        headline: `Tracking zählt seit ${since} keine Besucher`,
        text: `Besucher kommen weiterhin über Google.${noTag} Häufige Ursache: Änderung an Website oder Cookie-Banner. Bitte von der Webagentur prüfen lassen.`,
      };
    }
  }
}

function summarize(items: TechWatchItem[], passedCount: number): { tone: TechWatchTone; summary: string } {
  const problems = items.filter((item) => item.tone === 'danger').length;
  const hints = items.filter((item) => item.tone === 'warning').length;
  if (problems > 0) return { tone: 'danger', summary: problems === 1 ? '1 Problem gefunden' : `${problems} Probleme gefunden` };
  if (hints > 0) return { tone: 'warning', summary: hints === 1 ? '1 Hinweis' : `${hints} Hinweise` };
  if (passedCount > 0) return { tone: 'success', summary: 'Alles in Ordnung' };
  return { tone: 'neutral', summary: 'Nicht prüfbar' };
}

export function buildTechWatchView(input: {
  domain: string | null | undefined;
  checks: Map<TechCheckKey, StoredCheck>;
  now: Date;
}): TechWatchView {
  if (!input.domain?.trim()) return { state: 'no_domain' };
  if (input.checks.size === 0) return { state: 'pending' };

  // Schlimmstes zuerst, sonst in der festen Reihenfolge der Prüfungen
  const entries = TECH_CHECK_KEYS
    .map((key, index) => ({ key, index, check: input.checks.get(key) }))
    .filter((entry): entry is { key: TechCheckKey; index: number; check: StoredCheck } =>
      Boolean(entry.check) && !HIDDEN_REASONS.has(entry.check!.reason))
    .sort((a, b) => STATUS_RANK[b.check.status] - STATUS_RANK[a.check.status] || a.index - b.index);

  const items: TechWatchItem[] = entries
    .filter(({ check }) => check.status !== 'ok')
    .map(({ key, check }) => ({
      key,
      tone: TONE_BY_STATUS[check.status],
      label: LABEL_BY_STATUS[check.status],
      ...describeTechCheck(key, check),
    }));
  const passed = entries
    .filter(({ check }) => check.status === 'ok')
    .sort((a, b) => a.index - b.index)
    .map(({ key, check }) => techCheckPassedLabel(key, check));
  const checkedAt = new Date(Math.max(...entries.map(({ check }) => check.checkedAt.getTime())));
  return {
    state: 'ready',
    ...summarize(items, passed.length),
    checkedLabel: entries.length > 0 ? formatCheckedLabel(checkedAt, input.now) : '',
    items,
    passed,
  };
}
