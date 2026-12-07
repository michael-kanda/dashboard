import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildEffect,
  buildSummary,
  deriveStage,
  effectWindows,
  firstResultsAt,
  isEffectDue,
  recommend,
  sortTopics,
  summarizeQueries,
  todayInVienna,
  toTopic,
  trendNote,
  type GscQueryRow,
  type StoredTopicView,
} from '../../src/lib/fragen-kreislauf/logic.ts';
import { cleanAdvice, parseAnalysis } from '../../src/lib/fragen-kreislauf/analysis-parse.ts';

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

test('recommend: Angebot, Chatbot, Website ergänzen, eigene Seite', () => {
  const none = summarizeQueries([]);
  const angebot = recommend(none, 'angebot', 'Prüfen Sie Samstagstermine.');
  assert.deepEqual(angebot, { category: 'angebot', advice: 'Prüfen Sie Samstagstermine.' });
  const angebotGesucht = recommend(summarizeQueries([row('a', 'https://k.at/x/', 300, 40)]), 'angebot', null);
  assert.equal(angebotGesucht.category, 'angebot');
  assert.match(angebotGesucht.advice, /^Kunden fragen danach\..*lohnt sich eine eigene Seite dazu\.$/);

  const chatbot = recommend(summarizeQueries([row('a', 'https://k.at/kosten/', 400, 4)]), 'info', 'egal');
  assert.equal(chatbot.category, 'chatbot');
  assert.match(chatbot.advice, /Ihrer Seite \/kosten\/, aber der Chatbot kennt sie nicht/);
  // Auch kaum gesuchte Themen mit gut platzierter Seite: Antwort steht schon auf der Website
  assert.equal(recommend(summarizeQueries([row('a', 'https://k.at/kosten/', 20, 3)]), 'info', null).category, 'chatbot');

  const ergaenzen = recommend(summarizeQueries([row('a', 'https://k.at/kosten/', 120, 15)]), 'info', 'egal');
  assert.equal(ergaenzen.category, 'website');
  assert.match(ergaenzen.advice, /^Ergänzen Sie die Antwort auf Ihrer Seite \/kosten\//);

  assert.equal(recommend(summarizeQueries([row('a', 'https://k.at/x/', 900, 40)]), 'info', 'egal').category, 'seite');

  const kaum = recommend(summarizeQueries([row('a', 'https://k.at/x/', 20, 40)]), 'info', 'Schreiben Sie den Preis auf die Kontaktseite.');
  assert.deepEqual(kaum, { category: 'website', advice: 'Schreiben Sie den Preis auf die Kontaktseite.' });
  assert.match(recommend(none, null, null).advice, /^Ihre Website beantwortet diese Frage noch nicht/);
});

test('deriveStage: offen, umgesetzt, Wirkung, ausgeblendet', () => {
  const base = { storedStage: 'erkannt' as const, implementedAt: null, hasEffect: false };
  assert.equal(deriveStage(base), 'offen');
  assert.equal(deriveStage({ ...base, storedStage: 'beauftragt' }), 'offen');
  assert.equal(deriveStage({ ...base, implementedAt: '2026-11-01' }), 'umgesetzt');
  assert.equal(deriveStage({ ...base, implementedAt: '2026-11-01', hasEffect: true }), 'wirkung');
  assert.equal(deriveStage({ ...base, storedStage: 'erledigt', implementedAt: '2026-11-01' }), 'ausgeblendet');
});

test('Wirkung gibt es 33 Tage nach „Habe ich umgesetzt“, mit gleich langen Zeiträumen', () => {
  assert.equal(firstResultsAt('2026-11-01'), '2026-12-04');
  assert.equal(isEffectDue('2026-11-01', '2026-12-03'), false);
  assert.equal(isEffectDue('2026-11-01', '2026-12-04'), true);
  assert.deepEqual(effectWindows('2026-11-01'), {
    before: { from: '2026-10-02', to: '2026-10-31' },
    after: { from: '2026-11-01', to: '2026-11-30' },
  });
});

test('todayInVienna nimmt den Kalendertag in Wien', () => {
  assert.equal(todayInVienna(new Date('2026-12-04T23:30:00Z')), '2026-12-05');
  assert.equal(todayInVienna(new Date('2026-12-04T10:00:00Z')), '2026-12-04');
});

test('buildEffect beschreibt Veränderungen in Alltagssprache und vergleicht mit der übrigen Website', () => {
  const effect = buildEffect({
    implementedAt: '2026-11-01',
    chatBefore: 11,
    chatAfter: 2,
    google: { before: 18, after: 41 },
    site: { beforeClicks: 1018, afterClicks: 1091 },
  });
  assert.deepEqual(effect.stats.map((s) => [s.label, s.before, s.after, s.note, s.good]), [
    ['Fragen im Chat dazu', 11, 2, '82 % seltener gefragt', true],
    ['Besucher von Google', 18, 41, 'mehr als doppelt so viele', true],
  ]);
  assert.equal(effect.siteTrendPercent, 5);
  assert.equal(trendNote(effect), 'Ihr Thema hat stärker zugelegt als der Rest der Website.');

  const worse = buildEffect({ implementedAt: '2026-11-01', chatBefore: 2, chatAfter: 5, google: { before: 10, after: 5 }, site: null });
  assert.equal(worse.stats[0].note, 'öfter gefragt als vorher');
  assert.equal(worse.stats[0].good, false);
  assert.equal(worse.stats[1].note, '50 % weniger');
  assert.equal(worse.siteTrendPercent, null);
  assert.equal(trendNote(worse), null);

  const chatOnly = buildEffect({ implementedAt: '2026-11-01', chatBefore: 4, chatAfter: 4, google: null, site: { beforeClicks: 10, afterClicks: 10 } });
  assert.deepEqual(chatOnly.stats.map((s) => s.note), ['gleich oft gefragt']);
  assert.equal(chatOnly.siteTrendPercent, null);
});

const stored = (patch: Partial<StoredTopicView>): StoredTopicView => ({
  id: 't1', title: 'Verfahrenshilfe', keyword: 'verfahrenshilfe kündigung',
  chatQuote: 'Gibt es Verfahrenshilfe?', chatQuestions: ['Gibt es Verfahrenshilfe?', 'Zahlt die AK?'], chatCount: 5,
  queries: [row('verfahrenshilfe kündigung', 'https://k.at/a/', 410, 31)],
  askKind: 'info', advice: null, storedStage: 'erkannt', handedOverAt: null, implementedAt: null, effect: null,
  ...patch,
});

test('toTopic baut Empfehlung, Beispiele, Übergabe und Umsetzung', () => {
  const open = toTopic(stored({ handedOverAt: '2026-12-01T09:00:00Z' }));
  assert.equal(open.stage, 'offen');
  assert.equal(open.category, 'seite');
  assert.equal(open.googleImpressions, 410);
  assert.equal(open.handedOverAt, '2026-12-01');
  assert.deepEqual(open.examples, { chatQuestions: ['Gibt es Verfahrenshilfe?', 'Zahlt die AK?'], queries: ['verfahrenshilfe kündigung'] });

  const done = toTopic(stored({ storedStage: 'online', implementedAt: '2026-11-20', handedOverAt: '2026-11-01T09:00:00Z' }));
  assert.equal(done.stage, 'umgesetzt');
  assert.deepEqual(done.implemented, { since: '2026-11-20', firstResultsAt: '2026-12-23' });
  assert.equal(done.handedOverAt, undefined);

  assert.equal(toTopic(stored({ storedStage: 'erledigt' })).stage, 'ausgeblendet');
  assert.equal(toTopic(stored({ chatQuestions: ['eine'], queries: [] })).examples, undefined);
});

test('buildSummary nennt das wichtigste offene Thema und die beste Wirkung', () => {
  const effect = buildEffect({ implementedAt: '2026-10-01', chatBefore: 11, chatAfter: 4, google: null, site: null });
  const topics = sortTopics([
    toTopic(stored({ id: 'a', title: 'Niederösterreich', chatCount: 7, queries: [row('a', 'x', 260, 42)] })),
    toTopic(stored({ id: 'b', title: 'Verfahrenshilfe' })),
    toTopic(stored({ id: 'c', title: 'Scheidung', storedStage: 'wirkung', implementedAt: '2026-10-01', effect })),
    toTopic(stored({ id: 'd', title: 'Parken', storedStage: 'erledigt' })),
    toTopic(stored({ id: 'e', title: 'Englisch', chatCount: 4, queries: [row('english lawyer', 'https://k.at/en/', 690, 5)] })),
  ]);
  // Chatbot-Thema: Suchnachfrage ist schon gedeckt, es zählt nur der Chat (4 × 25)
  assert.deepEqual(topics.map((t) => t.id), ['b', 'a', 'e', 'c', 'd']);
  assert.equal(
    buildSummary(topics),
    '3 Fragen Ihrer Kunden beantworten Website oder Angebot noch nicht. Am wichtigsten: „Verfahrenshilfe“. ' +
      'Seit Sie „Scheidung“ umgesetzt haben, kommt die Frage im Chat 64 % seltener.',
  );
  assert.equal(buildSummary([]), 'Gerade gibt es keine offenen Fragen.');
  assert.match(buildSummary([topics[3]]), /^Seit Sie „Scheidung“/);
});

test('cleanAdvice verwirft Zahlen und zu lange Texte', () => {
  assert.equal(cleanAdvice('  Schreiben Sie den Preis auf die Kontaktseite '), 'Schreiben Sie den Preis auf die Kontaktseite.');
  assert.equal(cleanAdvice('Bieten Sie 3 Termine an.'), null);
  assert.equal(cleanAdvice('x'.repeat(300)), null);
  assert.equal(cleanAdvice(null), null);
});

test('parseAnalysis prüft Indizes, ordnet jede Chat-Frage nur einmal zu und übernimmt bekannte Themen', () => {
  const result = parseAnalysis(
    {
      topics: [
        { existingTopicId: 'alt-1', title: ' Verfahrenshilfe ', keyword: 'verfahrenshilfe', kind: 'info', advice: 'Erklären Sie die Verfahrenshilfe.', chatGroupIndices: [0, 1, 1, 9], queryIndices: [0, 5] },
        { existingTopicId: 'erfunden', title: 'Samstag', keyword: '', kind: 'angebot', advice: 'Bieten Sie 2 Termine an.', chatGroupIndices: [1, 2], queryIndices: [] },
        { existingTopicId: null, title: 'Leer', keyword: 'x', kind: 'quatsch', chatGroupIndices: [], queryIndices: [0] },
      ],
    },
    { chatGroupCount: 3, queryCount: 2, existingTopicIds: ['alt-1'] },
  );
  assert.deepEqual(result, [
    { existingTopicId: 'alt-1', title: 'Verfahrenshilfe', keyword: 'verfahrenshilfe', kind: 'info', advice: 'Erklären Sie die Verfahrenshilfe.', chatGroupIndices: [0, 1], queryIndices: [0] },
    { existingTopicId: null, title: 'Samstag', keyword: null, kind: 'angebot', advice: null, chatGroupIndices: [2], queryIndices: [] },
  ]);
});
