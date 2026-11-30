// src/lib/share-link-access.ts
// Lesender Zugriff über einen Gastlink: Die Gastansicht (/teilen/[token]) hat keine Sitzung und schickt
// den Token im Header x-share-token mit. Er gilt nur für genau das freigegebene Projekt und nur für
// lesende Abrufe (GET); schreibende Routen prüfen weiter ausschließlich die Sitzung.
import { resolveShareLink } from '@/lib/share-links';
import { SHARE_TOKEN_HEADER } from '@/lib/share-link-header';

export async function guestCanReadProject(request: Request, projectId: string | null | undefined): Promise<boolean> {
  const token = request.headers.get(SHARE_TOKEN_HEADER);
  if (!token || !projectId) return false;
  const link = await resolveShareLink(token).catch(() => null);
  return link?.projectId === projectId;
}
