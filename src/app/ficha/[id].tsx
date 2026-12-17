import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRequireSession } from '../../notify/useRequireSession';
import { useSession } from '../../store/session';
import { useSheets } from '../../store/sheets';
import {
  ATTRIBUTES, ATTRIBUTE_LABELS, FV_COLOR, POWERS, POWER_LABELS, barFraction, deleteQuestion, explainLines, ownerLine, refusalAlert, rollKey, rollLine, VIDA_COLOR, visibleDice,
} from '../../ficha/format';
import { pickPin } from '../../ficha/pin';
import { CONDITION_COLOR } from '../../battle/format';
import { InventorySection } from '../../inventory/InventorySection';
import { useResources } from '../../store/resources';
import { Toast } from '../../ui/Toast';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Button, Card, Row, SectionLabel } from '../../ui/kit';
import { ErrorState, LoadingState } from '../../ui/States';
import { colors, radius, spacing, type } from '../../theme';

const DELTAS = [-5, -1, 1, 5];

export default function SheetRoute() {
  const { id, game } = useLocalSearchParams<{ id: string; game?: string }>();
  const signedIn = useRequireSession(`/ficha/${id}`, game);
  return signedIn ? <SheetScreen /> : null;
}

function Bar({ label, current, max, color, onDelta, disabled }: {
  label: string; current: number; max: number; color: string; onDelta: (d: number) => void; disabled: boolean;
}) {
  return (
    <Card>
      <View style={st.barHead}>
        <Text style={st.label}>{label}</Text>
        <Text style={st.barValue}>{`${current} / ${max}`}</Text>
      </View>
      <View style={st.track}><View style={[st.fill, { backgroundColor: color, width: `${Math.round(barFraction(current, max) * 100)}%` }]} /></View>
      <Row>
        {DELTAS.map((d) => (
          <View key={d} style={{ flex: 1 }}><Button small kind="secondary" label={d > 0 ? `+${d}` : `${d}`} onPress={() => onDelta(d)} disabled={disabled} /></View>
        ))}
      </Row>
    </Card>
  );
}

function SheetScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const sid = Number(id);
  const admin = useSession((s) => s.current?.user.is_admin) ?? false;
  const opened = useSheets((s) => s.opened);
  const lastRoll = useSheets((s) => s.lastRoll);
  const revoked = useSheets((s) => s.revoked);
  const error = useSheets((s) => s.error);
  const [notice, setNotice] = useState('');
  const [good, setGood] = useState('');
  const [showWhy, setShowWhy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [invNotice, setInvNotice] = useState('');
  const [invFail, setInvFail] = useState('');
  const resourcesError = useResources((s) => s.error);
  const inventoryRevoked = useResources((s) => s.inventoryRevoked);
  const leaving = useRef(false);

  // Open on every focus (first show included); not while leaving after a refusal.
  useFocusEffect(useCallback(() => {
    if (!leaving.current) {
      void useSheets.getState().open(sid);
      void useResources.getState().openInventory(sid);
    }
  }, [sid]));
  useEffect(() => () => {
    useSheets.getState().close(sid);
    useResources.getState().closeInventory(sid);
    useResources.getState().clearError();
  }, [sid]);

  // The server refused THIS sheet (403) or it is gone: say why and go back, once.
  useEffect(() => {
    if (revoked !== sid || useSheets.getState().revoked !== sid || leaving.current) return;
    leaving.current = true;
    const text = refusalAlert(navigation.isFocused(), error);
    if (text) Alert.alert('FICHA', text);
    router.back();
  }, [revoked, sid, error, router, navigation]);

  const sheet = opened && opened.sheet.id === sid ? opened.sheet : null;
  const data = sheet?.data;
  const editable = sheet ? sheet.editable !== false : false;

  /** Runs one action: its failure text is shown (a rule refusal is also in the store's `error`). */
  async function act(run: () => Promise<unknown>): Promise<boolean> {
    setNotice('');
    setGood('');
    useSheets.getState().clearError();
    try {
      await run();
      return true;
    } catch (e) {
      setNotice((e as { message?: string }).message || 'Could not do that.');
      return false;
    }
  }

  function leave() {
    leaving.current = true;
    router.back();
  }

  function confirmDelete() {
    if (!sheet) return;
    Alert.alert('Delete ficha', deleteQuestion(sheet.name, admin), [
      { text: 'CANCEL', style: 'cancel' },
      {
        text: 'YES', style: 'destructive', onPress: () => {
          void (async () => {
            setBusy(true);
            let result: Awaited<ReturnType<ReturnType<typeof useSheets.getState>['remove']>> = null;
            const ok = await act(async () => { result = await useSheets.getState().remove(sid); });
            setBusy(false);
            if (!ok) return;
            if (result && (result as { pending?: boolean }).pending) setGood('Sent to the GM.');
            else leave();
          })();
        },
      },
    ]);
  }

  async function savePin(b64: string) {
    setBusy(true);
    const ok = await act(() => useSheets.getState().setToken(sid, b64));
    setBusy(false);
    if (ok) setGood(b64 ? 'PIN PICTURE saved // it shows on the battle map' : 'PIN PICTURE removed // the pin shows the initials');
  }

  function pinMenu() {
    Alert.alert('PIN PICTURE', 'The picture of this ficha\'s pin on the battle map.', [
      {
        text: 'CHOOSE PICTURE', onPress: () => {
          void (async () => {
            try {
              const b64 = await pickPin();
              if (b64) await savePin(b64);
            } catch (e) {
              setNotice((e as { message?: string }).message || 'Could not read that picture.');
            }
          })();
        },
      },
      { text: 'REMOVE', style: 'destructive', onPress: () => void savePin('') },
      { text: 'CANCEL', style: 'cancel' },
    ]);
  }

  const roll = (key: string) => void act(() => useSheets.getState().roll(sid, key));
  const adjust = (kind: 'vida' | 'fv', d: number) => void act(() => useSheets.getState().adjust(sid, kind === 'vida' ? d : 0, kind === 'fv' ? d : 0));

  const myRequest = opened?.myRequest ?? null;
  const caps: Record<string, number> = sheet?.rules?.attribute_caps ?? {};
  const research = String(sheet?.rules?.research ?? '');
  const why = explainLines(opened?.explain);
  const shownError = notice || error || '';
  const retry = () => { setNotice(''); setGood(''); void useSheets.getState().open(sid); };

  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title={sheet ? sheet.name + (data?.principal ? ' ★' : '') : 'FICHA'} onBack={leave} />
      {!sheet || !data ? (
        shownError ? <ErrorState message={shownError} onRetry={retry} /> : <LoadingState text="Loading…" />
      ) : (
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl }} keyboardShouldPersistTaps="handled">
          <Text style={st.muted}>{ownerLine(sheet)}</Text>
          {shownError ? <Text style={st.error}>{shownError}</Text> : good ? <Text style={st.good}>{good}</Text> : null}

          <Bar label="❤ VIDA" current={data.vida_atual} max={data.vida} color={VIDA_COLOR} disabled={!editable} onDelta={(d) => adjust('vida', d)} />
          <Bar label="💡 FORÇA DE VONTADE" current={data.forca_vontade_atual} max={data.forca_vontade} color={FV_COLOR} disabled={!editable} onDelta={(d) => adjust('fv', d)} />

          {lastRoll && lastRoll.name ? <Text style={st.roll}>{rollLine(lastRoll)}</Text> : null}

          {myRequest ? (
            <View style={st.request}>
              <Text style={st.requestText}>{`⏳ Waiting for the GM: ${myRequest.summary}`}</Text>
              <Button label="TAKE BACK" kind="danger" disabled={busy} onPress={() => void act(() => useSheets.getState().cancelRequest(myRequest.id))} />
            </View>
          ) : null}

          <SectionLabel>ATTRIBUTES</SectionLabel>
          <Card style={st.rows}>
          {ATTRIBUTES.map((a, i) => {
            const spec = data.dados?.[a] ?? {};
            const expr = String(spec.expr || '');
            return (
              <View key={a} style={[st.rowLine, i > 0 && st.rowLineTop]}>
                <View style={{ flex: 1 }}>
                  <Text style={st.rowName}>{`${ATTRIBUTE_LABELS[a]}  ${data.atributos?.[a] ?? 0}`}</Text>
                  <Text style={st.muted}>{spec.modo ?? 'qualitativo'}</Text>
                </View>
                <View style={{ minWidth: 150 }}><Button small label={`ROLL ${expr}`.trim()} onPress={() => roll(a)} disabled={!editable} /></View>
              </View>
            );
          })}
          </Card>
          <Text style={st.muted}>
            {'Limite: ' + ATTRIBUTES.map((a) => `${ATTRIBUTE_LABELS[a]} ${caps[a] ?? '-'}`).join(' · ')
              + '  (o mestre muda o limite; pesquisas aumentam o de um personagem)' + (research ? `\nPESQUISA (ficha principal): ${research}` : '')}
          </Text>

          <SectionLabel>POWERS</SectionLabel>
          <Card><Text style={st.body}>{POWERS.map((p) => `${POWER_LABELS[p]} ${data.poderes?.[p] ?? 0}`).join('   ')}</Text></Card>

          <SectionLabel>CUSTOM DICE</SectionLabel>
          {visibleDice(data.dados?.custom).length > 0 ? <Card style={st.rows}>{visibleDice(data.dados?.custom).map((d, i) => (
            <View key={d.name} style={[st.rowLine, i > 0 && st.rowLineTop]}>
              <View style={{ flex: 1 }}>
                <Text style={st.rowName}>{d.name}</Text>
                <Text style={st.muted}>{`${d.spec.expr ?? ''}  ${d.spec.modo ?? 'quantitativo'}`}</Text>
              </View>
              <View style={{ minWidth: 110 }}><Button small label="ROLL" onPress={() => roll(rollKey(d.name))} disabled={!editable} /></View>
            </View>
          ))}</Card> : null}
          {visibleDice(data.dados?.custom).length === 0 ? <Text style={st.muted}>No custom dice.</Text> : null}

          <Pressable2 label={`WHY THESE NUMBERS  ${showWhy ? 'HIDE' : 'SHOW'}`} onPress={() => setShowWhy((v) => !v)} />
          {showWhy ? why.map((l, i) => (
            <Text key={i} style={[st.why, l.kind === 'head' && st.whyHead, l.kind === 'note' && st.muted, l.kind === 'condition' && st.condition]}>
              {l.kind === 'bullet' || l.kind === 'condition' ? `• ${l.text}` : l.text}
            </Text>
          )) : null}

          <InventorySection sid={sid} editable={editable} onResult={setInvNotice} onFail={setInvFail} />

          <View style={{ height: spacing.lg }} />
          <Button label="★ PRINCIPAL" onPress={() => void act(() => useSheets.getState().principal(sid))} disabled={!editable || busy} />
          <Button label="EDIT" onPress={() => router.push(`/ficha/edit/${sid}`)} disabled={!editable} />
          <Button label="🖼 PIN PICTURE" onPress={pinMenu} disabled={!editable || busy} />
          <Button label={admin ? 'DELETE' : 'DELETE (ask the GM)'} kind="danger" onPress={confirmDelete} disabled={!editable || busy} />
        </ScrollView>
      )}
      <Toast
        error={invFail || (inventoryRevoked === sid ? null : resourcesError)}
        notice={invNotice}
        onDismiss={() => { setInvNotice(''); setInvFail(''); useResources.getState().clearError(); }}
      />
    </View>
  );
}

