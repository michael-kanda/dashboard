// src/lib/csp.mjs
// Content Security Policy für alle Seiten, gesetzt in next.config.mjs (headers()).
// Landingpage (www.datapeak.at): scharf, der Browser blockiert Verstöße.
// Dashboard: vorerst Content-Security-Policy-Report-Only. Der Browser blockiert nichts, meldet aber
// Verstöße an Sentry (Bereich „Security“). Erst wenn dort nichts Unerwartetes auftaucht, wird
// die Policy auch hier scharf geschaltet (CSP_ENFORCE_APP).
//
// Ohne Nonce: Next.js liest die Nonce aus dem Request-Header Content-Security-Policy, und den
// lässt Vercel nicht bis zum Rendern durch (live getestet, PR 52/53). Deshalb sind Inline-Skripte
// erlaubt; Skripte von fremden Domains bleiben ausgeschlossen.
//
// Warum diese Quellen:
// - script-src 'self' 'unsafe-inline': eigene Skripte und die Inline-Skripte von Next.js
// - script-src 'wasm-unsafe-eval' (nur Dashboard): der PDF-Export (@react-pdf/renderer, ExportButton)
//   berechnet das Layout mit WebAssembly; erlaubt kein eval() für JavaScript
// - connect-src data: (nur Dashboard): dieselbe Bibliothek lädt ihr WebAssembly aus einer data:-URL
// - style-src 'unsafe-inline': React-style-Attribute und Tailwind-Inline-Stile
// - img-src https:: Mandanten-Logos liegen auf beliebigen Kunden-Domains
// - connect-src: eigene APIs, Analytics über /_vercel; Sentry über den Tunnel /monitoring oder,
//   ohne Sentry-Build-Plugin, direkt an den EU-Ingest
// - worker-src blob:: Sentry Replay komprimiert in einem Web Worker
// - fragcharlotte.at (nur www.datapeak.at, Option charlotte): Chatbot Charlotte lädt sein Widget-Skript
//   und schickt Chat und Zählereignisse dorthin (next.config.mjs, MarketingShell)

export const CSP_ENFORCE_APP = false;
export const CSP_HEADER_MARKETING = 'Content-Security-Policy';
export const CSP_HEADER_APP = CSP_ENFORCE_APP ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only';

const SENTRY_CSP_REPORT_URI =
  'https://o4510442605051905.ingest.de.sentry.io/api/4510442606755920/security/?sentry_key=47443b3ff6edf164f0a58f55f12bd41e';

export const CHARLOTTE_ORIGIN = 'https://fragcharlotte.at';

/** @param {{ isDev?: boolean, charlotte?: boolean }} [options] charlotte: Landingpage statt Dashboard */
export function buildCsp({ isDev = false, charlotte = false } = {}) {
  const extra = charlotte ? ` ${CHARLOTTE_ORIGIN}` : '';
  const wasm = charlotte ? '' : " 'wasm-unsafe-eval'";
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${wasm}${isDev ? " 'unsafe-eval'" : ''}${extra}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self'${charlotte ? '' : ' data:'} https://*.ingest.de.sentry.io${isDev ? ' ws: http://localhost:*' : ''}${extra}`,
    "worker-src 'self' blob:",
    "frame-src 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
  ];
  if (!isDev) directives.push(`report-uri ${SENTRY_CSP_REPORT_URI}`);
  return directives.join('; ');
}
