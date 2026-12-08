import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConversionGoals,
  confirmationPaths,
  contactItemLabel,
  contactKindsLabel,
  conversionChange,
  entrySearchTerms,
  hasConversionGoals,
  normalizeConversionSetup,
  normalizeEntryPath,
  suggestEventMapping,
  weeklyTotals,
  type ConversionSetup,
} from '../../src/lib/conversion-goals.ts';

const setup: ConversionSetup = {
  projectType: 'service',
  events: [
    { name: 'generate_lead', group: 'goal', label: 'Anfrage' },
    { name: 'kontaktformular_gesendet', group: 'goal', label: 'Anfrage' },
    { name: 'termin_gebucht', group: 'goal', label: 'Terminbuchung' },
    { name: 'click_tel', group: 'contact', label: 'Klick auf Telefon' },
    { name: 'form_submit', group: 'ignore', label: 'Formular gesendet' },
  ],
};

test('normalizeConversionSetup verwirft Ungültiges und doppelte Ereignisse', () => {
  const result = normalizeConversionSetup(JSON.stringify({
    projectType: 'weird',
    events: [
      { name: 'generate_lead', group: 'goal', label: '  Anfrage  ' },
      { name: 'generate_lead', group: 'contact', label: 'Doppelt' },
      { name: 'böses ereignis', group: 'goal', label: 'x' },
      { name: 'click_tel', group: 'unbekannt', label: '' },
    ],
  }));
  assert.deepEqual(result, {
    projectType: 'service',
    events: [
      { name: 'generate_lead', group: 'goal', label: 'Anfrage' },
      { name: 'click_tel', group: 'ignore', label: 'click_tel' },
    ],
  });
  assert.equal(normalizeConversionSetup({ events: [] }), null);
  assert.equal(normalizeConversionSetup('kein json'), null);
});

test('Vorschläge: bekannte Namen, Telefon-Muster, form_submit wird ignoriert', () => {
  assert.equal(suggestEventMapping('generate_lead', 'service')?.group, 'goal');
  assert.equal(suggestEventMapping('purchase', 'shop')?.label, 'Online-Kauf');
  assert.equal(suggestEventMapping('purchase', 'service')?.label, 'Online-Bezahlung');
  assert.equal(suggestEventMapping('header_phone_click', 'service')?.group, 'contact');
  assert.equal(suggestEventMapping('footer_mail', 'service')?.label, 'Klick auf E-Mail');
  assert.equal(suggestEventMapping('form_submit', 'service')?.group, 'ignore');
  assert.equal(suggestEventMapping('download_broschuere', 'service'), null);
});

test('buildConversionGoals fasst gleiche Namen zusammen und trennt Kontakt-Signale', () => {
  const day = Date.UTC(2026, 10, 1);
  const data = buildConversionGoals(setup, {
    withPreviousYear: true,
    totals: [
      { eventName: 'generate_lead', period: 'current', count: 30 },
      { eventName: 'kontaktformular_gesendet', period: 'current', count: 11 },
      { eventName: 'termin_gebucht', period: 'current', count: 12 },
      { eventName: 'generate_lead', period: 'previous', count: 36 },
      { eventName: 'termin_gebucht', period: 'previous', count: 9 },
      { eventName: 'generate_lead', period: 'previousYear', count: 20 },
      { eventName: 'click_tel', period: 'current', count: 63 },
      { eventName: 'click_tel', period: 'previous', count: 60 },
      { eventName: 'form_submit', period: 'current', count: 688 },
    ],
    daily: [
      { eventName: 'generate_lead', period: 'current', date: day, count: 2 },
      { eventName: 'termin_gebucht', period: 'current', date: day, count: 1 },
      { eventName: 'click_tel', period: 'current', date: day, count: 5 },
      { eventName: 'generate_lead', period: 'previous', date: day - 86_400_000 * 28, count: 3 },
    ],
    channels: [{ name: 'Direct', value: 14 }, { name: 'Organic Search', value: 24 }, { name: 'Leer', value: 0 }],
  });
  assert.ok(data);
  assert.deepEqual(data.total, { current: 53, previous: 45, previousYear: 20 });
  assert.deepEqual(data.goals.map((goal) => [goal.label, goal.current]), [['Anfrage', 41], ['Terminbuchung', 12]]);
  assert.deepEqual(data.contacts && [data.contacts.current, data.contacts.previous], [63, 60]);
  assert.deepEqual(data.daily, [{ date: day, value: 3 }]);
  assert.equal(data.previousDaily.length, 1);
  assert.deepEqual(data.channels.map((channel) => channel.name), ['Organic Search', 'Direct']);
  assert.equal(data.revenue, undefined);
});

