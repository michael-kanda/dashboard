// Abruf bei Charlotte (fragcharlotte.at): GET /api/external/datapeak.
// Server-zu-Server mit CHARLOTTE_API_TOKEN (gleicher Wert wie DATAPEAK_API_TOKEN bei Charlotte).
// Charlotte prüft bei jedem Abruf, ob der Bot genau dieses Projekt freigegeben hat.
import { parseCharlotteSummary, type CharlotteDashboardData, type CharlotteQuestions } from './types';

const DEFAULT_BASE_URL = 'https://fragcharlotte.at';
const TIMEOUT_MS = 10_000;

export type CharlotteFetchResult =
  | { kind: 'ok'; dashboard: CharlotteDashboardData; questions: CharlotteQuestions }
  | { kind: 'not_linked' }
  | { kind: 'not_configured' }
  | { kind: 'error'; message: string };

export function isCharlotteConfigured(env: NodeJS.ProcessEnv = process.env) {
  return Boolean(env.CHARLOTTE_API_TOKEN);
}

export async function fetchCharlotteSummary(
  { tenantId, projectId, from, to }: { tenantId: string; projectId: string; from: string; to: string },
  { env = process.env, fetchImpl = fetch }: { env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch } = {},
): Promise<CharlotteFetchResult> {
  const token = env.CHARLOTTE_API_TOKEN;
  if (!token) return { kind: 'not_configured' };
  const base = (env.CHARLOTTE_API_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const url = new URL(`${base}/api/external/datapeak`);
  url.search = new URLSearchParams({ t: tenantId, project: projectId, from, to }).toString();
  try {
    const response = await fetchImpl(url, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 403) return { kind: 'not_linked' };
    if (!response.ok) return { kind: 'error', message: `Charlotte antwortet mit HTTP ${response.status}` };
    const parsed = parseCharlotteSummary(await response.json(), tenantId, new Date().toISOString());
    return { kind: 'ok', ...parsed };
  } catch (error) {
    return { kind: 'error', message: error instanceof Error ? error.message : 'Charlotte nicht erreichbar' };
  }
}
