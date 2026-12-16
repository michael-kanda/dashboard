#!/usr/bin/env node
// Probelauf des Technik-Wächters gegen echte Websites, ohne Datenbank und ohne E-Mail.
// Aufruf: npm run probe:tech-watch -- muster.at www.beispiel.at
// Statt der Top-Seiten aus der Search Console nimmt der Probelauf bis zu 5 Links der Startseite.
import {
  classifyNoindex,
  classifyReachable,
  classifyRobots,
  classifySiteSsl,
  classifyTopPages,
  findGoogleTag,
  pickTopPages,
} from '../src/lib/tech-watch/checks.ts';
import { fetchHomepage, fetchRobots, fetchTopPages, probeSiteCertificates } from '../src/lib/tech-watch/probe.ts';

const domains = process.argv.slice(2);
if (domains.length === 0) {
  console.error('Bitte Domains angeben, z. B.: npm run probe:tech-watch -- muster.at');
  process.exit(1);
}

function linksOf(html, baseUrl) {
  const rows = [];
  for (const match of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["']/gi)) {
    try {
      rows.push({ url: new URL(match[1], baseUrl).href, clicks: 1 });
    } catch {
      // ungültiger Link
    }
  }
  return rows;
}

function line(label, result, ms) {
  const details = result.details ? ` ${JSON.stringify(result.details)}` : '';
  console.log(`  ${label.padEnd(12)} ${result.status.padEnd(14)} ${result.reason}${details}${ms !== undefined ? ` (${ms} ms)` : ''}`);
}

for (const domain of domains) {
  console.log(`\n${domain}`);
  const started = Date.now();
  const homepage = await fetchHomepage(domain);
  const homepageMs = Date.now() - started;
  line('Erreichbar', classifyReachable(homepage, true), homepageMs);
  if (homepage.kind === 'response') console.log(`  ${''.padEnd(12)} → ${homepage.finalUrl} (HTTP ${homepage.status}, server: ${homepage.headers.server ?? '–'})`);
  else console.log(`  ${''.padEnd(12)} → ${homepage.message ?? ''}`);
  const certificates = await probeSiteCertificates(domain, homepage.finalUrl);
  line('Zertifikat', classifySiteSsl(certificates));

  const robots = await fetchRobots(homepage.finalUrl.startsWith('http') ? homepage.finalUrl : `https://${domain}/`);
  line('robots.txt', classifyRobots(robots));
  line('noindex', classifyNoindex(homepage));

  if (homepage.kind === 'response') {
    console.log(`  ${'Google-Tag'.padEnd(12)} ${findGoogleTag(homepage.body) ? 'gefunden' : 'nicht gefunden'}`);
    const urls = pickTopPages(linksOf(homepage.body, homepage.finalUrl), homepage.finalUrl, 5);
    const pagesStarted = Date.now();
    const pages = await fetchTopPages(urls);
    line('Seiten', classifyTopPages(pages, true), Date.now() - pagesStarted);
    for (const page of pages) {
      console.log(`  ${''.padEnd(12)} ${page.probe.kind === 'response' ? page.probe.status : page.probe.error} ${page.url}`);
    }
  }
}
