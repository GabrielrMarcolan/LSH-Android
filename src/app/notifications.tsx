import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as api from '../api/chat';
import type { Notification } from '../api/chat';
import { addLinkListener } from '../native/link';
import { useChat } from '../store/chat';
import { formatTime } from '../chat/format';
import { isUnread, opensChat } from '../notify/route';
import { useRequireSession } from '../notify/useRequireSession';
import { Button } from '../ui/kit';
import { colors, font, spacing } from '../theme';

/** Without a session (opened from a notification on a cold start) the games list comes first. */
export default function NotificationsRoute() {
  const { game } = useLocalSearchParams<{ game?: string }>();
  const signedIn = useRequireSession('/notifications', game);
  return signedIn ? <NotificationsScreen /> : null;
}

function NotificationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [rows, setRows] = useState<Notification[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const { notifications, unread } = await api.notifications();
      setRows(notifications);
      useChat.setState({ unreadNotifications: unread });
      setError('');
    } catch (e) {
      setError((e as { message?: string }).message || 'Could not load the notifications.');
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  // A new notification while the list is open: show it.
  useEffect(() => {
    const sub = addLinkListener((e) => {
      if (e.kind !== 'event') return;
      try {
        if (JSON.parse(e.data)?.type === 'notification') void load();
      } catch { /* not JSON: ignore */ }
    });
    return () => sub.remove();
  }, [load]);

  async function refresh() {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  }

  async function markAll() {
    try {
      await api.readNotifications();
      await load();
    } catch (e) {
      setError((e as { message?: string }).message || 'Could not mark the notifications read.');
    }
  }

  async function tap(n: Notification) {
    if (isUnread(n)) {
      try {
        await api.readNotifications([n.id]);
        const stamp = new Date().toISOString();
        setRows((cur) => cur.map((r) => (r.id === n.id ? { ...r, read_at: stamp } : r)));
        useChat.setState((s) => ({ unreadNotifications: Math.max(0, s.unreadNotifications - 1) }));
      } catch (e) {
        setError((e as { message?: string }).message || 'Could not mark the notification read.');
        return;
      }
    }
    // (the row carries no conversation id: the CHAT tab shows which chat is unread)
    if (opensChat(n.category)) router.navigate('/chat');
  }

  const anyUnread = rows.some(isUnread);

  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <View style={st.header}>
        <View style={{ width: 90 }}><Button label="BACK" kind="plain" onPress={() => router.back()} /></View>
        <Text style={st.title} numberOfLines={1}>NOTIFICATIONS</Text>
        <View style={{ width: 90 }} />
      </View>
      <View style={st.actions}>
        <Button label="MARK ALL READ" onPress={() => void markAll()} disabled={!anyUnread} />
      </View>
      {error ? <Text style={st.error}>{error}</Text> : null}
      <FlatList
        style={{ flex: 1 }}
        data={rows}
        keyExtractor={(n) => String(n.id)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.green} />}
        ListEmptyComponent={loaded && !error ? <Text style={st.empty}>No notifications.</Text> : undefined}
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.lg }}
        renderItem={({ item: n }) => {
          const unread = isUnread(n);
          const meta = [n.actor_name, formatTime(n.created_at)].filter(Boolean).join(' · ');
          return (
            <Pressable style={[st.item, unread && st.itemUnread]} onPress={() => void tap(n)}>
              <View style={{ flex: 1 }}>
                <Text style={[st.name, !unread && { color: colors.muted }]} numberOfLines={2}>{n.title}</Text>
                {n.body ? <Text style={st.body}>{n.body}</Text> : null}
                {meta ? <Text style={st.tag}>{meta}</Text> : null}
              </View>
              {unread ? <View style={st.dot} /> : null}
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.line, paddingTop: spacing.sm },
  title: { flex: 1, color: colors.green, fontFamily: font.mono, fontSize: 18, fontWeight: '700', textAlign: 'center', marginBottom: spacing.sm },
  actions: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  error: { color: colors.error, paddingHorizontal: spacing.lg, paddingVertical: spacing.xs },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.line, borderLeftWidth: 3, borderLeftColor: 'transparent' },
  itemUnread: { borderLeftColor: colors.green, backgroundColor: colors.panel },
  name: { color: colors.text, fontFamily: font.mono, fontWeight: '700', fontSize: 15 },
  body: { color: colors.text, fontSize: 14, marginTop: 2 },
  tag: { color: colors.muted, fontFamily: font.mono, fontSize: 11, marginTop: 2 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.green },
  empty: { color: colors.muted, textAlign: 'center', padding: spacing.xl },
});
