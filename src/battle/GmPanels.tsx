// The GM's pin tools on the board screen: the selected pin's card (vitals, conditions, the PC's menu actions, its dice or
// its NPC attacks) and the REQUESTS & REACTIONS panel. Everything shown comes from the PC's answers; the phone only
// words them and sends the GM's taps.
import React, { useEffect, useState } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGmBattle } from '../store/gmBattle';
import type { ConditionAdd, MenuItem, RequestRow } from '../api/gmBattle';
import { Chip } from './Panels';
import { FV_COLOR } from '../ficha/format';
import { Stepper } from '../ui/Stepper';
import { Field } from '../ui/kit';
import {
  CONDITION_COLOR, attackKeys, attackLabel, attributeLabel, conditionLines, fvBar, hpBar, turnLine, vitalsLine,
} from './format';
import {
  DELETE_PIN_QUESTION, bulkAmounts, menuActions, menuSignature, pinSignature, requestAmount, requestBody, submenu, wholeOf, type RequestLocal,
} from './gm';
import { colors, radius, spacing, type } from '../theme';

type Loose = { [key: string]: any };
const wrap = { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm } as const;
const label = { color: colors.muted, fontSize: type.caption } as const;
type Run = <T>(call: () => Promise<T>, after?: (r: T) => void) => Promise<boolean>;

