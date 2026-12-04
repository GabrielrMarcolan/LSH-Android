import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRequireSession } from '../../notify/useRequireSession';
import { useSession } from '../../store/session';
import { useSheets } from '../../store/sheets';
import * as api from '../../api/sheets';
import type { SheetRequest } from '../../api/sheets';
import { decidedLine, requestRow } from '../../ficha/edit';
import { formatTime } from '../../chat/format';
import { Button, Row } from '../../ui/kit';
import { colors, font, spacing } from '../../theme';

export default function RequestsRoute() {
  const { game } = useLocalSearchParams<{ game?: string }>();
  const signedIn = useRequireSession('/ficha/requests', game);
  return signedIn ? <RequestsScreen /> : null;
}

function RequestsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const admin = useSession((s) => s.current?.user.is_admin) ?? false;
  const version = useSheets((s) => s.requestsVersion);
  const [pending, setPending] = useState<SheetRequest[]>([]);
  const [done, setDone] = useState<SheetRequest[]>([]);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.requests();
      setPending(r.pending ?? []);
      setDone(r.done ?? []);
      setError('');
    } catch (e) {
      setError((e as { message?: string }).message || 'Could not load the requests.');
    }
  }, []);
  useEffect(() => { void load(); }, [load, version]);

  async function act(run: () => Promise<void>) {
    setBusy(true);
    setError('');
    useSheets.getState().clearError();
    try {
      await run();
    } catch (e) {
      setError((e as { message?: string }).message || 'Could not do that.');
    } finally {
      setBusy(false);
      void load();
    }
  }

  const decide = (r: SheetRequest, accept: boolean) =>
    act(async () => { await useSheets.getState().decide(r.id, accept, notes[r.id] ?? ''); setNotes((n) => ({ ...n, [r.id]: '' })); });
  const takeBack = (r: SheetRequest) => act(() => useSheets.getState().cancelRequest(r.id));

  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <View style={st.header}>
        <View style={{ width: 90 }}><Button label="BACK" kind="plain" onPress={() => router.back()} /></View>
        <Text style={st.title}>{admin ? 'FICHA REQUESTS' : 'MY FICHA REQUESTS'}</Text>
        <View style={{ width: 90 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl }} keyboardShouldPersistTaps="handled">
        {error ? <Text style={st.error}>{error}</Text> : null}
        <Text style={st.section}>{`WAITING (${pending.length})`}</Text>
        {pending.length === 0 ? <Text style={st.muted}>Nothing waiting.</Text> : null}
        {pending.map((r) => {
          const row = requestRow(r);
          return (
            <View key={r.id} style={st.card}>
              <Text style={st.who}>{`${row.who} // ${row.ficha || '-'}`}</Text>
              <Text style={st.muted}>{`${row.what}  ·  ${formatTime(row.when)}`}</Text>
              <Text style={st.summary}>{row.summary}</Text>
              {admin ? (
                <View>
                  <TextInput
                    style={st.input} value={notes[r.id] ?? ''} placeholder="a note for the player (optional)" placeholderTextColor={colors.muted}
                    onChangeText={(v) => setNotes((n) => ({ ...n, [r.id]: v }))}
                  />
                  <Row>
                    <View style={{ flex: 1 }}><Button label="✔ ACCEPT" disabled={busy} onPress={() => void decide(r, true)} /></View>
                    <View style={{ flex: 1 }}><Button label="✖ DENY" kind="danger" disabled={busy} onPress={() => void decide(r, false)} /></View>
                  </Row>
                </View>
              ) : (
                <Button label="TAKE BACK" kind="danger" disabled={busy} onPress={() => void takeBack(r)} />
              )}
            </View>
          );
        })}
        <Text style={st.section}>DECIDED (LATEST)</Text>
        {done.length === 0 ? <Text style={st.muted}>Nothing decided yet.</Text> : null}
        {done.map((r) => <Text key={r.id} style={st.done}>{decidedLine(r)}</Text>)}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.line, paddingTop: spacing.sm },
  title: { flex: 1, color: colors.green, fontFamily: font.mono, fontSize: 16, fontWeight: '700', textAlign: 'center', marginBottom: spacing.sm },
  section: { color: colors.green, fontFamily: font.mono, fontWeight: '700', fontSize: 14, marginTop: spacing.md, marginBottom: spacing.sm },
  muted: { color: colors.muted, fontSize: 12, marginBottom: spacing.sm },
  error: { color: colors.error, marginBottom: spacing.sm },
  card: { borderWidth: 1, borderColor: colors.line, borderRadius: 6, padding: spacing.md, marginBottom: spacing.md },
  who: { color: colors.text, fontFamily: font.mono, fontWeight: '700', fontSize: 14 },
  summary: { color: colors.text, fontSize: 14, marginBottom: spacing.sm },
  input: { backgroundColor: colors.panel, color: colors.text, borderWidth: 1, borderColor: colors.line, borderRadius: 6, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, fontSize: 15, marginBottom: spacing.sm },
  done: { color: colors.text, fontSize: 13, marginBottom: spacing.xs },
});
