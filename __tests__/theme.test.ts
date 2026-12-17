const mockStore = new Map<string, string>();
let mockThrow = false;
jest.mock('expo-secure-store', () => ({
  getItem: (k: string) => {
    if (mockThrow) throw new Error('boom');
    return mockStore.has(k) ? (mockStore.get(k) as string) : null;
  },
  setItem: (k: string, v: string) => {
    if (mockThrow) throw new Error('boom');
    mockStore.set(k, v);
  },
}));

import { PALETTES, PALETTE_NAMES } from '../src/palettes';
import { colors, font, buildColors, contrast, loadThemeName, saveThemeName, themePickerNote, THEME_KEY } from '../src/theme';

beforeEach(() => {
  mockStore.clear();
  mockThrow = false;
});

test('Classic Green matches the PC and there are 7 palettes', () => {
  expect(PALETTES['Classic Green']).toEqual({
    bg: '#070b09', panel: '#0d1511', accent: '#54f5a1', text: '#d9e7de',
    muted: '#91a99b', line: '#20372a', button: '#111e17',
  });
  expect(PALETTE_NAMES.length).toBe(7);
});

test('buildColors derives tokens and aliases', () => {
  const c = buildColors(PALETTES['Monochrome']);
  expect(c.onAccent).toBe('#08090a');
  expect(c.green).toBe(c.accent);
  expect(c.panel).toBe(c.card);
  expect(c.amber).toBe(c.warning);
  expect(c.blue).toBe(c.info);
});

test.each(PALETTE_NAMES)('%s contrast', (name) => {
  const c = buildColors(PALETTES[name]);
  expect(contrast(c.accent, c.onAccent)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(c.text, c.card)).toBeGreaterThanOrEqual(7);
  expect(contrast(c.muted, c.card)).toBeGreaterThanOrEqual(4.5);
});

test('loadThemeName falls back and round-trips', () => {
  expect(loadThemeName()).toBe('Classic Green');
  mockStore.set(THEME_KEY, 'Nope');
  expect(loadThemeName()).toBe('Classic Green');
  mockThrow = true;
  expect(loadThemeName()).toBe('Classic Green');
  mockThrow = false;
  saveThemeName('Ice Blue');
  expect(loadThemeName()).toBe('Ice Blue');
});

test('saveThemeName returns false and does not throw when storage fails', () => {
  mockThrow = true;
  expect(() => saveThemeName('Ice Blue')).not.toThrow();
  expect(saveThemeName('Ice Blue')).toBe(false);
  mockThrow = false;
  expect(saveThemeName('Ice Blue')).toBe(true);
});

describe('theme (default palette, old tokens)', () => {
  it('uses the PC app palette', () => {
    expect(colors.bg).toBe('#070b09');
    expect(colors.text).toBe('#d9e7de');
    expect(colors.muted).toBe('#91a99b');
    expect(colors.green).toBe('#54f5a1');
    expect(colors.amber).toBe('#ffd54a');
    expect(colors.error).toBe('#ff6b6b');
    expect(colors.blue).toBe('#1687d9');
  });

  it('uses a monospace heading font', () => {
    expect(font.mono).toBe('monospace');
  });
});

test('themePickerNote asks to reopen only when the pick differs', () => {
  expect(themePickerNote('Classic Green', 'Classic Green')).toBe('');
  expect(themePickerNote('Classic Green', 'Ice Blue')).toBe('Close and reopen LSH to apply.');
});
