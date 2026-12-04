import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Modal, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as api from '../../api/chat';
import type { Member } from '../../api/chat';
import { useChat } from '../../store/chat';
import { useSession } from '../../store/session';
import { conversationTitle, typingLine } from '../../chat/format';
import { useAvatars } from '../../chat/avatars';
import { Avatar } from '../../ui/Avatar';
import { MessageBubble } from '../../ui/MessageBubble';
import { Button, Muted, Row } from '../../ui/kit';
import { colors, font, spacing } from '../../theme';

const TYPING_EVERY_MS = 3000;
const NO_MESSAGES: api.Message[] = [];
const NO_NAMES: string[] = [];

export default function ConversationScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const cid = Number(id);
  const me = useSession((s) => s.current?.user.id);
  const conv = useChat((s) => s.conversations.find((c) => c.id === cid));
  const messages = useChat((s) => s.messages[cid] ?? NO_MESSAGES);
  const typing = useChat((s) => s.typing[cid] ?? NO_NAMES);
  const maxText = useChat((s) => s.meta?.max_text) ?? 4000;
  const openId = useChat((s) => s.openId);
  const error = useChat((s) => s.error);

  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [showMembers, setShowMembers] = useState(false);
  const lastTyping = useRef(0);
  const wasOpen = useRef(false);

  useEffect(() => {
    void useChat.getState().open(cid);
    return () => {
      void api.setTyping(cid, false).catch(() => {});
      useChat.getState().close();
    };
  }, [cid]);

  // The server closed this chat (403): say why and go back.
  useEffect(() => {
    if (openId === cid) wasOpen.current = true;
    else if (openId === null && wasOpen.current) {
      wasOpen.current = false;
      if (error) Alert.alert('CHAT', error);
      router.back();
    }
  }, [openId, cid, error, router]);

  const lastId = messages.length ? messages[messages.length - 1].id : 0;
  useEffect(() => {
    if (lastId) void api.markRead(cid).catch(() => {});
  }, [cid, lastId]);

  const isGroup = conv ? conv.type === 'GROUP' || conv.type === 'SQUAD' : false;
  const title = conv ? conversationTitle(conv) : 'CHAT';
  const data = useMemo(() => [...messages].reverse(), [messages]);
  useAvatars(messages.map((m) => m.sender_id));

  function onChange(v: string) {
    setText(v);
    if (sendError) setSendError('');
    const now = Date.now();
    if (v.trim() && now - lastTyping.current >= TYPING_EVERY_MS) {
      lastTyping.current = now;
      void api.setTyping(cid, true).catch(() => {});
    } else if (!v.trim() && lastTyping.current) {
      lastTyping.current = 0;
      void api.setTyping(cid, false).catch(() => {});
    }
  }

  async function submit() {
    const sent = text.trim();
    if (!sent || sending) return;
    setSending(true);
    setSendError('');
    lastTyping.current = 0;
    void api.setTyping(cid, false).catch(() => {});
    try {
      await useChat.getState().send(cid, sent, []);
      // only what was sent leaves the box: text typed meanwhile stays
      setText((cur) => (cur.trim() === sent ? '' : cur.startsWith(sent) ? cur.slice(sent.length).trimStart() : cur));
    } catch (e) {
      setSendError((e as { message?: string }).message || 'Could not send the message.');
    } finally {
      setSending(false);
    }
  }

  const canSend = text.trim().length > 0 && !sending;

  return (
    <KeyboardAvoidingView style={[st.screen, { paddingTop: insets.top }]} behavior="padding">
      <View style={st.header}>
        <View style={{ width: 90 }}><Button label="BACK" kind="plain" onPress={() => router.back()} /></View>
        <Text style={st.title} numberOfLines={1}>{title}</Text>
        <View style={{ width: 110 }}><Button label="MEMBERS" onPress={() => setShowMembers(true)} /></View>
      </View>
      <FlatList
        style={{ flex: 1 }}
        inverted
        data={data}
        keyExtractor={(m) => String(m.id)}
        renderItem={({ item }) => <MessageBubble message={item} mine={item.sender_id === me} showSender={isGroup} />}
        keyboardShouldPersistTaps="handled"
      />
      {typing.length ? <Text style={st.typing}>{typingLine(typing)}</Text> : null}
      {sendError ? <Text style={st.error}>{sendError}</Text> : null}
      <View style={[st.composer, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
        <TextInput
          value={text}
          onChangeText={onChange}
          placeholder="Message"
          placeholderTextColor={colors.muted}
          multiline
          maxLength={maxText}
          style={st.input}
        />
        <View style={{ width: 90 }}><Button label="SEND" onPress={() => void submit()} disabled={!canSend} /></View>
      </View>
      <MembersModal visible={showMembers} cid={cid} type={conv?.type ?? ''} onClose={() => setShowMembers(false)}
        onGone={() => {
          // we are leaving on purpose: a late 403 must not navigate back a second time
          wasOpen.current = false;
          useChat.getState().close();
          setShowMembers(false);
          void useChat.getState().refresh();
          router.back();
        }} />
    </KeyboardAvoidingView>
  );
}

function MembersModal({ visible, cid, type, onClose, onGone }: { visible: boolean; cid: number; type: string; onClose: () => void; onGone: () => void }) {
  const [list, setList] = useState<Member[]>([]);
  const [error, setError] = useState('');
  const groupLike = type === 'GROUP' || type === 'SQUAD';
  useAvatars(list.map((m) => m.id));

  useEffect(() => {
    if (!visible) return;
    setError('');
    api.members(cid).then(setList).catch((e) => setError(e.message || 'Could not load the members.'));
  }, [visible, cid]);

  const act = useCallback((label: string, question: string, run: () => Promise<void>) => {
    Alert.alert(label, question, [
      { text: 'CANCEL', style: 'cancel' },
      { text: label, style: 'destructive', onPress: () => { run().then(onGone).catch((e) => setError(e.message || 'Could not do that.')); } },
    ]);
  }, [onGone]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[st.screen, { padding: spacing.lg }]}>
        <Text style={st.title}>MEMBERS</Text>
        {error ? <Text style={st.error}>{error}</Text> : null}
        <FlatList
          data={list}
          keyExtractor={(m) => String(m.id)}
          style={{ flex: 1 }}
          renderItem={({ item }) => (
            <Row style={{ paddingVertical: spacing.sm }}>
              <Avatar userId={item.id} name={item.display_name} size={34} />
              <View>
                <Text style={{ color: colors.text, fontSize: 15 }}>{item.display_name}</Text>
                <Muted>{item.username}</Muted>
              </View>
            </Row>
          )}
        />
        {groupLike ? <Button label="LEAVE" kind="danger" onPress={() => act('LEAVE', 'Leave this group or squad?', () => api.leave(cid))} /> : null}
        {groupLike ? <Button label="DELETE" kind="danger" onPress={() => act('DELETE', 'Delete this conversation for everyone?', () => api.remove(cid))} /> : null}
        <Button label="CLOSE" kind="plain" onPress={onClose} />
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.line, paddingTop: spacing.sm },
  title: { flex: 1, color: colors.green, fontFamily: font.mono, fontSize: 18, fontWeight: '700', textAlign: 'center', marginBottom: spacing.sm },
  typing: { color: colors.muted, fontFamily: font.mono, fontSize: 12, paddingHorizontal: spacing.lg, paddingVertical: 2 },
  error: { color: colors.error, paddingHorizontal: spacing.lg, paddingVertical: spacing.xs },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, paddingHorizontal: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.line },
  input: { flex: 1, maxHeight: 120, backgroundColor: colors.panel, color: colors.text, borderWidth: 1, borderColor: colors.line, borderRadius: 6, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, fontSize: 15, marginBottom: spacing.sm },
});
