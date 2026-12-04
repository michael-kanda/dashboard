import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assessTopic,
  buildEffect,
  buildSummary,
  deriveStage,
  effectWindows,
  firstResultsAt,
  isEffectDue,
  sortTopics,
  summarizeQueries,
  toTopic,
  type GscQueryRow,
  type StoredTopicView,
} from '../../src/lib/fragen-kreislauf/logic.ts';
import { parseAnalysis } from '../../src/lib/fragen-kreislauf/analysis-parse.ts';

const row = (query: string, page: string, impressions: number, position: number, clicks = 0): GscQueryRow => ({
  query, page, impressions, position, clicks,
});

test('summarizeQueries gewichtet Positionen und findet die beste Seite bis Position 20', () => {
  const summary = summarizeQueries([
    row('verfahrenshilfe kündigung', 'https://k.at/a/', 300, 30),
    row('verfahrenshilfe kündigung', 'https://k.at/b/', 100, 14, 2),
    row('kündigung anfechten kosten', 'https://k.at/b/', 100, 18),
  ]);
  assert.equal(summary.impressions, 500);
  assert.equal(summary.clicks, 2);
  assert.equal(summary.topQuery, 'verfahrenshilfe kündigung');
  assert.equal(summary.position, 24.4);
  assert.deepEqual(summary.bestPage, { page: 'https://k.at/b/', position: 16 });
});

test('assessTopic: kaum gesucht, Seite vorhanden, ausbaufähig, fehlend', () => {
  assert.equal(assessTopic(summarizeQueries([row('a', 'p', 20, 5)])).kurzReason, 'kaum-gesucht');
  const ranked = assessTopic(summarizeQueries([row('a', 'https://k.at/kosten/', 400, 4)]));
  assert.equal(ranked.potential, 'kurz');
  assert.equal(ranked.kurzReason, 'seite-vorhanden');
  assert.equal(ranked.page.label, '/kosten/ rankt bereits auf Pos. 4');
  const partial = assessTopic(summarizeQueries([row('a', 'https://k.at/kosten/', 120, 15)]));
  assert.equal(partial.potential, 'mittel');
  assert.equal(partial.page.state, 'teilweise');
  const missing = assessTopic(summarizeQueries([row('a', 'https://k.at/x/', 900, 40)]));
  assert.equal(missing.potential, 'hoch');
  assert.deepEqual(missing.page, { label: 'keine passende Seite', state: 'keine' });
});

test('deriveStage folgt Übergabe, Veröffentlichung und Wirkung; erledigt blendet aus', () => {
  const base = { storedStage: 'erkannt' as const, handedOverAt: null, landingpageId: null, publishedAt: null, hasEffect: false };
  assert.equal(deriveStage(base), 'erkannt');
  assert.equal(deriveStage({ ...base, handedOverAt: '2026-12-01T10:00:00Z' }), 'beauftragt');
  assert.equal(deriveStage({ ...base, landingpageId: 4 }), 'beauftragt');
  assert.equal(deriveStage({ ...base, publishedAt: '2026-11-01' }), 'online');
  assert.equal(deriveStage({ ...base, publishedAt: '2026-11-01', hasEffect: true }), 'wirkung');
  assert.equal(deriveStage({ ...base, storedStage: 'erledigt', publishedAt: '2026-11-01' }), null);
});

test('Wirkung gibt es 33 Tage nach der Veröffentlichung, mit gleich langen Zeiträumen', () => {
  assert.equal(firstResultsAt('2026-11-01'), '2026-12-04');
  assert.equal(isEffectDue('2026-11-01', '2026-12-03'), false);
  assert.equal(isEffectDue('2026-11-01', '2026-12-04'), true);
  assert.deepEqual(effectWindows('2026-11-01'), {
    before: { from: '2026-10-02', to: '2026-10-31' },
    after: { from: '2026-11-01', to: '2026-11-30' },
  });
});

test('buildEffect rechnet Veränderungen und den Trend der übrigen Seiten', () => {
  const effect = buildEffect({
    publishedAt: '2026-11-01',
    chatBefore: 11,
    chatAfter: 4,
    page: { before: { clicks: 0, impressions: 50, position: 26 }, after: { clicks: 38, impressions: 900, position: 6.4 } },
    site: { beforeClicks: 1000, afterClicks: 1008 },
  });
  assert.deepEqual(effect.rows.map((r) => [r.label, r.before, r.after, r.change, r.good]), [
    ['Fragen im Chat ohne Antwort', '11', '4', '−64 %', true],
    ['Klicks aus Google', '0', '38', 'neu', true],
    ['Position bei Google', '26', '6,4', '+19,6', true],
  ]);
  assert.equal(effect.siteTrendPercent, -3);
  const worse = buildEffect({
    publishedAt: '2026-11-01', chatBefore: 2, chatAfter: 5,
    page: { before: { clicks: 10, impressions: 100, position: 8 }, after: { clicks: 5, impressions: 100, position: 12 } },
    site: null,
  });
  assert.equal(worse.rows[0].good, false);
  assert.equal(worse.rows[1].change, '−50 %');
  assert.equal(worse.rows[2].change, '−4');
  assert.equal(worse.rows[2].good, false);
  assert.equal(worse.siteTrendPercent, null);
});

