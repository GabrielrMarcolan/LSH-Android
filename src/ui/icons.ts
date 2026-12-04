// The PC's arsenal icons and the tab glyphs as PNGs (drawn by tools/render_icons.py from the PC's qt_icons, white
// on transparent: the screens tint them). Which icon an item gets is the server's (`icon_key`, the PC's
// arsenal_icons.icon_for); the phone only maps the key to its picture, and anything unknown to the PC's "kit".
import type { ImageSourcePropType } from 'react-native';
import { colors } from '../theme';

/** As the PC's arsenal_icons.ICON_KEYS. */
export const ICON_KEYS = [
  'gps', 'radio', 'laptop', 'mask', 'orb', 'camera', 'pistol', 'blade', 'armor', 'flashlight', 'taser', 'grenade', 'kit',
] as const;
export type IconKey = (typeof ICON_KEYS)[number];

/* eslint-disable @typescript-eslint/no-require-imports */
const ARSENAL: Record<IconKey, ImageSourcePropType> = {
  gps: require('../../assets/icons/arsenal/gps.png'),
  radio: require('../../assets/icons/arsenal/radio.png'),
  laptop: require('../../assets/icons/arsenal/laptop.png'),
  mask: require('../../assets/icons/arsenal/mask.png'),
  orb: require('../../assets/icons/arsenal/orb.png'),
  camera: require('../../assets/icons/arsenal/camera.png'),
  pistol: require('../../assets/icons/arsenal/pistol.png'),
  blade: require('../../assets/icons/arsenal/blade.png'),
  armor: require('../../assets/icons/arsenal/armor.png'),
  flashlight: require('../../assets/icons/arsenal/flashlight.png'),
  taser: require('../../assets/icons/arsenal/taser.png'),
  grenade: require('../../assets/icons/arsenal/grenade.png'),
  kit: require('../../assets/icons/arsenal/kit.png'),
};

export const TAB_NAMES = ['chat', 'ficha', 'mapa', 'batalha', 'mais'] as const;
export type TabName = (typeof TAB_NAMES)[number];
export const TAB_ICONS: Record<TabName, ImageSourcePropType> = {
  chat: require('../../assets/icons/tabs/chat.png'),
  ficha: require('../../assets/icons/tabs/ficha.png'),
  mapa: require('../../assets/icons/tabs/mapa.png'),
  batalha: require('../../assets/icons/tabs/batalha.png'),
  mais: require('../../assets/icons/tabs/mais.png'),
};
/* eslint-enable @typescript-eslint/no-require-imports */

/** As the PC's ARSENAL_CATEGORY_COLORS (qt_app.py); any other category: the PC's GREEN. */
export const CATEGORY_COLORS: Record<string, string> = {
  UTILIDADES: '#e6c45a',
  COMBATE: '#ed4245',
  CONTROLE: '#2ec4b6',
};
/** qt_icons.arsenal_icon's inactive tile and glyph, and its glyph colour. */
export const INACTIVE_TILE = '#5b6460';
export const INACTIVE_GLYPH = '#9aa39e';
export const GLYPH = '#eef4ef';

/** A known key as is (case and spaces as the PC forgives them); anything else is "kit". */
export function iconKey(key: unknown): IconKey {
  const k = typeof key === 'string' ? key.trim().toLowerCase() : '';
  return (ICON_KEYS as readonly string[]).includes(k) ? (k as IconKey) : 'kit';
}

export function iconAsset(key: unknown): ImageSourcePropType {
  return ARSENAL[iconKey(key)];
}

/** The key a row carries: the server's `icon_key` (arsenal list, cart, INVENTÁRIO, STORAGE); an older service
 *  sends only the GM's own choice (`icon`, '' = from the name, which only the server knows): else "kit". */
export function rowIconKey(row: { [field: string]: any } | null | undefined): IconKey {
  return iconKey(row?.icon_key ?? row?.icon);
}

export function categoryColor(category: unknown): string {
  const c = typeof category === 'string' ? category.trim().toUpperCase() : '';
  return CATEGORY_COLORS[c] ?? colors.green;
}
