// src/components/AiTrafficDetailWidgetV2.tsx
'use client';

import { useState, useEffect, useCallback } from 'react';
// Wir nutzen hier den absoluten Pfad mit @, um sicherzustellen, dass die Datei gefunden wird
import AiTrafficDetailCardV2 from '@/components/AiTrafficDetailCardV2';
import type { AiTrafficExtendedData } from '@/lib/ai-traffic-extended-v2';
import type { ReportingPeriod } from '@/lib/reporting-period';
import { logger } from '@/lib/logger';

export interface AiTrafficDetailWidgetV2Props {
  projectId?: string;
  dateRange?: string;
  className?: string;
}

interface DetailResult {
  data?: AiTrafficExtendedData;
  reportingPeriod?: ReportingPeriod;
  error?: string;
}

/** Lädt die KI-Traffic-Details (ohne React-State); Fehler kommen als error zurück. */
async function fetchDetail(projectId: string | undefined, dateRange: string): Promise<DetailResult> {
  try {
    const params = new URLSearchParams({ dateRange });
    if (projectId) {
      params.set('projectId', projectId);
    }

    const url = `/api/ai-traffic-detail-v2?${params.toString()}`;
    logger.debug('[AiTrafficDetailWidgetV2] Fetching:', url);

    const response = await fetch(url);

    // Fehlerbehandlung für nicht-JSON Antworten (z.B. 404 oder 500 HTML Seiten)
    const contentType = response.headers.get("content-type");
    if (!contentType || !contentType.includes("application/json")) {
      const text = await response.text();
      console.error('[AiTrafficDetailWidgetV2] Ungültige Antwort:', text.substring(0, 100));
      throw new Error(`Server lieferte kein JSON (Status: ${response.status})`);
    }

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || `HTTP ${response.status}`);
    }

    if (!result.data && (result.transient || result.quotaLimited)) {
      throw new Error(result.error || 'KI-Traffic-Daten werden gerade aktualisiert.');
    }

    logger.debug('[AiTrafficDetailWidgetV2] Data received:', result.data ? 'OK' : 'null');
    const period = result.meta?.currentPeriod;
    return {
      data: result.data || undefined,
      reportingPeriod: period?.start && period?.end ? { from: period.start, to: period.end } : undefined,
    };
  } catch (err) {
    console.error('[AiTrafficDetailWidgetV2] Fetch Error:', err);
    return { error: err instanceof Error ? err.message : 'Unbekannter Fehler' };
  }
}

export default function AiTrafficDetailWidgetV2({
  projectId,
  dateRange = '30d',
  className
}: AiTrafficDetailWidgetV2Props) {
  const requestKey = `${projectId ?? ''}|${dateRange}`;
  // Ergebnis mit dem Schlüssel, für den es geladen wurde; „lädt“ heißt: passt noch nicht zum aktuellen.
  const [result, setResult] = useState<(DetailResult & { key: string }) | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchDetail(projectId, dateRange).then((next) => {
      if (active) setResult({ key: requestKey, ...next });
    });
    return () => { active = false; };
  }, [projectId, dateRange, requestKey]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    const next = await fetchDetail(projectId, dateRange);
    setResult({ key: requestKey, ...next });
    setRefreshing(false);
  }, [projectId, dateRange, requestKey]);

  const current = result?.key === requestKey ? result : null;

  return (
    <AiTrafficDetailCardV2
      // Bisherige Daten bleiben sichtbar, während ein anderer Zeitraum lädt (wie zuvor)
      data={current ? current.data : result?.data}
      isLoading={!current || refreshing}
      reportingPeriod={current ? current.reportingPeriod : result?.reportingPeriod}
      error={current?.error}
      onRefresh={refresh}
      className={className}
    />
  );
}
