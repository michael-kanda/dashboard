// src/components/marketing/HeroLaptop.tsx
// Hero der Landingpage: ein Laptop, auf dem die echte Demo läuft (Bildschirmfoto der Demo,
// aufgenommen mit scripts/capture-dashboard-tour.mjs, hell und dunkel).
// Im Ruhezustand zeigt der Bildschirm nur den oberen Ausschnitt (laptop-top, ~50 KB, LCP-Element).
// Das lange Bild für den Scroll-Effekt (laptop-sm, ~160 KB) lädt erst nach dem Seitenaufbau und nur
// auf Geräten mit Maus: Mit der Maus darüber scrollt das Dashboard langsam nach unten und wieder hoch.
// Ein Klick öffnet die Lightbox mit dem großen Bild und dem Link zur Live-Demo.
'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal, preload } from 'react-dom';
import { ArrowsAngleExpand, BoxArrowUpRight, X } from 'react-bootstrap-icons';
import { useFocusTrap } from '@/components/ui/useFocusTrap';

const ALT = 'Das DataPeak-Dashboard in der Demo mit Kennzahlen, Zielen, Verlauf, Standorten und KI-Traffic einer erfundenen Kanzlei';

// Hell und dunkel als zwei Bilder; das ausgeblendete lädt der Browser nicht (loading="lazy").
/* eslint-disable @next/next/no-img-element */
function ThemedImage({ name, className, width, height, alt = ALT }: { name: string; className: string; width: number; height: number; alt?: string }) {
  return (
    <>
      <img src={`/tour/${name}-light.webp`} alt={alt} width={width} height={height} className={`${className} dark:hidden`} loading="lazy" decoding="async" />
      <img src={`/tour/${name}-dark.webp`} alt={alt} width={width} height={height} className={`${className} hidden dark:block`} loading="lazy" decoding="async" />
    </>
  );
}

