import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { colors, radius, spacing, type } from '../theme';

/** Rounded pill: tinted border and text; `selected` fills it with a faint tint. */
export function Chip({ label, color = colors.muted, selected, onPress }: {
  label: string; color?: string; selected?: boolean; onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={onPress ? { selected: !!selected } : undefined}
      style={[st.chip, { borderColor: color }, selected && { borderWidth: 2, backgroundColor: /^#[0-9a-f]{6}$/i.test(color) ? color + '33' : colors.cardHigh }]}
    >
      <Text style={[st.text, { color }, selected && { fontWeight: '600' }]}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, alignSelf: 'flex-start' },
  text: { fontSize: type.small },
});
