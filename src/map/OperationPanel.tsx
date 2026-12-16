// The operation panel (a modal over the map): the running operation as the server gives it, attendees with
// online dots, REQUEST TO JOIN / LEAVE OPERATION and the ACTION LOG (only when the server says it is visible).
import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ActionHistory, MapOperation } from '../api/map';
import { Button, Card, Field, Row, SectionLabel } from '../ui/kit';
import { ErrorState, LoadingState } from '../ui/States';
import { colors, spacing, type } from '../theme';
import { attendeeRows, briefingLines, historyNote, historyRow, operationLine } from './format';

export function OperationPanel({ visible, operation, online, history, historyError, busy, toast, onClose, onJoin, onLeave, onRetryHistory }: {
  visible: boolean; operation: MapOperation; online: number[]; history: ActionHistory | null; historyError: string | null; busy: boolean; toast: React.ReactNode;
  onClose: () => void; onJoin: (operationId: number, text: string) => Promise<boolean>; onLeave: () => Promise<boolean>; onRetryHistory: () => void;
}) {
  const [asking, setAsking] = useState<'join' | 'leave' | null>(null);
  const [text, setText] = useState('');
  const present = !!operation?.present;
  const brief = briefingLines(operation);
  const rows = attendeeRows(operation, online);
  const entries = history?.visible ? history.entries.map(historyRow) : [];

  async function sendJoin() {
    if (!operation || operation.id === undefined) return;
    if (await onJoin(operation.id, text)) { setAsking(null); setText(''); }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: spacing.xl }} keyboardShouldPersistTaps="handled">
          <Text style={st.title}>OPERATION</Text>
          <Card>
            <Text style={st.line}>{operationLine(operation)}</Text>
            {brief ? brief.map((l) => <Text key={l} style={st.small}>{l}</Text>) : (
              <Text style={st.muted}>Open the map to act on territory. Player BP resets when an operation closes.</Text>
            )}
          </Card>

          <SectionLabel>ATTENDEES</SectionLabel>
          <Card>
            {rows.length ? rows.map((r) => (
              <View key={r.id} style={st.attendee}>
                <View style={[st.dot, { backgroundColor: r.online ? colors.accent : colors.muted }]} />
                <Text style={st.attName}>{r.name}</Text>
                <Text style={st.attInfo}>{r.balance} BP  {r.online ? 'ONLINE' : 'OFFLINE'}</Text>
              </View>
            )) : <Text style={st.muted}>No invited attendees in an active operation.</Text>}
          </Card>

          <View style={{ marginTop: spacing.sm }}>
            {operation && !present ? <Button label="REQUEST TO JOIN" onPress={() => setAsking('join')} disabled={busy} /> : null}
            {present ? <Button label="LEAVE OPERATION" kind="danger" onPress={() => setAsking('leave')} disabled={busy} /> : null}
            {!operation ? <Text style={st.muted}>No active operations are available to join.</Text> : null}
          </View>
          {asking === 'join' ? (
            <View>
              <Field label="Briefly explain your request:" value={text} onChangeText={setText} multiline autoCapitalize="sentences" />
              <Row>
                <View style={{ flex: 1 }}><Button label="SEND REQUEST" onPress={() => void sendJoin()} disabled={busy} /></View>
                <View style={{ flex: 1 }}><Button label="CANCEL" kind="plain" onPress={() => setAsking(null)} /></View>
              </Row>
            </View>
          ) : null}
          {asking === 'leave' ? (
            <View>
              <Text style={[st.line, { marginBottom: spacing.sm }]}>Leave the active operation?</Text>
              <Row>
                <View style={{ flex: 1 }}><Button label="YES" kind="danger" disabled={busy} onPress={() => { void onLeave().then((ok) => { if (ok) setAsking(null); }); }} /></View>
                <View style={{ flex: 1 }}><Button label="NO" kind="plain" onPress={() => setAsking(null)} /></View>
              </Row>
            </View>
          ) : null}

          <SectionLabel>ACTION LOG // LATEST FIRST</SectionLabel>
          {historyError ? (
            <ErrorState message={historyError} onRetry={onRetryHistory} />
          ) : !history ? <LoadingState text="Loading..." /> : !history.visible ? (
            <Text style={st.muted}>{history.message || 'Join the running operation to see its action log.'}</Text>
          ) : (
            <Card>
              <Text style={[st.muted, { marginBottom: spacing.xs }]}>{historyNote(entries.length)}</Text>
              {entries.map((e, i) => (
                <View key={e.key} style={[st.entry, i > 0 && st.entryLine]}>
                  <Text style={st.small}>{e.when}  {e.by}</Text>
                  <Text style={st.action}>{e.action}{e.plot ? ` @ ${e.plot}` : ''}{e.bp ? `  ${e.bp} BP` : ''}</Text>
                  {e.details ? <Text style={st.muted}>{e.details}</Text> : null}
                </View>
              ))}
            </Card>
          )}
          <View style={{ marginTop: spacing.lg }}><Button label="CLOSE" kind="plain" onPress={onClose} /></View>
        </ScrollView>
        {toast}
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  title: { color: colors.text, fontSize: type.title, fontWeight: '600', marginBottom: spacing.md },
  line: { color: colors.text, fontSize: type.body },
  small: { color: colors.text, fontSize: type.small, marginTop: 2 },
  muted: { color: colors.muted, fontSize: type.small },
  attendee: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.xs },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: spacing.sm },
  attName: { color: colors.text, flex: 1, fontSize: type.body },
  attInfo: { color: colors.muted, fontSize: type.caption },
  entry: { paddingVertical: spacing.sm },
  entryLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  action: { color: colors.accent, fontSize: type.small },
});
