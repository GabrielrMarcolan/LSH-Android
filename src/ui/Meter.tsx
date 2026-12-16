import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing, type } from '../theme';
import { displayLabel, meterColor, meterFraction } from './look';

/** label, "current / max", and an 8 px rounded bar; bad numbers draw an empty bar. */
export function Meter({ label, current, max, color }: { label: string; current: unknown; max: unknown; color?: string }) {
  const f = meterFraction(current, max);
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? String(v) : '–');
  return (
    <View style={st.wrap}>
      <View style={st.head}>
        <Text style={st.label}>{displayLabel(label)}</Text>
        <Text style={st.value}>{`${num(current)} / ${num(max)}`}</Text>
      </View>
      <View style={st.track}>
        <View style={[st.fill, { width: `${Math.round(f * 100)}%`, backgroundColor: color ?? meterColor(f) }]} />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { marginBottom: spacing.md },
  head: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm, marginBottom: spacing.xs },
  label: { flexShrink: 1, color: colors.muted, fontSize: type.small },
  value: { color: colors.text, fontSize: type.small },
  track: { height: 8, borderRadius: radius.pill, backgroundColor: colors.cardHigh, overflow: 'hidden' },
  fill: { height: 8, borderRadius: radius.pill },
});
