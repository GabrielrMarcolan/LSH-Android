import * as SecureStore from 'expo-secure-store';
import { PALETTES, PALETTE_NAMES, type Palette, type PaletteName } from './palettes';

export type { PaletteName } from './palettes';

export function buildColors(p: Palette) {
  return {
    bg: p.bg,
    card: p.panel,
    cardHigh: p.button,
    line: p.line,
    text: p.text,
    muted: p.muted,
    accent: p.accent,
    onAccent: p.bg,
    warning: '#ffd54a',
    error: '#ff6b6b',
    info: '#1687d9',
    success: p.accent,
    overlay: 'rgba(5,8,6,0.78)',
    // Old aliases so untouched code keeps compiling.
    green: p.accent,
    amber: '#ffd54a',
    blue: '#1687d9',
    panel: p.panel,
  };
}

export const THEME_KEY = 'lsh_theme';

export function loadThemeName(): PaletteName {
  try {
    const v = SecureStore.getItem(THEME_KEY);
    if (v && (PALETTE_NAMES as string[]).includes(v)) return v as PaletteName;
  } catch {
    // missing API or storage failure: fall through to the default
  }
  return 'Classic Green';
}

export function saveThemeName(name: PaletteName): boolean {
  try {
    SecureStore.setItem(THEME_KEY, name);
    return true;
  } catch {
    return false;
  }
}

export const currentThemeName: PaletteName = loadThemeName();

export const colors = buildColors(PALETTES[currentThemeName]);

export const font = { mono: 'monospace' } as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { sm: 8, md: 10, lg: 14, pill: 999 } as const;

export const type = { title: 24, heading: 18, body: 15, small: 13, caption: 12 } as const;

function luminance(hex: string): number {
  const n = parseInt(hex.replace('#', ''), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

// WCAG contrast ratio between two #rrggbb colours.
export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export const theme = { colors, font, spacing, radius, type };
export default theme;

// Shown under the picker after a pick: the palette is built once at startup, so it applies on the next open.
export function themePickerNote(current: PaletteName, picked: PaletteName): string {
  return current === picked ? '' : 'Close and reopen LSH to apply.';
}
