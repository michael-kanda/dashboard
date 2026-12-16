import assert from 'node:assert/strict';
import test from 'node:test';
import type { TechCheckStatus } from '../../src/lib/tech-watch/checks.ts';
import type { StoredCheck } from '../../src/lib/tech-watch/state.ts';
import { buildTechDigestEmail, type DigestNotice } from '../../src/lib/tech-watch/digest.ts';

const AT = new Date('2026-12-16T06:02:00Z');
const state = (status: TechCheckStatus, reason: string, details: Record<string, unknown> = {}): StoredCheck => ({
  status, reason, details, statusSince: AT, checkedAt: AT, notifiedAt: null, notifyCount: 0,
});
const base = { domain: 'muster.at', dashboardUrl: 'https://app.example/projekt/1#section-technik' };

test('Neues Problem: Betreff, Überschrift, Einordnung und Abmeldelink beim Kunden', () => {
  const notices: DigestNotice[] = [{ key: 'reachable', notice: 'problem', state: state('problem', 'timeout') }];
  const mail = buildTechDigestEmail({ ...base, notices, audience: 'customer', unsubscribeUrl: 'https://app.example/ab?x=1&y=2' });
  assert.equal(mail.subject, 'Technik-Wächter: Problem bei muster.at');
  assert.match(mail.text, /- Website antwortet nicht\n  Bitte Webhoster oder Webagentur informieren\./);
  assert.match(mail.text, /Keine Benachrichtigungen mehr erhalten: https:\/\/app.example\/ab\?x=1&y=2/);
  assert.match(mail.html, /href="https:\/\/app.example\/ab\?x=1&amp;y=2"/);
});

test('Betreuer: kein Abmeldelink, eigener Hinweis im Fuß', () => {
  const notices: DigestNotice[] = [{ key: 'noindex', notice: 'problem', state: state('problem', 'meta') }];
  const mail = buildTechDigestEmail({ ...base, notices, audience: 'staff' });
  assert.match(mail.text, /als Betreuung von muster.at/);
  assert.doesNotMatch(mail.text, /Keine Benachrichtigungen/);
  assert.doesNotMatch(mail.html, /Keine Benachrichtigungen/);
});

test('Mehrere Probleme, Erinnerung und Entwarnung in einer Mail', () => {
  const notices: DigestNotice[] = [
    { key: 'top_pages', notice: 'problem', state: state('problem', 'broken', { broken: [{ url: 'https://muster.at/<alt>/', httpStatus: 404 }] }) },
    { key: 'robots', notice: 'problem', state: state('problem', 'blocks_site') },
    { key: 'ssl', notice: 'reminder', state: state('problem', 'expiring', { validTo: '2026-12-28', daysLeft: 12 }) },
    { key: 'tracking', notice: 'resolved', state: state('ok', 'ok') },
  ];
  const mail = buildTechDigestEmail({ ...base, notices, audience: 'customer', isTest: true });
  assert.equal(mail.subject, '[Test] Technik-Wächter: 2 Probleme bei muster.at');
  assert.match(mail.text, /Neues Problem:[\s\S]*Besteht seit einer Woche:[\s\S]*Wieder in Ordnung:\n- Tracking aktiv/);
  assert.match(mail.text, /https:\/\/muster.at\/<alt>\/ \(nicht gefunden\)/);
  assert.match(mail.html, /muster.at\/&lt;alt&gt;\//);
  assert.doesNotMatch(mail.html, /<alt>/);
});

test('Nur Erinnerung oder nur Entwarnung: passender Betreff', () => {
  const reminder = buildTechDigestEmail({ ...base, audience: 'customer', notices: [{ key: 'ssl', notice: 'reminder', state: state('problem', 'expired') }] });
  assert.equal(reminder.subject, 'Erinnerung: Problem bei muster.at besteht weiter');
  const resolved = buildTechDigestEmail({ ...base, audience: 'customer', notices: [{ key: 'reachable', notice: 'resolved', state: state('ok', 'ok') }] });
  assert.equal(resolved.subject, 'Entwarnung: muster.at ist wieder in Ordnung');
  assert.match(resolved.text, /Gute Nachricht/);
});
