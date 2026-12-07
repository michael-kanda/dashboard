// src/components/marketing/HeroLaptop.tsx
// Hero der Landingpage: ein Laptop, auf dem die echte Demo läuft (Bildschirmfoto der Demo,
// aufgenommen mit scripts/capture-dashboard-tour.mjs, hell und dunkel).
// Im Ruhezustand zeigt der Bildschirm nur den oberen Ausschnitt (laptop-top, ~50 KB, LCP-Element;
// am Handy laptop-top-xs, ~20 KB).
// Das lange Bild für den Scroll-Effekt (laptop-sm, ~160 KB) lädt erst nach dem Seitenaufbau und nur
// auf Geräten mit Maus: Mit der Maus darüber scrollt das Dashboard langsam nach unten und wieder hoch.
// Ein Klick öffnet die Live-Demo in einem neuen Tab.
'use client';

import { useEffect, useState } from 'react';
import { BoxArrowUpRight } from 'react-bootstrap-icons';

const ALT = 'Das DataPeak-Dashboard in der Demo mit Kennzahlen, Zielen, Verlauf, Standorten und KI-Traffic einer erfundenen Kanzlei';

// Hell und dunkel als zwei Bilder; das ausgeblendete lädt der Browser nicht (loading="lazy").
// Mit `variants` (Dateiname ohne Thema, Breite in px) und `sizes` wählt der Browser die passende
// Größe: Handys laden die Viertelbreite („-xs“), statt eines Bildes, das viermal so groß ist wie nötig.
/* eslint-disable @next/next/no-img-element */
function ThemedImage({ name, className, width, height, alt = ALT, variants, sizes }: {
  name: string;
  className: string;
  width: number;
  height: number;
  alt?: string;
  variants?: [string, number][];
  sizes?: string;
}) {
  const srcSet = (theme: string) => variants?.map(([file, w]) => `/tour/${file}-${theme}.webp ${w}w`).join(', ');
  return (
    <>
      <img src={`/tour/${name}-light.webp`} srcSet={srcSet('light')} sizes={sizes} alt={alt} width={width} height={height} className={`${className} dark:hidden`} loading="lazy" decoding="async" />
      <img src={`/tour/${name}-dark.webp`} srcSet={srcSet('dark')} sizes={sizes} alt={alt} width={width} height={height} className={`${className} hidden dark:block`} loading="lazy" decoding="async" />
    </>
  );
}

// Breite des Laptop-Bildschirms: am Desktop rechte Spalte des Hero (höchstens ~440 px),
// darunter rund 84 % der Inhaltsbreite (Deckel 88 %, abzüglich Rahmen)
const SCREEN_SIZES = '(min-width: 1024px) 440px, calc(84vw - 27px)';
// Seitenleiste: 18,125 % des Bildschirms
const SIDEBAR_SIZES = '(min-width: 1024px) 80px, calc(15vw - 5px)';