function Pressable2({ label, onPress }: { label: string; onPress: () => void }) {
  return <View style={{ marginTop: spacing.lg }}><Button label={label} kind="plain" onPress={onPress} /></View>;
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  muted: { color: colors.muted, fontSize: type.caption, marginBottom: spacing.sm },
  body: { color: colors.text, fontSize: type.small },
  error: { color: colors.error, marginBottom: spacing.sm },
  good: { color: colors.accent, marginBottom: spacing.sm },
  barHead: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm, marginBottom: spacing.xs },
  label: { flexShrink: 1, color: colors.muted, fontSize: type.small },
  barValue: { color: colors.text, fontSize: type.small },
  track: { height: 8, backgroundColor: colors.cardHigh, borderRadius: radius.pill, overflow: 'hidden', marginBottom: spacing.md },
  fill: { height: 8, borderRadius: radius.pill },
  roll: { color: colors.warning, fontSize: type.small, marginBottom: spacing.md },
  request: { borderWidth: 1, borderColor: colors.warning, borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.md },
  requestText: { color: colors.warning, marginBottom: spacing.sm },
  rows: { paddingVertical: spacing.xs },
  rowLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  rowLineTop: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  rowName: { color: colors.text, fontWeight: '600', fontSize: type.body },
  why: { color: colors.text, fontSize: type.small, marginBottom: spacing.xs },
  whyHead: { color: colors.accent, fontWeight: '600', marginTop: spacing.sm },
  condition: { color: CONDITION_COLOR },
});
