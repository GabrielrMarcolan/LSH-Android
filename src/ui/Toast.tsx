import React, { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { Pressable, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createToastTimer, feedback, getFeedbackSeq, subscribeFeedbackSeq, toastKey } from './feedback';
import { colors, radius, spacing, type } from '../theme';

/** The bar pinned above the bottom inset: red refusals, green results. Tap to dismiss; it dismisses itself
 *  after a few seconds, and a new message restarts the wait. `onDismiss` clears whatever fed it. */
export function Toast({ error, notice, onDismiss }: { error?: string | null; notice?: string | null; onDismiss: () => void }) {
  const insets = useSafeAreaInsets();
  const seq = useSyncExternalStore(subscribeFeedbackSeq, getFeedbackSeq);
  const fb = useMemo(() => feedback(error, notice, seq), [error, notice, seq]);
  const key = toastKey(fb);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  useEffect(() => {
    if (!key) return undefined;
    const timer = createToastTimer<ReturnType<typeof setTimeout>>(setTimeout, clearTimeout);
    timer.restart(() => dismiss.current());
    return timer.cancel;
  }, [key]);

  if (!fb) return null;
  return (
    <Pressable
      onPress={onDismiss}
      accessibilityRole="alert"
      style={{
        position: 'absolute', left: spacing.lg, right: spacing.lg, bottom: insets.bottom + spacing.lg,
        backgroundColor: colors.card, borderLeftWidth: 4, borderLeftColor: fb.kind === 'error' ? colors.error : colors.accent,
        borderRadius: radius.lg, padding: spacing.md,
      }}
    >
      <Text style={{ color: fb.kind === 'error' ? colors.error : colors.accent, fontSize: type.body }}>{fb.text}</Text>
      <Text style={{ color: colors.muted, fontSize: type.caption, marginTop: spacing.xs }}>Tap to dismiss</Text>
    </Pressable>
  );
}