export default function HeroLaptop({ demoHref }: { demoHref: string }) {
  // Kein Preload fürs Ruhebild: In PageSpeed (gedrosseltes Mobilnetz) konkurrierte ein Preload mit
  // hoher Priorität mit dem CSS und verschlechterte den LCP (PR 71/72). Das kleine Bild lädt „lazy“.

  // Langes Bild für den Scroll-Effekt erst nach dem Laden der Seite einhängen
  const [scrollReady, setScrollReady] = useState(false);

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

  return (
    <figure className="w-full">
      <div className="relative mx-auto w-[88%]">
        {/* Im Dunkelmodus ein leichter Lichtschein dahinter, damit sich der Laptop von der Seite abhebt */}
        <div className="pointer-events-none absolute -inset-x-[8%] -inset-y-[10%] hidden rounded-[40%] bg-accent/20 blur-3xl dark:block" aria-hidden="true" />
        {/* Deckel mit Rahmen und Kamera */}
        <div className="relative rounded-t-[18px] rounded-b-[6px] bg-[#1d1d1f] p-[2.4%] pb-[3%] shadow-[0_30px_70px_-30px_rgba(0,0,0,0.45)] ring-1 ring-black/10 dark:bg-[#3a3a3e] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_30px_70px_-30px_rgba(0,0,0,0.9)] dark:ring-white/30">
          <span className="absolute left-1/2 top-[1%] h-[5px] w-[5px] -translate-x-1/2 rounded-full bg-[#3a3a3c] dark:bg-[#1d1d1f]" aria-hidden="true" />
          <a
            href={demoHref}
            target="_blank"
            rel="noopener"
            aria-label="Live-Demo in neuem Tab öffnen"
            className="group relative block aspect-[16/10] w-full overflow-hidden rounded-[4px] bg-surface focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
          >
            <ThemedImage
              name="laptop-top"
              width={1280}
              height={800}
              variants={[['laptop-top-xs', 640], ['laptop-top', 1280]]}
              sizes={SCREEN_SIZES}
              className="absolute inset-0 h-full w-full object-cover object-top"
            />
            {/* Hover: langes Bild wandert langsam nach unten (9 s), beim Verlassen zügig zurück (1,2 s).
                Oben deckt es sich mit dem Ruhebild; bis es geladen ist, sieht man das Ruhebild.
                Erst nach dem Laden eingehängt (nicht beim ersten Hover), sonst springt es ohne Übergang nach unten. */}
            {scrollReady && (
              <ThemedImage
                name="laptop-sm"
                width={1280}
                height={3534}
                alt=""
                className="absolute inset-0 h-full w-full object-cover object-top transition-[object-position] duration-[1200ms] ease-[cubic-bezier(0.3,0.7,0.2,1)] motion-safe:group-hover:object-bottom motion-safe:group-hover:duration-[9000ms] motion-safe:group-hover:ease-in-out motion-safe:group-focus-visible:object-bottom motion-safe:group-focus-visible:duration-[9000ms]"
              />
            )}
            {/* Seitenleiste bleibt stehen wie in der Demo (232 von 1280 px Breite, volle Bildschirmhöhe) */}
            <ThemedImage
              name="laptop-sidebar-sm"
              width={232}
              height={800}
              alt=""
              variants={[['laptop-sidebar-xs', 116], ['laptop-sidebar-sm', 232]]}
              sizes={SIDEBAR_SIZES}
              className="absolute inset-y-0 left-0 h-full w-[18.125%]"
            />
            <span className="absolute bottom-2 right-2 inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface/95 px-3 text-12 font-semibold text-heading shadow-[0_8px_24px_-8px_rgba(0,0,0,0.3)] backdrop-blur sm:bottom-3 sm:right-3 sm:h-9 sm:gap-2 sm:px-3.5 sm:text-13">
              Live Demo
              <BoxArrowUpRight size={11} aria-hidden="true" />
            </span>
          </a>
        </div>
      </div>
      {/* Unterteil mit Griffmulde, etwas breiter als der Deckel */}
      <div className="relative mx-auto h-[14px] w-full rounded-b-[14px] rounded-t-[3px] bg-[#c9c9ce] shadow-[0_18px_30px_-18px_rgba(0,0,0,0.5)] dark:bg-[#8e8e93] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_18px_30px_-18px_rgba(0,0,0,0.9)]" aria-hidden="true">
        <span className="absolute left-1/2 top-0 h-[6px] w-[14%] -translate-x-1/2 rounded-b-[6px] bg-[#a1a1a6] dark:bg-[#636366]" />
      </div>
      <figcaption className="mt-4 text-13 leading-[1.5] text-muted">
        Die DataPeak-Demo mit Beispieldaten einer erfundenen Kanzlei.
        <span className="hidden [@media(hover:hover)]:inline"> Mit der Maus darüber scrollt das Dashboard, ein Klick öffnet die Live-Demo.</span>
        <span className="[@media(hover:hover)]:hidden"> Antippen öffnet die Live-Demo.</span>
      </figcaption>
    </figure>
  );
}
