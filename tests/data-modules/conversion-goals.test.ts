import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addGoogleAdsDaily,
  googleAdsSourceLabel,
  resolveGoogleAdsConversions,
  withGoogleAdsConversions,
  conversionGoalEventNames,
  buildConversionGoals,
  confirmationPaths,
  contactItemLabel,
  contactKindsLabel,
  conversionSubject,
  conversionChange,
  entrySearchTerms,
  hasConversionGoals,
  normalizeConversionSetup,
  normalizeEntryPath,
  purchasedItemLabels,
  shortenItemName,
  suggestEventMapping,
  topPurchasedItems,
  weeklyTotals,
  type ConversionSetup,
} from '../../src/lib/conversion-goals.ts';
import { conversionGoalsChatContext } from '../../src/lib/conversion-goals-chat.ts';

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

test('Gekaufte Artikel: je Name zusammengefasst, nach Stück, nur bei der Art mit purchase', () => {
  // Zeilen wie aus GA4 (je Herkunft eine), mit „(not set)“ und Artikeln ohne Kauf
  const rows = [
    { name: 'VERBOTSAUFKLEBER - KEIN HUNDEKLO - DESIGN 01', count: 1, revenue: 6.5 },
    { name: 'TYPENSCHILD (TYPENAUFKLEBER) N02 - 120x65 MM - MIT MM-ANGABE', count: 2, revenue: 57 },
    { name: 'VERBOTSAUFKLEBER  - KEIN HUNDEKLO - DESIGN 01 ', count: 1, revenue: 6.5 },
    { name: 'TRODAT PRINTY 4924 - STEMPEL FÜR SACHVERSTÄNDIGE', count: 1, revenue: 51.6 },
    { name: 'AMANO Stempelkarte F9501 - Paket', count: 1, revenue: 19.8 },
    { name: '(not set)', count: 5, revenue: 0 },
    { name: 'AUFKLEBER - ERSTE HILFE', count: 0, revenue: 0 },
  ];
  assert.deepEqual(topPurchasedItems(rows), [
    { name: 'TYPENSCHILD (TYPENAUFKLEBER) N02 - 120x65 MM - MIT MM-ANGABE', count: 2, revenue: 57 },
    { name: 'VERBOTSAUFKLEBER - KEIN HUNDEKLO - DESIGN 01', count: 2, revenue: 13 },
    { name: 'TRODAT PRINTY 4924 - STEMPEL FÜR SACHVERSTÄNDIGE', count: 1, revenue: 51.6 },
  ]);

  const shop: ConversionSetup = {
    projectType: 'both',
    events: [
      { name: 'purchase', group: 'goal', label: 'Online-Kauf' },
      { name: 'generate_lead', group: 'goal', label: 'Anfrage' },
    ],
  };
  const data = buildConversionGoals(shop, {
    totals: [
      { eventName: 'purchase', period: 'current', count: 9 },
      { eventName: 'generate_lead', period: 'current', count: 4 },
    ],
    daily: [],
    channels: [],
    withPreviousYear: false,
    items: rows,
  });
  assert.equal(data?.goals.find((goal) => goal.label === 'Online-Kauf')?.items?.length, 3);
  assert.equal(data?.goals.find((goal) => goal.label === 'Anfrage')?.items, undefined);
  assert.match(conversionGoalsChatContext(data!), /meistgekaufte Artikel: TYPENSCHILD \(TYPENAUFKLEBER\) N02 - 120x65 MM - MIT MM-ANGABE \(2 Stueck\)/);

  // Ohne purchase in der Zuordnung keine Artikel, auch wenn GA4 welche liefert
  const service = buildConversionGoals(setup, {
    totals: [{ eventName: 'generate_lead', period: 'current', count: 4 }], daily: [], channels: [], withPreviousYear: false, items: rows,
  });
  assert.ok(service?.goals.every((goal) => goal.items === undefined));
});

