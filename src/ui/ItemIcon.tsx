import React from 'react';
import { Image, View } from 'react-native';
import { GLYPH, INACTIVE_GLYPH, INACTIVE_TILE, categoryColor, iconAsset } from './icons';

/** Hex colour + alpha (0..1) as rgba(): the tile's tint. */
function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** An arsenal item's icon as the PC draws it (qt_icons.arsenal_icon): a rounded tile tinted with the category's
 *  colour (18% fill, 1.4 px border), the white line drawing on it; an inactive item is grey. `iconKey` is the
 *  server's (unknown → kit). */
export function ItemIcon({ iconKey, category, inactive = false, size = 40 }: {
  iconKey: unknown; category?: unknown; inactive?: boolean; size?: number;
}) {
  const tint = inactive ? INACTIVE_TILE : categoryColor(category);
  // (the drawing is the size of the tile, as on the PC: qt_icons scales its 40-unit box to the whole pixmap)
  return (
    <View accessible={false} style={{ width: size, height: size }}>
      <View
        style={{
          position: 'absolute', left: 0, top: 0, width: size, height: size, borderRadius: size * 0.18,
          borderWidth: 1.4, borderColor: tint, backgroundColor: withAlpha(tint, 0.18),
        }}
      />
      <Image
        source={iconAsset(iconKey)}
        style={{ position: 'absolute', left: 0, top: 0, width: size, height: size, tintColor: inactive ? INACTIVE_GLYPH : GLYPH }}
        resizeMode="contain"
      />
    </View>
  );
}
