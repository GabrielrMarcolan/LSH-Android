import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Message } from '../api/chat';
import { formatTime } from '../chat/format';
import { colors, font, spacing } from '../theme';

// Attachments and reactions arrive in task 5; the message already carries them.
export function MessageBubble({ message, mine, showSender }: { message: Message; mine: boolean; showSender: boolean }) {
  return (
    <View style={[st.wrap, mine ? st.wrapMine : st.wrapOther]}>
      <View style={[st.bubble, mine && st.mine]}>
        {showSender && !mine ? <Text style={st.sender}>{message.display_name}</Text> : null}
        {message.message_text ? <Text style={st.text}>{message.message_text}</Text> : null}
        <Text style={st.time}>{formatTime(message.created_at)}</Text>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flexDirection: 'row', marginVertical: 3, paddingHorizontal: spacing.md },
  wrapMine: { justifyContent: 'flex-end' },
  wrapOther: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '80%', backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, borderRadius: 8, padding: spacing.sm },
  mine: { borderColor: colors.green },
  sender: { color: colors.amber, fontFamily: font.mono, fontSize: 12, marginBottom: 2 },
  text: { color: colors.text, fontSize: 15 },
  time: { color: colors.muted, fontSize: 11, alignSelf: 'flex-end', marginTop: 2 },
});