// ------------------------------------------------------------------ pin card
export function PinPanel({ state, pin, busy, run }: { state: Loose; pin: Loose; busy: boolean; run: Run }) {
  const router = useRouter();
  const choices = useGmBattle((s) => s.conditionChoices);
  const attacks = useGmBattle((s) => s.attacks);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [other, setOther] = useState<number | null>(null);    // (the pin follow / carry is done with)
  const store = useGmBattle.getState;
  const pid = Number(pin.id);
  const rowSig = pinSignature(pin);
  const boardSig = menuSignature(state);
  const phase = state.session?.phase ?? '';
  const hasSheet = !!pin.sheet_id;
  const hp = hpBar(pin);
  const fv = fvBar(pin);
  const turn = state.session?.status === 'BATTLE' && state.session?.turn_pin_id === pin.id;
  const conditions: Loose[] = pin.conditions ?? [];
  const lines = conditionLines(pin);

  // The menu (and the attacks) follow the pin: a new pin, or a board version that changed this pin's row, reads them again; a failure shows in the Toast.
  useEffect(() => {
    let live = true;
    store().pinMenu(pid, other).then((items) => { if (live) setMenu(items); }, () => { /* in the toast */ });
    if (!hasSheet) store().loadAttacks(pid).catch(() => { /* in the toast */ });
    return () => { live = false; };
  }, [pid, rowSig, boardSig, hasSheet, other]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setOpen(null); setAdding(false); setOther(null); }, [pid]);

  const actions = menuActions(menu);
  const act = (item: MenuItem) => { if (item.key) void run(() => store().pinAction(pid, item.key as string, item.args)); };

  function confirmDelete() {
    Alert.alert('DELETE PIN', DELETE_PIN_QUESTION(String(pin.name)), [
      { text: 'CANCEL', style: 'cancel' },
      { text: 'DELETE', style: 'destructive', onPress: () => { void run(() => store().deletePin(pid)); } },
    ]);
  }

  return (
    <View style={{ gap: spacing.sm }}>
      <Text style={{ color: colors.accent, fontWeight: '700' }} numberOfLines={1}>
        {String(pin.name)}  //  {String(pin.kind)}{pin.hidden ? '  //  HIDDEN' : ''}{turn ? '  //  ITS TURN' : ''}
      </Text>
      <Text style={{ color: colors.text, fontSize: type.caption }}>{vitalsLine(pin, phase) || '-'}</Text>
      {hp ? <Bar fraction={hp.fraction} color={hp.color} /> : null}
      {fv !== null ? <Bar fraction={fv} color={FV_COLOR} /> : null}
      {turn && pin.actions ? <Text style={{ color: colors.accent, fontSize: type.caption }}>{turnLine(pin)}</Text> : null}
      {!turn && pin.move_left !== null && pin.move_left !== undefined && phase === 'BATTLE' ? (
        <Text style={{ color: colors.muted, fontSize: type.caption }}>👣 {pin.move_left} BLOCKS LEFT</Text>
      ) : null}

      {conditions.map((c, i) => (
        <View key={`${c.name}-${i}`} style={{ gap: spacing.xs }}>
          <Text style={{ color: CONDITION_COLOR, fontSize: type.caption }}>{lines[i]}</Text>
          <View style={wrap}>
            {c.custom?.save ? <Chip label="ROLL SAVE" tone="amber" disabled={busy} onPress={() => { void run(() => store().rollSave(pid, String(c.name))); }} /> : null}
            <Chip label="REMOVE" tone="red" disabled={busy} onPress={() => { void run(() => store().removeCondition(pid, String(c.name))); }} />
          </View>
        </View>
      ))}

      {(state.pins ?? []).length > 1 ? (
        <>
          <Text style={label}>FOLLOW / CARRY WITH</Text>
          <View style={wrap}>
            {(state.pins as Loose[]).filter((p) => p.id !== pin.id).map((p) => (
              <Chip key={p.id} label={String(p.name)} tone="plain" selected={other === p.id} onPress={() => setOther(other === p.id ? null : p.id)} />
            ))}
          </View>
        </>
      ) : null}
      <View style={wrap}>
        {actions.map((item, i) => (item.items !== undefined
          ? <Chip key={`m${i}`} label={`${item.label.replace(/^[^\p{L}\p{N}]+/u, '')} ${open === item.label ? '−' : '+'}`} tone="plain" disabled={busy || !item.enabled} selected={open === item.label} onPress={() => setOpen(open === item.label ? null : item.label)} />
          : <Chip key={`m${i}`} label={item.label} tone="plain" disabled={busy || !item.enabled} onPress={() => act(item)} />))}
      </View>
      {actions.filter((a) => a.items !== undefined && open === a.label).map((a) => (
        <SubMenu key={a.label} items={submenu(a)} busy={busy} onPick={act} />
      ))}

      {hasSheet && pin.fv !== null && pin.fv !== undefined ? (
        <View style={wrap}>
          <Chip label="VIDA −1" tone="plain" disabled={busy} onPress={() => { void run(() => store().adjustVitals(pid, -1, 0)); }} />
          <Chip label="VIDA +1" tone="plain" disabled={busy} onPress={() => { void run(() => store().adjustVitals(pid, 1, 0)); }} />
          <Chip label="FV −1" tone="plain" disabled={busy} onPress={() => { void run(() => store().adjustVitals(pid, 0, -1)); }} />
          <Chip label="FV +1" tone="plain" disabled={busy} onPress={() => { void run(() => store().adjustVitals(pid, 0, 1)); }} />
        </View>
      ) : null}

      <View style={wrap}>
        <Chip label={adding ? 'ADD CONDITION −' : 'ADD CONDITION +'} tone="amber" selected={adding} onPress={() => setAdding(!adding)} />
        <Chip label="EDIT" onPress={() => router.push(`/gm/battle/pin/${pid}` as any)} />
        <Chip label="DELETE" tone="red" disabled={busy} onPress={confirmDelete} />
      </View>
      {adding ? (
        <AddCondition pin={pin} pins={state.pins ?? []} choices={choices} busy={busy}
          onAdd={(body) => { void run(() => store().addCondition(pid, body), () => setAdding(false)); }} />
      ) : null}

      {hasSheet ? (
        <View style={{ gap: spacing.sm }}>
          <Text style={label}>ROLL</Text>
          <View style={wrap}>
            {Object.keys(pin.attribute_dice ?? {}).map((a) => (
              <Chip key={a} label={attributeLabel(a)} tone="plain" disabled={busy} onPress={() => { void run(() => store().rollPin(pid, a)); }} />
            ))}
            <Chip label="D20" tone="plain" disabled={busy} onPress={() => { void run(() => store().rollPin(pid, 'd20')); }} />
          </View>
          {attackKeys(pin).length ? <Text style={label}>ATTACK (then tap the target on the board)</Text> : null}
          <View style={wrap}>
            {attackKeys(pin).map((k) => (
              <Chip key={k} label={attackLabel(pin, k)} disabled={busy}
                onPress={() => { void store().startAim({ pin: pid, key: k, label: k, index: null, name: null }); }} />
            ))}
          </View>
        </View>
      ) : (
        <NpcAttacks pid={pid} busy={busy} run={run} list={attacks && attacks.pid === pid ? attacks : null} />
      )}
    </View>
  );
}

