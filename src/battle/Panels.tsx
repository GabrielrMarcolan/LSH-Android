// BATALHA tab pieces: the turn order strip, my pin panel, the reaction prompt, the attack picker and USAR PERK.
// Everything shown comes from the server's payload (see format.ts for the texts copied from the PC).
import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { colors, radius, spacing, type } from '../theme';
import { Meter } from '../ui/Meter';
import { FV_COLOR, VIDA_COLOR } from '../ficha/format';
import type { PerkOption } from '../api/battle';
import {
  CONDITION_COLOR, INSTINCT_PERK, KIND_COLORS, REACTION_HELP, STATE_COLORS, STEEL_PERK, TARGET_COLORS, attackKeys, attackLabel, attributeLabel,
  conditionLines, hpBar, initiativeBadge, initials, panelButtons, perkBlocked, perkHow, perkParams, reactionButtons,
  stateText, turnCards, turnLine, vitalsLine, waitingLines, NO_PERKS_TEXT, type ReactionButton,
} from './format';

type Loose = { [key: string]: any };

export function Chip({ label, onPress, onLongPress, disabled, tone = 'green', selected }: { label: string; onPress: () => void; onLongPress?: () => void; disabled?: boolean; tone?: 'green' | 'amber' | 'red' | 'plain'; selected?: boolean }) {
  const c = tone === 'amber' ? colors.warning : tone === 'red' ? colors.error : tone === 'plain' ? colors.muted : colors.accent;
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} disabled={disabled} accessibilityLabel={label}
      style={({ pressed }) => ({ borderWidth: selected ? 2 : 1, borderColor: c, borderRadius: radius.pill, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, minHeight: 36, justifyContent: 'center', backgroundColor: selected ? c + '33' : 'transparent', opacity: disabled ? 0.4 : pressed ? 0.7 : 1 })}>
      <Text style={{ color: c, fontSize: type.small, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

// ------------------------------------------------------------------ turn order
export function TurnStrip({ state, selected, onPick }: { state: Loose; selected: number | null; onPick: (id: number) => void }) {
  const cards = turnCards(state);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: spacing.xs, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs }}>
      {cards.map(({ pin, current, next }) => {
        const down = pin.state === 'DEFEATED';
        const kind = KIND_COLORS[pin.kind] ?? '#888888';
        const hp = hpBar(pin);
        const badge = initiativeBadge(pin);
        const conditions = (pin.conditions ?? []).map((c: Loose) => String(c.name));
        return (
          <Pressable key={pin.id} onPress={() => onPick(pin.id)} accessibilityLabel={`PIN ${pin.name}`}
            style={{ width: 150, borderRadius: radius.md, borderWidth: current ? 1.5 : 1, borderColor: current ? colors.accent : pin.id === selected ? colors.text : colors.line, backgroundColor: current ? colors.cardHigh : colors.card, padding: spacing.sm, opacity: down ? 0.6 : 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: down ? colors.cardHigh : kind, borderWidth: 2, borderColor: STATE_COLORS[pin.state] ?? kind, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: '#fff', fontSize: type.caption, fontWeight: '700' }}>{initials(pin.name)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ color: down ? colors.muted : colors.text, fontWeight: '700', fontSize: 12 }}>{pin.name}</Text>
                <Text style={{ color: colors.muted, fontSize: type.caption }}>{current ? '▶ NOW' : next ? 'NEXT' : ''} {badge}</Text>
              </View>
            </View>
            <Text style={{ color: STATE_COLORS[pin.state] ?? colors.accent, fontSize: type.caption, marginTop: 3 }}>
              {stateText(pin)}{hp ? `  ${hp.text}` : ''}
            </Text>
            {conditions.length ? <Text numberOfLines={1} style={{ color: CONDITION_COLOR, fontSize: type.caption }}>{conditions.join(' · ')}</Text> : null}
            {current && turnLine(pin) ? <Text numberOfLines={1} style={{ color: colors.accent, fontSize: type.caption }}>{turnLine(pin)}</Text> : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

// ------------------------------------------------------------------ my pin panel
export function MePanel({ state, pin, busy, mode, onMove, onAttack, onDash, onAura, onReforco, onPerk, onSave, onRoll, onCancel, onInitiative }: {
  state: Loose; pin: Loose; busy: boolean; mode: string;
  onMove: () => void; onAttack: () => void; onDash: () => void; onAura: (on: boolean) => void; onReforco: () => void; onPerk: () => void;
  onSave: (condition: string) => void; onRoll: (key: string) => void; onCancel: () => void; onInitiative: () => void;
}) {
  const b = panelButtons(state, pin);
  const phase = state.session.phase;
  const lines = [...conditionLines(pin), ...waitingLines(state, pin)];
  const hasHp = pin.hp !== null && pin.hp !== undefined;
  const hasFv = pin.fv !== null && pin.fv !== undefined;
  // (the numbers VIDA / FV show in the meters below; the line keeps the rest: DOWN, no initiative yet)
  const vitalsRest = vitalsLine(pin, phase).split(' · ').filter((p) => !/^(VIDA|FV) /.test(p)).join(' · ');
  return (
    <View style={{ padding: spacing.md, gap: spacing.sm }}>
      <Text style={{ color: colors.accent, fontWeight: '700' }}>YOU // {pin.name}</Text>
      {vitalsRest ? <Text style={{ color: colors.text, fontSize: 12 }}>{vitalsRest}</Text> : null}
      {hasHp ? <Meter label="VIDA" current={pin.hp} max={pin.max_hp} color={hpBar(pin)?.color ?? VIDA_COLOR} /> : null}
      {hasFv ? <Meter label="FV" current={pin.fv} max={pin.max_fv} color={FV_COLOR} /> : null}
      {pin.actions ? <Text style={{ color: colors.accent, fontSize: 12 }}>{turnLine(pin)}</Text> : null}
      {lines.map((l, i) => <Text key={i} style={{ color: l.startsWith('⏳') ? colors.warning : CONDITION_COLOR, fontSize: 12 }}>{l}</Text>)}
      {!pin.sheet_id ? <Text style={{ color: colors.muted, fontSize: 12 }}>No ficha linked: only d20 rolls.</Text> : null}
      {b.awaitingRoll ? <Chip label="🎲 ROLL INITIATIVE (1d20)" onPress={onInitiative} disabled={busy} tone="amber" /> : null}
      {mode !== 'idle' ? <Chip label="✕ CANCEL" tone="amber" onPress={onCancel} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {b.move ? <Chip label="👣 MOVE" onPress={onMove} disabled={busy} selected={mode === 'move'} /> : null}
        {b.attack ? <Chip label="⚔ ATTACK" onPress={onAttack} disabled={busy} selected={mode === 'aim'} /> : null}
        {b.dash ? <Chip label="🏃 DASH" onPress={onDash} disabled={busy} /> : null}
        {b.aura !== null ? <Chip label={b.aura ? '🌿 AURA: ON (1d3 FV / turn)' : '🌿 AURA: OFF'} onPress={() => onAura(!b.aura)} disabled={busy} selected={!!b.aura} /> : null}
        {b.reforco > 0 ? <Chip label={`🦴 REFORÇO ÓSSEO: UNDO ${b.reforco} OF THE LAST HIT`} onPress={onReforco} disabled={busy} /> : null}
        {b.perk ? <Chip label="✨ USAR PERK" onPress={onPerk} disabled={busy} tone="amber" /> : null}
      </View>
      {b.saves.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {b.saves.map((s) => <Chip key={s.condition} label={`🛡 ${s.label}`} onPress={() => onSave(s.condition)} disabled={busy || s.disabled} tone="amber" />)}
        </View>
      ) : null}
      <Text style={{ color: colors.muted, fontSize: type.caption }}>ROLL</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {b.attributes.map((a) => <Chip key={a} label={attributeLabel(a)} onPress={() => onRoll(a)} disabled={busy} tone="plain" />)}
        {b.d20 ? <Chip label="D20" onPress={() => onRoll('d20')} disabled={busy} tone="plain" /> : null}
      </View>
    </View>
  );
}

// ------------------------------------------------------------------ attack picker
export function AttackPicker({ visible, pin, onPick, onClose, toast }: { toast?: React.ReactNode; visible: boolean; pin: Loose; onPick: (key: string) => void; onClose: () => void }) {
  const keys = attackKeys(pin);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: spacing.lg }}>
        <View style={{ backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.lg, maxHeight: '80%' }}>
          <Text style={{ color: colors.accent, fontWeight: '700', marginBottom: spacing.xs }}>ATTACKS</Text>
          <Text style={{ color: colors.muted, fontSize: 12, marginBottom: spacing.sm }}>Pick one, then tap the target on the board.</Text>
          <ScrollView>
            <View style={{ gap: spacing.sm }}>
              {keys.length ? keys.map((k) => <Chip key={k} label={attackLabel(pin, k)} onPress={() => onPick(k)} />) : <Text style={{ color: colors.muted }}>No attacks on your ficha yet.</Text>}
            </View>
          </ScrollView>
          <View style={{ marginTop: spacing.md }}><Chip label="CLOSE" tone="plain" onPress={onClose} /></View>
        </View>
        {toast}
      </View>
    </Modal>
  );
}

// ------------------------------------------------------------------ aim bar (preview + CONFIRM)
export function AimBar({ attackKey, preview, aimCell, busy, onConfirm, onCancel }: { attackKey: string; preview: Loose | null; aimCell: number[] | null; busy: boolean; onConfirm: () => void; onCancel: () => void }) {
  const shot = preview?.shot;
  const current = !!preview?.aim && !!aimCell && preview.aim[0] === aimCell[0] && preview.aim[1] === aimCell[1];
  const hits: string[] = (shot?.hits ?? []).map((h: Loose) => String(h.name));
  let text = 'Tap a cell on the board to aim.';
  if (preview?.aim && !current) text = 'Loading the aim…';
  else if (preview?.aim) {
    if (!preview.can_fire) text = preview.reason || "That tile can't be aimed at.";
    else text = hits.length ? `HITS: ${hits.join(', ')}` : shot?.placement ? 'Place it here.' : 'Nothing there: a guess.';
  }
  return (
    <View style={{ padding: spacing.sm, backgroundColor: colors.card, borderTopWidth: 1, borderColor: colors.line, gap: spacing.xs }}>
      <Text style={{ color: TARGET_COLORS.valid, fontSize: 12, fontWeight: '700' }}>🎯 AIMING // {attackKey}</Text>
      <Text style={{ color: preview?.aim && !preview.can_fire ? colors.error : colors.text, fontSize: 12 }}>{text}</Text>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Chip label="CONFIRM" onPress={onConfirm} disabled={busy || !current || !preview?.can_fire} />
        <Chip label="✕ CANCEL" tone="amber" onPress={onCancel} />
      </View>
    </View>
  );
}

// ------------------------------------------------------------------ reaction
export function ReactionModal({ item, count, busy, onReact, toast }: { toast?: React.ReactNode; item: Loose | null; count: number; busy: boolean; onReact: (requestId: number, reaction: string, counterKey: string | null, perks: string[]) => void }) {
  const [counter, setCounter] = useState<string | null>(null);
  const [ticks, setTicks] = useState<string[]>([]);
  const [aside, setAside] = useState(false);
  const id = item?.id ?? null;
  useEffect(() => { setCounter(item?.counter_dice?.[0] ?? null); setTicks([]); setAside(false); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const buttons = useMemo(() => (item ? reactionButtons(item) : []), [item]);
  if (!item) return null;
  const perks: Loose[] = item.perks ?? [];
  const steel = perks.find((p) => p.key === STEEL_PERK);
  const others = perks.filter((p) => p.key !== STEEL_PERK);
  const send = (b: ReactionButton) => onReact(item.id, b.key, b.key === 'CONTRA' ? counter : null, ticks);
  if (aside) {
    return (
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: spacing.sm, backgroundColor: colors.card, borderTopWidth: 1, borderColor: colors.warning, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Text style={{ flex: 1, color: colors.warning, fontSize: 12, fontWeight: '700' }} numberOfLines={2}>⚔ REACT! {item.attacker} → {item.target}{count > 1 ? ` (${count})` : ''}</Text>
        <Chip label="SHOW" onPress={() => setAside(false)} />
      </View>
    );
  }
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => setAside(true)}>
      <View style={{ flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: spacing.lg }}>
        <View style={{ backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.warning, padding: spacing.lg, maxHeight: '90%' }}>
          <ScrollView>
            <Text style={{ color: colors.warning, fontWeight: '700', fontSize: 15 }}>⚔ REACT!{count > 1 ? ` (${count})` : ''}</Text>
            <Text style={{ color: colors.text, marginTop: spacing.sm }}>
              <Text style={{ fontWeight: '700' }}>{item.attacker}</Text> attacks <Text style={{ fontWeight: '700' }}>{item.target}</Text> with <Text style={{ fontWeight: '700' }}>{item.label}</Text>
            </Text>
            <Text style={{ color: colors.muted, fontSize: 12 }}>Listen to the GM's description, then pick.</Text>
            {item.second ? <Text style={{ color: colors.warning, fontSize: 12 }}>2nd reaction this round: costs 2 FV</Text> : null}
            <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
              {steel ? <Chip label={`🛡 ${String(steel.name).toUpperCase()} · ½ DAMAGE, NO ROLL`} disabled={busy || !!item.spent} onPress={() => onReact(item.id, 'BLOQUEIO', null, [STEEL_PERK])} /> : null}
              {others.map((p) => {
                const on = ticks.includes(p.key);
                return <Chip key={p.key} tone="plain" selected={on} label={`${on ? '☑' : '☐'} ${p.key === INSTINCT_PERK ? '⚡' : '🧮'} ${p.name}`} onPress={() => setTicks(on ? ticks.filter((k) => k !== p.key) : [...ticks, p.key])} />;
              })}
              <Chip label="VIEW BOARD" tone="plain" onPress={() => setAside(true)} />
              {buttons.map((b) => <Chip key={b.key} label={b.label} disabled={busy || b.disabled} onPress={() => send(b)} tone={b.key === 'NENHUMA' ? 'plain' : 'green'} />)}
              {(item.counter_dice ?? []).length ? (
                <View style={{ gap: spacing.xs }}>
                  <Text style={{ color: colors.muted, fontSize: type.caption }}>STRIKE BACK WITH</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                    {(item.counter_dice as string[]).map((d) => <Chip key={d} label={d} tone="plain" selected={counter === d} onPress={() => setCounter(d)} />)}
                  </View>
                </View>
              ) : null}
            </View>
            <Text style={{ color: item.spent ? colors.warning : colors.muted, fontSize: type.caption, marginTop: spacing.md }}>{item.spent || REACTION_HELP}</Text>
          </ScrollView>
        </View>
        {toast}
      </View>
    </Modal>
  );
}

// ------------------------------------------------------------------ USAR PERK
export function PerkModal({ visible, options, pin, pins, busy, onUse, onClose, toast }: { toast?: React.ReactNode;
  visible: boolean; options: PerkOption[] | null; pin: Loose; pins: Loose[]; busy: boolean;
  onUse: (key: string, note: string, extra: { target: number | null; choice: string | null; amount: number | null }) => void; onClose: () => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [choice, setChoice] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => { if (!visible) { setPicked(null); setTarget(null); setChoice(null); setAmount(''); setNote(''); } }, [visible]);
  const option = options?.find((o) => o.key === picked) ?? null;
  const holder = option?.spec?.condicao === 'ALVO' ? pins.find((p) => p.id === target) ?? pin : pin;
  const params = option ? perkParams(option, holder) : null;
  const blocked = option ? perkBlocked(option, pin) : '';
  const range = params?.amount ?? null;
  const amountNumber = amount === '' ? (range ? range[1] : null) : Number(amount);
  const missing = params && ((params.target && target === null) || (params.choices && !choice && !params.optionalChoice) || (range && (amountNumber === null || !Number.isFinite(amountNumber) || amountNumber < range[0] || amountNumber > range[1])));
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: spacing.lg }}>
        <View style={{ backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.lg, maxHeight: '90%' }}>
          <Text style={{ color: colors.warning, fontWeight: '700', marginBottom: spacing.sm }}>✨ USAR PERK</Text>
          <ScrollView keyboardShouldPersistTaps="handled">
            {options === null ? <Text style={{ color: colors.muted }}>Loading…</Text> : !options.length ? <Text style={{ color: colors.muted }}>{NO_PERKS_TEXT}</Text> : (
              <View style={{ gap: spacing.sm }}>
                {options.map((o) => <Chip key={o.key} tone="amber" selected={picked === o.key} label={`${o.name}${o.limit ? ` · ${String(o.limit).toUpperCase()}` : ''}`} onPress={() => { setPicked(o.key); setTarget(null); setChoice(null); setAmount(''); setNote(''); }} />)}
                {option && params ? (
                  <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
                    <Text style={{ color: colors.muted, fontSize: type.caption }}>{String(option.tree_name ?? '').toUpperCase()}  ·  {perkHow(option).text}</Text>
                    <Text style={{ color: colors.text, fontSize: 13 }}>{option.effect || '-'}</Text>
                    {params.target ? (
                      <>
                        <Text style={{ color: colors.muted, fontSize: type.caption }}>ON WHOM  ·  {params.target}</Text>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                          {pins.map((p) => <Chip key={p.id} tone="plain" selected={target === p.id} label={`${p.name}${p.id === pin.id ? ' (you)' : ''}`} onPress={() => setTarget(p.id)} />)}
                        </View>
                      </>
                    ) : null}
                    {params.choices ? (
                      <>
                        <Text style={{ color: colors.muted, fontSize: type.caption }}>PICK ONE</Text>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                          {params.choices.map((c) => <Chip key={c.value} tone="plain" selected={choice === c.value} label={c.label} onPress={() => setChoice(c.value)} />)}
                        </View>
                      </>
                    ) : null}
                    {range ? (
                      <>
                        <Text style={{ color: colors.muted, fontSize: type.caption }}>HOW MUCH VIDA ({range[0]}-{range[1]})</Text>
                        <TextInput value={amount} onChangeText={(t) => setAmount(t.replace(/[^0-9]/g, ''))} keyboardType="number-pad" placeholder={String(range[1])} placeholderTextColor={colors.muted}
                          style={{ borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: spacing.sm, color: colors.text }} />
                      </>
                    ) : null}
                    {params.note ? <TextInput value={note} onChangeText={setNote} maxLength={200} placeholder={params.note} placeholderTextColor={colors.muted}
                      style={{ borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: spacing.sm, color: colors.text }} /> : null}
                    {blocked ? <Text style={{ color: colors.warning, fontSize: 12 }}>{blocked}</Text> : null}
                    <Chip label={params.button} disabled={busy || !!blocked || !!missing}
                      onPress={() => onUse(option.key, note, { target: params.target ? target : null, choice: params.choices ? choice : null, amount: range ? amountNumber : null })} />
                  </View>
                ) : null}
              </View>
            )}
          </ScrollView>
          <View style={{ marginTop: spacing.md }}><Chip label="CLOSE" tone="plain" onPress={onClose} /></View>
        </View>
        {toast}
      </View>
    </Modal>
  );
}
