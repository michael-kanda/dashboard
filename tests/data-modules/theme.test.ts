import assert from 'node:assert/strict';
import test from 'node:test';
import {
  brandInitials,
  contrastRatio,
  DEFAULT_THEME,
  effectiveColor,
  findContrastIssues,
  mergeProjectTheme,
  normalizeHex,
  projectThemeSchema,
  projectThemeToCss,
  readableSolid,
  themeSchema,
  themeToCss,
} from '../../src/lib/theme.ts';
import {
  applyPreset,
  createCustomPreset,
  CUSTOM_PRESET_MAX,
  customerChoiceTheme,
  customerDesignSchema,
  customPresetListSchema,
  customPresetSchema,
  customPresetToPreset,
  describeProjectDesign,
  isProjectLocked,
  matchingPresetId,
  matchingProjectPresetId,
  offeredPresets,
  presetAsProjectTheme,
  THEME_PRESETS,
} from '../../src/lib/theme-presets.ts';

test('normalizes hex input', () => {
  assert.equal(normalizeHex('#123456'), '#123456');
  assert.equal(normalizeHex('abcdef'), '#ABCDEF');
  assert.equal(normalizeHex('#fa0'), '#FFAA00');
  assert.equal(normalizeHex('#12345'), null);
  assert.equal(normalizeHex('red'), null);
});

test('default theme produces no css and no contrast issues', () => {
  assert.equal(themeToCss(DEFAULT_THEME), '');
  assert.deepEqual(findContrastIssues(DEFAULT_THEME), []);
});

test('rejects values that could break out of the style tag', () => {
  const attempts = [
    { light: { accent: '#000000;}body{display:none' } },
    { light: { accent: 'red' } },
    { light: { unknownKey: '#000000' } },
    { shadow: 'huge' },
    { radius: 100 },
  ];
  for (const attempt of attempts) {
    assert.equal(themeSchema.safeParse(attempt).success, false, JSON.stringify(attempt));
    assert.equal(themeToCss(attempt as never), '');
  }
});