test('Artikelnamen kürzen: am Trennstrich, und nie zwei gleiche kurze Namen', () => {
  assert.equal(shortenItemName('TYPENSCHILD (TYPENAUFKLEBER) N02 - 120x65 MM - MIT MM-ANGABE'), 'TYPENSCHILD (TYPENAUFKLEBER) N02 …');
  assert.equal(shortenItemName('AMANO Stempelkarte F9501 - Paket'), 'AMANO Stempelkarte F9501 - Paket');
  // Zwei Varianten desselben Aufklebers dürfen nicht gleich aussehen
  assert.deepEqual(purchasedItemLabels([
    'VERBOTSAUFKLEBER - KEIN HUNDEKLO - DESIGN 01',
    'VERBOTSAUFKLEBER  - KEIN HUNDEKLO - DESIGN 02A'.replace(/\s+/g, ' '),
    'HAUSNUMMERNSCHILD - EMAIL - 250x200 mm - HAUSNUMMER UND STRASSENNAMEN',
  ]), [
    'VERBOTSAUFKLEBER - KEIN HUNDEKLO - DESIGN 01',
    'VERBOTSAUFKLEBER - KEIN HUNDEKLO - DESIGN 02A',
    'HAUSNUMMERNSCHILD - EMAIL …',
  ]);
});

test('Wortwahl: Käufe, Käufe und Anfragen oder Anfragen', () => {
  const revenue = { current: 461, previous: 400, currency: 'EUR', purchases: 9 };
  const goal = (label: string) => ({ label, current: 1, previous: 1 });
  assert.equal(conversionSubject({ revenue, goals: [goal('Online-Kauf')] }).noun, 'Käufe');
  assert.equal(conversionSubject({ revenue, goals: [goal('Online-Kauf'), goal('Anfrage')] }).noun, 'Käufe und Anfragen');
  assert.equal(conversionSubject({ goals: [goal('Anfrage')] }).noun, 'Anfragen');
});

test('Google-Anzeigen: in allen Zahlen enthalten, kein Anteil aus GA4', () => {
  const shop: ConversionSetup = {
    projectType: 'both',
    events: [
      { name: 'purchase', group: 'goal', label: 'Online-Kauf' },
      { name: 'generate_lead', group: 'goal', label: 'Anfrage' },
    ],
  };
  const data = buildConversionGoals(shop, {
    totals: [
      { eventName: 'purchase', period: 'current', count: 14 },
      { eventName: 'purchase', period: 'previous', count: 11 },
      { eventName: 'generate_lead', period: 'current', count: 3 },
    ],
    daily: [],
    channels: [{ name: 'Organic Search', value: 6 }, { name: 'Paid Search', value: 5 }],
    withPreviousYear: true,
    revenue: { current: 708.9, previous: 600, previousYear: 0, currency: 'EUR' },
  });
  assert.equal(data?.total.current, 17);
  assert.equal(data?.revenue?.current, 708.9);
  assert.equal(data?.excludesGoogleAds, undefined);
  assert.equal('googleAds' in (data ?? {}), false);
  const text = conversionGoalsChatContext(data!);
  assert.match(text, /Herkunft der Abschluesse: Google & Suche 6, Such-Anzeigen 5/);
  assert.match(text, /Anzeigen nur, soweit GA4 sie sieht/);
  assert.doesNotMatch(text, /Ohne Abschluesse ueber Google-Anzeigen/);
});

test('Mit Google Ads: Website ohne Anzeigen plus Conversions aus Google Ads, alles summiert auf', () => {
  const kanzlei: ConversionSetup = {
    projectType: 'service',
    events: [
      { name: 'phone_call_click', group: 'goal', label: 'Klick auf Telefon CTA' },
      { name: 'danke', group: 'goal', label: 'Formular Anfrage' },
    ],
  };
  // GA4 ohne Google-Anzeigen (ohne google / cpc und Cross-network), Zahlen wie bei einer echten Kanzlei
  const data = buildConversionGoals(kanzlei, {
    totals: [
      { eventName: 'phone_call_click', period: 'current', count: 14 },
      { eventName: 'danke', period: 'current', count: 15 },
    ],
    daily: [],
    channels: [{ name: 'Organic Search', value: 25 }, { name: 'Direct', value: 3 }, { name: 'AI Assistant', value: 1 }],
    withPreviousYear: false,
    excludesGoogleAds: true,
  })!;
  assert.equal(data.excludesGoogleAds, true);
  const combined = withGoogleAdsConversions(data, 7.6)!;
  assert.deepEqual({ total: combined.total, website: combined.website, ads: combined.ads }, { total: 37, website: 29, ads: 8 });
  assert.deepEqual(combined.channels, [
    { name: 'Organic Search', value: 25 },
    { name: 'Google Ads', value: 8 },
    { name: 'Direct', value: 3 },
    { name: 'AI Assistant', value: 1 },
  ]);
  // Arten (29) plus Google Ads (8) und Herkunft ergeben dieselbe Summe wie die große Zahl
  assert.equal(data.goals.reduce((sum, goal) => sum + goal.current, 0) + combined.ads, combined.total);
  assert.equal(combined.channels.reduce((sum, channel) => sum + channel.value, 0), combined.total);

  // Ohne Zahl aus Google Ads oder mit Daten samt Anzeigen: nichts dazurechnen, sonst doppelt
  assert.equal(withGoogleAdsConversions(data, undefined), null);
  assert.equal(withGoogleAdsConversions(data, Number.NaN), null);
  assert.equal(withGoogleAdsConversions({ ...data, excludesGoogleAds: undefined }, 8), null);
});

