import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, spacing, type } from '../theme';

/** "‹ Back" line, then the big title (optional subtitle, and a right-hand slot). */
export function ScreenHeader({ title, onBack, subtitle, right }: {
  title: string; onBack?: () => void; subtitle?: string; right?: React.ReactNode;
}) {
  return (
    <View style={st.header}>
      {onBack ? (
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" style={st.back}>
          <Text style={st.backText}>‹ Back</Text>
        </Pressable>
      ) : null}
      <View style={st.titleRow}>
        <View style={{ flex: 1 }}>
          <Text style={st.title}>{title}</Text>
          {subtitle ? <Text style={st.subtitle}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.md },
  back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  backText: { color: colors.accent, fontSize: type.body },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { color: colors.text, fontSize: type.title, fontWeight: '600' },
  subtitle: { color: colors.muted, fontSize: type.small, marginTop: 2 },
});
