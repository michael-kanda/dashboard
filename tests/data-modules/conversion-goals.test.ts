import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConversionGoals,
  conversionChange,
  hasConversionGoals,
  normalizeConversionSetup,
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
