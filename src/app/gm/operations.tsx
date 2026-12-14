import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRequireSession } from '../../notify/useRequireSession';
import { useGmMap } from '../../store/gmMap';
import type { StartForm, StartValues } from '../../api/gmMap';
import { CLOSE_QUESTION, toggleId } from '../../map/gm';
import { attendeeRows, briefingLines, operationLine } from '../../map/format';
import { Chip } from '../../map/GmPlotSheet';
import { Toast } from '../../ui/Toast';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Button, Row } from '../../ui/kit';
import { colors, font, spacing } from '../../theme';

export default function OperationsRoute() {
  const signedIn = useRequireSession('/gm/operations');
  return signedIn ? <OperationsScreen /> : null;
}

function OperationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const op = useGmMap((s) => s.op);
  const loadError = useGmMap((s) => s.loadError);
  const error = useGmMap((s) => s.error);
  const notice = useGmMap((s) => s.notice);
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(false);

  useFocusEffect(useCallback(() => {
    void useGmMap.getState().loadOperation();
    return () => { useGmMap.getState().watchOperation(false); }; // (the shared error and notice stay: the next screen's Toast shows them)
  }, []));

  const store = useGmMap.getState;
  async function run<T>(call: () => Promise<T>, after?: (r: T) => void): Promise<boolean> {
    setBusy(true);
    try { after?.(await call()); return true; } catch { return false; } finally { setBusy(false); }
  }
  useEffect(() => { if (op?.form.blocker) setStarting(false); }, [op?.form.blocker]);
  const running = op?.operation && op.operation.status === 'ACTIVE';
  const active = op?.operation ? { ...op.operation, present: true } : null;
  const lines = briefingLines(active);

  function confirmClose() {
    Alert.alert('CLOSE OPERATION', CLOSE_QUESTION, [
      { text: 'CANCEL', style: 'cancel' },
      { text: 'CLOSE OPERATION', style: 'destructive', onPress: () => { void run(() => store().closeOperation()); } },
    ]);
  }

  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title="OPERATIONS" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl * 3 }} keyboardShouldPersistTaps="handled">
        {!op ? (
          loadError ? (
            <>
              <Text style={st.error}>{loadError}</Text>
              <Button label="RETRY" onPress={() => void store().loadOperation()} />
            </>
          ) : <Text style={st.muted}>LOADING...</Text>
        ) : (
          <>
            <Text style={st.head}>ACTIVE OPERATION</Text>
            <Text style={st.text}>{running ? operationLine(active) : 'NO ACTIVE OPERATION'}</Text>
            {running ? (
              <>
                {(lines ?? []).map((l) => <Text key={l} style={st.muted}>{l}</Text>)}
                {attendeeRows(active, []).map((a) => <Text key={a.id} style={st.muted}>{a.name}  //  BP {a.balance}</Text>)}
                <View style={{ marginTop: spacing.md }}><Button label="CLOSE OPERATION" kind="danger" onPress={confirmClose} disabled={busy} /></View>
              </>
            ) : starting ? (
              <StartFormView form={op.form} busy={busy} onCancel={() => setStarting(false)}
                onStart={(v) => { void run(() => store().startOperation(v), () => setStarting(false)); }} />
            ) : (
              <View style={{ marginTop: spacing.md }}>
                {op.form.blocker ? <Text style={st.warn}>{op.form.blocker}</Text> : null}
                <Button label="START OPERATION" onPress={() => setStarting(true)} disabled={busy || !!op.form.blocker} />
              </View>
            )}
            <Text style={[st.head, { marginTop: spacing.xl }]}>JOIN REQUESTS ({op.requests.length})</Text>
            {op.requests.length === 0 ? <Text style={st.muted}>No pending requests.</Text> : null}
            {op.requests.map((r) => (
              <View key={r.id} style={st.card}>
                <Text style={st.text}>{r.display_name} <Text style={st.muted}>// {r.title}</Text></Text>
                {r.request_text ? <Text style={st.muted}>{r.request_text}</Text> : null}
                <Row style={{ gap: spacing.sm, marginTop: spacing.sm }}>
                  <Chip label="APPROVE" on disabled={busy} onPress={() => { void run(() => store().answerRequest(r.id, true)); }} />
                  <Chip label="REJECT" danger disabled={busy} onPress={() => { void run(() => store().answerRequest(r.id, false)); }} />
                </Row>
              </View>
            ))}
          </>
        )}
      </ScrollView>
      <Toast error={error} notice={notice} onDismiss={() => { store().clearError(); store().setNotice(null); }} />
    </View>
  );
}

