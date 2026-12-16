import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useChat } from '../../store/chat';
import { conversationTitle, filterConversations, formatTime, sortConversations } from '../../chat/format';
import { useAvatars } from '../../chat/avatars';
import { Avatar } from '../../ui/Avatar';
import { Button, Card, Row, Title } from '../../ui/kit';
import { EmptyState } from '../../ui/States';
import { colors, radius, spacing, type } from '../../theme';

export default function ChatTab() {
  const router = useRouter();
  const conversations = useChat((s) => s.conversations);
  const online = useChat((s) => s.online);
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const rows = useMemo(() => filterConversations(sortConversations(conversations), search), [conversations, search]);
  useAvatars(rows.map((c) => (c.type === 'DM' ? c.dm_user_id : null)));

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await useChat.getState().refresh(); } finally { setRefreshing(false); }
  }, []);

  return (
    <View style={st.screen}>
      <View style={st.head}>
        <Title>CHAT</Title>
        <Row>
          <View style={{ flex: 1 }}><Button label="NEW MESSAGE" onPress={() => router.push('/chat/new?mode=dm')} /></View>
          <View style={{ flex: 1 }}><Button label="NEW GROUP" onPress={() => router.push('/chat/new?mode=group')} /></View>
        </Row>
        <TextInput value={search} onChangeText={setSearch} placeholder="Search conversations" placeholderTextColor={colors.muted}
          autoCapitalize="none" autoCorrect={false} style={st.search} />
      </View>
      <Card style={st.listCard}>
      <FlatList
        data={rows}
        keyExtractor={(c) => String(c.id)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.accent} />}
        ListEmptyComponent={<EmptyState title={search ? 'No conversations match.' : 'No conversations yet.'} />}
        renderItem={({ item: c, index }) => {
          const title = conversationTitle(c);
          const isOnline = c.type === 'DM' && c.dm_user_id != null && online.includes(c.dm_user_id);
          return (
            <Pressable style={({ pressed }) => [st.item, index > 0 && st.itemLine, pressed && { opacity: 0.7 }]} onPress={() => router.push(`/chat/${c.id}`)}>
              <View>
                <Avatar userId={c.type === 'DM' ? c.dm_user_id : null} name={title} />
                {isOnline ? <View style={st.dot} /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={st.name} numberOfLines={1}>{title}</Text>
                <Text style={st.tag}>{`${c.type}${c.last_message_at ? ' · ' + formatTime(c.last_message_at) : ''}`}</Text>
              </View>
              {c.unread_count > 0 ? <View style={st.badge}><Text style={st.badgeText}>{c.unread_count}</Text></View> : null}
            </Pressable>
          );
        }}
      />
      </Card>
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  head: { padding: spacing.lg, paddingBottom: spacing.sm },
  search: { backgroundColor: colors.card, color: colors.text, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, fontSize: type.body },
  listCard: { flex: 1, marginHorizontal: spacing.lg, paddingVertical: spacing.xs },
  item: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  itemLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  name: { color: colors.text, fontWeight: '600', fontSize: type.body },
  tag: { color: colors.muted, fontSize: type.caption, marginTop: 2 },
  dot: { position: 'absolute', right: 0, bottom: 0, width: 11, height: 11, borderRadius: 6, backgroundColor: colors.accent, borderWidth: 2, borderColor: colors.card },
  badge: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  badgeText: { color: colors.onAccent, fontWeight: '700', fontSize: type.caption },
});
