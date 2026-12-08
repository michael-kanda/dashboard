// Einstellungen, die nur für alle Projekte gelten: Logo und Name, Abstände, Rahmen und Form, Schrift.
import type { Dispatch, SetStateAction } from 'react';
import { ArrowCounterclockwise } from 'react-bootstrap-icons';
import { GroupedRow, GroupedSection } from '@/components/ui/GroupedList';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Button, IconButton } from '@/components/ui/Button';
import { Toggle } from '@/components/ui/Toggle';
import { inputClasses } from '@/components/ui/Field';
import {
  BRAND_NAME_MAX,
  DEFAULT_FONT_SIZE,
  DEFAULT_RADIUS,
  DEFAULT_THEME,
  DENSITY_OPTIONS,
  FONT_SIZE_FIELDS,
  FONT_SIZE_STEP,
  FONT_WEIGHT_FIELDS,
  MAX_FONT_SIZE,
  MAX_RADIUS,
  MIN_FONT_SIZE,
  SHADOW_OPTIONS,
  type FontSizeKey,
  type FontWeightKey,
  type ThemeBrand,
  type ThemeSettings,
} from '@/lib/theme';

export function GlobalDesignSections({
  theme,
  setTheme,
  brandError,
  resetDisabled,
}: {
  theme: ThemeSettings;
  setTheme: Dispatch<SetStateAction<ThemeSettings>>;
  brandError: string | null;
  resetDisabled: boolean;
}) {
const setBrand = (key: keyof ThemeBrand, value: string) => {
  setTheme((prev) => {
    const brand = { ...prev.brand };
    if (value.trim() === '') delete brand[key];
    else brand[key] = value;
    return { ...prev, brand };
  });
};

const setWeight = (key: FontWeightKey, value: string) => {
  setTheme((prev) => {
    const weights = { ...prev.weights };
    if (value === '') delete weights[key];
    else weights[key] = Number(value);
    return { ...prev, weights };
  });
};

const setSize = (key: FontSizeKey, value: number) => {
  setTheme((prev) => {
    const sizes = { ...prev.sizes };
    if (value === DEFAULT_FONT_SIZE) delete sizes[key];
    else sizes[key] = value;
    return { ...prev, sizes };
  });
};

  return (
    <>
      <GroupedSection title="Logo und Name" help="Oben in der Sidebar, statt „DataPeak“. Ein Kundenlogo aus Admin → Logos hat Vorrang.">
        <GroupedRow label="App-Name" description={`Höchstens ${BRAND_NAME_MAX} Zeichen`} htmlFor="brand-name">
          <input
            id="brand-name"
            type="text"
            maxLength={BRAND_NAME_MAX}
            placeholder="DataPeak"
            value={theme.brand.name ?? ''}
            onChange={(e) => setBrand('name', e.target.value)}
            className={`${inputClasses} w-[240px] max-w-full`}
          />
        </GroupedRow>
        <GroupedRow label="Logo-Adresse" description="Quadratisches Bild, Adresse mit https://" htmlFor="brand-logo">
          <input
            id="brand-logo"
            type="url"
            inputMode="url"
            spellCheck={false}
            placeholder="https://…/logo.png"
            value={theme.brand.logoUrl ?? ''}
            aria-invalid={brandError !== null}
            aria-describedby={brandError ? 'brand-error' : undefined}
            onChange={(e) => setBrand('logoUrl', e.target.value)}
            className={`${inputClasses} w-[240px] max-w-full`}
          />
        </GroupedRow>
      </GroupedSection>
      {brandError && (
        <p id="brand-error" role="alert" className="-mt-6 text-13 text-danger">{brandError}</p>
      )}

      <GroupedSection title="Abstände" help="Platz zwischen und in den Widgets, in beiden Modi. Die Sidebar bleibt gleich.">
        <GroupedRow label="Dichte" description="Kompakt zeigt mehr auf einen Blick, Luftig wirkt ruhiger">
          <SegmentedControl
            label="Dichte"
            options={DENSITY_OPTIONS}
            value={theme.density}
            onChange={(density) => setTheme((prev) => ({ ...prev, density }))}
          />
        </GroupedRow>
      </GroupedSection>

      <GroupedSection title="Rahmen und Form" help="Gilt für Widgets, Listen und Kacheln in beiden Modi.">
        <GroupedRow label="Rahmen anzeigen" description="Feine Linie um jedes Widget">
          <Toggle
            label="Rahmen anzeigen"
            checked={theme.border}
            onChange={(border) => setTheme((prev) => ({ ...prev, border }))}
          />
        </GroupedRow>
        <GroupedRow label="Schatten" description="Hebt Widgets vom Hintergrund ab">
          <SegmentedControl
            label="Schatten"
            options={SHADOW_OPTIONS}
            value={theme.shadow}
            onChange={(shadow) => setTheme((prev) => ({ ...prev, shadow }))}
          />
        </GroupedRow>
        <GroupedRow label="Eckenradius" description={`Standard: ${DEFAULT_RADIUS} px`} htmlFor="radius">
          <input
            id="radius"
            type="range"
            min={0}
            max={MAX_RADIUS}
            step={1}
            value={theme.radius}
            onChange={(e) => setTheme((prev) => ({ ...prev, radius: Number(e.target.value) }))}
            className="w-40 accent-[var(--dp-accent)]"
          />
          <span className="w-12 text-right tabular-nums text-heading">{theme.radius} px</span>
        </GroupedRow>
      </GroupedSection>

      <GroupedSection title="Schriftgröße" help="Gilt in beiden Modi. 100 % ist der Standard. Die persönliche Schriftgröße in der Sidebar kommt noch dazu.">
        {FONT_SIZE_FIELDS.map(({ key, label, description }) => {
          const size = theme.sizes[key] ?? DEFAULT_FONT_SIZE;
          return (
            <GroupedRow key={key} label={label} description={description} htmlFor={`size-${key}`}>
              <input
                id={`size-${key}`}
                type="range"
                min={MIN_FONT_SIZE}
                max={MAX_FONT_SIZE}
                step={FONT_SIZE_STEP}
                value={size}
                aria-valuetext={`${size} Prozent`}
                onChange={(e) => setSize(key, Number(e.target.value))}
                className="w-40 accent-[var(--dp-accent)]"
              />
              <span className="w-14 whitespace-nowrap text-right tabular-nums text-heading">{size} %</span>
              <IconButton
                label={`${label} auf Standard zurücksetzen`}
                onClick={() => setSize(key, DEFAULT_FONT_SIZE)}
                disabled={size === DEFAULT_FONT_SIZE}
                className="disabled:invisible"
              >
                <ArrowCounterclockwise size={15} aria-hidden="true" />
              </IconButton>
            </GroupedRow>
          );
        })}
      </GroupedSection>

      <GroupedSection title="Schriftstärke" help="Gilt in beiden Modi. 400 ist normal, 700 ist fett.">
        {FONT_WEIGHT_FIELDS.map(({ key, label, description, defaultLabel, options }) => (
          <GroupedRow key={key} label={label} description={description} htmlFor={`weight-${key}`}>
            <span className="w-10 text-right text-17 text-heading" style={{ fontWeight: theme.weights[key] ?? `var(--dp-weight-${key})` }} aria-hidden="true">
              Aa
            </span>
            <select
              id={`weight-${key}`}
              value={theme.weights[key] ?? ''}
              onChange={(e) => setWeight(key, e.target.value)}
              className={`${inputClasses} w-auto min-w-[200px]`}
            >
              <option value="">{defaultLabel}</option>
              {options.map((weight) => (
                <option key={weight} value={weight}>{weight}</option>
              ))}
            </select>
          </GroupedRow>
        ))}
      </GroupedSection>

      <div>
        <Button variant="destructive" onClick={() => setTheme(DEFAULT_THEME)} disabled={resetDisabled}>
          Alles auf Standard zurücksetzen
        </Button>
        <p className="mt-1 text-13 text-muted">Wirkt erst nach „Speichern“.</p>
      </div>
    </>
  );
}
