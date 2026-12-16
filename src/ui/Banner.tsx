import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePathname, useRouter } from 'expo-router';
import { addLinkListener } from '../native/link';
import { useLinkAlert } from '../store/session';
import { useChat } from '../store/chat';
import { openRoute, routeFor, shouldBanner } from '../notify/route';
import { colors, radius, spacing, type } from '../theme';

type Note = { title: string; body: string; route: string | null };

/**
 * In-app banner for event frames that carry `notify` while the app is in the foreground (not for
 * the conversation on screen; tapping it opens the notification's place), and for link problems
 * the player must see (useLinkAlert: shown until tapped).
 */
export function Banner() {
  const [note, setNote] = useState<Note | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const alert = useLinkAlert((s) => s.message);

  useEffect(() => {
    const sub = addLinkListener((e) => {
      if (e.kind !== 'event') return;
      try {
        const frame = JSON.parse(e.data);
        const n = frame?.notify;
        if (frame?.type === 'resync' || !n || typeof n.title !== 'string') return;
        if (!shouldBanner(n, useChat.getState().openId)) return;
        setNote({ title: n.title, body: typeof n.body === 'string' ? n.body : '', route: routeFor(n.open) });
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setNote(null), 4000);
      } catch { /* not JSON: ignore */ }
    });
    return () => {
      sub.remove();
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  if (alert) {
    return (
      <Pressable onPress={() => useLinkAlert.getState().clear()}
        style={[st.banner, st.alert, { top: insets.top + spacing.sm }]}>
        <Text style={[st.title, { color: colors.error }]}>LSH</Text>
        <Text style={st.body}>{alert}</Text>
      </Pressable>
    );
  }
  if (!note) return null;
  return (
    <Pressable onPress={() => {
      setNote(null);
      if (note.route) openRoute(router, note.route, useChat.getState().openId, pathname);
    }} style={[st.banner, { top: insets.top + spacing.sm }]}>
      <Text style={st.title}>{note.title}</Text>
      {note.body ? <Text style={st.body}>{note.body}</Text> : null}
    </Pressable>
  );
}

const st = StyleSheet.create({
  banner: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    backgroundColor: colors.card,
    borderLeftColor: colors.info,
    borderLeftWidth: 4,
    borderRadius: radius.lg,
    padding: spacing.md,
    zIndex: 10,
    elevation: 10,
  },
  alert: { borderLeftColor: colors.error },
  title: { color: colors.text, fontWeight: '600', fontSize: type.body },
  body: { color: colors.muted, fontSize: type.small, marginTop: spacing.xs },
});
