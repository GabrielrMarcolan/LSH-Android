// Palette matches the PC app (see rules: UI palette and wording).
export const colors = {
  bg: '#070b09',
  text: '#d9e7de',
  muted: '#91a99b',
  green: '#54f5a1',
  amber: '#ffd54a',
  error: '#ff6b6b',
  blue: '#1687d9',
  // Derived surfaces/lines for panels and inputs.
  panel: '#0e1612',
  line: '#1f2d26',
} as const;

export const font = { mono: 'monospace' } as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;

export const theme = { colors, font, spacing };
export default theme;