function Bar({ fraction, color }: { fraction: number; color: string }) {
  return (
    <View style={{ height: 6, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 3 }}>
      <View style={{ height: 6, width: `${Math.round(fraction * 100)}%`, backgroundColor: color, borderRadius: 3 }} />
    </View>
  );
}

function SubMenu({ items, busy, onPick }: { items: MenuItem[]; busy: boolean; onPick: (i: MenuItem) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <View style={{ gap: spacing.xs, paddingLeft: spacing.sm, borderLeftWidth: 1, borderColor: colors.line }}>
      {items.map((it, i) => (it.items !== undefined ? (
        <View key={i} style={{ gap: spacing.xs }}>
          <Chip label={`${it.label} ${open === it.label ? '−' : '+'}`} tone="plain" disabled={busy || !it.enabled} onPress={() => setOpen(open === it.label ? null : it.label)} />
          {open === it.label ? <SubMenu items={submenu(it)} busy={busy} onPick={onPick} /> : null}
        </View>
      ) : <Chip key={i} label={it.label} tone="plain" disabled={busy || !it.enabled} onPress={() => onPick(it)} />))}
    </View>
  );
}

// ------------------------------------------------------------------ add condition
function AddCondition({ pin, pins, choices, busy, onAdd }: {
  pin: Loose; pins: Loose[]; choices: { name: string; rounds: number | null; summary: string; tip: string; custom: boolean }[];
  busy: boolean; onAdd: (body: ConditionAdd) => void;
}) {
  const [name, setName] = useState<string | null>(null);
  const [rounds, setRounds] = useState(2);
  const [origin, setOrigin] = useState<'none' | 'pin' | 'text'>('none');
  const [by, setBy] = useState<number | null>(null);
  const [text, setText] = useState('');
  const choice = choices.find((c) => c.name === name) ?? null;
  function pick(c: { name: string; rounds: number | null }) { setName(c.name); setRounds(c.rounds ?? 0); }
  function add() {
    if (!choice) return;
    const body: ConditionAdd = { name: choice.name, rounds: rounds > 0 ? rounds : null };
    if (origin === 'pin' && by !== null) body.by = by;
    if (origin === 'text' && text.trim()) body.origem = text.trim();
    onAdd(body);
  }
  return (
    <View style={{ gap: spacing.sm, padding: spacing.sm, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md }}>
      <View style={wrap}>
        {choices.map((c) => <Chip key={c.name} label={c.name + (c.summary ? `  //  ${c.summary}` : '')} tone="amber" selected={name === c.name} onPress={() => pick(c)} />)}
      </View>
      {choice ? (
        <>
          {choice.tip ? <Text style={{ color: colors.muted, fontSize: type.caption }}>{choice.tip}</Text> : null}
          <Stepper label="ROUNDS" hint="0 = until it is removed" value={rounds} range={{ min: 0, max: 99 }} onChange={setRounds} />
          <Text style={label}>ORIGIN</Text>
          <View style={wrap}>
            <Chip label="NONE" tone="plain" selected={origin === 'none'} onPress={() => setOrigin('none')} />
            <Chip label="A PIN" tone="plain" selected={origin === 'pin'} onPress={() => setOrigin('pin')} />
            <Chip label="TEXT" tone="plain" selected={origin === 'text'} onPress={() => setOrigin('text')} />
          </View>
          {origin === 'pin' ? (
            <View style={wrap}>
              {pins.filter((p) => p.id !== pin.id).map((p) => <Chip key={p.id} label={String(p.name)} tone="plain" selected={by === p.id} onPress={() => setBy(p.id)} />)}
            </View>
          ) : null}
          {origin === 'text' ? <Field label="ORIGIN" value={text} onChangeText={setText} autoCapitalize="sentences" /> : null}
          <Chip label={`ADD ${choice.name}`} disabled={busy || (origin === 'pin' && by === null)} onPress={add} />
        </>
      ) : null}
    </View>
  );
}

