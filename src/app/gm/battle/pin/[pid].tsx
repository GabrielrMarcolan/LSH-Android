import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useRequireSession } from '../../../../notify/useRequireSession';
import { useGmBattle } from '../../../../store/gmBattle';
import { pinEditBase, touchedPin, wholeOf } from '../../../../battle/gm';
import { GmBattleShell } from '../../../../battle/GmBattleShell';
import { Choices, LoadState, st } from '../../../../gm/Shell';
import { Button, Field } from '../../../../ui/kit';

export default function PinEditRoute() {
  const { pid } = useLocalSearchParams<{ pid: string }>();
  const signedIn = useRequireSession(`/gm/battle/pin/${pid}`);
  return signedIn ? <PinEditScreen /> : null;
}

function PinEditScreen() {
  const router = useRouter();
  const { pid: pidParam } = useLocalSearchParams<{ pid: string }>();
  const pid = Number(pidParam);
  const state = useGmBattle((s) => s.state);
  const form = useGmBattle((s) => s.pinForm);
  const sid = useGmBattle((s) => s.sid);
  const leaving = useRef(false);
  const pin = state?.pins.find((p: any) => Number(p.id) === pid) ?? null;
  const [loadError, setLoadError] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    if (useGmBattle.getState().sid === null) return;
    useGmBattle.getState().loadPinForm().then(() => setLoadError(null), (e) => setLoadError((e as Error)?.message || 'Could not load the form.'));
  }, []));
  // The pin is gone (deleted on the PC while this form is open): back to the board, whose Toast has the PC's text.
  useEffect(() => {
    if ((state !== null && !pin) || (sid === null && !leaving.current)) { if (!leaving.current) { leaving.current = true; router.back(); } }
  }, [state, pin, sid, router]);

  return (
    <GmBattleShell title={pin ? String(pin.name).slice(0, 22) : 'PIN'}>
      {!pin || form === null ? <LoadState loadError={loadError} retry={() => void useGmBattle.getState().loadPinForm().catch(() => {})} what="THE PIN" />
        : <EditForm key={pid} pid={pid} pin={pin} onDone={() => { leaving.current = true; router.back(); }} />}
    </GmBattleShell>
  );
}

function EditForm({ pid, pin, onDone }: { pid: number; pin: any; onDone: () => void }) {
  const form = useGmBattle((s) => s.pinForm)!;
  const base = useRef(pinEditBase(pin)).current;       // (what the form opened with: only a changed field is sent)
  const [hp, setHp] = useState(String(base.hp));
  const [maxHp, setMaxHp] = useState(String(base.max_hp));
  const [preset, setPreset] = useState(String(base.preset_initiative));
  const [speed, setSpeed] = useState(String(base.move_speed));
  const [hidden, setHidden] = useState(base.hidden);
  const [sheet, setSheet] = useState<number | null>(base.sheet_id);
  const [busy, setBusy] = useState(false);
  const nums = [wholeOf(hp), wholeOf(maxHp), wholeOf(preset), wholeOf(speed)];
  const valid = nums.every((n) => n !== null && n >= 0) && (nums[1] as number) >= 1;
  const linked = sheet !== null && sheet !== base.sheet_id;

  async function save() {
    if (!valid) return;
    const sent = touchedPin(base, {
      hp: nums[0] as number, max_hp: nums[1] as number, preset_initiative: nums[2] as number, move_speed: nums[3] as number, hidden, sheet_id: sheet,
    });
    if (Object.keys(sent).length === 0) { onDone(); return; }
    setBusy(true);
    try { await useGmBattle.getState().editPin(pid, sent); onDone(); } catch { /* the store shows the PC's text; a vanished pin closes this */ } finally { setBusy(false); }
  }

  return (
    <View>
      <Field label="HP" value={hp} onChangeText={setHp} />
      {linked ? <Text style={st.muted}>Linking a ficha: its VIDA becomes the HP.</Text> : null}
      <Field label={form.labels.max_hp.toUpperCase()} value={maxHp} onChangeText={setMaxHp} />
      <Field label={`${form.labels.preset.toUpperCase()} (0 = ${form.preset.zero_text})`} value={preset} onChangeText={setPreset} />
      <Field label="MOVE SPEED (BLOCKS)" value={speed} onChangeText={setSpeed} />
      <Choices<string> label="VISIBILITY" options={[{ value: 'no', label: 'VISIBLE' }, { value: 'yes', label: 'HIDDEN' }]} value={hidden ? 'yes' : 'no'} onPick={(x) => setHidden(x === 'yes')} />
      <Choices<number | null> label={form.labels.sheet.toUpperCase()} options={[{ value: null, label: form.labels.no_sheet }, ...form.sheets.map((s) => ({ value: s.id as number | null, label: s.label }))]} value={sheet} onPick={setSheet} />
      <Button label="SAVE" onPress={() => void save()} disabled={busy || !valid} />
    </View>
  );
}