test('keeps light overrides out of dark mode', () => {
  const theme = themeSchema.parse({ light: { page: '#F0F0F0' }, dark: { page: '#101010' }, shadow: 'md', radius: 8 });
  const css = themeToCss(theme);
  assert.match(css, /html:root\{--dp-radius-container:8px\}/);
  assert.match(css, /html:root:not\(\.dark\)\{[^}]*--dp-page:#F0F0F0/);
  assert.match(css, /html\.dark\{[^}]*--dp-page:#101010/);
  assert.match(css, /html\.dark\{[^}]*--dp-card-shadow:/);
});

test('turning borders off wins over a border color', () => {
  const css = themeToCss(themeSchema.parse({ border: false, light: { border: '#FF0000' } }));
  assert.match(css, /--dp-card-border:transparent/);
  assert.doesNotMatch(css, /#FF0000/);
});

test('flags unreadable color pairs', () => {
  assert.equal(Math.round(contrastRatio('#000000', '#FFFFFF')), 21);
  const issues = findContrastIssues(themeSchema.parse({ light: { text: '#CCCCCC' } }));
  assert.ok(issues.some((issue) => issue.mode === 'light' && issue.label.startsWith('Fließtext')));
});

test('font weights apply to both modes and only allowed values pass', () => {
  const css = themeToCss(themeSchema.parse({ weights: { normal: 500, semibold: 700 } }));
  assert.match(css, /html:root\{[^}]*--dp-weight-normal:500;--dp-weight-semibold:700\}/);
  assert.equal(themeSchema.safeParse({ weights: { normal: 451 } }).success, false);
  assert.equal(themeSchema.safeParse({ weights: { normal: '500;color:red' } }).success, false);
  assert.equal(themeSchema.safeParse({ weights: { huge: 500 } }).success, false);
});

test('font sizes become scale factors and only allowed steps pass', () => {
  const css = themeToCss(themeSchema.parse({ sizes: { text: 110, heading: 90 } }));
  assert.match(css, /html:root\{[^}]*--dp-fs-text:1\.1;--dp-fs-heading:0\.9\}/);
  assert.equal(themeToCss(themeSchema.parse({ sizes: { text: 100 } })), '');
  for (const sizes of [{ text: 107 }, { text: 60 }, { heading: 200 }, { text: '110;color:red' }, { huge: 110 }]) {
    assert.equal(themeSchema.safeParse({ sizes }).success, false, JSON.stringify(sizes));
  }
});

test('placeholder color applies per mode', () => {
  const css = themeToCss(themeSchema.parse({ light: { placeholder: '#555555' } }));
  assert.match(css, /html:root:not\(\.dark\)\{[^}]*--dp-field-placeholder:#555555/);
  assert.doesNotMatch(css, /html\.dark/);
});

test('themes saved before font sizes existed still load', () => {
  const parsed = themeSchema.parse({ light: { accent: '#0066CC' }, radius: 10 });
  assert.deepEqual(parsed.sizes, {});
});

test('header and footer follow the general colors until set', () => {
  const theme = themeSchema.parse({ light: { page: '#F0F0F0', muted: '#555555' } });
  assert.equal(effectiveColor(theme, 'light', 'headerBg'), '#F0F0F0');
  assert.equal(effectiveColor(theme, 'light', 'footerText'), '#555555');
  assert.doesNotMatch(themeToCss(theme), /--dp-header|--dp-footer/);

  const custom = themeSchema.parse({ dark: { headerBg: '#003366', footerText: '#EEEEEE' } });
  assert.equal(effectiveColor(custom, 'dark', 'headerBg'), '#003366');
  const css = themeToCss(custom);
  assert.match(css, /html\.dark\{[^}]*--dp-header-bg:#003366/);
  assert.match(css, /html\.dark\{[^}]*--dp-footer-text:#EEEEEE/);
  assert.doesNotMatch(css, /html:root:not/);
  assert.equal(themeSchema.safeParse({ light: { headerBg: '#000;}x{' } }).success, false);
});

test('flags unreadable header and footer colors', () => {
  const issues = findContrastIssues(themeSchema.parse({ light: { headerBg: '#1D1D1F', footerBg: '#636366' } }));
  assert.ok(issues.some((issue) => issue.label === 'Titel in der Kopfzeile'));
  assert.ok(issues.some((issue) => issue.label === 'Text in der Fußzeile'));
});

test('sidebar colors apply only inside the sidebar', () => {
  const css = themeToCss(themeSchema.parse({ light: { sidebar: '#0F2A4A', sidebarText: '#E8EEF6', sidebarActive: '#2D6CB5' } }));
  assert.match(css, /html:root:not\(\.dark\)\{[^}]*--dp-sidebar:#0F2A4A/);
  const scoped = css.match(/html:root:not\(\.dark\) \[data-sidebar-theme\]\{([^}]*)\}/)?.[1] ?? '';
  assert.match(scoped, /--dp-text-body:#E8EEF6/);
  assert.match(scoped, /--dp-accent-solid:#2D6CB5/);
  assert.doesNotMatch(css, /html\.dark \[data-sidebar-theme\]/);
  // Dunkle Akzentfarbe auf dunkler Sidebar: Symbole und aktiver Abschnitt nehmen dort die Sidebar-Schrift.
  assert.match(scoped, /--dp-accent:#E8EEF6/);
  // Ohne Sidebar-Farben kein eigener Block
  assert.doesNotMatch(themeToCss(DEFAULT_THEME), /data-sidebar-theme/);
  // Lesbare Akzentfarbe bleibt auch in der Sidebar
  assert.doesNotMatch(themeToCss(themeSchema.parse({ light: { sidebar: '#EEF3EF', sidebarText: '#33443B' } })), /\[data-sidebar-theme\]\{[^}]*--dp-accent:/);
});

test('flags unreadable sidebar colors', () => {
  const issues = findContrastIssues(themeSchema.parse({ light: { sidebar: '#0F2A4A', sidebarText: '#1D1D1F', sidebarActive: '#9CC3FF' } }));
  assert.ok(issues.some((issue) => issue.label === 'Text in der Sidebar'));
  assert.ok(issues.some((issue) => issue.label === 'Weiße Schrift auf aktivem Sidebar-Eintrag'));
});

test('density scales spacing in the content area only', () => {
  assert.doesNotMatch(themeToCss(DEFAULT_THEME), /--spacing/);
  assert.match(themeToCss(themeSchema.parse({ density: 'compact' })), /html:root \.app-content\{--spacing:0\.21875rem\}/);
  assert.match(themeToCss(themeSchema.parse({ density: 'comfortable' })), /--spacing:0\.28125rem/);
  assert.equal(themeSchema.safeParse({ density: 'riesig' }).success, false);
});

test('brand name and logo are validated and never reach the CSS', () => {
  const theme = themeSchema.parse({ brand: { name: '  Kanzlei Muster  ', logoUrl: 'https://example.com/logo.png' } });
  assert.equal(theme.brand.name, 'Kanzlei Muster');
  assert.doesNotMatch(themeToCss(theme), /Kanzlei|example\.com/);
  assert.equal(themeSchema.safeParse({ brand: { logoUrl: 'http://example.com/logo.png' } }).success, false);
  assert.equal(themeSchema.safeParse({ brand: { logoUrl: 'javascript:alert(1)' } }).success, false);
  assert.equal(themeSchema.safeParse({ brand: { name: '<script>' } }).success, false);
  assert.equal(themeSchema.safeParse({ brand: { name: 'x'.repeat(41) } }).success, false);
  assert.equal(brandInitials('Kanzlei Muster'), 'KM');
  assert.equal(brandInitials('datapeak'), 'DA');
});

test('button color stays readable with white text', () => {
  for (const accent of ['#E0875A', '#5C9BFF', '#FFD60A', '#0066CC']) {
    assert.ok(contrastRatio('#FFFFFF', readableSolid(accent)) >= 4.5, accent);
  }
  assert.equal(readableSolid('#0066CC'), '#0066CC');
});

test('every preset passes the contrast check', () => {
  for (const preset of THEME_PRESETS) {
    const issues = findContrastIssues(applyPreset(DEFAULT_THEME, preset));
    assert.deepEqual(issues, [], preset.id);
  }
});

test('applying a preset keeps fonts, density and brand and is recognized again', () => {
  const base = themeSchema.parse({ density: 'compact', brand: { name: 'Muster' }, weights: { bold: 800 } });
  const navy = THEME_PRESETS.find((preset) => preset.id === 'kanzlei-navy')!;
  const applied = applyPreset(base, navy);
  assert.equal(applied.density, 'compact');
  assert.equal(applied.brand.name, 'Muster');
  assert.equal(applied.weights.bold, 800);
  assert.equal(matchingPresetId(applied), 'kanzlei-navy');
  assert.equal(matchingPresetId(DEFAULT_THEME), 'standard');
  // Nach dem Speichern sortiert Postgres die Schlüssel um; die Vorlage bleibt erkannt.
  const reordered = { ...applied, light: Object.fromEntries(Object.entries(applied.light).reverse()) };
  assert.equal(matchingPresetId(reordered), 'kanzlei-navy');
  assert.equal(matchingPresetId({ ...applied, radius: 3 }), null);
});

test('project colors sit on top of the general design', () => {
  const base = themeSchema.parse({ light: { accent: '#1F4E8C', page: '#F6F7F9' }, radius: 10 });
  const project = projectThemeSchema.parse({ light: { accent: '#2F6B4F' } });
  const merged = mergeProjectTheme(base, project);
  assert.equal(merged.light.accent, '#2F6B4F');
  assert.equal(merged.light.page, '#F6F7F9');
  assert.equal(merged.radius, 10);
  assert.equal(projectThemeToCss(base, { light: {}, dark: {} }), '');
  assert.match(projectThemeToCss(base, project), /--dp-accent:#2F6B4F/);
  // Nur Farben: andere Felder werden verworfen, ungültige Farben abgelehnt.
  assert.deepEqual(Object.keys(projectThemeSchema.parse({ light: {}, radius: 3 })), ['light', 'dark']);
  assert.equal(projectThemeSchema.safeParse({ light: { accent: 'red' } }).success, false);
});

test('a preset for one project looks the same whatever the general design is', () => {
  const base = applyPreset(DEFAULT_THEME, THEME_PRESETS.find((preset) => preset.id === 'kanzlei-navy')!);
  for (const preset of THEME_PRESETS) {
    const project = presetAsProjectTheme(preset, base);
    const merged = mergeProjectTheme(base, project);
    const alone = applyPreset(DEFAULT_THEME, preset);
    for (const mode of ['light', 'dark'] as const) {
      for (const key of ['page', 'sidebar', 'accent', 'headerBg', 'headerTitle', 'footerBg', 'sidebarText'] as const) {
        assert.equal(effectiveColor(merged, mode, key), effectiveColor(alone, mode, key), `${preset.id} ${mode} ${key}`);
      }
    }
    assert.deepEqual(findContrastIssues(merged), [], preset.id);
    assert.equal(matchingProjectPresetId(base, project), preset.id);
  }
  // Standard auf Standard: keine eigenen Farben nötig
  assert.deepEqual(presetAsProjectTheme(THEME_PRESETS[0], DEFAULT_THEME), { light: {}, dark: {} });
});

test('a custom preset stores colors and form, not fonts, density or brand', () => {
  const theme = themeSchema.parse({
    light: { accent: '#2F6B4F' },
    radius: 6,
    shadow: 'md',
    density: 'compact',
    brand: { name: 'Muster' },
    weights: { bold: 800 },
  });
  const custom = createCustomPreset('  Kanzlei Grün ', theme, 'custom-1');
  assert.equal(custom.label, 'Kanzlei Grün');
  assert.deepEqual(Object.keys(custom.theme).sort(), ['border', 'dark', 'light', 'radius', 'shadow']);
  // Angewendet auf ein anderes Design: Form und Farben kommen mit, der Rest bleibt.
  const other = themeSchema.parse({ density: 'comfortable', brand: { name: 'Andere' } });
  const applied = applyPreset(other, customPresetToPreset(custom));
  assert.equal(applied.light.accent, '#2F6B4F');
  assert.equal(applied.radius, 6);
  assert.equal(applied.density, 'comfortable');
  assert.equal(applied.brand.name, 'Andere');
  const presets = [...THEME_PRESETS, customPresetToPreset(custom)];
  assert.equal(matchingPresetId(applied, presets), 'custom-1');
  assert.equal(matchingPresetId(applied), null);
});

test('custom presets are validated', () => {
  const theme = DEFAULT_THEME;
  assert.throws(() => createCustomPreset('<b>', theme, 'custom-1'));
  assert.throws(() => createCustomPreset('   ', theme, 'custom-1'));
  assert.throws(() => createCustomPreset('x'.repeat(41), theme, 'custom-1'));
  assert.throws(() => createCustomPreset('Ok', theme, 'standard'));
  assert.equal(customPresetSchema.safeParse({ id: 'custom-1', label: 'Ok', theme: { light: { accent: 'red' } } }).success, false);
  const one = createCustomPreset('Eins', theme, 'custom-1');
  assert.equal(customPresetListSchema.safeParse([one, one]).success, false);
  const many = Array.from({ length: CUSTOM_PRESET_MAX + 1 }, (_, i) => createCustomPreset(`V${i}`, theme, `custom-${i}`));
  assert.equal(customPresetListSchema.safeParse(many).success, false);
  assert.equal(customPresetListSchema.safeParse(many.slice(0, CUSTOM_PRESET_MAX)).success, true);
});

test('project list names the design each project shows', () => {
  const navy = THEME_PRESETS.find((preset) => preset.id === 'kanzlei-navy')!;
  const warm = THEME_PRESETS.find((preset) => preset.id === 'warm')!;
  const empty = { light: {}, dark: {} };
  assert.deepEqual(describeProjectDesign(DEFAULT_THEME, empty), { label: 'Standard', own: false, byCustomer: false });
  const base = applyPreset(DEFAULT_THEME, navy);
  assert.deepEqual(describeProjectDesign(base, empty), { label: 'Kanzlei Navy', own: false, byCustomer: false });
  assert.deepEqual(describeProjectDesign({ ...base, radius: 3 }, empty), { label: 'Angepasst', own: false, byCustomer: false });
  assert.deepEqual(describeProjectDesign(base, presetAsProjectTheme(warm, base)), { label: 'Warm', own: true, byCustomer: false });
  assert.deepEqual(describeProjectDesign(base, { light: { accent: '#123456' }, dark: {} }), { label: 'Eigene Farben', own: true, byCustomer: false });
  const custom = customPresetToPreset(createCustomPreset('Kanzlei Grün', themeSchema.parse({ light: { accent: '#2F6B4F' } }), 'custom-1'));
  const presets = [...THEME_PRESETS, custom];
  assert.deepEqual(describeProjectDesign(base, presetAsProjectTheme(custom, base), presets), { label: 'Kanzlei Grün', own: true, byCustomer: false });
});

test('an edited custom preset is recognized again, also inside a project', () => {
  const base = applyPreset(DEFAULT_THEME, THEME_PRESETS.find((preset) => preset.id === 'kanzlei-navy')!);
  const custom = createCustomPreset('Grün', applyPreset(DEFAULT_THEME, THEME_PRESETS.find((p) => p.id === 'natur')!), 'custom-1');
  // Im Projekt anwenden, eine Farbe ändern, mit dem Gezeigten überschreiben
  const project = presetAsProjectTheme(customPresetToPreset(custom), base);
  const edited = { ...project, light: { ...project.light, accent: '#1F4E8C' } };
  const shown = mergeProjectTheme(base, edited);
  assert.equal(matchingProjectPresetId(base, edited, [customPresetToPreset(custom)]), null);
  const updated = createCustomPreset(custom.label, shown, custom.id);
  assert.equal(matchingProjectPresetId(base, edited, [customPresetToPreset(updated)]), 'custom-1');
  // Und erneut angewendet sieht das Projekt genauso aus
  const again = presetAsProjectTheme(customPresetToPreset(updated), base);
  assert.equal(matchingProjectPresetId(base, again, [customPresetToPreset(updated)]), 'custom-1');
  // Explizit gesetzte Standardwerte zählen wie nicht gesetzt
  assert.equal(matchingPresetId(themeSchema.parse({ light: { accent: '#0066CC', page: '#FFFFFF' } })), 'standard');
});

test('customer design: offered presets follow the preset order and skip deleted ones', () => {
  const settings = customerDesignSchema.parse({ presetIds: ['warm', 'custom-weg', 'standard'] });
  assert.deepEqual(offeredPresets(settings, THEME_PRESETS).map((p) => p.id), ['standard', 'warm']);
  assert.deepEqual(customerDesignSchema.parse({}), { presetIds: [], lockedProjects: [] });
  assert.equal(customerDesignSchema.safeParse({ lockedProjects: ['kein-projekt'] }).success, false);
});

test('customer design: locked projects match case-insensitively', () => {
  const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
  const settings = customerDesignSchema.parse({ lockedProjects: [id] });
  assert.equal(isProjectLocked(settings, id.toUpperCase()), true);
  assert.equal(isProjectLocked(settings, '7c9e6679-7425-40de-944b-e07fc1f90ae7'), false);
});

test('customer choice: marks the colors, or follows the general design when it already matches', () => {
  const warm = THEME_PRESETS.find((p) => p.id === 'warm')!;
  const standard = THEME_PRESETS.find((p) => p.id === 'standard')!;
  const chosen = customerChoiceTheme(warm, DEFAULT_THEME);
  assert.equal(chosen.chosenBy, 'customer');
  assert.equal(matchingProjectPresetId(DEFAULT_THEME, chosen), 'warm');
  assert.deepEqual(describeProjectDesign(DEFAULT_THEME, chosen), { label: 'Warm', own: true, byCustomer: true });
  // Standard sieht schon aus wie das allgemeine Design: keine eigenen Farben
  assert.deepEqual(customerChoiceTheme(standard, DEFAULT_THEME), { light: {}, dark: {} });
  // Das Kennzeichen übersteht das Speichern
  assert.equal(projectThemeSchema.parse(JSON.parse(JSON.stringify(chosen))).chosenBy, 'customer');
});
