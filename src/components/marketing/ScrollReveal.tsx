// src/components/marketing/ScrollReveal.tsx
// Lässt Elemente mit der Klasse .dp-reveal beim Scrollen sanft einblenden (14 px nach oben, 0,6 s).
// Nur Elemente unterhalb des sichtbaren Bereichs werden vorbereitet: Was beim Laden schon zu sehen ist,
// bleibt unverändert, ohne JavaScript oder mit „Bewegung reduzieren“ passiert gar nichts.
// Versatz für Karten nacheinander: data-reveal-delay="100" (Millisekunden).
//
// Über die Web Animations API statt über Klassen und style: Diese Komponente sitzt im Rahmen
// (MarketingShell) und läuft, bevor React die Seite darunter übernommen hat (loading.tsx trennt sie
// in einen eigenen Ladebereich). Geänderte Klassen oder style-Attribute meldete React dann als
// Hydration-Fehler. Eine Animation ändert keine Attribute.
'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

const KEYFRAMES: Keyframe[] = [
  { opacity: 0, transform: 'translateY(14px)' },
  { opacity: 1, transform: 'none' },
];
const EASING = 'cubic-bezier(0.3, 0.7, 0.2, 1)';

export default function ScrollReveal() {
  const pathname = usePathname();

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    if (!('IntersectionObserver' in window) || typeof Element.prototype.animate !== 'function') return;

    // Vorbereitete Elemente: angehaltene Animation im Anfangszustand (unsichtbar, 14 px tiefer)
    const armed = new Map<Element, Animation>();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const animation = armed.get(entry.target);
          observer.unobserve(entry.target);
          armed.delete(entry.target);
          if (!animation) continue;
          // Nach dem Einblenden entfernen, damit Hover-Übergänge und Druck wieder normal greifen
          animation.onfinish = () => animation.cancel();
          animation.play();
        }
      },
      { rootMargin: '0px 0px -8% 0px' },
    );

    const fold = window.innerHeight * 0.92;
    document.querySelectorAll<HTMLElement>('.dp-reveal').forEach((el) => {
      // Was beim Laden schon zu sehen ist, bleibt, wie es ist
      if (el.getBoundingClientRect().top < fold) return;
      const delay = Number(el.dataset.revealDelay) || 0;
      const animation = el.animate(KEYFRAMES, { duration: 600, delay, easing: EASING, fill: 'backwards' });
      animation.pause();
      armed.set(el, animation);
      observer.observe(el);
    });

    return () => {
      observer.disconnect();
      // Beim Verlassen der Seite oder erneutem Lauf (Strict Mode): nichts unsichtbar zurücklassen
      armed.forEach((animation) => animation.cancel());
    };
  }, [pathname]);

  return null;
}
