import assert from 'node:assert/strict';
import test from 'node:test';
import {
  emptyCharlotteData,
  charlotteAssistantName,
  normalizeCharlotteTenantId,
  parseCharlotteSummary,
  questionsCacheState,
} from '../../src/lib/charlotte/types.ts';
import { TOP_QUERIES_DATA_VERSION, type ProjectDashboardData } from '../../src/lib/dashboard-shared.ts';
import { DASHBOARD_SNAPSHOT_VERSION, isDashboardSnapshotCompatible } from '../../src/lib/sync/dashboard-snapshot-contract.ts';
import { buildDashboardRenderPolicy } from '../../src/components/dashboard/render-policy.ts';
import type { DashboardWidgetVisibility } from '../../src/lib/dashboard-widget-visibility.ts';

const FETCHED_AT = '2026-12-03T08:00:00.000Z';

const charlotteResponse = {
  tenantId: 'kunde',
  name: 'Kunde GmbH',
  assistantName: '  AGC KI ',
  feedback: true,
  from: '2026-11-01',
  to: '2026-11-03',
  daily: [
    { date: '2026-11-01', messages: 10, answered: 8, no_context: 2, conversation: 4, answer_helpful: 3, answer_unhelpful: 1 },
    { date: '2026-11-02', messages: 5, answered: 4, no_context: 0, conversation: 2, answer_helpful: 0, answer_unhelpful: 0 },
    { date: 'kaputt', messages: 999 },
  ],
  questions: {
    days: 30,
    unanswered: {
      total: 3,
      groups: [
        { text: 'Was kostet ein Logo?', count: 2, lastAt: '2026-11-02T09:00:00.000Z', pages: ['/preise', 'https://evil.example/', '/'], topScore: 0.4 },
        { text: '', count: 1, lastAt: null, pages: [] },
      ],
    },
    unhelpful: { total: 0, groups: [] },
  },
};

test('Charlotte-Antwort wird in Snapshot-Zahlen und getrennte Fragetexte zerlegt', () => {
  const { dashboard, questions } = parseCharlotteSummary(charlotteResponse, 'kunde', FETCHED_AT);
  assert.equal(dashboard.status, 'available');
  assert.equal(dashboard.daily.length, 2);
  assert.deepEqual(dashboard.totals, {
    messages: 15, answered: 12, noContext: 2, conversations: 6, helpful: 3, unhelpful: 1, answeredRate: 85.7,
  });
  // Snapshot enthält keine Fragetexte
  assert.equal(JSON.stringify(dashboard).includes('Logo'), false);
  assert.equal(questions.unanswered.groups.length, 1);
  assert.deepEqual(questions.unanswered.groups[0].pages, ['/preise', '/']);
  assert.equal('topScore' in questions.unanswered.groups[0], false);
  assert.equal(dashboard.assistantName, 'AGC KI');
  assert.equal(charlotteAssistantName(dashboard), 'AGC KI');
  assert.equal(charlotteAssistantName({}), 'Charlotte');
  assert.equal(charlotteAssistantName(undefined), 'Charlotte');
});

test('unbrauchbare Antwort wirft', () => {
  assert.throws(() => parseCharlotteSummary({ error: 'x' }, 'kunde', FETCHED_AT));
});

test('Bot-ID wird wie bei Charlotte geprüft', () => {
  assert.equal(normalizeCharlotteTenantId(' AG-Consulting '), 'ag-consulting');
  assert.equal(normalizeCharlotteTenantId('-abc'), null);
  assert.equal(normalizeCharlotteTenantId('böse id'), null);
  assert.equal(normalizeCharlotteTenantId(null), null);
});

test('Fragen-Zwischenspeicher: 12 h frisch, bis 48 h als Ersatz', () => {
  const now = Date.parse(FETCHED_AT);
  const hoursAgo = (h: number) => new Date(now - h * 3_600_000).toISOString();
  assert.deepEqual(questionsCacheState(hoursAgo(1), now), { fresh: true, usable: true });
  assert.deepEqual(questionsCacheState(hoursAgo(20), now), { fresh: false, usable: true });
  assert.deepEqual(questionsCacheState(hoursAgo(49), now), { fresh: false, usable: false });
  assert.deepEqual(questionsCacheState(null, now), { fresh: false, usable: false });
});

test('Snapshot passt nur zum eingetragenen Charlotte-Bot', () => {
  const snapshot = (charlotte?: ProjectDashboardData['charlotte']): ProjectDashboardData => ({
    snapshotVersion: DASHBOARD_SNAPSHOT_VERSION, topQueriesDataVersion: TOP_QUERIES_DATA_VERSION, charlotte,
  });
  const withBot = snapshot(emptyCharlotteData('unavailable', 'kunde', FETCHED_AT));
  assert.equal(isDashboardSnapshotCompatible(withBot, null, 'kunde'), true);
  assert.equal(isDashboardSnapshotCompatible(withBot, null, 'andere'), false);
  assert.equal(isDashboardSnapshotCompatible(withBot, null, null), false);
  assert.equal(isDashboardSnapshotCompatible(snapshot(), null, 'kunde'), false);
  assert.equal(isDashboardSnapshotCompatible(snapshot(), null, null), true);
  // ohne Angabe (Aufrufer kennt die Spalte nicht) wird nicht verglichen
  assert.equal(isDashboardSnapshotCompatible(withBot, null), true);
});

const allVisible = new Proxy({} as DashboardWidgetVisibility, { get: () => true });
const policy = (userRole: string, charlotteStatus?: 'available' | 'not_linked' | 'unavailable') => buildDashboardRenderPolicy({
  userRole, visibility: allVisible, hasGoogleAds: false, hasLocalSeo: false, hasIndexingStatus: false,
  hasPromptTracking: false, charlotteStatus,
});

test('Widget: Kunden nur mit Daten, Admins auch mit Hinweis, Gäste ohne Fragetexte', () => {
  assert.equal(policy('BENUTZER').render.charlotte, false);
  assert.equal(policy('BENUTZER', 'available').render.charlotte, true);
  assert.equal(policy('BENUTZER', 'not_linked').render.charlotte, false);
  assert.equal(policy('ADMIN', 'not_linked').render.charlotte, true);
  assert.equal(policy('GAST', 'available').render.charlotte, true);
  assert.equal(policy('GAST', 'available').render.charlotteQuestions, false);
  assert.equal(policy('BENUTZER', 'available').render.charlotteQuestions, true);
});