test('conversionChange und weeklyTotals', () => {
  assert.equal(conversionChange(53, 45)?.toFixed(1), '17.8');
  assert.equal(conversionChange(5, 0), null);
  assert.equal(conversionChange(5, undefined), null);
  const start = Date.UTC(2026, 10, 1);
  const daily = Array.from({ length: 28 }, (_, i) => ({ date: start + i * 86_400_000, value: 1 }));
  assert.deepEqual(weeklyTotals(daily, 28), [7, 7, 7, 7]);
  assert.deepEqual(weeklyTotals([], 28), []);
  // Wochen ab dem ersten Tag des Zeitraums, auch wenn der erste Abschluss später kam
  const late = [{ date: start + 9 * 86_400_000, value: 2 }, { date: start + 20 * 86_400_000, value: 1 }];
  assert.deepEqual(weeklyTotals(late, 28, start), [0, 2, 1, 0]);
  // Tage außerhalb des Zeitraums zählen nicht, statt sich in der letzten Woche zu sammeln
  const outside = [{ date: start - 5 * 86_400_000, value: 4 }, { date: start + 3 * 86_400_000, value: 1 }, { date: start + 40 * 86_400_000, value: 6 }];
  assert.deepEqual(weeklyTotals(outside, 28, start), [1, 0, 0, 0]);
  // Mitternacht in einer anderen Zeitzone (eine Stunde früher) bleibt derselbe Tag
  assert.deepEqual(weeklyTotals([{ date: start - 3_600_000, value: 1 }], 28, start), [1, 0, 0, 0]);
  // 30 Tage: vier ganze Wochen bis zum letzten Tag, keine angebrochene fünfte Woche
  const thirty = Array.from({ length: 30 }, (_, i) => ({ date: start + i * 86_400_000, value: 1 }));
  assert.deepEqual(weeklyTotals(thirty, 30, start), [7, 7, 7, 7]);
  // Unter einer Woche: alles in einem Wert
  assert.deepEqual(weeklyTotals(thirty.slice(0, 5), 5, start), [5]);
});

