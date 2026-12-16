import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { FlatList } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as api from '../../api/chat';
import type { ChatUser } from '../../api/chat';
import { useChat } from '../../store/chat';
import { useSession } from '../../store/session';
import { useAvatars } from '../../chat/avatars';
import { Avatar } from '../../ui/Avatar';
import { Button, Field, Muted, Row } from '../../ui/kit';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { colors, spacing, type } from '../../theme';

export default function NewChat() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const group = mode === 'group';
  const me = useSession((s) => s.current?.user.id);
  const [users, setUsers] = useState<ChatUser[] | null>(null);
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<number[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.users().then(setUsers).catch((e) => { setUsers([]); setError(e.message || 'Could not load the users.'); });
  }, []);

  const others = useMemo(() => (users ?? []).filter((u) => u.id !== me), [users, me]);
  useAvatars(others.map((u) => u.id));

  async function run(job: () => Promise<number>) {
    setBusy(true);
    setError('');
    try {
      const id = await job();
      await useChat.getState().refresh();
      router.replace(`/chat/${id}`);
    } catch (e) {
      setError((e as { message?: string }).message || 'Could not do that.');
      setBusy(false);
    }
  }

  function toggle(id: number) {
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }

  return (
    <View style={[st.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <ScreenHeader title={group ? 'NEW GROUP' : 'NEW MESSAGE'} onBack={() => router.back()} />
      <View style={{ paddingHorizontal: spacing.lg }}>
        {group ? <Field label="GROUP NAME" value={name} onChangeText={setName} autoCapitalize="sentences" placeholder="Group name" /> : null}
        {error ? <Text style={{ color: colors.error, marginBottom: spacing.sm }}>{error}</Text> : null}
        {users && others.length === 0 && !error ? <Muted>No other active users are available.</Muted> : null}
      </View>
      <FlatList
        data={others}
        keyExtractor={(u) => String(u.id)}
        style={{ flex: 1 }}
        renderItem={({ item }) => {
          const on = picked.includes(item.id);
          return (
            <Pressable style={st.item} disabled={busy} onPress={() => (group ? toggle(item.id) : void run(() => api.openDm(item.id)))}>
              <Avatar userId={item.id} name={item.display_name} size={36} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontSize: type.body }}>{item.display_name}</Text>
                <Muted>{item.username}</Muted>
              </View>
              {group ? <Text style={{ color: on ? colors.accent : colors.muted, fontSize: type.heading }}>{on ? '[x]' : '[ ]'}</Text> : null}
            </Pressable>
          );
        }}
      />
      <Row style={{ padding: spacing.lg }}>
        <View style={{ flex: 1 }}><Button label="CANCEL" kind="plain" onPress={() => router.back()} /></View>
        {group ? (
          <View style={{ flex: 1 }}>
            <Button label="CREATE GROUP" disabled={busy || !name.trim()} onPress={() => void run(() => api.createGroup(name.trim(), picked))} />
          </View>
        ) : null}
      </Row>
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
});
