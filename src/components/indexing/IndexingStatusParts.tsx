'use client';
// src/components/indexing/IndexingStatusParts.tsx
// Bausteine des Indexierungs-Widgets: Formatierung, Status-Badge, Hinweise, URL-Tabelle.
import { CATEGORY_LABELS } from '@/lib/indexing-status-constants';
import type { IndexingStatusRow, ProjectIndexingStatus } from '@/lib/indexing-status';
import { BoxArrowUpRight, CheckCircle, Clock, DashCircle, ExclamationCircle, XCircle } from 'react-bootstrap-icons';

export function GoogleUnderline() {
  return (
    <div className="mt-2.5 flex h-1 w-[152px] overflow-hidden rounded-full" aria-hidden="true">
      <span className="w-1/4 bg-accent-solid" />
      <span className="w-1/4 bg-danger-bar" />
      <span className="w-1/4 bg-warning-bar" />
      <span className="w-1/4 bg-success-bar" />
    </div>
  );
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat('de-DE').format(Math.round(value));
}

export function formatDate(value: string | null, includeTime = false) {
  if (!value) return 'Noch nicht geprüft';
  return new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(includeTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(new Date(value));
}

export function getUrlLabel(url: string) {
  try {
    const parsed = new URL(url);
    return parsed.pathname === '/' ? '/' : parsed.pathname;
  } catch {
    return url;
  }
}

export function StatusBadge({ row }: { row: IndexingStatusRow }) {
  if (row.status === 'indexed' && !row.hasCanonicalIssue) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-success">
        <CheckCircle size={14} /> Indexiert
      </span>
    );
  }
  if (row.status === 'pending') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent">
        <Clock size={14} /> Ausstehend
      </span>
    );
  }
  if (row.isIntentional) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted dark:text-muted">
        <DashCircle size={14} /> {CATEGORY_LABELS[row.category]}
      </span>
    );
  }
  if (row.hasCanonicalIssue) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-warning">
        <ExclamationCircle size={14} /> Canonical prüfen
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-danger">
      <XCircle size={14} /> {CATEGORY_LABELS[row.category]}
    </span>
  );
}

export function getHint(row: IndexingStatusRow) {
  if (row.inspectionError) return row.inspectionError;
  if (row.status === 'pending') {
    return 'Noch nicht geprüft. Die URL wurde erkannt und ist für die automatische Google-Indexprüfung vorgemerkt.';
  }
  const base = row.actionHint
    || row.coverageState
    || (row.status === 'indexed' ? 'URL ist im Google-Index.' : 'Indexierungsstatus prüfen.');
  const parts = [base];
  if (row.isStale && row.inspectionAgeDays !== null) {
    parts.push(`Letzte Prüfung vor ${row.inspectionAgeDays} Tagen.`);
  } else if (row.inspectionPending) {
    parts.push('Erneute Prüfung vorgemerkt.');
  }
  return parts.join(' ');
}

export function getStatusLabel(row: IndexingStatusRow) {
  if (row.status === 'pending') return 'Ausstehend';
  return CATEGORY_LABELS[row.category];
}

