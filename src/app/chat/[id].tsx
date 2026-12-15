import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as api from '../../api/chat';
import type { Attachment, ChatMeta, Member, OutgoingAttachment } from '../../api/chat';
import { useChat } from '../../store/chat';
import * as link from '../../native/link';
import { useRequireSession } from '../../notify/useRequireSession';
import { useSession } from '../../store/session';
import { conversationTitle, typingLine } from '../../chat/format';
import { checkCanAdd, checkOutgoing, formatSize } from '../../chat/attachmentRules';
import type { Outgoing } from '../../chat/attachmentRules';
import { openAttachment, pickFile, pickPhoto } from '../../chat/attachments';
import { useAvatars } from '../../chat/avatars';
import { draftId, draftSignature } from '../../chat/clientId';
import type { DraftId } from '../../chat/clientId';
import { Avatar } from '../../ui/Avatar';
import { MessageBubble } from '../../ui/MessageBubble';
import { Button, Muted, Row } from '../../ui/kit';
import { colors, font, spacing } from '../../theme';

const TYPING_EVERY_MS = 3000;
const NO_MESSAGES: api.Message[] = [];
const NO_NAMES: string[] = [];

/** Without a session (opened from a notification on a cold start) the games list comes first. */
export default function ConversationRoute() {
  const { id, game } = useLocalSearchParams<{ id: string; game?: string }>();
  const signedIn = useRequireSession(`/chat/${id}`, game);
  return signedIn ? <ConversationScreen /> : null;
}

function ConversationScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const cid = Number(id);
  const me = useSession((s) => s.current?.user.id);
  const conv = useChat((s) => s.conversations.find((c) => c.id === cid));
  const messages = useChat((s) => s.messages[cid] ?? NO_MESSAGES);
  const typing = useChat((s) => s.typing[cid] ?? NO_NAMES);
  const maxText = useChat((s) => s.meta?.max_text) ?? 4000;
  const meta = useChat((s) => s.meta);
  const revoked = useChat((s) => s.revoked);
  const error = useChat((s) => s.error);

  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [showMembers, setShowMembers] = useState(false);
  const [pending, setPending] = useState<Outgoing[]>([]);
  const [showAttach, setShowAttach] = useState(false);
  const [reactTo, setReactTo] = useState<api.Message | null>(null);
  const [busyAttachment, setBusyAttachment] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const lastTyping = useRef(0);
  const draftRef = useRef<DraftId>(null);   // the unsent message's id: kept for a retry, new after success
  const leaving = useRef(false);

  // Open on every focus (first show included): a chat stacked above and closed on its unmount left
  // openId empty, and live loading, markRead and the banner rule all follow openId. open() only
  // fetches what is newer than the list (one fetch at a time), so this is cheap. Not while leaving
  // after a refusal.
  useFocusEffect(useCallback(() => {
    if (!leaving.current) void useChat.getState().open(cid);
  }, [cid]));

  useEffect(() => () => {
    void api.setTyping(cid, false).catch(() => {});
    useChat.getState().close(cid);
  }, [cid]);

  // The server refused THIS chat (403): say why and go back, once. Another screen closing its chat
  // (openId -> null) is not a refusal and never moves this one.
  useEffect(() => {
    // (live value too: a refusal left over from an earlier visit is cleared by this screen's open())
    if (revoked !== cid || useChat.getState().revoked !== cid || leaving.current) return;
    leaving.current = true;
    if (error) Alert.alert('CHAT', error);
    router.back();
  }, [revoked, cid, error, router]);

  const lastId = messages.length ? messages[messages.length - 1].id : 0;
  useEffect(() => {
    if (lastId && useChat.getState().appActive) void api.markRead(cid).catch(() => {});
  }, [cid, lastId]);

  // This chat is on screen: its Android notification is read (on open and on each new message), but
  // only while the app is in front. Coming back to the front is handled by the store (setAppActive).
  useEffect(() => {
    if (useChat.getState().appActive) link.cancelNotification(`chat:${cid}`);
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

  async function add(pick: (m: ChatMeta) => Promise<Outgoing | null>) {
    setShowAttach(false);
    setSendError('');
    if (!meta) { setSendError('Not ready yet. Try again in a moment.'); return; }
    const full = checkCanAdd(pending.length, meta);
    if (full) { setSendError(full); return; }
    try {
      const item = await pick(meta);
      if (item) setPending((cur) => (cur.length >= meta.max_attachments ? cur : [...cur, item]));
    } catch (e) {
      setSendError((e as { message?: string }).message || 'Could not read that file.');
    }
  }

  async function submit() {
    const sent = text.trim();
    const files = pending;
    if ((!sent && files.length === 0) || sending) return;
    const problem = meta ? checkOutgoing(files, meta) : null;
    if (problem) {
      setSendError(problem);
      return;
    }
    setSending(true);
    setSendError('');
    lastTyping.current = 0;
    void api.setTyping(cid, false).catch(() => {});
    try {
      const out: OutgoingAttachment[] = files.map((f) => ({
        file_name: f.file_name, mime_type: f.mime_type, data_b64: f.data_b64, ...(f.thumb_b64 ? { thumb_b64: f.thumb_b64 } : {}),
      }));
      const draft = (draftRef.current = draftId(draftRef.current, draftSignature(sent, files)));
      await useChat.getState().send(cid, sent, out, draft.id);
      draftRef.current = null;          // sent: the next message gets a new id
      // only what was sent leaves the box: text typed meanwhile stays
      setText((cur) => (cur.trim() === sent ? '' : cur.startsWith(sent) ? cur.slice(sent.length).trimStart() : cur));
      setPending((cur) => cur.filter((f) => !files.includes(f)));
    } catch (e) {
      // text and pending stay, so the player can fix it and try again
      setSendError((e as { message?: string }).message || 'Could not send the message.');
    } finally {
      setSending(false);
    }
  }

  async function open(a: Attachment) {
    if (busyAttachment !== null) return;
    setBusyAttachment(a.id);
    setNotice('');
    try {
      await openAttachment(a);
    } catch (e) {
      setNotice((e as { message?: string }).message || 'Could not open the file.');
    } finally {
      setBusyAttachment(null);
    }
  }

  async function react(mid: number, emoji: string) {
    setReactTo(null);
    setNotice('');
    try {
      await useChat.getState().react(mid, emoji);
    } catch (e) {
      setNotice((e as { message?: string }).message || 'Could not react.');
    }
  }

  const canSend = (text.trim().length > 0 || pending.length > 0) && !sending;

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
        renderItem={({ item }) => (
          <MessageBubble message={item} mine={item.sender_id === me} showSender={isGroup} busyAttachmentId={busyAttachment}
            onOpenAttachment={(a) => void open(a)} onToggleReaction={(mid, e) => void react(mid, e)} onLongPress={setReactTo} />
        )}
        keyboardShouldPersistTaps="handled"
      />
      {typing.length ? <Text style={st.typing}>{typingLine(typing)}</Text> : null}
      {sendError ? <Text style={st.error}>{sendError}</Text> : null}
      {notice ? <Text style={st.error}>{notice}</Text> : null}
      {pending.length ? (
        <View style={st.pending}>
          {pending.map((f, i) => (
            <View key={`${i}-${f.file_name}`} style={st.pendingItem}>
              <Text style={st.pendingName} numberOfLines={1}>{f.file_name}</Text>
              <Text style={st.pendingSize}>{formatSize(f.size_bytes)}</Text>
              <Pressable onPress={() => { setPending((cur) => cur.filter((_, j) => j !== i)); setSendError(''); }} hitSlop={8} accessibilityLabel={`Remove ${f.file_name}`}>
                <Text style={st.remove}>×</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <View style={[st.composer, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
        <View style={{ width: 56 }}><Button label="+" kind="plain" onPress={() => setShowAttach(true)} disabled={sending} /></View>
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
      <Modal visible={showAttach} transparent animationType="fade" onRequestClose={() => setShowAttach(false)}>
        <Pressable style={st.backdrop} onPress={() => setShowAttach(false)}>
          <View style={st.sheet}>
            <Button label="PHOTO" onPress={() => void add(pickPhoto)} />
            <Button label="FILE" onPress={() => void add(pickFile)} />
            <Button label="CANCEL" kind="plain" onPress={() => setShowAttach(false)} />
          </View>
        </Pressable>
      </Modal>
      <Modal visible={reactTo !== null} transparent animationType="fade" onRequestClose={() => setReactTo(null)}>
        <Pressable style={st.backdrop} onPress={() => setReactTo(null)}>
          <View style={[st.sheet, st.emojiRow]}>
            {(meta?.reactions ?? []).map((e) => (
              <Pressable key={e} onPress={() => reactTo && void react(reactTo.id, e)} style={st.emojiBtn} accessibilityLabel={`React ${e}`}>
                <Text style={st.emoji}>{e}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
      <MembersModal visible={showMembers} cid={cid} type={conv?.type ?? ''} onClose={() => setShowMembers(false)}
        onGone={() => {
          // we are leaving on purpose: a late 403 must not navigate back a second time
          leaving.current = true;
          useChat.getState().close(cid);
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
  pending: { borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: spacing.sm, paddingTop: spacing.xs },
  pendingItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 2 },
  pendingName: { flexShrink: 1, color: colors.green, fontFamily: font.mono, fontSize: 13 },
  pendingSize: { color: colors.muted, fontSize: 12 },
  remove: { color: colors.error, fontSize: 22, paddingHorizontal: spacing.sm },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.panel, borderTopWidth: 1, borderTopColor: colors.line, padding: spacing.lg, gap: spacing.sm },
  emojiRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  emojiBtn: { padding: spacing.sm },
  emoji: { fontSize: 30 },
  input: { flex: 1, maxHeight: 120, backgroundColor: colors.panel, color: colors.text, borderWidth: 1, borderColor: colors.line, borderRadius: 6, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, fontSize: 15, marginBottom: spacing.sm },
});
