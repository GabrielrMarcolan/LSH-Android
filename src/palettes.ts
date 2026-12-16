// Palettes copied verbatim from THEMES in ProjectConsole/app/qt_app.py.
export type PaletteName =
  | 'Classic Green'
  | 'Amber Terminal'
  | 'Ice Blue'
  | 'Violet Neon'
  | 'Cyberpunk'
  | 'Ruby Phosphor'
  | 'Monochrome';

export interface Palette {
  bg: string;
  panel: string;
  accent: string;
  text: string;
  muted: string;
  line: string;
  button: string;
}

export const PALETTES: Record<PaletteName, Palette> = {
  'Classic Green': { bg: '#070b09', panel: '#0d1511', accent: '#54f5a1', text: '#d9e7de', muted: '#91a99b', line: '#20372a', button: '#111e17' },
  'Amber Terminal': { bg: '#100a04', panel: '#211307', accent: '#ffbd59', text: '#fff0d6', muted: '#b99a72', line: '#63390f', button: '#321d0a' },
  'Ice Blue': { bg: '#050c12', panel: '#0a1923', accent: '#75dfff', text: '#e0f7ff', muted: '#779eae', line: '#16465b', button: '#102633' },
  'Violet Neon': { bg: '#0c0612', panel: '#190d22', accent: '#d6a0ff', text: '#f1e3ff', muted: '#a58bb7', line: '#422054', button: '#271335' },
  'Cyberpunk': { bg: '#100611', panel: '#1e0a20', accent: '#ff65d4', text: '#ffe7f9', muted: '#b58aae', line: '#532052', button: '#30102f' },
  'Ruby Phosphor': { bg: '#100506', panel: '#210a0d', accent: '#ff7785', text: '#ffe8eb', muted: '#b88a91', line: '#5c1725', button: '#341116' },
  'Monochrome': { bg: '#08090a', panel: '#141618', accent: '#e7ecef', text: '#ffffff', muted: '#9ca7ae', line: '#343b40', button: '#202326' },
};

export const PALETTE_NAMES: PaletteName[] = [
  'Classic Green',
  'Amber Terminal',
  'Ice Blue',
  'Violet Neon',
  'Cyberpunk',
  'Ruby Phosphor',
  'Monochrome',
];
