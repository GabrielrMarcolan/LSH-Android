import React, { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { Pressable, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createToastTimer, feedback, getFeedbackSeq, subscribeFeedbackSeq, toastKey } from './feedback';
import { colors, font, spacing } from '../theme';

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
        backgroundColor: colors.panel, borderWidth: 1, borderColor: fb.kind === 'error' ? colors.error : colors.green,
        borderRadius: 6, padding: spacing.md,
      }}
    >
      <Text style={{ color: fb.kind === 'error' ? colors.error : colors.green }}>{fb.text}</Text>
      <Text style={{ color: colors.muted, fontFamily: font.mono, fontSize: 11, marginTop: spacing.xs }}>TAP TO DISMISS</Text>
    </Pressable>
  );
}
