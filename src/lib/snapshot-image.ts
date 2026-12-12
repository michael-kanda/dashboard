// src/lib/snapshot-image.ts
// „Als Bild teilen“: fotografiert eine Dashboard-Sektion und setzt sie in einen Rahmen mit
// Domain, Zeitraum, Vergleich und Stand. Ohne diesen Zusammenhang wäre eine Zahl wie „+38 %“
// für Empfänger nicht einzuordnen. Läuft nur im Browser.
import { domToCanvas } from 'modern-screenshot';

export interface SnapshotContext {
  domain?: string;
  /** z. B. „01.11.2026 – 30.11.2026“ */
  periodLabel?: string;
  /** z. B. „Vorperiode (01.10.2026 – 31.10.2026)“ */
  comparisonLabel?: string;
}

/** Elemente mit diesem Attribut (Teilen-Knopf, Bearbeiten-Bereiche) fehlen im Bild. */
export const SNAPSHOT_IGNORE_ATTR = 'data-snapshot-ignore';
/** Die Sektion, die fotografiert wird; der Knopf sucht den nächsten Vorfahren mit diesem Attribut. */
export const SNAPSHOT_ROOT_ATTR = 'data-snapshot-root';

const SCALE = 2;

function cssVar(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

export function snapshotFileName(domain: string | undefined, title: string, date = new Date()): string {
  const slug = (text: string) => text
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const parts = [domain ? slug(domain) : '', slug(title), date.toISOString().slice(0, 10)].filter(Boolean);
  return `${parts.join('_')}.png`;
}

/**
 * Wartet, bis sich in der Sektion nichts mehr ändert. Recharts zeichnet Linien per Animation
 * nach dem Einblenden; ein Klick in dieser Zeit ergäbe sonst ein leeres Diagramm.
 */
function waitUntilStill(node: HTMLElement, quietMs = 300, maxMs = 2000): Promise<void> {
  return new Promise((resolve) => {
    let quietTimer = window.setTimeout(done, quietMs);
    const maxTimer = window.setTimeout(done, maxMs);
    const observer = new MutationObserver(() => {
      window.clearTimeout(quietTimer);
      quietTimer = window.setTimeout(done, quietMs);
    });
    observer.observe(node, { subtree: true, attributes: true, childList: true, characterData: true });
    function done() {
      observer.disconnect();
      window.clearTimeout(quietTimer);
      window.clearTimeout(maxTimer);
      resolve();
    }
  });
}

export async function renderSnapshot(node: HTMLElement, context: SnapshotContext, date = new Date()): Promise<Blob> {
  const page = cssVar('--dp-page', '#FFFFFF');
  const heading = cssVar('--dp-text-heading', '#1D1D1F');
  const muted = cssVar('--dp-text-muted', '#636366');
  const border = cssVar('--dp-border-default', 'rgba(0, 0, 0, 0.08)');
  const fontFamily = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';

  // Schriften fertig laden, sonst fehlen sie im Bild.
  await document.fonts?.ready;
  await waitUntilStill(node);

  // Die Kopie übernimmt nur Attribute, nicht die gewählte Option eines <select>. Ohne das zeigte
  // das Bild z. B. „Impressionen“ über einem Diagramm der Google-Klicks.
  const marked = Array.from(node.querySelectorAll('select'))
    .map((select) => select.selectedOptions[0])
    .filter((option): option is HTMLOptionElement => Boolean(option) && !option.hasAttribute('selected'));
  marked.forEach((option) => option.setAttribute('selected', ''));

  let shot: HTMLCanvasElement;
  try {
    shot = await domToCanvas(node, {
      scale: SCALE,
      backgroundColor: page,
      filter: (el) => !(el instanceof Element && el.hasAttribute(SNAPSHOT_IGNORE_ATTR)),
      // Recharts blendet Flächen über eine wachsende Maske ein (erst kurz nachdem das Diagramm
      // sichtbar wird). Ohne Maske zeigt das Bild immer den fertigen Verlauf.
      onCloneEachNode: (cloned) => {
        if (cloned instanceof Element && cloned.getAttribute('clip-path')?.includes('animationClipPath-')) {
          cloned.removeAttribute('clip-path');
        }
      },
    });
  } finally {
    marked.forEach((option) => option.removeAttribute('selected'));
  }

  const pad = 28 * SCALE;
  const headerHeight = 58 * SCALE;
  const footerHeight = 34 * SCALE;
  const canvas = document.createElement('canvas');
  canvas.width = shot.width + pad * 2;
  canvas.height = pad + headerHeight + shot.height + footerHeight + pad;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Bild konnte nicht erstellt werden');

  ctx.fillStyle = page;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textBaseline = 'top';
  const maxTextWidth = canvas.width - pad * 2;

  // Kopf: Domain, darunter Zeitraum und Vergleich
  ctx.fillStyle = heading;
  ctx.font = `600 ${20 * SCALE}px ${fontFamily}`;
  ctx.fillText(context.domain || 'Dashboard', pad, pad, maxTextWidth);

  const periodLine = [
    context.periodLabel ? `Zeitraum: ${context.periodLabel}` : '',
    context.comparisonLabel ? `Vergleich: ${context.comparisonLabel}` : '',
  ].filter(Boolean).join('  ·  ');
  if (periodLine) {
    ctx.fillStyle = muted;
    ctx.font = `400 ${14 * SCALE}px ${fontFamily}`;
    ctx.fillText(periodLine, pad, pad + 30 * SCALE, maxTextWidth);
  }

  ctx.drawImage(shot, pad, pad + headerHeight);

  // Fuß: Trennlinie und Stand
  const footerTop = pad + headerHeight + shot.height;
  ctx.fillStyle = border;
  ctx.fillRect(pad, footerTop + 12 * SCALE, maxTextWidth, SCALE);
  ctx.fillStyle = muted;
  ctx.font = `400 ${12 * SCALE}px ${fontFamily}`;
  const stand = date.toLocaleDateString('de-AT', { day: '2-digit', month: '2-digit', year: 'numeric' });
  ctx.fillText(`Stand: ${stand}`, pad, footerTop + 22 * SCALE, maxTextWidth);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Bild konnte nicht erstellt werden'))), 'image/png');
  });
}
