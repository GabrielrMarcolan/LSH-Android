import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { colors, radius, spacing, type } from '../theme';
import { displayLabel } from './look';

export function Screen({ children, scroll = true }: { children: React.ReactNode; scroll?: boolean }) {
  if (!scroll) return <View style={st.screen}>{children}</View>;
  return (
    <View style={st.screen}>
      <ScrollView contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </View>
  );
}

export function Title({ children }: { children: React.ReactNode }) {
  return <Text style={st.title}>{children}</Text>;
}

export function Body({ children }: { children: React.ReactNode }) {
  return <Text style={st.body}>{children}</Text>;
}

export function Muted({ children }: { children: React.ReactNode }) {
  return <Text style={st.muted}>{children}</Text>;
}

export function Row({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[st.row, style]}>{children}</View>;
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  disabled,
  small,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger' | 'plain';
  disabled?: boolean;
  small?: boolean;
}) {
  const textColor =
    kind === 'primary' ? colors.onAccent : kind === 'danger' ? colors.error : kind === 'plain' ? colors.muted : colors.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        st.btn,
        small && st.btnSmall,
        kind === 'primary' && { backgroundColor: colors.accent },
        kind === 'secondary' && { backgroundColor: colors.cardHigh },
        kind === 'danger' && st.btnDanger,
        disabled && { opacity: 0.4 },
        pressed && { opacity: 0.7 },
      ]}
    >
      <Text style={[st.btnText, small && { fontSize: type.small }, { color: textColor }]}>{displayLabel(label)}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[st.card, style]}>{children}</View>;
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return <Text style={st.section}>{typeof children === 'string' ? displayLabel(children) : children}</Text>;
}

/** A row meant to sit inside a Card; pass `first` on the first row of a list to omit the hairline above it. */
export function ListRow({
  title,
  subtitle,
  right,
  onPress,
  chevron,
  first,
  color,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  first?: boolean;
  /** Tints the title and subtitle (e.g. a down character in red). */
  color?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [st.listRow, !first && st.listRowLine, pressed && { opacity: 0.7 }]}
    >
      <View style={{ flex: 1 }}>
        <Text style={[st.listTitle, color ? { color } : null]}>{title}</Text>
        {subtitle ? <Text style={[st.listSub, color ? { color } : null]}>{subtitle}</Text> : null}
      </View>
      {right}
      {chevron ? <Text style={st.chevron}>›</Text> : null}
    </Pressable>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  secure,
  placeholder,
  autoCapitalize = 'none',
  multiline,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  secure?: boolean;
  placeholder?: string;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  multiline?: boolean;
}) {
  const [focused, setFocused] = React.useState(false);
  return (
    <View style={{ marginBottom: spacing.md }}>
      <Text style={st.label}>{displayLabel(label)}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={secure}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        placeholder={placeholder}
        multiline={multiline}
        placeholderTextColor={colors.muted}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[st.input, focused && { borderColor: colors.accent }, multiline && { minHeight: 90, textAlignVertical: 'top' }]}
      />
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg },
  title: { color: colors.text, fontSize: type.title, fontWeight: '600', marginBottom: spacing.md },
  body: { color: colors.text, fontSize: type.body, marginBottom: spacing.sm },
  muted: { color: colors.muted, fontSize: type.small, marginBottom: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  btn: {
    minHeight: 48,
    borderRadius: radius.pill,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  btnSmall: { minHeight: 36, paddingHorizontal: spacing.lg },
  btnDanger: { borderWidth: 1, borderColor: colors.error, backgroundColor: 'transparent' },
  btnText: { fontWeight: '600', fontSize: type.body, textAlign: 'center' },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.lg, marginBottom: spacing.md },
  section: { color: colors.muted, fontSize: type.caption, fontWeight: '600', marginTop: spacing.md, marginBottom: spacing.sm },
  listRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  listRowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  listTitle: { color: colors.text, fontSize: type.body },
  listSub: { color: colors.muted, fontSize: type.small, marginTop: 2 },
  chevron: { color: colors.muted, fontSize: type.heading },
  label: { color: colors.muted, fontSize: type.caption, marginBottom: spacing.xs },
  input: {
    backgroundColor: colors.card,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: type.body,
  },
});