/** START OPERATION's form, as the PC's: name, members (active users pre-checked), squads, leader, the two missions. */
function StartFormView({ form, busy, onStart, onCancel }: { form: StartForm; busy: boolean; onStart: (v: StartValues) => void; onCancel: () => void }) {
  const [title, setTitle] = useState('');
  const [users, setUsers] = useState<number[]>(() => form.users.filter((u) => u.checked).map((u) => u.id));
  const [squads, setSquads] = useState<number[]>(() => form.squads.filter((u) => u.checked).map((u) => u.id));
  const [leader, setLeader] = useState(0);
  const [auto, setAuto] = useState<number | null>(null);
  const [manual, setManual] = useState<number | null>(null);
  useEffect(() => { setUsers(form.users.filter((u) => u.checked).map((u) => u.id)); }, [form.users.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const lead = form.leaders[leader] ?? form.leaders[0];
  const check = (label: string, on: boolean, press: () => void) => (
    <Pressable key={label} onPress={press} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={{ paddingVertical: spacing.xs }}>
      <Text style={{ color: on ? colors.green : colors.text, fontFamily: font.mono }}>{on ? '☑ ' : '☐ '}{label}</Text>
    </Pressable>
  );
  const pick = (label: string, on: boolean, press: () => void) => (
    <Pressable key={label} onPress={press} accessibilityRole="radio" accessibilityState={{ selected: on }} style={{ paddingVertical: spacing.xs }}>
      <Text style={{ color: on ? colors.green : colors.text, fontFamily: font.mono }}>{on ? '● ' : '○ '}{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ marginTop: spacing.md }}>
      <Text style={st.head}>OPERATION NAME</Text>
      <TextInput value={title} onChangeText={setTitle} maxLength={120} style={st.input} placeholderTextColor={colors.muted} accessibilityLabel="Operation name" />
      <Text style={[st.head, { marginTop: spacing.md }]}>MEMBERS</Text>
      {form.users.map((u) => check(u.label, users.includes(u.id), () => setUsers(toggleId(users, u.id))))}
      {form.squads.length ? <Text style={[st.head, { marginTop: spacing.md }]}>SQUADS</Text> : null}
      {form.squads.map((s) => check(s.label, squads.includes(s.id), () => setSquads(toggleId(squads, s.id))))}
      <Text style={[st.head, { marginTop: spacing.md }]}>LEADER</Text>
      {form.leaders.map((l, i) => pick(l.label, leader === i, () => setLeader(i)))}
      <Text style={[st.head, { marginTop: spacing.md }]}>AUTOMATIC MISSION</Text>
      {form.missions.map((m) => pick(m.label, auto === m.id, () => setAuto(m.id)))}
      <Text style={[st.head, { marginTop: spacing.md }]}>MANUAL MISSION</Text>
      {form.missions.map((m) => pick(m.label, manual === m.id, () => setManual(m.id)))}
      <Row style={{ gap: spacing.sm, marginTop: spacing.lg }}>
        <View style={{ flex: 1 }}>
          <Button label="START" disabled={busy || !title.trim()} onPress={() => onStart({
            title: title.trim(), user_ids: users, squad_ids: squads, leader_kind: lead.kind, leader_id: lead.kind === 'none' ? null : lead.id,
            auto_mission_id: auto, manual_mission_id: manual,
          })} />
        </View>
        <View style={{ flex: 1 }}><Button label="CANCEL" kind="plain" onPress={onCancel} /></View>
      </Row>
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  muted: { color: colors.muted, fontSize: 12 },
  text: { color: colors.text, fontFamily: font.mono, fontSize: 13 },
  error: { color: colors.error, marginBottom: spacing.sm },
  warn: { color: colors.amber, marginBottom: spacing.sm },
  head: { color: colors.green, fontFamily: font.mono, fontWeight: '700', marginBottom: spacing.xs },
  card: { borderWidth: 1, borderColor: colors.line, borderRadius: 6, padding: spacing.sm, marginTop: spacing.sm },
  input: { color: colors.text, borderWidth: 1, borderColor: colors.line, borderRadius: 6, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, fontFamily: font.mono },
});
