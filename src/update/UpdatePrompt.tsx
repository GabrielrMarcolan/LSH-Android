import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KEEP_OPEN_TEXT, useUpdate } from './check';
import { colors, font, spacing } from '../theme';

/** "UPDATE AVAILABLE X.Y.Z" with UPDATE / LATER; LATER hides it until the next start. */
export function UpdatePrompt() {
  const available = useUpdate((s) => s.available);
  const dismissed = useUpdate((s) => s.dismissed);
  const downloading = useUpdate((s) => s.downloading);
  const progress = useUpdate((s) => s.progress);
  const error = useUpdate((s) => s.error);
  const insets = useSafeAreaInsets();
  if (!available || dismissed) return null;
  return (
    <View style={[st.box, { top: insets.top + spacing.sm }]}>
      <Text style={st.title}>{`UPDATE AVAILABLE ${available.version}`}</Text>
      {downloading ? <Text style={st.body}>{`Downloading ${progress}%. ${KEEP_OPEN_TEXT}`}</Text> : null}
      {error && !downloading ? <Text style={st.error}>{error}</Text> : null}
      {!downloading ? (
        <View style={st.row}>
          <Pressable accessibilityRole="button" onPress={() => void useUpdate.getState().startUpdate()} style={st.btn}>
            <Text style={st.btnText}>UPDATE</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => useUpdate.getState().dismiss()} style={st.btn}>
            <Text style={st.btnText}>LATER</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  box: {
    position: 'absolute', left: spacing.md, right: spacing.md, backgroundColor: colors.panel,
    borderColor: colors.amber, borderWidth: 1, borderRadius: 6, padding: spacing.md, zIndex: 1, elevation: 1,
  },
  title: { color: colors.amber, fontFamily: font.mono, fontWeight: '700', fontSize: 14 },
  body: { color: colors.text, fontSize: 14, marginTop: spacing.xs },
  error: { color: colors.error, fontSize: 14, marginTop: spacing.xs },
  row: { flexDirection: 'row', marginTop: spacing.sm },
  btn: { borderColor: colors.amber, borderWidth: 1, borderRadius: 4, paddingVertical: spacing.sm, paddingHorizontal: spacing.md, marginRight: spacing.sm },
  btnText: { color: colors.amber, fontFamily: font.mono, fontWeight: '700' },
});