test('Ohne zugeordneten Abschluss gibt es keine Sektion', () => {
  const onlyContacts: ConversionSetup = { projectType: 'service', events: [{ name: 'click_tel', group: 'contact', label: 'Telefon' }] };
  assert.equal(hasConversionGoals(onlyContacts), false);
  assert.equal(buildConversionGoals(onlyContacts, { totals: [], daily: [], channels: [], withPreviousYear: false }), null);
});

test('Umsatz nur, wenn purchase als Abschluss zählt', () => {
  const shop: ConversionSetup = { projectType: 'shop', events: [{ name: 'purchase', group: 'goal', label: 'Online-Kauf' }] };
  const data = buildConversionGoals(shop, {
    withPreviousYear: false,
    totals: [{ eventName: 'purchase', period: 'current', count: 31 }],
    daily: [],
    channels: [],
    revenue: { current: 2418, previous: 2000, currency: 'EUR' },
  });
  assert.equal(data?.revenue?.purchases, 31);
  assert.equal(data?.revenue?.current, 2418);
  assert.equal(data?.contacts, undefined);
});

test('conversionChange und weeklyTotals', () => {
  assert.equal(conversionChange(53, 45)?.toFixed(1), '17.8');
  assert.equal(conversionChange(5, 0), null);
  assert.equal(conversionChange(5, undefined), null);
  const start = Date.UTC(2026, 10, 1);
  const daily = Array.from({ length: 28 }, (_, i) => ({ date: start + i * 86_400_000, value: 1 }));
  assert.deepEqual(weeklyTotals(daily, 28), [7, 7, 7, 7]);
  assert.deepEqual(weeklyTotals([], 28), []);
});

test('Einstiegsseiten je Art: zusammengefasst, Pfade wie in der Search Console, höchstens drei', () => {
  const data = buildConversionGoals(setup, {
    totals: [
      { eventName: 'generate_lead', period: 'current', count: 10 },
      { eventName: 'kontaktformular_gesendet', period: 'current', count: 5 },
      { eventName: 'termin_gebucht', period: 'current', count: 2 },
    ],
    daily: [],
    channels: [],
    withPreviousYear: false,
    excludesGoogleAds: true,
    pages: [
      { eventName: 'generate_lead', path: '/scheidung/', count: 4 },
      { eventName: 'kontaktformular_gesendet', path: '/scheidung?utm_source=x', count: 3 },
      { eventName: 'generate_lead', path: '/unterhalt', count: 4 },
      { eventName: 'generate_lead', path: '/kontakt', count: 2 },
      { eventName: 'generate_lead', path: '/impressum', count: 1 },
      { eventName: 'generate_lead', path: '(not set)', count: 9 },
      { eventName: 'click_tel', path: '/kontakt', count: 20 },
    ],
  });
  assert.ok(data);
  assert.equal(data.excludesGoogleAds, true);
  const anfrage = data.goals.find((goal) => goal.label === 'Anfrage');
  assert.deepEqual(anfrage?.pages, [
    { path: '/scheidung', count: 7 },
    { path: '/unterhalt', count: 4 },
    { path: '/kontakt', count: 2 },
  ]);
  assert.equal(data.goals.find((goal) => goal.label === 'Terminbuchung')?.pages, undefined);
  assert.equal(normalizeEntryPath('https://kanzlei.at/erbrecht/?a=1'), '/erbrecht');
  assert.equal(normalizeEntryPath('/'), '/');
});

test('Danke-Seiten zählen nicht als Einstiegsseite: am Namen oder an Abschlüssen je Aufruf erkannt', () => {
  const confirmation = confirmationPaths([
    { eventName: 'page_view', path: '/anfrage-gesendet/', count: 12 },
    { eventName: 'generate_lead', path: '/anfrage-gesendet/', count: 9 },
    { eventName: 'page_view', path: '/kontakt', count: 120 },
    { eventName: 'generate_lead', path: '/kontakt', count: 8 },
    { eventName: 'page_view', path: '/scheidung', count: 2 },
    { eventName: 'generate_lead', path: '/scheidung', count: 2 },
    { eventName: 'generate_lead', path: '/vielen-dank', count: 1 },
    { eventName: 'click_tel', path: '/telefon', count: 50 },
  ], ['generate_lead']);
  assert.deepEqual(confirmation, ['/anfrage-gesendet', '/vielen-dank']);

  const data = buildConversionGoals(setup, {
    totals: [{ eventName: 'generate_lead', period: 'current', count: 16 }],
    daily: [],
    channels: [],
    withPreviousYear: false,
    confirmationPaths: confirmation,
    pages: [
      { eventName: 'generate_lead', path: '/danke', count: 4 },
      { eventName: 'generate_lead', path: '/anfrage-gesendet', count: 4 },
      { eventName: 'generate_lead', path: '/', count: 3 },
      { eventName: 'generate_lead', path: '/kontakt', count: 3 },
      { eventName: 'generate_lead', path: '/scheidung', count: 2 },
    ],
  });
  assert.deepEqual(data?.goals.find((goal) => goal.label === 'Anfrage')?.pages, [
    { path: '/', count: 3 },
    { path: '/kontakt', count: 3 },
    { path: '/scheidung', count: 2 },
  ]);
});

