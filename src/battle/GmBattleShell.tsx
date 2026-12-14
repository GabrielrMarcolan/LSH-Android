import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGmBattle } from '../store/gmBattle';
import { Toast } from '../ui/Toast';
import { ScreenHeader } from '../ui/ScreenHeader';
import { colors, spacing } from '../theme';

/** A GM battle form screen: header, scrolling body and the Toast fed by the GM battle store (the PC's texts).
 *  Leaving never clears the store's error: a refusal's text stays for the screen underneath. */
export function GmBattleShell({ title, children, onBack }: { title: string; children: React.ReactNode; onBack?: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const error = useGmBattle((s) => s.error);
  const notice = useGmBattle((s) => s.notice);
  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title={title} onBack={onBack ?? (() => router.back())} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl * 3 }} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      <Toast error={error} notice={notice} onDismiss={() => { useGmBattle.getState().clearError(); useGmBattle.getState().setNotice(null); }} />
    </View>
  );
}

const st = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.bg } });
