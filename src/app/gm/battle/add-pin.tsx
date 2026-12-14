import React, { useCallback, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useRequireSession } from '../../../notify/useRequireSession';
import { useGmBattle } from '../../../store/gmBattle';
import type { PinForm } from '../../../api/gmBattle';
import { addPinEnabled, addPinStart, pickSheet, wholeOf } from '../../../battle/gm';
import { GmBattleShell } from '../../../battle/GmBattleShell';
import { Choices, LoadState, st } from '../../../gm/Shell';
import { Button, Field } from '../../../ui/kit';

export default function AddPinRoute() {
  const signedIn = useRequireSession('/gm/battle/add-pin');
  return signedIn ? <AddPinScreen /> : null;
}

function AddPinScreen() {
  const router = useRouter();
  const sid = useGmBattle((s) => s.sid);
  const form = useGmBattle((s) => s.pinForm);
  const [loadError, setLoadError] = useState<string | null>(null);
  const leaving = useRef(false);

  const load = useCallback(() => {
    if (useGmBattle.getState().sid === null) { if (!leaving.current) { leaving.current = true; router.back(); } return; }
    useGmBattle.getState().loadPinForm().then(() => setLoadError(null), (e) => setLoadError((e as Error)?.message || 'Could not load the form.'));
  }, [router]);
  useFocusEffect(load);

  return (
    <GmBattleShell title="ADD PIN">
      {sid === null || form === null ? <LoadState loadError={loadError} retry={load} what="THE FORM" />
        : <PinFormView form={form} onDone={() => { leaving.current = true; router.back(); }} />}
    </GmBattleShell>
  );
}

function PinFormView({ form, onDone }: { form: PinForm; onDone: () => void }) {
  const [v, setV] = useState(() => addPinStart(form));
  const [hp, setHp] = useState(String(v.max_hp));
  const [preset, setPreset] = useState(String(v.preset_initiative));
  const [copies, setCopies] = useState(String(v.copies));
  const [busy, setBusy] = useState(false);
  const on = addPinEnabled(form, v);
  const L = form.labels;
  const hpN = wholeOf(hp);
  const presetN = wholeOf(preset);
  const copiesN = wholeOf(copies);
  const valid = hpN !== null && hpN >= form.max_hp.min && hpN <= form.max_hp.max
    && (!on.preset || (presetN !== null && presetN >= form.preset.min && presetN <= form.preset.max))
    && (!on.copies || (copiesN !== null && copiesN >= form.copies.min && copiesN <= form.copies.max));

  function pick(sheetId: number | null) {
    const next = pickSheet(form, v, form.sheets.find((s) => s.id === sheetId) ?? null);
    setV(next);
    setHp(String(next.max_hp));
    setCopies(String(next.copies));
  }
  async function save() {
    if (!valid) return;
    setBusy(true);
    try {
      await useGmBattle.getState().addPins({
        ...v, max_hp: hpN as number, preset_initiative: on.preset ? (presetN as number) : 0, copies: on.copies ? (copiesN as number) : 1,
        user_id: on.player ? v.user_id : null,
      });
      onDone();
    } catch { /* the store shows the PC's text */ } finally { setBusy(false); }
  }

  return (
    <View>
      <Choices label={L.kind.toUpperCase()} options={form.kinds.map((k) => ({ value: k, label: k }))} value={v.kind} onPick={(k) => setV({ ...v, kind: k })} />
      <Choices<number | null> label={L.sheet.toUpperCase()} options={[{ value: null, label: L.no_sheet }, ...form.sheets.map((s) => ({ value: s.id as number | null, label: s.label }))]} value={v.sheet_id} onPick={pick} />
      <Text style={st.muted}>{L.sheet_tip}</Text>
      <Field label={L.name.toUpperCase()} value={v.name} onChangeText={(name) => setV({ ...v, name })} autoCapitalize="words" />
      {on.player ? (
        <Choices<number | null> label={L.player.toUpperCase()} options={[{ value: null, label: L.no_player }, ...form.users.map((u) => ({ value: u.id as number | null, label: u.name }))]} value={v.user_id} onPick={(id) => setV({ ...v, user_id: id })} />
      ) : null}
      {on.maxHp ? <Field label={`${L.max_hp.toUpperCase()} (${form.max_hp.min}-${form.max_hp.max})`} value={hp} onChangeText={setHp} /> : <Text style={st.muted}>{`${L.max_hp}: ${hp} (the ficha's VIDA)`}</Text>}
      {on.preset ? <Field label={`${L.preset.toUpperCase()} (0 = ${form.preset.zero_text})`} value={preset} onChangeText={setPreset} /> : null}
      {on.copies ? (<><Field label={`${L.copies.toUpperCase()} (${form.copies.min}-${form.copies.max})`} value={copies} onChangeText={setCopies} /><Text style={st.muted}>{form.copies.tip}</Text></>) : null}
      <Choices<string> label={L.hidden.toUpperCase()} options={[{ value: 'no', label: 'VISIBLE' }, { value: 'yes', label: 'HIDDEN' }]} value={v.hidden ? 'yes' : 'no'} onPick={(x) => setV({ ...v, hidden: x === 'yes' })} />
      <Button label="ADD PIN" onPress={() => void save()} disabled={busy || !valid} />
    </View>
  );
}
