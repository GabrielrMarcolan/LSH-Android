import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button } from './kit';
import { colors, spacing, type } from '../theme';

export function LoadingState({ text }: { text?: string }) {
  return (
    <View style={st.wrap}>
      <ActivityIndicator color={colors.accent} />
      {text ? <Text style={st.body}>{text}</Text> : null}
    </View>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={st.wrap}>
      <Text style={st.title}>{title}</Text>
      {body ? <Text style={st.body}>{body}</Text> : null}
      {action ? <Button label={action.label} onPress={action.onPress} kind="secondary" /> : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={st.wrap}>
      <Text style={[st.title, { color: colors.error }]}>{message}</Text>
      {onRetry ? <Button label="Try again" onPress={onRetry} kind="secondary" /> : null}
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.sm },
  title: { color: colors.text, fontSize: type.heading, fontWeight: '600', textAlign: 'center' },
  body: { color: colors.muted, fontSize: type.body, textAlign: 'center' },
});
