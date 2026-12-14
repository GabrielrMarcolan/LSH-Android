import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useRequireSession } from '../../notify/useRequireSession';
import { useGmBattle } from '../../store/gmBattle';
import type { CondField, CondValues, ConditionTypes } from '../../api/gmBattle';
import { fieldEnabled, touchedValues, wholeOf } from '../../battle/gm';
import { GmBattleShell } from '../../battle/GmBattleShell';
import { Choices, LoadState, st } from '../../gm/Shell';
import { Button, Field } from '../../ui/kit';

export default function ConditionTypeRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const signedIn = useRequireSession(id ? `/gm/condition-type?id=${id}` : '/gm/condition-type');
  return signedIn ? <ConditionTypeScreen /> : null;
}

function ConditionTypeScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const typeId = id ? Number(id) : null;
  const list = useGmBattle((s) => s.conditionList);
  const leaving = useRef(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const load = useCallback(() => {
    useGmBattle.getState().loadConditionTypes().then(() => setLoadError(null), (e) => setLoadError((e as Error)?.message || 'Could not load the condition.'));
  }, []);
  useFocusEffect(load);
  const item = typeId === null ? null : list?.types.find((t) => t.id === typeId) ?? null;
  // (deleted on the PC meanwhile: back to the list)
  useEffect(() => {
    if (list && typeId !== null && !item && !leaving.current) { leaving.current = true; router.back(); }
  }, [list, typeId, item, router]);

  return (
    <GmBattleShell title={typeId === null ? 'NEW CONDITION' : item?.name ?? 'CONDITION'}>
      {list === null ? <LoadState loadError={loadError} retry={load} what="THE CONDITION" />
        : typeId !== null && !item ? <Text style={st.muted}>LOADING THE CONDITION...</Text>
          : <TypeForm key={typeId ?? 'new'} list={list} typeId={typeId} base={item ? item.values : list.defaults} onSaved={() => { leaving.current = true; router.back(); }} />}
    </GmBattleShell>
  );
}

function TypeForm({ list, typeId, base, onSaved }: { list: ConditionTypes; typeId: number | null; base: CondValues; onSaved: () => void }) {
  const fields = list.form.fields;
  // (what the form opened with: an edit sends only what changed; an empty value starts at the field's default)
  const start = useRef(Object.fromEntries(fields.map((f) => [f.key, base[f.key] ?? f.default ?? (f.type === 'text' ? '' : base[f.key])]))).current as CondValues;
  const [v, setV] = useState<CondValues>({ ...start });
  const [busy, setBusy] = useState(false);
  const set = (key: string, value: any) => setV((x) => ({ ...x, [key]: value }));
  const bad = fields.filter((f) => f.type === 'int' && fieldEnabled(f, v) && !intOk(f, v[f.key]));
  const noName = !String(v.name ?? '').trim();

  async function save() {
    if (noName || bad.length) return;
    const edited: CondValues = { ...v, name: String(v.name).trim() };
    setBusy(true);
    try {
      if (typeId === null) {
        const { name, ...values } = edited;
        await useGmBattle.getState().saveConditionType(null, { name, values });
      } else {
        const body: { name?: string; values?: CondValues } = {};
        if (edited.name !== start.name) body.name = edited.name;
        const values = touchedValues(fields, start, edited);
        if (Object.keys(values).length) body.values = values;
        if (body.name !== undefined || body.values !== undefined) await useGmBattle.getState().saveConditionType(typeId, body);
      }
      onSaved();
    } catch { /* the PC's text is in the toast */ } finally { setBusy(false); }
  }

  return (
    <View>
      {fields.map((f) => <FormField key={f.key} field={f} value={v[f.key]} on={fieldEnabled(f, v)} onChange={(x) => set(f.key, x)} />)}
      <Button label={typeId === null ? 'CREATE' : 'SAVE'} onPress={() => void save()} disabled={busy || noName || bad.length > 0} />
    </View>
  );
}

const intOk = (f: CondField, value: unknown): boolean => {
  const n = typeof value === 'number' ? value : wholeOf(String(value ?? ''));
  return n !== null && n >= (f.min ?? 0) && n <= (f.max ?? 999999);
};

function FormField({ field: f, value, on, onChange }: { field: CondField; value: any; on: boolean; onChange: (v: any) => void }) {
  const dim = on ? null : { opacity: 0.4 };
  const label = f.label ? f.label.toUpperCase() : '';
  if (f.type === 'text') {
    return (
      <View style={dim} pointerEvents={on ? 'auto' : 'none'}>
        <Field label={label} value={String(value ?? '')} onChangeText={(t) => onChange(f.max ? t.slice(0, f.max) : t)} placeholder={f.placeholder} autoCapitalize={f.key === 'name' ? 'characters' : 'sentences'} />
      </View>
    );
  }
  if (f.type === 'int') {
    return (
      <View style={dim} pointerEvents={on ? 'auto' : 'none'}>
        <Field label={`${label}${f.suffix ?? ''}${f.zero_text ? ` (0 = ${f.zero_text})` : ''}`} value={String(value ?? '')}
          onChangeText={(t) => { const n = wholeOf(t); onChange(n === null ? t : n); }} />
        {f.tip ? <Text style={st.muted}>{f.tip}</Text> : null}
      </View>
    );
  }
  if (f.type === 'bool') {
    return (
      <View style={dim} pointerEvents={on ? 'auto' : 'none'}>
        <Choices<string> label={label} options={[{ value: 'no', label: 'NO' }, { value: 'yes', label: (f.text ?? 'YES').toUpperCase() }]} value={value ? 'yes' : 'no'} onPick={(x) => onChange(x === 'yes')} />
        {f.tip ? <Text style={st.muted}>{f.tip}</Text> : null}
      </View>
    );
  }
  return (
    <View style={dim} pointerEvents={on ? 'auto' : 'none'}>
      <Choices<string> label={label} options={(f.choices ?? []).map((c) => ({ value: c.key, label: c.label }))} value={String(value ?? '')} onPick={onChange} />
      {f.editable ? <Field label="OR TYPE DICE" value={String(value ?? '')} onChangeText={onChange} placeholder="1d20+2" /> : null}
      {f.tip ? <Text style={st.muted}>{f.tip}</Text> : null}
    </View>
  );
}
