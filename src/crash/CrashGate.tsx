import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import * as link from '../native/link';
import { Button } from '../ui/kit';
import { colors, font, spacing } from '../theme';

export const CRASH_TITLE = 'LSH closed unexpectedly last time.';

/** The native crash text of the last run, or null (reading it never throws: no module, no file, nothing to show). */
export function readCrashText(): string | null {
  try {
    const text = link.readCrash();
    return typeof text === 'string' && text.trim() ? text : null;
  } catch { return null; }
}

/** COPY: the text goes to the clipboard; false when that failed (the text stays selectable). */
export function copyCrash(text: string): boolean {
  try { link.copyText(text); return true; } catch { return false; }
}

/** CONTINUE: the file is removed so the next start is clean. */
export function dismissCrash(): void {
  try { link.clearCrash(); } catch { /* nothing to clear */ }
}

/**
 * Mounted in the root layout. If the last run died on a native exception (plugins/withCrashFile.js left
 * lsh-crash.txt), covers the app with the text until CONTINUE.. COPY puts the text on the clipboard (the
 * native module's copyText); it is also selectable.
 */
export function CrashGate() {
  const [text, setText] = useState<string | null>(readCrashText);
  const [copied, setCopied] = useState(false);
  if (text === null) return null;
  return (
    <View style={st.cover} accessibilityViewIsModal>
      <Text style={st.title}>{CRASH_TITLE}</Text>
      <Text style={st.hint}>Send this text to the GM.</Text>
      <ScrollView style={st.box} contentContainerStyle={{ padding: spacing.sm }}>
        <Text selectable style={st.mono}>{text}</Text>
      </ScrollView>
      <Button label={copied ? 'COPIED' : 'COPY'} kind="plain" onPress={() => setCopied(copyCrash(text))} />
      <Button label="CONTINUE" onPress={() => { dismissCrash(); setText(null); }} />
    </View>
  );
}

const st = StyleSheet.create({
  cover: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, padding: spacing.lg, paddingTop: spacing.xl * 2, zIndex: 100 },
  title: { color: colors.error, fontFamily: font.mono, fontWeight: '700', fontSize: 16 },
  hint: { color: colors.muted, fontSize: 12, marginVertical: spacing.sm },
  box: { flex: 1, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, borderRadius: 6, marginBottom: spacing.md },
  mono: { color: colors.text, fontFamily: font.mono, fontSize: 11 },
});
