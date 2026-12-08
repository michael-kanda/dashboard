import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveLabelAndRights, toPgTextArray } from '../../src/lib/user-update-policy.ts';

const labelAdmin = { mandant_id: 'label-x', permissions: ['kann_admins_verwalten'] };

test('a label admin cannot move their own account into another label', () => {
  const result = resolveLabelAndRights({
    editorRole: 'ADMIN',
    isOwnProfile: true,
    target: labelAdmin,
    body: { mandant_id: 'label-y' },
  });
  assert.equal(result.ok, false);
  assert.equal(result.ok ? 0 : result.status, 403);
});

test('admins cannot change or clear the label of a project', () => {
  for (const mandant_id of ['label-y', null, '']) {
    const result = resolveLabelAndRights({
      editorRole: 'ADMIN',
      isOwnProfile: false,
      target: { mandant_id: 'label-x', permissions: [] },
      body: { mandant_id },
    });
    assert.equal(result.ok, false, `mandant_id ${String(mandant_id)}`);
  }
});

test('admins may resend the unchanged label', () => {
  const result = resolveLabelAndRights({
    editorRole: 'ADMIN',
    isOwnProfile: false,
    target: { mandant_id: 'label-x', permissions: [] },
    body: { mandant_id: ' label-x ' },
  });
  assert.deepEqual(result, { ok: true, mandantId: 'label-x', permissions: [] });
});

test('missing label and rights keep the stored values', () => {
  const result = resolveLabelAndRights({
    editorRole: 'ADMIN',
    isOwnProfile: false,
    target: { mandant_id: 'label-x', permissions: ['kann_admins_verwalten'] },
    body: { email: 'a@example.test', permissions: null },
  });
  assert.deepEqual(result, { ok: true, mandantId: 'label-x', permissions: ['kann_admins_verwalten'] });
});

test('only superadmins change rights, never on their own account', () => {
  const grant = { permissions: ['kann_admins_verwalten'] };
  const target = { mandant_id: 'label-x', permissions: [] };
  assert.equal(resolveLabelAndRights({ editorRole: 'ADMIN', isOwnProfile: false, target, body: grant }).ok, false);
  assert.equal(resolveLabelAndRights({ editorRole: 'ADMIN', isOwnProfile: true, target, body: grant }).ok, false);
  assert.equal(resolveLabelAndRights({ editorRole: 'SUPERADMIN', isOwnProfile: true, target, body: grant }).ok, false);
  assert.deepEqual(
    resolveLabelAndRights({ editorRole: 'SUPERADMIN', isOwnProfile: false, target, body: grant }),
    { ok: true, mandantId: 'label-x', permissions: ['kann_admins_verwalten'] },
  );
});

test('superadmins can move an account to another label', () => {
  const result = resolveLabelAndRights({
    editorRole: 'SUPERADMIN',
    isOwnProfile: false,
    target: { mandant_id: 'label-x', permissions: [] },
    body: { mandant_id: 'label-y' },
  });
  assert.deepEqual(result, { ok: true, mandantId: 'label-y', permissions: [] });
});

test('rights that could break the postgres list are rejected', () => {
  for (const permissions of [['a,kann_admins_verwalten'], ['x}'], [1], 'kann_admins_verwalten']) {
    const result = resolveLabelAndRights({
      editorRole: 'SUPERADMIN',
      isOwnProfile: false,
      target: { mandant_id: null, permissions: [] },
      body: { permissions },
    });
    assert.equal(result.ok, false, JSON.stringify(permissions));
  }
});

test('builds a quoted postgres text array', () => {
  assert.equal(toPgTextArray([]), '{}');
  assert.equal(toPgTextArray(['kann_admins_verwalten', 'a"b']), '{"kann_admins_verwalten","a\\"b"}');
});
