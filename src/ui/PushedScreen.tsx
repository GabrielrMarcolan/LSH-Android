import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing } from '../theme';
import { ScreenHeader } from './ScreenHeader';

/** A pushed screen: the page background, a ScreenHeader (with back) and a scrolling body with the usual page padding. */
export function PushedScreen({ title, onBack, subtitle, right, children, scroll = true }: {
  title: string; onBack: () => void; subtitle?: string; right?: React.ReactNode; children: React.ReactNode; scroll?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title={title} onBack={onBack} subtitle={subtitle} right={right} />
      {scroll ? (
        <ScrollView contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">{children}</ScrollView>
      ) : <View style={st.fixed}>{children}</View>}
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  fixed: { flex: 1, paddingHorizontal: spacing.lg },
});
