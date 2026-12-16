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
import { Button, Card } from '../ui/kit';
import { ScreenHeader } from '../ui/ScreenHeader';
import { EmptyState, ErrorState } from '../ui/States';
import { colors, spacing, type } from '../theme';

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
      <ScreenHeader title="NOTIFICATIONS" onBack={() => router.back()} />
      <View style={st.actions}>
        <Button label="MARK ALL READ" onPress={() => void markAll()} disabled={!anyUnread} />
      </View>
      {error ? <ErrorState message={error} onRetry={() => void load()} /> : null}
      <FlatList
        style={{ flex: 1 }}
        data={rows}
        keyExtractor={(n) => String(n.id)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.accent} />}
        ListEmptyComponent={loaded && !error ? <EmptyState title="No notifications." /> : undefined}
        contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: insets.bottom + spacing.lg, gap: spacing.sm }}
        renderItem={({ item: n }) => {
          const unread = isUnread(n);
          const meta = [n.actor_name, formatTime(n.created_at)].filter(Boolean).join(' · ');
          return (
            <Pressable onPress={() => void tap(n)}>
              <Card style={[st.item, unread && st.itemUnread]}>
              <View style={{ flex: 1 }}>
                <Text style={[st.name, !unread && { color: colors.muted }]} numberOfLines={2}>{n.title}</Text>
                {n.body ? <Text style={st.body}>{n.body}</Text> : null}
                {meta ? <Text style={st.tag}>{meta}</Text> : null}
              </View>
              {unread ? <View style={st.dot} /> : null}
              </Card>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  actions: { paddingHorizontal: spacing.lg },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: 0, borderLeftWidth: 3, borderLeftColor: 'transparent' },
  itemUnread: { borderLeftColor: colors.accent },
  name: { color: colors.text, fontWeight: '600', fontSize: type.body },
  body: { color: colors.text, fontSize: type.small, marginTop: 2 },
  tag: { color: colors.muted, fontSize: type.caption, marginTop: 2 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },
});
