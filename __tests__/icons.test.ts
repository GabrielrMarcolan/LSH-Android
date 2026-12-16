// Polish 1: the arsenal icons (the PC's qt_icons drawings, rendered to PNG), the tab glyphs and the LSH launcher icon.
import {
  CATEGORY_COLORS, ICON_KEYS, TAB_ICONS, TAB_NAMES, categoryColor, iconAsset, iconKey, rowIconKey,
} from '../src/ui/icons';
import { colors } from '../src/theme';

// (no node typings in this project: the node modules are loose)
const fs: any = require('fs');
const path: any = require('path');
const ROOT: string = process.cwd();      // (jest runs from the app's folder)
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A PNG's width and height (from its IHDR chunk). */
function pngSize(file: string): [number, number] {
  const head = fs.readFileSync(path.join(ROOT, file)).subarray(0, 24);
  expect(head.subarray(1, 4).toString('ascii')).toBe('PNG');
  return [head.readUInt32BE(16), head.readUInt32BE(20)];
}

describe('arsenal icon keys', () => {
  it('has the PC keys (arsenal_icons.ICON_KEYS), each with its own 96x96 picture', () => {
    expect(ICON_KEYS).toEqual(['gps', 'radio', 'laptop', 'mask', 'orb', 'camera', 'pistol', 'blade', 'armor',
      'flashlight', 'taser', 'grenade', 'kit']);
    for (const key of ICON_KEYS) {
      expect(iconKey(key)).toBe(key);
      expect(iconAsset(key)).toBeTruthy();
      expect(pngSize(`assets/icons/arsenal/${key}.png`)).toEqual([96, 96]);
    }
    for (const key of ICON_KEYS.filter((k) => k !== 'kit')) expect(same(iconAsset(key), iconAsset('kit'))).toBe(false);
  });

  it('falls back to the PC fallback "kit" for anything unknown', () => {
    for (const bad of ['', 'rocket', null, undefined, 3, {}, 'kit ']) expect(iconKey(bad)).toBe('kit');
    expect(same(iconAsset('rocket'), iconAsset('kit'))).toBe(true);
    expect(iconKey(' Grenade ')).toBe('grenade');            // (as the PC reads the GM's choice)
  });

  it('takes the server icon_key, then the GM choice, else kit (no name rule on the phone)', () => {
    expect(rowIconKey({ icon_key: 'pistol', icon: 'radio', name: 'Rifle' })).toBe('pistol');
    expect(rowIconKey({ icon: 'radio', name: 'Rifle' })).toBe('radio');     // an older service
    expect(rowIconKey({ icon: '', name: 'Arma de Fogo' })).toBe('kit');     // the name rule is the server's
    expect(rowIconKey({ icon_key: 'nope' })).toBe('kit');
    expect(rowIconKey(null)).toBe('kit');
  });

  it('tints the tile with the PC category colours, else the PC green', () => {
    expect(CATEGORY_COLORS).toEqual({ UTILIDADES: '#e6c45a', COMBATE: '#ed4245', CONTROLE: '#2ec4b6' });
    expect(categoryColor('combate')).toBe('#ed4245');
    expect(categoryColor('')).toBe(colors.green);
    expect(categoryColor(undefined)).toBe(colors.green);
    expect(colors.green).toBe('#54f5a1');
  });
});

describe('tab icons', () => {
  it('has a 96x96 glyph for every tab', () => {
    expect(TAB_NAMES).toEqual(['chat', 'ficha', 'mapa', 'batalha', 'mais']);
    for (const name of TAB_NAMES) {
      expect(TAB_ICONS[name]).toBeTruthy();
      expect(pngSize(`assets/icons/tabs/${name}.png`)).toEqual([96, 96]);
    }
  });

  it('every tab screen gets its icon and the icons are no longer hidden', () => {
    const layout = fs.readFileSync(path.join(ROOT, 'src/app/(tabs)/_layout.tsx'), 'utf8');
    expect(layout).not.toContain("display: 'none'");
    for (const name of TAB_NAMES) expect(layout).toContain(`tabBarIcon: tabIcon('${name}')`);
    expect(layout).toContain('tabBarActiveTintColor: colors.accent');
    expect(layout).toContain('tabBarInactiveTintColor: colors.muted');
  });
});

describe('launcher icon', () => {
  const expo = require('../app.json').expo;

  it('app.json points at the LSH icon files on the app background', () => {
    expect(expo.icon).toBe('./assets/icon.png');
    expect(expo.android.adaptiveIcon).toEqual({
      backgroundColor: '#070b09',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    });
    expect(expo.backgroundColor).toBe(colors.bg);
  });

  it('has the sizes Expo and Android expect', () => {
    expect(pngSize('assets/icon.png')).toEqual([1024, 1024]);
    for (const layer of ['foreground', 'background', 'monochrome']) {
      expect(pngSize(`assets/android-icon-${layer}.png`)).toEqual([432, 432]);
    }
    expect(pngSize('assets/favicon.png')).toEqual([48, 48]);
    expect(pngSize('assets/splash-icon.png')).toEqual([200, 200]);
  });
});
