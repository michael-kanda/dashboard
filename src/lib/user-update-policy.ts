// Label (mandant_id) und Rechte (permissions) beim Bearbeiten eines Kontos (PUT /api/users/[id]).
// Ohne Datenbank und ohne @/-Importe, damit die Tests die Regeln direkt prüfen können.
//
// - Das Label ändern nur Superadmins. Sonst könnte ein Label-Admin sein eigenes Konto in ein
//   fremdes Label verschieben und sich dort Kundenprojekte zuweisen.
// - Rechte ändern nur Superadmins, und nie am eigenen Konto (das verbietet die Route ohnehin).
// - Fehlt ein Feld im Formular, bleibt der gespeicherte Wert (früher wurde er geleert).

/** Rechte sind kurze Kennungen wie kann_admins_verwalten; nichts, was die Postgres-Liste aufbrechen kann. */
const PERMISSION_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;

export interface LabelAndRightsInput {
  editorRole: string | null | undefined;
  isOwnProfile: boolean;
  target: { mandant_id: string | null; permissions: string[] | null };
  /** Der Body der Anfrage; nur mandant_id und permissions werden gelesen. */
  body: Record<string, unknown>;
}

export type LabelAndRightsResult =
  | { ok: true; mandantId: string | null; permissions: string[] }
  | { ok: false; status: 400 | 403; message: string };

function normalizeLabel(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function samePermissions(a: string[], b: string[]): boolean {
  const left = [...new Set(a)].sort();
  const right = [...new Set(b)].sort();
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

export function resolveLabelAndRights(input: LabelAndRightsInput): LabelAndRightsResult {
  const isSuperAdmin = input.editorRole === 'SUPERADMIN';
  const currentLabel = input.target.mandant_id ?? null;
  const currentPermissions = Array.isArray(input.target.permissions) ? input.target.permissions : [];

  // Label
  let mandantId = currentLabel;
  if ('mandant_id' in input.body) {
    const requested = normalizeLabel(input.body.mandant_id);
    if (requested === undefined) {
      return { ok: false, status: 400, message: 'Das Label ist ungültig.' };
    }
    if (requested !== currentLabel) {
      if (!isSuperAdmin) {
        return { ok: false, status: 403, message: 'Nur Superadmins dürfen das Label ändern.' };
      }
      mandantId = requested;
    }
  }

  // Rechte (null heißt wie früher: nicht mitgeschickt)
  let permissions = currentPermissions;
  const rawPermissions = input.body.permissions;
  if (rawPermissions !== undefined && rawPermissions !== null) {
    if (!Array.isArray(rawPermissions) || !rawPermissions.every((item) => typeof item === 'string')) {
      return { ok: false, status: 400, message: 'Die Rechte sind ungültig.' };
    }
    const requested = [...new Set(rawPermissions.map((item) => item.trim()).filter(Boolean))];
    if (!requested.every((item) => PERMISSION_PATTERN.test(item))) {
      return { ok: false, status: 400, message: 'Die Rechte sind ungültig.' };
    }
    if (!samePermissions(requested, currentPermissions)) {
      if (!isSuperAdmin || input.isOwnProfile) {
        return { ok: false, status: 403, message: 'Nur Superadmins dürfen Rechte ändern, und nicht am eigenen Konto.' };
      }
      permissions = requested;
    }
  }

  return { ok: true, mandantId, permissions };
}

/** Postgres-Liste für die Spalte permissions (text[]); jeder Eintrag in Anführungszeichen. */
export function toPgTextArray(values: string[]): string {
  return `{${values.map((value) => `"${value.replace(/["\\]/g, '\\$&')}"`).join(',')}}`;
}
