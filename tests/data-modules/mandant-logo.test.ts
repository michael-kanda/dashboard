import assert from 'node:assert/strict';
import test from 'node:test';
import { isHttpUrl, isLogoDarkMode, logoDarkClasses, parseLogoRow } from '../../src/lib/mandant-logo.ts';

test('mandant logo: rows before migration 025 show the logo unchanged', () => {
  assert.deepEqual(parseLogoRow({ mandant_id: 'agc', logo_url: 'https://example.com/logo.png' }), {
    url: 'https://example.com/logo.png',
    darkUrl: null,
    darkMode: 'original',
  });
  assert.equal(parseLogoRow(null), null);
  assert.equal(parseLogoRow({ logo_url: 'javascript:alert(1)' }), null);
});

test('mandant logo: dark file and mode are read, invalid values ignored', () => {
  assert.deepEqual(
    parseLogoRow({ logo_url: 'https://e.com/a.png', logo_url_dark: 'https://e.com/a-hell.png', dark_mode: 'white' }),
    { url: 'https://e.com/a.png', darkUrl: 'https://e.com/a-hell.png', darkMode: 'white' },
  );
  assert.deepEqual(
    parseLogoRow({ logo_url: 'https://e.com/a.png', logo_url_dark: 'ftp://x', dark_mode: 'neon' }),
    { url: 'https://e.com/a.png', darkUrl: null, darkMode: 'original' },
  );
  assert.equal(isLogoDarkMode('plate'), true);
  assert.equal(isHttpUrl('https://e.com/logo with space.png'), false);
});

test('mandant logo: a dark file wins over the mode', () => {
  assert.deepEqual(logoDarkClasses({ darkUrl: 'https://e.com/d.png', darkMode: 'white' }), { image: 'dark:hidden', frame: '' });
  assert.match(logoDarkClasses({ darkUrl: null, darkMode: 'white' }).image, /dark:invert/);
  assert.match(logoDarkClasses({ darkUrl: null, darkMode: 'plate' }).frame, /dark:bg-white/);
  assert.deepEqual(logoDarkClasses({ darkUrl: null, darkMode: 'original' }), { image: '', frame: '' });
});