const stored = (patch: Partial<StoredTopicView>): StoredTopicView => ({
  id: 't1', title: 'Verfahrenshilfe', keyword: 'verfahrenshilfe kündigung', suggestedUrl: '/arbeitsrecht/verfahrenshilfe/',
  chatQuote: 'Gibt es Verfahrenshilfe?', chatQuestions: ['Gibt es Verfahrenshilfe?'], chatCount: 5,
  queries: [row('verfahrenshilfe kündigung', 'https://k.at/a/', 410, 31)],
  storedStage: 'erkannt', handedOverAt: null, landingpage: null, pageUrl: null, publishedAt: null, effect: null,
  ...patch,
});

test('toTopic baut Vorschlag, Entwurf und Online-Stand', () => {
  const open = toTopic(stored({}));
  assert.equal(open?.stage, 'erkannt');
  assert.equal(open?.potential, 'hoch');
  assert.equal(open?.brief?.url, '/arbeitsrecht/verfahrenshilfe/');
  assert.deepEqual(open?.google, { query: 'verfahrenshilfe kündigung', impressions: 410, position: 31 });

  const draft = toTopic(stored({
    handedOverAt: '2026-12-01T09:00:00Z',
    landingpage: { id: 7, url: 'https://k.at/verfahrenshilfe/', title: 'Verfahrenshilfe', status: 'In Prüfung', updatedAt: '2026-12-02T08:00:00Z' },
  }));
  assert.equal(draft?.stage, 'beauftragt');
  assert.deepEqual(draft?.draft, { title: 'Verfahrenshilfe', since: '2026-12-02' });
  assert.equal(draft?.page.label, '/verfahrenshilfe/');
  assert.equal(draft?.brief, undefined);

  const online = toTopic(stored({ handedOverAt: '2026-11-01T09:00:00Z', publishedAt: '2026-11-20', pageUrl: 'https://k.at/v/' }));
  assert.deepEqual(online?.online, { since: '2026-11-20', firstResultsAt: '2026-12-23' });
  assert.equal(toTopic(stored({ storedStage: 'erledigt' })), null);
});

test('buildSummary nennt das Thema mit der höchsten Nachfrage und wartende Entwürfe', () => {
  const topics = sortTopics([
    toTopic(stored({ id: 'a', title: 'Niederösterreich', chatCount: 7, queries: [row('a', 'x', 260, 42)] }))!,
    toTopic(stored({ id: 'b', title: 'Verfahrenshilfe' }))!,
    toTopic(stored({
      id: 'c', title: 'Lohn', handedOverAt: '2026-12-01T00:00:00Z',
      landingpage: { id: 1, url: 'https://k.at/lohn/', title: 'Lohn', status: 'In Prüfung', updatedAt: '2026-12-02T00:00:00Z' },
    }))!,
  ]);
  assert.deepEqual(topics.map((t) => t.id), ['b', 'a', 'c']);
  assert.equal(
    buildSummary(topics),
    'Zu 2 Themen fragen Besucher im Chat und suchen bei Google, ohne dass Ihre Website sie gut beantwortet. ' +
      'Am meisten bringt eine Seite zu „Verfahrenshilfe“. Ein Entwurf wartet auf Ihre Freigabe.',
  );
  assert.match(buildSummary([]), /keine offenen Fragen/);
});

test('parseAnalysis prüft Indizes, ordnet jede Chat-Frage nur einmal zu und übernimmt bekannte Themen', () => {
  const result = parseAnalysis(
    {
      topics: [
        { existingTopicId: 'alt-1', title: ' Verfahrenshilfe ', keyword: 'verfahrenshilfe', suggestedPath: 'arbeitsrecht/verfahrenshilfe', chatGroupIndices: [0, 1, 1, 9], queryIndices: [0, 5] },
        { existingTopicId: 'erfunden', title: 'Samstag', keyword: '', suggestedPath: '/', chatGroupIndices: [1, 2], queryIndices: [] },
        { existingTopicId: null, title: 'Leer', keyword: 'x', suggestedPath: '/x/', chatGroupIndices: [], queryIndices: [0] },
      ],
    },
    { chatGroupCount: 3, queryCount: 2, existingTopicIds: ['alt-1'] },
  );
  assert.deepEqual(result, [
    { existingTopicId: 'alt-1', title: 'Verfahrenshilfe', keyword: 'verfahrenshilfe', suggestedPath: '/arbeitsrecht/verfahrenshilfe/', chatGroupIndices: [0, 1], queryIndices: [0] },
    { existingTopicId: null, title: 'Samstag', keyword: null, suggestedPath: null, chatGroupIndices: [2], queryIndices: [] },
  ]);
});
