// Verkleinertes Dashboard in den Farben einer Vorlage: Sidebar, Kopfzeile und zwei Widgets.
import { effectiveColor, type ThemeMode } from '@/lib/theme';
import type { ThemePreset } from '@/lib/theme-presets';

export function PresetThumbnail({ preset, mode }: { preset: ThemePreset; mode: ThemeMode }) {
  const color = (key: Parameters<typeof effectiveColor>[2]) => effectiveColor(preset.theme, mode, key);
  const card = { background: color('surface'), border: `1px solid ${color('border')}` };
  return (
    <span
      aria-hidden="true"
      className="flex h-28 overflow-hidden rounded-md border border-border-subtle"
      style={{ background: color('page') }}
    >
      <span className="flex w-[24%] flex-col gap-1.5 p-2" style={{ background: color('sidebar') }}>
        <span className="h-1.5 w-3/4 rounded-full opacity-90" style={{ background: color('sidebarText') }} />
        <span className="mt-1 h-3 rounded-sm" style={{ background: color('accent'), opacity: 0.9 }} />
        <span className="h-1.5 w-2/3 rounded-full opacity-50" style={{ background: color('sidebarText') }} />
        <span className="h-1.5 w-1/2 rounded-full opacity-50" style={{ background: color('sidebarText') }} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex h-6 items-center gap-1.5 px-2" style={{ background: color('headerBg') }}>
          <span className="h-1.5 w-1/3 rounded-full" style={{ background: color('headerTitle') }} />
          <span className="h-1.5 w-1/5 rounded-full opacity-70" style={{ background: color('headerText') }} />
        </span>
        <span className="flex flex-1 gap-1.5 p-2">
          <span className="flex flex-1 flex-col justify-between rounded-sm p-1.5" style={card}>
            <span className="h-1.5 w-2/3 rounded-full" style={{ background: color('heading') }} />
            <span className="h-4 w-full rounded-sm" style={{ background: color('accent') }} />
          </span>
          <span className="flex flex-1 flex-col gap-1 rounded-sm p-1.5" style={card}>
            <span className="h-1.5 w-1/2 rounded-full" style={{ background: color('heading') }} />
            <span className="h-1 w-full rounded-full opacity-60" style={{ background: color('text') }} />
            <span className="h-1 w-4/5 rounded-full opacity-60" style={{ background: color('text') }} />
          </span>
        </span>
      </span>
    </span>
  );
}