test('Suchbegriffe der Einstiegsseiten: stärkster neuer je Seite, nur mit Klicks', () => {
  const terms = entrySearchTerms(
    [{ path: '/scheidung', count: 7 }, { path: '/unterhalt', count: 4 }, { path: '/kontakt', count: 2 }],
    {
      '/scheidung/': [{ query: 'scheidung anwalt graz', clicks: 30, impressions: 400 }, { query: 'scheidung kosten', clicks: 50, impressions: 900 }],
      '/unterhalt': [{ query: 'scheidung kosten', clicks: 5, impressions: 80 }, { query: 'unterhalt berechnen', clicks: 3, impressions: 60 }],
      '/kontakt': [{ query: 'kanzlei hofer', clicks: 0, impressions: 40 }],
    },
  );
  assert.deepEqual(terms, ['scheidung kosten', 'unterhalt berechnen']);
  assert.deepEqual(entrySearchTerms([{ path: '/x', count: 1 }], undefined), []);
});

test('Kontakt-Zeile: Art der Signale unabhängig von den Namen', () => {
  assert.equal(contactKindsLabel([{ label: 'Klick auf Telefon' }, { label: 'Klick auf Telefon CTA' }, { label: 'Klick auf E-Mail' }]), 'Telefon oder E-Mail');
  assert.equal(contactKindsLabel([{ label: 'Klick auf WhatsApp' }, { label: 'Anruf-Button' }]), 'Telefon oder WhatsApp');
  assert.equal(contactKindsLabel([{ label: 'Klick auf Telefon' }, { label: 'Route geplant' }]), 'Telefon oder Kontakt-Links');
  assert.equal(contactKindsLabel([{ label: 'Klick auf E-Mail' }, { label: 'Klick auf Telefon' }, { label: 'WhatsApp' }]), 'Telefon, E-Mail oder WhatsApp');
  assert.equal(contactItemLabel('Klick auf Telefon CTA'), 'Telefon CTA');
});

test('DataMax-Kontext: Summe, Arten mit Seiten und Suchbegriffen, Kontakte getrennt', async () => {
  const { conversionGoalsChatContext } = await import('../../src/lib/conversion-goals.ts');
  const text = conversionGoalsChatContext({
    total: { current: 53, previous: 45, previousYear: 40 },
    goals: [{ label: 'Formular-Anfrage', current: 41, previous: 35, pages: [{ path: '/scheidung', count: 15 }] }],
    contacts: { current: 64, previous: 56, items: [{ label: 'Klick auf Telefon', current: 45, previous: 40 }, { label: 'Klick auf E-Mail', current: 19, previous: 16 }] },
    daily: [], previousDaily: [],
    channels: [{ name: 'Organic Search', value: 24 }],
    excludesGoogleAds: true,
  }, { searchTermsByPath: { '/scheidung': [{ query: 'scheidungsanwalt wien', clicks: 12, impressions: 300 }] } });
  assert.match(text, /Gesamt: 53 \(\+17\.8% zur Vorperiode; Vorperiode: 45\)/);
  assert.match(text, /meist ueber \/scheidung \(15\); Suchbegriffe dieser Seiten: "scheidungsanwalt wien"/);
  assert.match(text, /Klicks auf Telefon oder E-Mail \(getrennt, nicht in der Summe\): 64/);
  assert.match(text, /Ohne Abschluesse ueber Google-Anzeigen/);
  assert.doesNotMatch(text, /Umsatz/);

  const yoy = conversionGoalsChatContext({ total: { current: 53, previous: 45, previousYear: 40 }, goals: [], daily: [], previousDaily: [], channels: [] }, { yearOverYear: true, previousYearAvailable: false });
  assert.match(yoy, /Gesamt: 53 \(kein Vergleich zum Vorjahr\)/);
});
