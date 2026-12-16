import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { stepValue, type Range } from '../ficha/edit';
import { colors, radius, spacing, type } from '../theme';

/** − value +, inside `range` (none: unbounded). */
export function Stepper({ label, value, range, onChange, hint, step = 1 }: {
  label: string; value: number; range?: Range; onChange: (v: number) => void; hint?: string; step?: number;
}) {
  const btn = (text: string, delta: number, off: boolean) => (
    <Pressable onPress={() => onChange(stepValue(value, delta * step, range))} disabled={off} style={[st.btn, off && { opacity: 0.35 }]}>
      <Text style={st.btnText}>{text}</Text>
    </Pressable>
  );
  return (
    <View style={st.row}>
      <View style={{ flex: 1 }}>
        <Text style={st.label}>{label}</Text>
        {hint ? <Text style={st.hint}>{hint}</Text> : null}
      </View>
      {btn('−', -1, range !== undefined && value <= range.min)}
      <Text style={st.value}>{value}</Text>
      {btn('+', 1, range !== undefined && value >= range.max)}
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  label: { color: colors.text, fontSize: type.body },
  hint: { color: colors.muted, fontSize: type.caption },
  btn: { width: 44, height: 44, backgroundColor: colors.cardHigh, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: colors.text, fontSize: 20, fontWeight: '600' },
  value: { minWidth: 36, textAlign: 'center', color: colors.text, fontSize: type.body },
});
