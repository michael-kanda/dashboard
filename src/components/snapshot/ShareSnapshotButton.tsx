'use client';
// src/components/snapshot/ShareSnapshotButton.tsx
// Kleiner Knopf im Kopf einer Sektion: macht ein Bild der Sektion (mit Domain, Zeitraum und Stand)
// und bietet Teilen, Kopieren und Herunterladen an. Ohne SnapshotProvider (Gastansicht, Druck)
// erscheint der Knopf nicht.
import { createContext, useContext, useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { BoxArrowUp } from 'react-bootstrap-icons';
import { toast } from 'sonner';
import { track } from '@vercel/analytics';
import { Button, IconButton } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Spinner } from '@/components/ui/Spinner';
import {
  renderSnapshot,
  snapshotFileName,
  SNAPSHOT_IGNORE_ATTR,
  SNAPSHOT_ROOT_ATTR,
  type SnapshotContext,
} from '@/lib/snapshot-image';

const EVENT_CREATED = 'Sektion als Bild';
const EVENT_SHARED = 'Sektion als Bild geteilt';

const Context = createContext<SnapshotContext | null>(null);

export function SnapshotProvider({ value, children }: { value: SnapshotContext; children: ReactNode }) {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** Markiert die Sektion, die fotografiert wird. Auf das äußere Element der Sektion setzen. */
export const snapshotRootProps = { [SNAPSHOT_ROOT_ATTR]: '' } as const;
/** Teile der Sektion, die nicht ins Bild sollen (Bearbeiten, Umschalter ohne Aussage). */
export const snapshotIgnoreProps = { [SNAPSHOT_IGNORE_ATTR]: '' } as const;

type Snapshot = { blob: Blob; file: File; url: string };

export default function ShareSnapshotButton({
  title,
  className = '',
  periodLabel,
  hideComparison = false,
}: {
  title: string;
  className?: string;
  /** Eigener Zeitraum, wenn die Sektion nicht dem gewählten Zeitraum folgt (z. B. immer 26 Wochen). */
  periodLabel?: string;
  /** Sektion ohne Vergleich: keine Vergleichsangabe im Rahmen. */
  hideComparison?: boolean;
}) {
  const dashboardContext = useContext(Context);
  const context = dashboardContext && {
    ...dashboardContext,
    periodLabel: periodLabel ?? dashboardContext.periodLabel,
    comparisonLabel: hideComparison ? undefined : dashboardContext.comparisonLabel,
  };
  const [isBusy, setIsBusy] = useState(false);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  // Vorschau-URL beim Schließen oder Neuerstellen freigeben
  useEffect(() => () => { if (snapshot) URL.revokeObjectURL(snapshot.url); }, [snapshot]);

  if (!context) return null;

  const create = async (event: MouseEvent<HTMLButtonElement>) => {
    const root = event.currentTarget.closest<HTMLElement>(`[${SNAPSHOT_ROOT_ATTR}]`);
    if (!root) return;
    setIsBusy(true);
    try {
      const blob = await renderSnapshot(root, context);
      const file = new File([blob], snapshotFileName(context.domain, title), { type: 'image/png' });
      setSnapshot({ blob, file, url: URL.createObjectURL(blob) });
      track(EVENT_CREATED, { sektion: title });
    } catch (error) {
      console.error('Bild der Sektion fehlgeschlagen:', error);
      toast.error('Das Bild konnte nicht erstellt werden. Bitte erneut versuchen.');
    } finally {
      setIsBusy(false);
    }
  };

  const close = () => setSnapshot(null);

  // Teilen und Kopieren brauchen einen frischen Klick (vor allem Safari), darum erst im Dialog.
  const canShare = Boolean(snapshot && typeof navigator !== 'undefined' && navigator.canShare?.({ files: [snapshot.file] }));
  const canCopy = typeof window !== 'undefined' && 'ClipboardItem' in window && Boolean(navigator.clipboard?.write);

  const share = async () => {
    if (!snapshot) return;
    try {
      await navigator.share({ files: [snapshot.file], title: `${title} · ${context.domain ?? ''}`.trim() });
      track(EVENT_SHARED, { sektion: title, weg: 'teilen' });
      close();
    } catch (error) {
      // Abbrechen im Teilen-Menü ist kein Fehler
      if (error instanceof DOMException && error.name === 'AbortError') return;
      toast.error('Teilen hat nicht geklappt. Bitte das Bild herunterladen.');
    }
  };

  const copy = async () => {
    if (!snapshot) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': snapshot.blob })]);
      track(EVENT_SHARED, { sektion: title, weg: 'kopieren' });
      toast.success('Bild kopiert. Sie können es jetzt in E-Mail oder Chat einfügen.');
    } catch {
      toast.error('Kopieren nicht möglich. Bitte das Bild herunterladen.');
    }
  };

  const download = () => {
    if (!snapshot) return;
    const link = document.createElement('a');
    link.href = snapshot.url;
    link.download = snapshot.file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    track(EVENT_SHARED, { sektion: title, weg: 'herunterladen' });
  };

  return (
    <>
      <IconButton
        label="Als Bild teilen"
        onClick={create}
        disabled={isBusy}
        className={`shrink-0 print:hidden ${className}`}
        {...snapshotIgnoreProps}
      >
        {isBusy ? <Spinner size={16} className="text-current" label="Bild wird erstellt" /> : <BoxArrowUp size={16} aria-hidden="true" />}
      </IconButton>

      <Dialog
        open={Boolean(snapshot)}
        onClose={close}
        title="Als Bild teilen"
        footer={
          <>
            <Button variant="secondary" onClick={download} className={canShare || canCopy ? 'mr-auto' : ''}>
              Herunterladen
            </Button>
            {canCopy && <Button variant={canShare ? 'secondary' : 'primary'} onClick={copy}>Kopieren</Button>}
            {canShare && <Button onClick={share}>Teilen</Button>}
          </>
        }
      >
        {snapshot && (
          <div className="space-y-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- lokales Bild aus dem Browser */}
            <img
              src={snapshot.url}
              alt={`Bild der Sektion „${title}“`}
              className="max-h-[50vh] w-full rounded-md border border-border object-contain"
            />
            <p className="text-14 text-muted">
              Wer das Bild bekommt, sieht diese Zahlen, braucht aber keinen Zugang zum Dashboard.
            </p>
          </div>
        )}
      </Dialog>
    </>
  );
}
