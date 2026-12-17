import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGmCatalog } from '../store/gmCatalog';
import { Toast } from '../ui/Toast';
import { ScreenHeader } from '../ui/ScreenHeader';
import { colors, radius, spacing, type } from '../theme';
import { displayLabel } from '../ui/look';
import { ErrorState, LoadingState } from '../ui/States';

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
      <Text style={st.label}>{displayLabel(label)}</Text>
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
  return loadError ? <ErrorState message={loadError} onRetry={retry} /> : <LoadingState text={`LOADING ${what}...`} />;
}

export const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  muted: { color: colors.muted, fontSize: type.small, marginBottom: spacing.xs },
  error: { color: colors.error, fontSize: type.body, marginBottom: spacing.sm },
  retry: { color: colors.accent, fontSize: type.body, fontWeight: '600', marginBottom: spacing.md },
  head: { color: colors.muted, fontSize: type.caption, fontWeight: '600', marginTop: spacing.lg, marginBottom: spacing.sm },
  card: { borderWidth: 1, borderColor: 'transparent', backgroundColor: colors.card, padding: spacing.lg, marginTop: spacing.sm, borderRadius: radius.lg },
  name: { color: colors.text, fontSize: type.body, fontWeight: '600', marginBottom: spacing.xs },
  label: { color: colors.muted, fontSize: type.caption, marginBottom: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { color: colors.muted, fontSize: type.small, borderWidth: 1, borderColor: colors.line, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, overflow: 'hidden' },
  chipOn: { color: colors.accent, borderColor: colors.accent },
});
