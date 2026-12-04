import React from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Attachment, Message } from '../api/chat';
import { formatSize } from '../chat/attachmentRules';
import { formatTime } from '../chat/format';
import { colors, font, spacing } from '../theme';

type Props = {
  message: Message;
  mine: boolean;
  showSender: boolean;
  /** id of the attachment being downloaded, to show a busy indicator on it */
  busyAttachmentId?: number | null;
  onOpenAttachment?: (a: Attachment) => void;
  onToggleReaction?: (messageId: number, emoji: string) => void;
  /** long-press on the bubble: the screen opens the reaction picker */
  onLongPress?: (message: Message) => void;
};

export function MessageBubble({ message, mine, showSender, busyAttachmentId, onOpenAttachment, onToggleReaction, onLongPress }: Props) {
  return (
    <View style={[st.wrap, mine ? st.wrapMine : st.wrapOther]}>
      <View style={st.column}>
        <Pressable onLongPress={onLongPress ? () => onLongPress(message) : undefined} delayLongPress={350} style={[st.bubble, mine && st.mine]}>
          {showSender && !mine ? <Text style={st.sender}>{message.display_name}</Text> : null}
          {message.attachments.map((a) => (
            <Pressable key={a.id} onPress={() => onOpenAttachment?.(a)} onLongPress={onLongPress ? () => onLongPress(message) : undefined}
              style={st.attachment} accessibilityLabel={`Open ${a.file_name}`}>
              {a.thumb_b64 ? (
                <Image source={{ uri: `data:image/jpeg;base64,${a.thumb_b64}` }} style={st.thumb} resizeMode="cover" />
              ) : null}
              <View style={st.chip}>
                <Text style={st.chipName} numberOfLines={1}>{a.file_name}</Text>
                <Text style={st.chipSize}>{formatSize(a.size_bytes)}</Text>
                {busyAttachmentId === a.id ? <ActivityIndicator size="small" color={colors.green} /> : null}
              </View>
            </Pressable>
          ))}
          {message.message_text ? <Text style={st.text}>{message.message_text}</Text> : null}
          <Text style={st.time}>{formatTime(message.created_at)}</Text>
        </Pressable>
        {message.reactions.length ? (
          <View style={[st.reactions, mine && st.reactionsMine]}>
            {message.reactions.map((r) => (
              <Pressable key={r.emoji} onPress={() => onToggleReaction?.(message.id, r.emoji)} style={[st.reaction, r.mine && st.reactionMine]}
                accessibilityLabel={`${r.emoji} ${r.count}${r.names.length ? `: ${r.names.join(', ')}` : ''}`}>
                <Text style={st.reactionText}>{`${r.emoji} ${r.count}`}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flexDirection: 'row', marginVertical: 3, paddingHorizontal: spacing.md },
  wrapMine: { justifyContent: 'flex-end' },
  wrapOther: { justifyContent: 'flex-start' },
  column: { maxWidth: '80%' },
  bubble: { backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, borderRadius: 8, padding: spacing.sm },
  mine: { borderColor: colors.green },
  sender: { color: colors.amber, fontFamily: font.mono, fontSize: 12, marginBottom: 2 },
  text: { color: colors.text, fontSize: 15 },
  time: { color: colors.muted, fontSize: 11, alignSelf: 'flex-end', marginTop: 2 },
  attachment: { marginBottom: spacing.xs },
  thumb: { width: 200, height: 200, borderRadius: 6, backgroundColor: colors.bg },
  chip: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  chipName: { flexShrink: 1, color: colors.green, fontFamily: font.mono, fontSize: 13 },
  chipSize: { color: colors.muted, fontSize: 12 },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: 3 },
  reactionsMine: { justifyContent: 'flex-end' },
  reaction: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, paddingHorizontal: spacing.sm, paddingVertical: 2, backgroundColor: colors.panel },
  reactionMine: { borderColor: colors.green, backgroundColor: colors.bg },
  reactionText: { color: colors.text, fontSize: 13 },
});
