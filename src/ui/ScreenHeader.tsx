import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from './kit';
import { colors, font, spacing } from '../theme';

/** BACK + a centred title, like the ficha screens' header. */
export function ScreenHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <View style={st.header}>
      <View style={{ width: 90 }}><Button label="BACK" kind="plain" onPress={onBack} /></View>
      <Text style={st.title}>{title}</Text>
      <View style={{ width: 90 }} />
    </View>
  );
}

const st = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.line, paddingTop: spacing.sm },
  title: { flex: 1, color: colors.green, fontFamily: font.mono, fontSize: 18, fontWeight: '700', textAlign: 'center', marginBottom: spacing.sm },
});
