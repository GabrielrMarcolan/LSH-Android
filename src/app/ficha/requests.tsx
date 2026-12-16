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
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Button, Card, Row, SectionLabel } from '../../ui/kit';
import { EmptyState } from '../../ui/States';
import { colors, radius, spacing, type } from '../../theme';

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
      <ScreenHeader title={admin ? 'FICHA REQUESTS' : 'MY FICHA REQUESTS'} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl }} keyboardShouldPersistTaps="handled">
        {error ? <Text style={st.error}>{error}</Text> : null}
        <SectionLabel>{`WAITING (${pending.length})`}</SectionLabel>
        {pending.length === 0 ? <EmptyState title="Nothing waiting." /> : null}
        {pending.map((r) => {
          const row = requestRow(r);
          return (
            <Card key={r.id}>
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
            </Card>
          );
        })}
        <SectionLabel>DECIDED (LATEST)</SectionLabel>
        {done.length === 0 ? <EmptyState title="Nothing decided yet." /> : null}
        {done.length > 0 ? <Card>{done.map((r) => <Text key={r.id} style={st.done}>{decidedLine(r)}</Text>)}</Card> : null}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  muted: { color: colors.muted, fontSize: type.caption, marginBottom: spacing.sm },
  error: { color: colors.error, marginBottom: spacing.sm },
  who: { color: colors.text, fontWeight: '600', fontSize: type.body },
  summary: { color: colors.text, fontSize: type.small, marginBottom: spacing.sm },
  input: { backgroundColor: colors.cardHigh, color: colors.text, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, fontSize: type.body, marginBottom: spacing.sm },
  done: { color: colors.text, fontSize: type.small, marginBottom: spacing.xs },
});
