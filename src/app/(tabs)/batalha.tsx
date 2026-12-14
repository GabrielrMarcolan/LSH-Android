import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSession } from '../../store/session';
import { RESET_CODE, useBattle } from '../../store/battle';
import { useRequireSession } from '../../notify/useRequireSession';
import { BoardCanvas } from '../../battle/BoardCanvas';
import { AimBar, AttackPicker, MePanel, PerkModal, ReactionModal, TurnStrip } from '../../battle/Panels';
import type { Cell } from '../../battle/board';
import {
  NO_BATTLE_TEXT, dashText, moveText, moveTapAllowed, overlaySets, ownPin, pendingReaction, perkText, reactText, rollText, saveText, TILE_LABELS,
} from '../../battle/format';
import type { PerkOption } from '../../api/battle';
import { Button, Title } from '../../ui/kit';
import { Toast } from '../../ui/Toast';
import { actionFailure } from '../../ui/feedback';
import { colors, font, spacing } from '../../theme';

export default function BatalhaTab() {
  const signedIn = useRequireSession('/batalha');
  const router = useRouter();
  const admin = useSession((s) => s.current?.user.is_admin) ?? false;
  const battle = useBattle((s) => s.battle);
  const state = useBattle((s) => s.state);
  const reactions = useBattle((s) => s.reactions);
  const tokens = useBattle((s) => s.tokens);
  const background = useBattle((s) => s.background);
  const message = useBattle((s) => s.message);
  const droppedFor = useBattle((s) => s.droppedFor);
  const mode = useBattle((s) => s.mode);
  const aimKey = useBattle((s) => s.aimKey);
  const aimCell = useBattle((s) => s.aimCell);
  const reach = useBattle((s) => s.reach);
  const preview = useBattle((s) => s.preview);
  const error = useBattle((s) => s.error);
  const loadError = useBattle((s) => s.loadError);
  const [notice, setNotice] = useState('');
  const [fail, setFail] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false); // (a double tap lands before React re-renders `busy`)
  const [focused, setFocused] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [picker, setPicker] = useState(false);
  const [perkOpen, setPerkOpen] = useState(false);
  const [perkList, setPerkList] = useState<PerkOption[] | null>(null);
  const [logOpen, setLogOpen] = useState(false);

  useFocusEffect(useCallback(() => {
    setFocused(true);
    void useBattle.getState().loadBattle();
    return () => { setFocused(false); useBattle.getState().release(); useBattle.getState().cancel(); };
  }, []));

  const dismiss = () => { setNotice(''); setFail(''); useBattle.getState().clearError(); };
  /** Runs one store call: `ok` is the green text; refusals come through the store's error, anything else as red. */
  async function run(call: () => Promise<unknown>, ok: (r: any) => string): Promise<boolean> {
    if (running.current) return false;
    running.current = true;
    setBusy(true); setNotice(''); setFail('');
    try {
      const r = await call();
      setNotice(ok(r));
      return true;
    } catch (e) {
      setFail(actionFailure(e, !!useBattle.getState().error, RESET_CODE));
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  const overlay = useMemo(() => overlaySets(reach, preview), [reach, preview]);
  if (!signedIn) return null;
  const gmButton = admin ? <View style={{ marginBottom: spacing.sm }}><Button label="OPEN GM BATTLE" onPress={() => router.push('/gm/battle' as any)} /></View> : null;
  const toast = <Toast error={fail || error} notice={notice} onDismiss={dismiss} />;
  const live = battle !== null && state !== null && droppedFor !== battle.id;

  if (!live) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, padding: spacing.lg }}>
        {gmButton}
        <Title>BATALHA</Title>
        <Text style={{ color: colors.green, fontFamily: font.mono, fontWeight: '700', marginTop: spacing.md }}>NO BATTLE RIGHT NOW</Text>
        <Text style={{ color: colors.muted, marginTop: spacing.sm }}>{message || (loadError ? '' : NO_BATTLE_TEXT)}</Text>
        {loadError ? (
          <View style={{ marginTop: spacing.md }}>
            <Text style={{ color: colors.error, marginBottom: spacing.sm }}>{loadError}</Text>
            <Button label="RETRY" onPress={() => { void useBattle.getState().loadBattle(); }} />
          </View>
        ) : null}
        {toast}
      </View>
    );
  }

  const session = state.session;
  const pin = ownPin(state);
  const pins: any[] = state.pins;
  const turnPin = session.status === 'BATTLE' && session.phase === 'BATTLE' ? session.turn_pin_id : null;
  const reaction = focused ? pendingReaction(reactions) : null;
  const round = Number(session.battle_round || 0);

  const onCell = (cell: Cell | null) => {
    const store = useBattle.getState();
    if (!cell) { if (store.mode === 'idle') setSelected(null); return; }
    if (store.mode === 'move') {
      if (!moveTapAllowed(store.reach, cell)) { setNotice(''); setFail('That cell is out of reach.'); return; }
      const send = () => { void run(() => store.moveTo(cell[0], cell[1]), moveText); };
      if (store.reach && !store.reach.on_turn && session.phase === 'BATTLE') {   // (while initiative is rolled the move is free)
        Alert.alert('NOT YOUR TURN', 'This move is only a request: the GM decides. Send it?', [{ text: 'CANCEL', style: 'cancel' }, { text: 'SEND', onPress: send }]);
      } else send();
    } else if (store.mode === 'aim') {
      void store.aimAt(cell[0], cell[1]);
    } else {
      const there = pins.find((p) => Number(p.grid_x) === cell[0] && Number(p.grid_y) === cell[1]);
      setSelected(there ? there.id : null);
      const tile = session.tiles?.[`${cell[0]},${cell[1]}`];
      setFail(''); setNotice(there ? `${there.name}${tile && TILE_LABELS[tile] ? ` · ${TILE_LABELS[tile]}` : ''}` : tile ? (TILE_LABELS[tile] ?? tile) : '');
    }
  };

  const openPerks = () => {
    setPerkOpen(true);
    setPerkList(null);
    useBattle.getState().perks().then(setPerkList, (e) => { setPerkOpen(false); setFail(actionFailure(e, false, RESET_CODE) || (e as Error).message); });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xs }}>
        {gmButton}
        <Title>BATALHA</Title>
        <Text style={{ color: colors.green, fontFamily: font.mono, fontSize: 12 }} numberOfLines={1}>
          {battle.title}  //  {session.phase === 'ROLLING' ? 'ROLLING INITIATIVE' : `ROUND ${round}`}
        </Text>
      </View>
      <TurnStrip state={state} selected={selected} onPick={(id) => setSelected(id)} />
      <View style={{ flex: 3, minHeight: 180 }}>
        <BoardCanvas
          cols={Number(session.grid_cols)} rows={Number(session.grid_rows)} tiles={session.tiles ?? {}} terrains={session.terrains ?? []}
          fog={session.fog ?? { on: false, revealed: [] }} effects={session.effects ?? []} pins={pins} turnPin={turnPin} selectedPin={selected}
          tokens={tokens} overlay={overlay} onCell={onCell} background={background}
        />
      </View>
      {mode === 'aim' && aimKey ? (
        <AimBar attackKey={aimKey} preview={preview} aimCell={aimCell} busy={busy} onCancel={() => useBattle.getState().cancel()}
          onConfirm={() => { void run(() => useBattle.getState().confirmAttack(), rollText); }} />
      ) : mode === 'move' ? (
        <View style={{ padding: spacing.sm, backgroundColor: colors.panel, borderTopWidth: 1, borderColor: colors.line }}>
          <Text style={{ color: colors.green, fontFamily: font.mono, fontSize: 12, fontWeight: '700' }}>
            👣 MOVE // {reach ? (reach.on_turn ? `tap a green cell (${reach.budget} of ${reach.speed} blocks)` : session.phase === 'BATTLE' ? 'not your turn: tap a cell, the GM decides' : 'tap a cell to place your pin') : 'loading…'}
          </Text>
        </View>
      ) : null}
      <View style={{ flex: 2 }}>
        <ScrollView keyboardShouldPersistTaps="handled">
          {pin ? (
            <MePanel state={state} pin={pin} busy={busy} mode={mode}
              onMove={() => { void useBattle.getState().startMove(); }}
              onAttack={() => setPicker(true)}
              onDash={() => { void run(() => useBattle.getState().dash(), dashText); }}
              onAura={(on) => { void run(() => useBattle.getState().setAura(on), () => (on ? 'AURA ON' : 'AURA OFF')); }}
              onReforco={() => { void run(() => useBattle.getState().reforco(), (r) => (typeof r === 'number' ? `REFORÇO ÓSSEO // undid ${r}` : 'REFORÇO ÓSSEO used')); }}
              onPerk={openPerks}
              onSave={(c) => { void run(() => useBattle.getState().save(c), (r) => saveText(c, r)); }}
              onRoll={(k) => { void run(() => useBattle.getState().roll(k), rollText); }}
              onCancel={() => useBattle.getState().cancel()}
              onInitiative={() => { void run(() => useBattle.getState().initiative(), (v) => `INITIATIVE // you rolled ${typeof v === 'number' ? v : JSON.stringify(v)}`); }}
            />
          ) : (
            <Text style={{ color: colors.muted, padding: spacing.md }}>You are watching: you have no pin in this battle.</Text>
          )}
          <View style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.xl }}>
            <Pressable onPress={() => setLogOpen((o) => !o)} accessibilityLabel="BATTLE LOG">
              <Text style={{ color: colors.muted, fontFamily: font.mono, fontSize: 11, fontWeight: '700' }}>BATTLE LOG {logOpen ? '−' : '+'}</Text>
            </Pressable>
            {logOpen ? [...(session.log ?? [])].slice(-40).reverse().map((line: string, i: number) => (
              <Text key={i} style={{ color: colors.text, fontSize: 12, marginTop: 2 }}>{line}</Text>
            )) : null}
          </View>
        </ScrollView>
      </View>
      {pin ? <AttackPicker toast={toast} visible={picker} pin={pin} onClose={() => setPicker(false)} onPick={(k) => { setPicker(false); void useBattle.getState().startAim(k); }} /> : null}
      {pin ? (
        <PerkModal toast={toast} visible={perkOpen} options={perkList} pin={pin} pins={pins} busy={busy} onClose={() => setPerkOpen(false)}
          onUse={(key, note, extra) => { void run(() => useBattle.getState().requestPerk(key, note, extra), perkText).then((ok) => { if (ok) setPerkOpen(false); }); }} />
      ) : null}
      <ReactionModal toast={toast} item={reaction} count={reactions.length} busy={busy}
        onReact={(id, r, counter, perks) => { void run(() => useBattle.getState().react(id, r, counter, perks), reactText); }} />
      {perkOpen || reaction || picker ? null : toast}
    </View>
  );
}
