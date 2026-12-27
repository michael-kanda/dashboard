'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { inputClasses } from '@/components/ui/Field';
import ShareDurationPicker from '@/components/ShareDurationPicker';
import { DEFAULT_SHARE_LINK_HOURS, type ShareLinkHours } from '@/lib/share-link-duration';

// Erstellt einen Gastlink (nur lesen) mit wählbarer Gültigkeit und bietet ihn zum Kopieren an.
export default function ShareLinkDialog({
  projectId,
  open,
  onClose,
}: {
  projectId: string;
  open: boolean;
  onClose: () => void;
}) {
  const [link, setLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [hours, setHours] = useState<ShareLinkHours>(DEFAULT_SHARE_LINK_HOURS);
  const [isBusy, setIsBusy] = useState(false);

  const request = async (method: 'POST' | 'DELETE', body?: { hours: ShareLinkHours }) => {
    setIsBusy(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/share-link`, {
        method,
        ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Aktion fehlgeschlagen');
      return data;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Aktion fehlgeschlagen');
      return null;
    } finally {
      setIsBusy(false);
    }
  };

  const createLink = async () => {
    const data = await request('POST', { hours });
    if (data) setLink({ url: `${window.location.origin}${data.path}`, expiresAt: data.expiresAt });
  };

  const copyLink = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      toast.success('Link kopiert');
    } catch {
      toast.error('Kopieren nicht möglich, bitte den Link markieren und kopieren');
    }
  };

  const revokeAll = async () => {
    const data = await request('DELETE');
    if (data) {
      setLink(null);
      toast.success(data.revoked === 1 ? '1 Link widerrufen' : `${data.revoked} Links widerrufen`);
    }
  };

  const expiresLabel = link
    ? new Date(link.expiresAt).toLocaleString('de-AT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Gastlink teilen"
      footer={
        <>
          <Button variant="destructive" onClick={revokeAll} disabled={isBusy} className="mr-auto">
            Alle Links widerrufen
          </Button>
          {link ? (
            <Button onClick={copyLink}>Link kopieren</Button>
          ) : (
            <Button onClick={createLink} disabled={isBusy}>{isBusy ? 'Erstellt …' : 'Link erstellen'}</Button>
          )}
        </>
      }
    >
      <div className="space-y-3 text-15 text-body">
        <p>
          Wer den Link hat, sieht dieses Projekt ohne Anmeldung, nur zum Lesen.
          Bearbeiten, KI-Analyse und Chat sind gesperrt.
        </p>
        {!link && <ShareDurationPicker value={hours} onChange={setHours} disabled={isBusy} />}
        {link && (
          <div className="space-y-1.5">
            <label htmlFor="share-link-url" className="text-13 font-semibold text-muted">Gastlink</label>
            <input
              id="share-link-url"
              readOnly
              value={link.url}
              onFocus={(e) => e.currentTarget.select()}
              className={`${inputClasses} font-mono text-13`}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-13 text-muted">Gültig bis {expiresLabel} Uhr.</p>
              <Button variant="plain" size="sm" onClick={() => setLink(null)} disabled={isBusy}>Neuen Link erstellen</Button>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