// ------------------------------------------------------------------ NPC attacks
function NpcAttacks({ pid, busy, run, list }: {
  pid: number; busy: boolean; run: Run; list: ReturnType<typeof useGmBattle.getState>['attacks'];
}) {
  const router = useRouter();
  const aim = useGmBattle((s) => s.aim);
  const [menu, setMenu] = useState<number | null>(null);
  const store = useGmBattle.getState;
  function confirmDelete(index: number, name: string) {
    Alert.alert('DELETE ATTACK', `Delete ${name}?`, [
      { text: 'CANCEL', style: 'cancel' },
      { text: 'DELETE', style: 'destructive', onPress: () => { void run(() => store().deleteAttack(pid, index, name)).then(() => setMenu(null)); } },
    ]);
  }
  return (
    <View style={{ gap: spacing.sm }}>
      <Text style={label}>NPC ATTACKS (tap = aim, hold = edit)</Text>
      {list === null ? <Text style={{ color: colors.muted, fontSize: type.caption }}>Loading…</Text>
        : list.attacks.length === 0 ? <Text style={{ color: colors.muted, fontSize: type.caption }}>{list.empty_text}</Text>
          : list.attacks.map((a) => (
            <View key={a.index} style={{ gap: spacing.xs }}>
              <Chip label={a.text} selected={aim?.pin === pid && aim.index === a.index} disabled={busy || !a.enabled}
                onPress={() => { setMenu(null); void store().startAim({ pin: pid, key: `npc:${a.index}`, label: a.name, index: a.index, name: a.name }); }}
                onLongPress={() => setMenu(menu === a.index ? null : a.index)} />
              <Text style={{ color: colors.muted, fontSize: type.caption }}>{a.tip}</Text>
              {menu === a.index ? (
                <View style={wrap}>
                  <Chip label="EDIT" onPress={() => router.push(`/gm/battle/attack?pin=${pid}&index=${a.index}&name=${encodeURIComponent(a.name)}` as any)} />
                  <Chip label="DUPLICATE" onPress={() => router.push(`/gm/battle/attack?pin=${pid}&index=${a.index}&copy=1&name=${encodeURIComponent(a.name)}` as any)} />
                  <Chip label="DELETE" tone="red" disabled={busy} onPress={() => confirmDelete(a.index, a.name)} />
                  <Chip label="CLOSE" tone="plain" onPress={() => setMenu(null)} />
                </View>
              ) : null}
            </View>
          ))}
      {list === null || list.attacks.length < list.form.max_attacks
        ? <Chip label="+ NEW ATTACK" onPress={() => router.push(`/gm/battle/attack?pin=${pid}` as any)} /> : null}
    </View>
  );
}

