import React from 'react';
import { Image, Text, View } from 'react-native';
import { avatarOf } from '../chat/avatars';
import { initials } from '../chat/format';
import { colors, font } from '../theme';

/** The user's picture when the phone has it, else the initials of `name`. */
export function Avatar({ userId, name, size = 40 }: { userId?: number | null; name: string; size?: number }) {
  const pic = avatarOf(userId);
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (pic) return <Image source={{ uri: `data:image/png;base64,${pic.image_b64}` }} style={box} />;
  return (
    <View style={[box, { backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ color: colors.green, fontFamily: font.mono, fontWeight: '700', fontSize: size * 0.38 }}>{initials(name)}</Text>
    </View>
  );
}
