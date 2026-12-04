import { colors, font } from '../src/theme';

describe('theme', () => {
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
