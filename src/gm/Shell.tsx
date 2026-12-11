import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGmCatalog } from '../store/gmCatalog';
import { Toast } from '../ui/Toast';
import { ScreenHeader } from '../ui/ScreenHeader';
import { colors, font, spacing } from '../theme';

/** A GM catalog screen: header, scrolling body and the Toast fed by the catalog store (the server's texts). */
export function GmShell({ title, children, onBack }: { title: string; children: React.ReactNode; onBack?: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const error = useGmCatalog((s) => s.error);
  const notice = useGmCatalog((s) => s.notice);
  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title={title} onBack={onBack ?? (() => router.back())} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl * 3 }} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      <Toast error={error} notice={notice} onDismiss={() => { useGmCatalog.getState().clearError(); useGmCatalog.getState().setNotice(null); }} />
    </View>
  );
}

/** One of several options, as chips. */
export function Choices<T extends string | number | null>({ label, options, value, onPick }: {
  label: string; options: { value: T; label: string }[]; value: T; onPick: (v: T) => void;
}) {
  return (
    <View style={{ marginBottom: spacing.md }}>
      <Text style={st.label}>{label}</Text>
      <View style={st.chips}>
        {options.map((o) => (
          <Pressable key={String(o.value ?? 'none')} onPress={() => onPick(o.value)} accessibilityRole="radio" accessibilityState={{ selected: value === o.value }}>
            <Text style={[st.chip, value === o.value && st.chipOn]}>{o.label || '(NONE)'}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** A load that failed with nothing to show yet: the text and a way to try again. */
export function LoadState({ loadError, retry, what }: { loadError: string | null; retry: () => void; what: string }) {
  return loadError ? (
    <View>
      <Text style={st.error}>{loadError}</Text>
      <Pressable onPress={retry} accessibilityRole="button"><Text style={st.retry}>RETRY</Text></Pressable>
    </View>
  ) : <Text style={st.muted}>{`LOADING ${what}...`}</Text>;
}

export const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  muted: { color: colors.muted, fontSize: 12, marginBottom: spacing.xs },
  error: { color: colors.error, marginBottom: spacing.sm },
  retry: { color: colors.green, fontFamily: font.mono, fontWeight: '700', marginBottom: spacing.md },
  head: { color: colors.green, fontFamily: font.mono, fontWeight: '700', marginTop: spacing.lg, marginBottom: spacing.sm },
  card: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, padding: spacing.md, marginTop: spacing.sm, borderRadius: 6 },
  name: { color: colors.text, fontFamily: font.mono, fontWeight: '700', marginBottom: spacing.xs },
  label: { color: colors.muted, fontFamily: font.mono, fontSize: 12, marginBottom: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { color: colors.muted, fontFamily: font.mono, fontSize: 12, borderWidth: 1, borderColor: colors.line, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  chipOn: { color: colors.green, borderColor: colors.green },
});