test('Verlauf: Nullzeilen aus GA4 (anderer Zeitraum) gehören nicht in die Tagesreihe', () => {
  // GA4 liefert bei zwei Zeiträumen jedes Datum in beiden, im fremden mit 0.
  const day = (offset: number) => Date.UTC(2026, 10, 12) + offset * 86_400_000;
  const data = buildConversionGoals(setup, {
    totals: [{ eventName: 'generate_lead', period: 'current', count: 3 }],
    daily: [
      { eventName: 'generate_lead', period: 'current', date: day(-25), count: 0 },
      { eventName: 'generate_lead', period: 'previous', date: day(-25), count: 4 },
      { eventName: 'generate_lead', period: 'current', date: day(2), count: 3 },
      { eventName: 'generate_lead', period: 'previous', date: day(2), count: 0 },
    ],
    channels: [],
    withPreviousYear: false,
  });
  assert.deepEqual(data?.daily, [{ date: day(2), value: 3 }]);
  assert.deepEqual(data?.previousDaily, [{ date: day(-25), value: 4 }]);
  assert.deepEqual(weeklyTotals(data!.daily, 30, day(0)), [3, 0, 0, 0]);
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

  // Shop-Bestätigungen: jede Bestellnummer eine eigene Seite mit einem Aufruf, nur am Namen erkennbar
  assert.deepEqual(confirmationPaths([
    { eventName: 'purchase', path: '/kasse/order-received/19489/', count: 1 },
    { eventName: 'purchase', path: '/kasse/bestellung-erhalten/19490', count: 1 },
    { eventName: 'purchase', path: '/checkouts/c/abc123/thank_you', count: 1 },
    { eventName: 'purchase', path: '/produkt/amano-stempelkarte', count: 1 },
  ], ['purchase']), ['/checkouts/c/abc123/thank_you', '/kasse/bestellung-erhalten/19490', '/kasse/order-received/19489']);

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
  const { conversionGoalsChatContext } = await import('../../src/lib/conversion-goals-chat.ts');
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

test('GA4-Abfrage gibt „ohne Google-Anzeigen“ an das Ergebnis weiter, sonst fehlt Google Ads im Dashboard', async () => {
  // Die GA4-Funktion lässt sich hier nicht aufrufen (Pfad-Aliase, Google-Zugang). Ohne diese Weitergabe
  // zählte GA4 ohne Anzeigen, das Dashboard rechnete die Conversions aus Google Ads aber nie dazu.
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../../src/lib/google/ga4-conversion-goals.ts', import.meta.url), 'utf8');
  const call = source.slice(source.lastIndexOf('return buildConversionGoals('));
  assert.match(call.slice(0, call.indexOf('});')), /excludesGoogleAds:\s*excludeGoogleAds/);
});

test('Shop mit Google Ads: Umsatz und Ø über alle Käufe, nur mit Conversion-Wert aus Google Ads', () => {
  const shop: ConversionSetup = { projectType: 'shop', events: [{ name: 'purchase', group: 'goal', label: 'Online-Kauf' }] };
  // Website ohne Anzeigen: 9 Käufe, € 461
  const data = buildConversionGoals(shop, {
    withPreviousYear: false,
    totals: [{ eventName: 'purchase', period: 'current', count: 9 }],
    daily: [],
    channels: [{ name: 'Organic Search', value: 6 }, { name: 'Direct', value: 3 }],
    revenue: { current: 461, previous: 363, currency: 'EUR' },
    excludesGoogleAds: true,
  })!;

  // Mit Wert aus Google Ads: 13 Käufe, € 461 + € 220 = € 681, Ø 681 / 13
  const withValue = withGoogleAdsConversions(data, 4, 220)!;
  assert.equal(withValue.total, 13);
  assert.equal(withValue.revenue?.total, 681);
  assert.equal(withValue.revenue?.ads, 220);
  assert.equal(withValue.revenue?.perOrder, 681 / 13);

  // Ohne Wert aus Google Ads: Umsatz und Ø nur Website, € 461 über 9 Käufe
  const withoutValue = withGoogleAdsConversions(data, 4)!;
  assert.equal(withoutValue.total, 13);
  assert.equal(withoutValue.revenue?.ads, undefined);
  assert.equal(withoutValue.revenue?.total, 461);
  assert.equal(withoutValue.revenue?.perOrder, 461 / 9);

  // Ohne Umsatz (Kanzlei) kein revenue
  const service: ConversionSetup = { projectType: 'service', events: [{ name: 'danke', group: 'goal', label: 'Anfrage' }] };
  const lead = buildConversionGoals(service, {
    withPreviousYear: false, totals: [{ eventName: 'danke', period: 'current', count: 5 }], daily: [], channels: [], excludesGoogleAds: true,
  })!;
  assert.equal(withGoogleAdsConversions(lead, 2, 100)?.revenue, undefined);
});

test('Abschluss-Ereignisse für Google Ads ohne Sheet: nur Abschlüsse, ohne Kontakt-Signale', () => {
  assert.deepEqual(conversionGoalEventNames(null), []);
  assert.deepEqual(
    conversionGoalEventNames({
      projectType: 'service',
      events: [
        { name: 'phone_call_click', group: 'goal', label: 'Klick auf Telefon CTA' },
        { name: 'danke', group: 'goal', label: 'Formular Anfrage' },
        { name: 'tel', group: 'contact', label: 'Telefon' },
        { name: 'scroll', group: 'ignore', label: 'Scrollen' },
      ],
    }),
    ['danke', 'phone_call_click'],
  );
});

test('Google Ads ohne Sheet zählt die festgelegten Abschlüsse, nicht alle Schlüsselereignisse', async () => {
  // Sonst zählte „Über Google-Anzeigen“ auch Kontakt-Signale, die in GA4 als Schlüsselereignis markiert sind.
  const { readFile } = await import('node:fs/promises');
  const loader = await readFile(new URL('../../src/lib/google-data-loader.ts', import.meta.url), 'utf8');
  assert.match(loader, /getGoogleAdsReport\(propertyId, startDateStr, endDateStr, \{\s*(\/\/[^\n]*\s*)?goalEvents: conversionGoalEventNames\(/);
  const ads = await readFile(new URL('../../src/lib/google/ads.ts', import.meta.url), 'utf8');
  const lookups = ads.match(/metrics: \[\{ name: conversionMetric \}\],\s*dimensionFilter: conversionFilter,/g) ?? [];
  assert.ok(lookups.length >= 4, `Gesamtwert und Kampagne, Anzeigengruppe, Suchbegriff gefiltert (gefunden: ${lookups.length})`);
});

test('Quelle der Anzeigen: 1. Sheet, 2. GA4, nur bei Abschlüssen ohne Anzeigen', () => {
  const ga4 = { conversions: 4, value: 120, daily: { byDate: { '2026-12-01': 3, '2026-12-10': 1 } } };
  const data = { excludesGoogleAds: true, googleAdsGa4: ga4 };

  // Sheet mit Zahl geht vor, auch mit 0 Conversions
  assert.deepEqual(resolveGoogleAdsConversions(data, { conversions: 6, value: 300, daily: { byDate: {} } }),
    { source: 'sheet', conversions: 6, value: 300, daily: { byDate: {} } });
  assert.equal(resolveGoogleAdsConversions(data, { conversions: 0 })?.source, 'sheet');
  // Sheet ohne Zahl (Fehler, keine Daten): GA4
  assert.deepEqual(resolveGoogleAdsConversions(data, { conversions: undefined }), { source: 'ga4', conversions: 4, value: 120, daily: ga4.daily });
  assert.equal(resolveGoogleAdsConversions(data)?.source, 'ga4');
  // Anzeigen schon in den Abschlüssen oder keine Quelle: nichts
  assert.equal(resolveGoogleAdsConversions({ googleAdsGa4: ga4 }, { conversions: 6 }), undefined);
  assert.equal(resolveGoogleAdsConversions({ excludesGoogleAds: true }), undefined);

  assert.equal(googleAdsSourceLabel('sheet'), 'Google Ads');
  assert.equal(googleAdsSourceLabel('ga4'), 'Google Analytics');
});

test('Verlauf: Website pro Tag plus Anzeigen pro Tag, nur im Zeitraum', () => {
  // Website-Werte als Mitternacht in Wien (UTC+1), wie parseGa4Date sie auf einem Rechner in Wien liefert
  const vienna = (date: string) => Date.parse(`${date}T00:00:00+01:00`);
  const website = [{ date: vienna('2026-12-02'), value: 1 }, { date: vienna('2026-12-05'), value: 2 }];
  const ads = { byDate: { '2026-11-30': 9, '2026-12-02': 1, '2026-12-03': 2, '2026-12-20': 5 } };
  const merged = addGoogleAdsDaily(website, ads, '2026-12-01', '2026-12-16');
  assert.deepEqual(merged, [
    { date: vienna('2026-12-02'), value: 2 },
    { date: vienna('2026-12-03'), value: 2 },
    { date: vienna('2026-12-05'), value: 2 },
  ]);
  // Website-Reihe bleibt unverändert
  assert.equal(website[0].value, 1);
  // Erst ab dem ersten Tag der Quelle, ohne Anzeigen unverändert
  assert.deepEqual(addGoogleAdsDaily(website, { ...ads, firstDataDate: '2026-12-03' }, '2026-12-01', '2026-12-16').map((point) => point.value), [1, 2, 2]);
  assert.equal(addGoogleAdsDaily(website, undefined, '2026-12-01', '2026-12-16'), website);
});