// ------------------------------------------------------------------ requests & reactions
export function RequestsPanel({ rows, bulk, busy, run }: {
  rows: RequestRow[]; bulk: { enabled: boolean; accept_label: string; deny_label: string } | null; busy: boolean; run: Run;
}) {
  const [locals, setLocals] = useState<Record<number, RequestLocal | undefined>>({});
  const store = useGmBattle.getState;
  const patch = (id: number, p: RequestLocal) => setLocals((l) => ({ ...l, [id]: { ...l[id], ...p } }));
  if (rows.length === 0) return <Text style={{ color: colors.muted, fontSize: type.caption }}>No requests or reactions waiting.</Text>;
  return (
    <View style={{ gap: spacing.md }}>
      {bulk?.enabled ? (
        <View style={wrap}>
          <Chip label={bulk.accept_label} disabled={busy} onPress={() => { void run(() => store().resolveAll(rows.map((r) => r.id), true, bulkAmounts(rows, locals))); }} />
          <Chip label={bulk.deny_label} tone="red" disabled={busy} onPress={() => { void run(() => store().resolveAll(rows.map((r) => r.id), false, {})); }} />
        </View>
      ) : null}
      {rows.map((r) => (
        <RequestCard key={r.id} row={r} local={locals[r.id]} busy={busy} onChange={(p) => patch(r.id, p)}
          onResolve={(accept) => { void run(() => store().resolveRequest(r.id, requestBody(r, locals[r.id], accept))); }} />
      ))}
    </View>
  );
}

function NumBox({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <TextInput value={String(value)} keyboardType="number-pad" onChangeText={(t) => { const n = wholeOf(t.replace(/[^0-9]/g, '') || '0'); if (n !== null) onChange(n); }}
      style={{ minWidth: 70, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: spacing.sm, color: colors.text, }} />
  );
}

function RequestCard({ row, local, busy, onChange, onResolve }: {
  row: RequestRow; local?: RequestLocal; busy: boolean; onChange: (p: RequestLocal) => void; onResolve: (accept: boolean) => void;
}) {
  const picker = row.picker;
  const choice = local?.choice ?? 'NENHUMA';
  const enabled = new Set(picker?.perk_enabled[choice] ?? []);
  const ticks = local?.perks ?? [];
  return (
    <View style={{ gap: spacing.sm, padding: spacing.sm, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, backgroundColor: colors.card }}>
      {row.lines.map((l, i) => <Text key={i} style={{ color: i === 0 ? colors.text : colors.muted, fontSize: type.caption, fontWeight: i === 0 ? '700' : '400' }}>{l}</Text>)}
      {row.amount_editable ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Text style={label}>AMOUNT</Text>
          <NumBox value={requestAmount(row, local)} onChange={(n) => onChange({ amount: n })} />
        </View>
      ) : null}
      {picker ? (
        <View style={{ gap: spacing.sm }}>
          <Text style={label}>REACTION</Text>
          <View style={wrap}>
            {picker.options.map((o) => <Chip key={o.key} label={o.label} tone="plain" selected={choice === o.key} onPress={() => onChange({ choice: o.key })} />)}
          </View>
          {choice === 'CONTRA' && picker.dice.length ? (
            <>
              <Text style={label}>{picker.dice_tip.toUpperCase()}</Text>
              <View style={wrap}>
                {picker.dice.map((d) => <Chip key={d} label={d} tone="plain" selected={(local?.dice ?? picker.dice[0]) === d} onPress={() => onChange({ dice: d })} />)}
              </View>
            </>
          ) : null}
          {choice === 'CONTRA' && !picker.dice.length && picker.takes_amount ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Text style={label}>{picker.amount_tip.toUpperCase()}</Text>
              <NumBox value={local?.counter ?? 0} onChange={(n) => onChange({ counter: n })} />
            </View>
          ) : null}
          {picker.perks.map((p) => {
            const on = ticks.includes(p.key) && enabled.has(p.key);
            return (
              <Chip key={p.key} tone="plain" selected={on} disabled={!enabled.has(p.key)} label={`${on ? '☑' : '☐'} ${p.label}`}
                onPress={() => onChange({ perks: on ? ticks.filter((k) => k !== p.key) : [...ticks, p.key] })} />
            );
          })}
        </View>
      ) : null}
      <View style={wrap}>
        <Chip label={row.accept_label} disabled={busy} onPress={() => onResolve(true)} />
        <Chip label={row.deny_label} tone="red" disabled={busy} onPress={() => onResolve(false)} />
      </View>
    </View>
  );
}
