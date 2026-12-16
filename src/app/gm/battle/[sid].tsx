import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRequireSession } from '../../../notify/useRequireSession';
import { useGmBattle } from '../../../store/gmBattle';
import { BoardCanvas } from '../../../battle/BoardCanvas';
import { SessionEditor, type SessionValues } from '../../../battle/SessionEditor';
import { pickBackground } from '../../../battle/background';
import { emptyOverlay, overlaySets, TILE_LABELS } from '../../../battle/format';
import { PinPanel, RequestsPanel } from '../../../battle/GmPanels';
import { AimBar } from '../../../battle/Panels';
import {
  DELETE_QUESTION, END_QUESTION, OPACITY_RANGE, OPACITY_STEP, brushColor, clampTo, fireQuestion, paintBrushes, phaseOf, selectTap, sessionButtons,
} from '../../../battle/gm';
import type { Cell } from '../../../battle/board';
import { Toast } from '../../../ui/Toast';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { Button, Row } from '../../../ui/kit';
import { colors, radius, spacing, type } from '../../../theme';

type Mode = 'select' | 'paint' | 'fog' | 'door';
const MODES: { key: Mode; label: string }[] = [
  { key: 'select', label: 'SELECT' }, { key: 'paint', label: 'PAINT' }, { key: 'fog', label: 'FOG' }, { key: 'door', label: 'DOOR' },
];
/** (a sub-panel's way back to the session menu, not the screen header's back) */
const BACK_LABEL = 'BACK';
/** The GM sees through the fog (the PC shades it 165/255 black). */
const GM_FOG_OPACITY = 0.65;

export default function GmBattleRoute() {
  const { sid, tab, game } = useLocalSearchParams<{ sid: string; tab?: string; game?: string }>();
  // (opened by a notification before the right session: the route is remembered with its tab and game)
  const signedIn = useRequireSession(`/gm/battle/${sid}${tab === 'requests' ? '?tab=requests' : ''}`, game);
  return signedIn ? <GmBattleScreen /> : null;
}

function Chip({ label, on, onPress, disabled, danger }: { label: string; on?: boolean; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected: !!on, disabled: !!disabled }}>
      <Text style={[st.chip, on && st.chipOn, danger && st.chipDanger, disabled && { opacity: 0.35 }]}>{label}</Text>
    </Pressable>
  );
}

function GmBattleScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { sid: sidParam, tab } = useLocalSearchParams<{ sid: string; tab?: string }>();
  const sid = Number(sidParam);
  const state = useGmBattle((s) => s.state);
  const tokens = useGmBattle((s) => s.tokens);
  const brushes = useGmBattle((s) => s.brushes);
  const doorForm = useGmBattle((s) => s.doorForm);
  const fogMenu = useGmBattle((s) => s.fogMenu);
  const sessionForm = useGmBattle((s) => s.sessionForm);
  const background = useGmBattle((s) => s.background);
  const selectedPin = useGmBattle((s) => s.selectedPin);
  const requests = useGmBattle((s) => s.requests);
  const bulk = useGmBattle((s) => s.bulk);
  const aim = useGmBattle((s) => s.aim);
  const aimCell = useGmBattle((s) => s.aimCell);
  const preview = useGmBattle((s) => s.preview);
  const gone = useGmBattle((s) => s.gone);
  const loadError = useGmBattle((s) => s.loadError);
  const error = useGmBattle((s) => s.error);
  const notice = useGmBattle((s) => s.notice);
  const [mode, setMode] = useState<Mode>('select');
  const [brush, setBrush] = useState<string>('WALL');
  const [reveal, setReveal] = useState(true);
  const [doorSize, setDoorSize] = useState<number | null>(null);
  const [vertical, setVertical] = useState(false);
  const [panel, setPanel] = useState<'' | 'session' | 'edit' | 'background'>('');
  const [bottom, setBottom] = useState<'pin' | 'requests'>(tab === 'requests' ? 'requests' : 'pin');
  const [busy, setBusy] = useState(false);
  // Fog taps have their own flag (paint taps none): a stroke of taps never greys out (or frees) the other actions.
  const [fogBusy, setFogBusy] = useState(false);
  useEffect(() => { if (tab === 'requests') setBottom('requests'); }, [tab]);
  const leaving = useRef(false);
  const overlay = useMemo(() => (aim ? overlaySets(null, preview) : emptyOverlay()), [aim, preview]);

  useFocusEffect(useCallback(() => {
    if (leaving.current) return;
    useGmBattle.getState().watchList(false);
    if (useGmBattle.getState().sid === sid) void useGmBattle.getState().refresh();   // (back from a child screen: keep the board)
    else void useGmBattle.getState().openSession(sid);
  }, [sid]));
  // (leaving never clears error / notice: when the PC refused this session the list's Toast shows why)
  useEffect(() => () => { useGmBattle.getState().closeSession(sid); }, [sid]);
  useEffect(() => {
    if (gone !== sid || leaving.current) return;
    leaving.current = true;
    router.back();
  }, [gone, sid, router]);

  // The store's write() keeps every failure in `error` (the Toast); the screen only stops the busy state.
  async function run<T>(call: () => Promise<T>, after?: (r: T) => void): Promise<boolean> {
    setBusy(true);
    try { after?.(await call()); return true; } catch { return false; } finally { setBusy(false); }
  }
  /** Like run(), for a tap whose busy state is its own (paint / fog). Overlapping taps count, so the flag
   *  clears only when the last one ends. */
  const taps = useRef({ paint: 0, fog: 0 });
  async function runTap<T>(kind: 'paint' | 'fog', call: () => Promise<T>): Promise<boolean> {
    const set = kind === 'fog' ? setFogBusy : () => {};
    taps.current[kind] += 1;
    set(true);
    try { await call(); return true; } catch { return false; } finally {
      taps.current[kind] -= 1;
      if (taps.current[kind] === 0) set(false);
    }
  }
  const store = useGmBattle.getState;
  const dismiss = () => { store().clearError(); store().setNotice(null); };

  const phase = phaseOf(state);
  const buttons = sessionButtons(phase);
  const pins: any[] = state?.pins ?? [];
  const session = state?.session;
  const sel = pins.find((p) => Number(p.id) === selectedPin) ?? null;
  const brushList = paintBrushes(brushes);
  const size = doorSize ?? doorForm?.default_size ?? 2;
  const turnPin = session && session.status === 'BATTLE' && session.phase === 'BATTLE' ? session.turn_pin_id : null;
  const round = Number(session?.battle_round || 0);

  const onCell = (cell: Cell | null) => {
    if (!cell || !state || !session) return;
    const [x, y] = cell;
    const s = store();
    if (s.aim) { void s.aimAt(x, y); return; }
    if (mode === 'select') {
      const act = selectTap(state, selectedPin, x, y);
      if (act.kind === 'select') s.select(selectedPin === act.pin ? null : act.pin);
      else if (act.kind === 'move') void run(() => s.movePin(act.pin, x, y));
      else if (act.kind === 'door') void run(() => s.toggleDoor(x, y));
      else s.select(null);
    } else if (mode === 'paint') {
      void runTap('paint', () => s.paint(x, y, brush));
    } else if (mode === 'fog') {
      void runTap('fog', () => s.fogCell(x, y, reveal));
    } else {
      void run(() => s.placeDoor(x, y, size, vertical));
    }
  };

  function confirmFire() {
    const hits: string[] = (preview?.shot?.hits ?? []).map((h: any) => String(h.name));
    Alert.alert('ATTACK', fireQuestion(aim?.label ?? '', hits), [
      { text: 'CANCEL', style: 'cancel' },
      { text: 'FIRE', onPress: () => { void run(() => store().fireAim()); } },
    ]);
  }
  function confirmEnd() {
    Alert.alert('END BATTLE', END_QUESTION, [
      { text: 'CANCEL', style: 'cancel' },
      { text: 'END BATTLE', style: 'destructive', onPress: () => { void run(() => store().runSession(sid, 'end')); } },
    ]);
  }
  function confirmDelete() {
    Alert.alert('DELETE SESSION', DELETE_QUESTION, [
      { text: 'CANCEL', style: 'cancel' },
      { text: 'DELETE', style: 'destructive', onPress: () => { void run(() => store().deleteSession(sid), () => { leaving.current = true; router.back(); }); } },
    ]);
  }
  async function pickImage() {
    setBusy(true);
    try {
      const b64 = await pickBackground();
      if (b64) await store().setBackground(b64);
    } catch (e) {
      // (a store write already put its text in `error`; a picker / re-encode failure has none yet)
      if (!store().error || !(e as { code?: string })?.code) useGmBattle.setState({ error: (e as Error)?.message || 'Could not read that image.' });
    } finally { setBusy(false); }
  }
  async function saveSession(values: Partial<SessionValues>) {
    if (Object.keys(values).length === 0) { setPanel(''); return; }
    const ok = await run(() => store().saveSession(sid, values));
    if (ok) setPanel('');
  }

  const opacity = Number(background?.opacity ?? 70);

  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title={session?.title ? String(session.title).slice(0, 22) : 'BATTLE'} onBack={() => router.back()} />
      {!state || !session ? (
        <View style={{ padding: spacing.lg }}>
          {loadError ? (
            <>
              <Text style={st.error}>{loadError}</Text>
              <Button label="RETRY" onPress={() => void store().openSession(sid)} />
            </>
          ) : <Text style={st.muted}>LOADING...</Text>}
        </View>
      ) : (
        <>
          {loadError ? <Text style={st.error}>{loadError}</Text> : null}
          <View style={st.bar}>
            <Text style={st.status} numberOfLines={1}>
              {session.status === 'BATTLE' ? (phase === 'ROLLING' ? 'ROLLING INITIATIVE' : `ROUND ${round}`) : 'SETUP'}  //  {session.grid_cols} x {session.grid_rows}
            </Text>
            <Chip label={panel === 'session' ? 'SESSION −' : 'SESSION +'} on={panel !== ''} onPress={() => setPanel(panel === '' ? 'session' : '')} />
          </View>
          {panel !== '' ? (
            <ScrollView style={{ maxHeight: 260 }} contentContainerStyle={{ padding: spacing.sm }} keyboardShouldPersistTaps="handled">
              {panel === 'edit' && sessionForm ? (
                <SessionEditor form={sessionForm} all={false} label="RENAME / RESIZE" busy={busy}
                  initial={{ title: String(session.title ?? ''), cols: Number(session.grid_cols), rows: Number(session.grid_rows) }}
                  onSubmit={(v) => { void saveSession(v); }} onCancel={() => setPanel('session')} />
              ) : panel === 'background' ? (
                <View>
                  <Text style={st.head}>BACKGROUND</Text>
                  <Row style={{ gap: spacing.sm, flexWrap: 'wrap' }}>
                    <Chip label="PICK IMAGE" onPress={() => { void pickImage(); }} disabled={busy} />
                    <Chip label="REMOVE" danger onPress={() => { void run(() => store().removeBackground()); }} disabled={busy || !background} />
                    <Chip label={BACK_LABEL} onPress={() => setPanel('session')} />
                  </Row>
                  <Row style={{ marginTop: spacing.md, gap: spacing.md, alignItems: 'center' }}>
                    <Text style={st.muted}>OPACITY</Text>
                    <Chip label="−" disabled={busy || !background || opacity <= OPACITY_RANGE.min} onPress={() => { void run(() => store().setOpacity(clampTo(opacity - OPACITY_STEP, OPACITY_RANGE.min, OPACITY_RANGE.max))); }} />
                    <Text style={st.value}>{background ? `${opacity}%` : '—'}</Text>
                    <Chip label="+" disabled={busy || !background || opacity >= OPACITY_RANGE.max} onPress={() => { void run(() => store().setOpacity(clampTo(opacity + OPACITY_STEP, OPACITY_RANGE.min, OPACITY_RANGE.max))); }} />
                  </Row>
                </View>
              ) : (
                <View style={{ gap: spacing.sm }}>
                  <Row style={{ gap: spacing.sm, flexWrap: 'wrap' }}>
                    <Chip label="START BATTLE" disabled={busy || !buttons.start} onPress={() => { void run(() => store().runSession(sid, 'start')); }} />
                    <Chip label="ROLL MISSING" disabled={busy || !buttons.missing} onPress={() => { void run(() => store().runSession(sid, 'roll-missing')); }} />
                    <Chip label="NEXT TURN" disabled={busy || !buttons.next} onPress={() => { void run(() => store().runSession(sid, 'next')); }} />
                    <Chip label="END BATTLE" danger disabled={busy || !buttons.end} onPress={confirmEnd} />
                  </Row>
                  <Row style={{ gap: spacing.sm, flexWrap: 'wrap' }}>
                    <Chip label="RENAME / RESIZE" disabled={!sessionForm} onPress={() => setPanel('edit')} />
                    <Chip label="BACKGROUND" onPress={() => setPanel('background')} />
                    <Chip label="DELETE" danger disabled={busy} onPress={confirmDelete} />
                  </Row>
                </View>
              )}
            </ScrollView>
          ) : null}
          <View style={st.modes}>
            {MODES.map((m) => <Chip key={m.key} label={m.label} on={mode === m.key} onPress={() => setMode(m.key)} />)}
          </View>
          {mode === 'paint' ? (
            <ScrollView horizontal style={st.sub} contentContainerStyle={{ gap: spacing.sm, padding: spacing.sm }} keyboardShouldPersistTaps="handled">
              {brushList.map((b) => (
                <Pressable key={String(b.key)} onPress={() => setBrush(String(b.key))} accessibilityRole="button" accessibilityLabel={b.label}>
                  <View style={[st.chip, brush === b.key && st.chipOn, { flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
                    <View style={{ width: 12, height: 12, backgroundColor: brushColor(b, state.session.terrains ?? []), borderWidth: 1, borderColor: colors.line, borderRadius: 3 }} />
                    <Text style={{ color: brush === b.key ? colors.accent : colors.muted, fontSize: type.caption }}>{b.label}</Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          ) : mode === 'fog' ? (
            <ScrollView horizontal style={st.sub} contentContainerStyle={{ gap: spacing.sm, padding: spacing.sm }} keyboardShouldPersistTaps="handled">
              <Chip label="REVEAL" on={reveal} onPress={() => setReveal(true)} />
              <Chip label="COVER" on={!reveal} onPress={() => setReveal(false)} />
              {fogMenu.map((f) => <Chip key={f.key} label={f.label.length > 26 ? f.label.slice(0, 24) + '…' : f.label} disabled={busy || fogBusy} onPress={() => { void run(() => store().fogMenuAction(f.key)); }} />)}
            </ScrollView>
          ) : mode === 'door' && doorForm ? (
            <ScrollView horizontal style={st.sub} contentContainerStyle={{ gap: spacing.sm, padding: spacing.sm }} keyboardShouldPersistTaps="handled">
              {doorForm.sizes.map((n) => <Chip key={n} label={`${doorForm.size_prefix}${n}${doorForm.size_suffix}`} on={size === n} onPress={() => setDoorSize(n)} />)}
              {doorForm.orientations.map((o) => <Chip key={String(o.key)} label={o.label} on={vertical === o.key} onPress={() => setVertical(o.key)} />)}
            </ScrollView>
          ) : null}
          <View style={{ flex: 1 }}>
            <BoardCanvas
              cols={Number(session.grid_cols)} rows={Number(session.grid_rows)} tiles={session.tiles ?? {}} terrains={session.terrains ?? []}
              fog={session.fog ?? { on: false, revealed: [] }} effects={session.effects ?? []} pins={pins} turnPin={turnPin} selectedPin={selectedPin}
              tokens={tokens} overlay={overlay} onCell={onCell} background={background} fogOpacity={GM_FOG_OPACITY}
            />
          </View>
          {aim ? (
            <AimBar attackKey={aim.label} preview={preview} aimCell={aimCell} busy={busy} onCancel={() => store().cancelAim()} onConfirm={confirmFire} />
          ) : null}
          <View style={[st.pinPanel, { paddingBottom: insets.bottom + spacing.sm }]}>
            <Row style={{ gap: spacing.sm, flexWrap: 'wrap' }}>
              <Chip label={sel ? 'PIN' : 'PINS'} on={bottom === 'pin'} onPress={() => setBottom('pin')} />
              <Chip label={`REQUESTS & REACTIONS (${requests.length})`} on={bottom === 'requests'} onPress={() => setBottom('requests')} />
              <Chip label="+ ADD PIN" onPress={() => router.push('/gm/battle/add-pin' as any)} />
              {sel ? <Chip label="DESELECT" onPress={() => store().select(null)} /> : null}
            </Row>
            <ScrollView style={{ maxHeight: 280, marginTop: spacing.sm }} keyboardShouldPersistTaps="handled">
              {bottom === 'requests' ? (
                <RequestsPanel rows={requests} bulk={bulk} busy={busy} run={run} />
              ) : sel ? (
                <PinPanel state={state} pin={sel} busy={busy} run={run} />
              ) : (
                <Text style={st.muted}>
                  {mode === 'select' ? 'Tap a pin to select it; tap a free cell to move it; tap a door to open / close it.'
                    : mode === 'paint' ? `Each tap paints one cell (${TILE_LABELS[brush] ?? brush}).`
                      : mode === 'fog' ? `Each tap ${reveal ? 'reveals' : 'covers'} one cell.` : 'Each tap places a door.'}
                </Text>
              )}
            </ScrollView>
          </View>
        </>
      )}
      <Toast error={error} notice={notice} onDismiss={dismiss} />
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  status: { flex: 1, color: colors.accent, fontSize: type.caption },
  modes: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  sub: { flexGrow: 0, backgroundColor: colors.card },
  chip: { color: colors.muted, fontSize: type.small, borderWidth: 1, borderColor: colors.line, borderRadius: radius.pill, overflow: 'hidden', paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  chipOn: { color: colors.accent, borderColor: colors.accent },
  chipDanger: { color: colors.error, borderColor: colors.error },
  muted: { color: colors.muted, fontSize: type.caption },
  error: { color: colors.error, marginBottom: spacing.sm },
  head: { color: colors.muted, fontSize: type.caption, fontWeight: '600', marginBottom: spacing.sm },
  value: { color: colors.text, fontSize: type.body, minWidth: 48, textAlign: 'center' },
  name: { flex: 1, color: colors.text, fontWeight: '700' },
  pinPanel: { padding: spacing.md, backgroundColor: colors.card, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, minHeight: 52 },
});
