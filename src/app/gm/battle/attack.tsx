import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useRequireSession } from '../../../notify/useRequireSession';
import { useGmBattle } from '../../../store/gmBattle';
import type { AttackForm } from '../../../api/gmBattle';
import { attackEntry, attackFields, attackFormStart, duplicateName } from '../../../battle/gm';
import { GmBattleShell } from '../../../battle/GmBattleShell';
import { Choices, LoadState, st } from '../../../gm/Shell';
import { Button, Field } from '../../../ui/kit';
import { AttackShapeForm } from '../../../battle/AttackShapeForm';
import { shapeOrNull } from '../../../battle/attackShape';
import type { AttackShape } from '../../../api/attackForm';

export default function AttackRoute() {
  const { pin, index, copy, name } = useLocalSearchParams<{ pin: string; index?: string; copy?: string; name?: string }>();
  const signedIn = useRequireSession(`/gm/battle/attack?pin=${pin}${index ? `&index=${index}` : ''}${copy ? '&copy=1' : ''}${name ? `&name=${encodeURIComponent(name)}` : ''}`);
  return signedIn ? <AttackScreen /> : null;
}

function AttackScreen() {
  const router = useRouter();
  const { pin: pinParam, index: indexParam, copy: copyParam, name: nameParam } = useLocalSearchParams<{ pin: string; index?: string; copy?: string; name?: string }>();
  const pid = Number(pinParam);
  const index = indexParam === undefined ? null : Number(indexParam);
  const copy = copyParam === '1';
  const state = useGmBattle((s) => s.state);
  const list = useGmBattle((s) => s.attacks);
  const leaving = useRef(false);
  const pin = state?.pins.find((p: any) => Number(p.id) === pid) ?? null;
  const [loadError, setLoadError] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    if (useGmBattle.getState().sid === null) return;
    useGmBattle.getState().loadAttacks(pid).then(() => setLoadError(null), (e) => setLoadError((e as Error)?.message || 'Could not load the attacks.'));
  }, [pid]));
  useEffect(() => {
    if (!leaving.current && (state === null || !pin)) { leaving.current = true; router.back(); }
  }, [state, pin, router]);

  // (the attack must still be the one the GM tapped: same name at that index, else it changed on the PC)
  const stored = index === null ? null : attackFormStart(pin?.npc_attacks?.[index] ?? null, nameParam ?? null);
  return (
    <GmBattleShell title={index === null ? 'NEW ATTACK' : copy ? 'DUPLICATE ATTACK' : 'EDIT ATTACK'}>
      {!pin || !list || list.pid !== pid ? <LoadState loadError={loadError} retry={() => void useGmBattle.getState().loadAttacks(pid).catch(() => {})} what="THE ATTACK" />
        : index !== null && !stored ? <Text style={st.muted}>That attack changed on the PC. Reopen the pin.</Text>
          : <Form key={`${pid}-${index}-${copy}`} pid={pid} index={index} copy={copy} form={list.form} stored={stored}
            onDone={() => { leaving.current = true; router.back(); }} />}
    </GmBattleShell>
  );
}

function Form({ pid, index, copy, form, stored, onDone }: {
  pid: number; index: number | null; copy: boolean; form: AttackForm; stored: any | null; onDone: () => void;
}) {
  // (captured once when the form opens: a later change of the board never moves the name sent as `expected_name`)
  const opened = useRef(stored).current;
  const start = useRef((() => { const f = attackFields(opened, { categoria: form.categoria.default }); if (copy) f.name = duplicateName(f.name); return f; })()).current;
  const expected = useRef(String(opened?.nome ?? '')).current;
  const [v, setV] = useState({ ...start });
  const [busy, setBusy] = useState(false);
  const [ataque, setAtaque] = useState<AttackShape | null>(shapeOrNull(opened?.ataque));
  const set = (p: Partial<typeof v>) => setV({ ...v, ...p });

  async function save() {
    if (!v.name.trim()) return;
    setBusy(true);
    const entry = attackEntry(v, ataque);
    try {
      if (index === null) await useGmBattle.getState().addAttack(pid, entry);
      else await useGmBattle.getState().editAttack(pid, index, entry, expected, copy);
      onDone();
    } catch { /* the store shows the PC's text and reads the attacks again */ } finally { setBusy(false); }
  }

  return (
    <View>
      <Field label={form.name.label} value={v.name} onChangeText={(name) => set({ name: name.slice(0, form.name.max) })} placeholder={form.name.placeholder} autoCapitalize="words" />
      <Field label={form.acerto.label} value={v.acerto} onChangeText={(acerto) => set({ acerto })} placeholder={form.acerto.placeholder} />
      <Text style={st.muted}>{form.acerto.tip}</Text>
      <Field label={form.dano.label} value={v.dano} onChangeText={(dano) => set({ dano })} placeholder={form.dano.placeholder} />
      <Choices label={form.categoria.label} options={form.categoria.choices.map((c) => ({ value: c.key, label: c.label }))} value={v.categoria} onPick={(categoria) => set({ categoria })} />
      <Text style={st.muted}>{form.categoria.tip}</Text>
      <Field label={form.condicao.label} value={v.on_hit} onChangeText={(on_hit) => set({ on_hit })} placeholder={form.condicao.placeholder} autoCapitalize="characters" />
      <Text style={st.muted}>{form.condicao.tip}</Text>
      <Text style={st.label}>{form.ataque.label}</Text>
      <AttackShapeForm value={ataque} onChange={setAtaque} />
      <Button label={index === null ? 'ADD ATTACK' : copy ? 'DUPLICATE' : 'SAVE'} onPress={() => void save()} disabled={busy || !v.name.trim()} />
    </View>
  );
}