export default function HeroLaptop({ demoHref }: { demoHref: string }) {
  // Das Ruhebild ist das größte Element beim Laden (LCP). Die Bilder selbst bleiben „lazy“,
  // damit das ausgeblendete Design nicht mitlädt; stattdessen lädt der Browser über diese
  // Preloads im <head> das Bild zum Gerätedesign sofort mit hoher Priorität.
  preload('/tour/laptop-top-light.webp', { as: 'image', fetchPriority: 'high', media: '(prefers-color-scheme: light)' });
  preload('/tour/laptop-top-dark.webp', { as: 'image', fetchPriority: 'high', media: '(prefers-color-scheme: dark)' });
  const baseId = useId();
  const [open, setOpen] = useState(false);
  // Langes Bild für den Scroll-Effekt erst nach dem Laden der Seite einhängen
  const [scrollReady, setScrollReady] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);

  useFocusTrap(open, panelRef, close);

  // Ohne Maus gibt es kein Hover-Scrollen; dort bleibt es beim Ruhebild.
  useEffect(() => {
    if (!window.matchMedia('(hover: hover)').matches) return;
    const start = () => setScrollReady(true);
    const whenIdle = () => {
      if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 3000 });
      else setTimeout(start, 1500);
    };
    if (document.readyState === 'complete') whenIdle();
    else window.addEventListener('load', whenIdle, { once: true });
    return () => window.removeEventListener('load', whenIdle);
  }, []);

  // Seite dahinter nicht mitscrollen lassen
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  return (
    <>
      <figure className="w-full">
        <div className="relative mx-auto w-[88%]">
          {/* Im Dunkelmodus ein leichter Lichtschein dahinter, damit sich der Laptop von der Seite abhebt */}
          <div className="pointer-events-none absolute -inset-x-[8%] -inset-y-[10%] hidden rounded-[40%] bg-accent/20 blur-3xl dark:block" aria-hidden="true" />
          {/* Deckel mit Rahmen und Kamera */}
          <div className="relative rounded-t-[18px] rounded-b-[6px] bg-[#1d1d1f] p-[2.4%] pb-[3%] shadow-[0_30px_70px_-30px_rgba(0,0,0,0.45)] ring-1 ring-black/10 dark:bg-[#3a3a3e] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_30px_70px_-30px_rgba(0,0,0,0.9)] dark:ring-white/30">
            <span className="absolute left-1/2 top-[1%] h-[5px] w-[5px] -translate-x-1/2 rounded-full bg-[#3a3a3c] dark:bg-[#1d1d1f]" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-haspopup="dialog"
              aria-label="Demo vergrößern"
              className="group relative block aspect-[16/10] w-full overflow-hidden rounded-[4px] bg-surface focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
            >
              <ThemedImage name="laptop-top" width={1280} height={800} className="absolute inset-0 h-full w-full object-cover object-top" />
              {/* Hover: langes Bild wandert langsam nach unten (9 s), beim Verlassen zügig zurück (1,2 s).
                  Oben deckt es sich mit dem Ruhebild; bis es geladen ist, sieht man das Ruhebild.
                  Erst nach dem Laden eingehängt (nicht beim ersten Hover), sonst springt es ohne Übergang nach unten. */}
              {scrollReady && (
                <ThemedImage
                  name="laptop-sm"
                  width={1280}
                  height={3518}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover object-top transition-[object-position] duration-[1200ms] ease-[cubic-bezier(0.3,0.7,0.2,1)] motion-safe:group-hover:object-bottom motion-safe:group-hover:duration-[9000ms] motion-safe:group-hover:ease-in-out motion-safe:group-focus-visible:object-bottom motion-safe:group-focus-visible:duration-[9000ms]"
                />
              )}
              {/* Seitenleiste bleibt stehen wie in der Demo (232 von 1280 px Breite, volle Bildschirmhöhe) */}
              <ThemedImage name="laptop-sidebar-sm" width={232} height={800} alt="" className="absolute inset-y-0 left-0 h-full w-[18.125%]" />
              <span className="absolute bottom-2 right-2 inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface/95 px-3 text-12 font-semibold text-heading shadow-[0_8px_24px_-8px_rgba(0,0,0,0.3)] backdrop-blur sm:bottom-3 sm:right-3 sm:h-9 sm:gap-2 sm:px-3.5 sm:text-13">
                <ArrowsAngleExpand size={12} aria-hidden="true" />
                Vergrößern
              </span>
            </button>
          </div>
        </div>
        {/* Unterteil mit Griffmulde, etwas breiter als der Deckel */}
        <div className="relative mx-auto h-[14px] w-full rounded-b-[14px] rounded-t-[3px] bg-[#c9c9ce] shadow-[0_18px_30px_-18px_rgba(0,0,0,0.5)] dark:bg-[#8e8e93] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_18px_30px_-18px_rgba(0,0,0,0.9)]" aria-hidden="true">
          <span className="absolute left-1/2 top-0 h-[6px] w-[14%] -translate-x-1/2 rounded-b-[6px] bg-[#a1a1a6] dark:bg-[#636366]" />
        </div>
        <figcaption className="mt-4 text-13 leading-[1.5] text-muted">
          Die DataPeak-Demo mit Beispieldaten einer erfundenen Kanzlei.
          <span className="hidden [@media(hover:hover)]:inline"> Mit der Maus darüber scrollt das Dashboard, ein Klick vergrößert es.</span>
          <span className="[@media(hover:hover)]:hidden"> Antippen vergrößert das Dashboard.</span>
        </figcaption>
      </figure>

      {open && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center md:p-6">
          <div className="absolute inset-0 bg-[rgba(0,0,0,0.45)] backdrop-blur-[7px] motion-safe:animate-[dp-fade-in_220ms_ease-out]" onClick={close} aria-hidden="true" />
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${baseId}-title`}
            className="relative flex h-full w-full flex-col overflow-hidden bg-surface md:h-[92vh] md:max-w-[1180px] md:rounded-container md:border md:border-border md:shadow-dialog"
          >
            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
              <h2 id={`${baseId}-title`} className="min-w-0 truncate text-17 font-semibold tracking-[-0.015em] text-heading">
                DataPeak-Demo
                <span className="ml-2 text-14 font-medium text-muted">kanzlei-demo.at</span>
              </h2>
              <div className="flex flex-shrink-0 items-center gap-2">
                <a
                  href={demoHref}
                  target="_blank"
                  rel="noopener"
                  className="inline-flex h-9 items-center gap-2 rounded-full bg-accent-solid px-4 text-14 font-semibold text-white transition-opacity duration-150 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Live-Demo öffnen <BoxArrowUpRight size={12} aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={close}
                  aria-label="Schließen"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-fill hover:text-heading focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <X size={22} aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto bg-section-alt p-3 md:p-5">
              {/* overflow-clip statt hidden, sonst greift sticky für die Seitenleiste nicht */}
              <div className="relative mx-auto max-w-[1280px] overflow-clip rounded-[10px] border border-border-subtle">
                <div className="sticky top-0 z-10 h-0">
                  <ThemedImage name="laptop-sidebar" width={464} height={1600} alt="" className="absolute left-0 top-0 h-auto w-[18.125%]" />
                </div>
                <ThemedImage name="laptop" width={2560} height={7036} className="block h-auto w-full" />
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
