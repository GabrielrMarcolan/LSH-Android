// The operation panel (a modal over the map): the running operation as the server gives it, attendees with
// online dots, REQUEST TO JOIN / LEAVE OPERATION and the ACTION LOG (only when the server says it is visible).
import React, { useState } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';
import type { ActionHistory, MapOperation } from '../api/map';
import { Button, Field, Row } from '../ui/kit';
import { colors, font, spacing } from '../theme';
import { attendeeRows, briefingLines, historyNote, historyRow, operationLine } from './format';

const head = { color: colors.muted, fontFamily: font.mono, fontSize: 10, fontWeight: '700', marginTop: spacing.md, marginBottom: spacing.xs } as const;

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
          <Text style={{ color: colors.green, fontFamily: font.mono, fontSize: 20, fontWeight: '700' }}>OPERATION</Text>
          <Text style={{ color: colors.text, fontFamily: font.mono, marginTop: spacing.sm }}>{operationLine(operation)}</Text>
          {brief ? brief.map((l) => <Text key={l} style={{ color: colors.text, fontSize: 13, marginTop: 2 }}>{l}</Text>) : (
            <Text style={{ color: colors.muted, marginTop: spacing.xs }}>Open the map to act on territory. Player BP resets when an operation closes.</Text>
          )}

          <Text style={head}>ATTENDEES</Text>
          {rows.length ? rows.map((r) => (
            <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 4 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: r.online ? colors.green : colors.muted, marginRight: spacing.sm }} />
              <Text style={{ color: colors.text, flex: 1 }}>{r.name}</Text>
              <Text style={{ color: colors.muted, fontFamily: font.mono, fontSize: 12 }}>{r.balance} BP  {r.online ? 'ONLINE' : 'OFFLINE'}</Text>
            </View>
          )) : <Text style={{ color: colors.muted }}>No invited attendees in an active operation.</Text>}

          <View style={{ marginTop: spacing.md }}>
            {operation && !present ? <Button label="REQUEST TO JOIN" onPress={() => setAsking('join')} disabled={busy} /> : null}
            {present ? <Button label="LEAVE OPERATION" kind="danger" onPress={() => setAsking('leave')} disabled={busy} /> : null}
            {!operation ? <Text style={{ color: colors.muted }}>No active operations are available to join.</Text> : null}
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
              <Text style={{ color: colors.text, marginBottom: spacing.sm }}>Leave the active operation?</Text>
              <Row>
                <View style={{ flex: 1 }}><Button label="YES" kind="danger" disabled={busy} onPress={() => { void onLeave().then((ok) => { if (ok) setAsking(null); }); }} /></View>
                <View style={{ flex: 1 }}><Button label="NO" kind="plain" onPress={() => setAsking(null)} /></View>
              </Row>
            </View>
          ) : null}

          <Text style={head}>ACTION LOG // LATEST FIRST</Text>
          {historyError ? (
            <View><Text style={{ color: colors.error, marginBottom: spacing.sm }}>{historyError}</Text><Button label="RETRY" onPress={onRetryHistory} /></View>
          ) : !history ? <Text style={{ color: colors.muted }}>Loading...</Text> : !history.visible ? (
            <Text style={{ color: colors.muted }}>{history.message || 'Join the running operation to see its action log.'}</Text>
          ) : (
            <>
              <Text style={{ color: colors.muted, marginBottom: spacing.xs }}>{historyNote(entries.length)}</Text>
              {entries.map((e) => (
                <View key={e.key} style={{ borderBottomWidth: 1, borderBottomColor: colors.line, paddingVertical: 6 }}>
                  <Text style={{ color: colors.text, fontFamily: font.mono, fontSize: 12 }}>{e.when}  {e.by}</Text>
                  <Text style={{ color: colors.green, fontFamily: font.mono, fontSize: 12 }}>{e.action}{e.plot ? ` @ ${e.plot}` : ''}{e.bp ? `  ${e.bp} BP` : ''}</Text>
                  {e.details ? <Text style={{ color: colors.muted, fontSize: 12 }}>{e.details}</Text> : null}
                </View>
              ))}
            </>
          )}
          <View style={{ marginTop: spacing.lg }}><Button label="CLOSE" kind="plain" onPress={onClose} /></View>
        </ScrollView>
        {toast}
      </View>
    </Modal>
  );
}
