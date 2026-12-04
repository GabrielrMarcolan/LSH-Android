import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useChat } from '../../store/chat';
import { conversationTitle, filterConversations, formatTime, sortConversations } from '../../chat/format';
import { useAvatars } from '../../chat/avatars';
import { Avatar } from '../../ui/Avatar';
import { Button, Row, Title } from '../../ui/kit';
import { colors, font, spacing } from '../../theme';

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
      <FlatList
        data={rows}
        keyExtractor={(c) => String(c.id)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.green} />}
        ListEmptyComponent={<Text style={st.empty}>{search ? 'No conversations match.' : 'No conversations yet.'}</Text>}
        renderItem={({ item: c }) => {
          const title = conversationTitle(c);
          const isOnline = c.type === 'DM' && c.dm_user_id != null && online.includes(c.dm_user_id);
          return (
            <Pressable style={st.item} onPress={() => router.push(`/chat/${c.id}`)}>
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
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  head: { padding: spacing.lg, paddingBottom: spacing.sm },
  search: { backgroundColor: colors.panel, color: colors.text, borderWidth: 1, borderColor: colors.line, borderRadius: 6, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, fontSize: 15 },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.line },
  name: { color: colors.text, fontFamily: font.mono, fontWeight: '700', fontSize: 15 },
  tag: { color: colors.muted, fontFamily: font.mono, fontSize: 11 },
  dot: { position: 'absolute', right: 0, bottom: 0, width: 11, height: 11, borderRadius: 6, backgroundColor: colors.green, borderWidth: 2, borderColor: colors.bg },
  badge: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  badgeText: { color: colors.bg, fontFamily: font.mono, fontWeight: '700', fontSize: 12 },
  empty: { color: colors.muted, textAlign: 'center', padding: spacing.xl },
});