export function escapeCsv(value: string | number | null | undefined) {
  const text = value === null || value === undefined ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export function getSyncProgressLabel(data: ProjectIndexingStatus) {
  if (data.progressStage === 'sitemap') return 'Sitemap wird gelesen …';
  if (data.progressStage === 'gsc') return 'GSC-Daten werden geladen …';
  if (data.progressStage === 'inspection') {
    if (data.progressTotal === 0) return 'Keine fälligen URLs gefunden.';
    const totalDue = Math.max(data.progressTotal, data.progressDueTotal);
    const remaining = Math.max(0, totalDue - data.progressCompleted);
    return `${data.progressCompleted} von ${totalDue} fälligen URLs geprüft${
      remaining > 0 ? ` · ${remaining} werden automatisch fortgesetzt` : ''
    }`;
  }
  if (data.progressStage === 'queued' || data.progressStage === 'paused') {
    return 'Nächste Prüfcharge ist automatisch eingeplant.';
  }
  if (data.progressStage === 'completed') return 'Prüfung abgeschlossen.';
  if (data.progressStage === 'error') return 'Prüfung mit Fehler beendet.';
  return 'Prüfung wird vorbereitet …';
}

/** Tabelle der geprüften URLs (in „URL-Details“). */
export function IndexingUrlTable({ rows }: { rows: IndexingStatusRow[] }) {
  return (
    <table className="w-full min-w-[940px] border-collapse text-left">
      <thead className="indexing-coverage-rail__table-header sticky top-0 z-10">
        <tr className="widget-table-head border-b border-[var(--indexing-line)] text-muted">
          <th className="px-5 py-3">URL</th>
          <th className="px-4 py-3">Status</th>
          <th className="px-4 py-3">Hinweis</th>
          <th className="px-4 py-3">Letzter Crawl</th>
          <th className="px-4 py-3 text-right">Impr.</th>
          <th className="px-5 py-3 text-right">Klicks</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.url} className="border-b border-[var(--indexing-line)] last:border-0 hover:bg-surface-secondary/70">
            <td className="max-w-[360px] px-5 py-3">
              <a
                href={row.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex max-w-full items-center gap-1.5 text-xs font-medium text-heading hover:text-accent"
                title={row.url}
              >
                <span className="truncate">{getUrlLabel(row.url)}</span>
                <BoxArrowUpRight size={13} className="shrink-0" />
              </a>
            </td>
            <td className="px-4 py-3">
              <StatusBadge row={row} />
              {row.status !== 'pending' && row.inspectionPending && (
                <span className="mt-1 block text-11 font-medium text-muted">
                  Erneute Prüfung vorgemerkt
                </span>
              )}
            </td>
            <td className="max-w-[280px] px-4 py-3 text-xs text-body">
              <span className="line-clamp-2" title={getHint(row)}>{getHint(row)}</span>
            </td>
            <td className="whitespace-nowrap px-4 py-3 text-xs text-body">{formatDate(row.lastCrawlTime)}</td>
            <td className="px-4 py-3 text-right text-xs font-medium tabular-nums text-heading">{formatNumber(row.impressions)}</td>
            <td className="px-5 py-3 text-right text-xs font-medium tabular-nums text-heading">{formatNumber(row.clicks)}</td>
          </tr>
        ))}
        {!rows.length && (
          <tr>
            <td colSpan={6} className="px-5 py-10 text-center text-sm text-muted">
              Keine URLs für diesen Filter gefunden.
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

/** Liste der technisch ausgeschlossenen Sitemap-URLs. */
export function ExcludedUrlsPanel({ excludedUrls, excludedUrlCount, onClose }: {
  excludedUrls: ProjectIndexingStatus['excludedUrls'];
  excludedUrlCount: number;
  onClose: () => void;
}) {
  return (
    <div className="mt-4 overflow-hidden rounded-md border border-border-subtle">
      <div className="flex items-center justify-between border-b border-border-subtle bg-surface-secondary px-4 py-2.5">
        <div>
          <p className="text-xs font-semibold text-heading">Technisch ausgeschlossene URLs</p>
          <p className="mt-0.5 text-12 text-muted">Diese Einträge werden nicht per URL Inspection geprüft.</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-xs font-semibold text-body hover:text-heading"
        >
          Schließen
        </button>
      </div>
      <div className="max-h-64 overflow-y-auto">
        {excludedUrls.map((item) => (
          <div key={item.url} className="flex flex-col gap-1 border-b border-border-subtle px-4 py-2.5 last:border-0 sm:flex-row sm:items-center sm:justify-between">
            <a
              href={item.url}
              target="_blank"
              rel="noreferrer"
              className="truncate text-xs font-medium text-heading hover:text-accent"
              title={item.url}
            >
              {getUrlLabel(item.url)}
            </a>
            <span className="shrink-0 text-12 text-muted">{item.reason}</span>
          </div>
        ))}
      </div>
      {excludedUrlCount > excludedUrls.length && (
        <p className="border-t border-border-subtle bg-surface-secondary px-4 py-2 text-12 text-muted">
          Angezeigt werden die ersten {excludedUrls.length} von {excludedUrlCount} ausgeschlossenen URLs.
        </p>
      )}
    </div>
  );
}
