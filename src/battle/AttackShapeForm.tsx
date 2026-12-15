import React, { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import * as api from '../api/attackForm';
import type { AttackShape, ShapeForm } from '../api/attackForm';
import { Choices, st } from '../gm/Shell';
import { Button } from '../ui/kit';
import { Stepper } from '../ui/Stepper';
import { applyKind, choiceLabel, firstSpec, kindOf, shapeOrNull, startsOnAll, visibleFields } from './attackShape';

/** The attack shape editor (NPC attack form, ficha die editor). Controlled: `value` null = not an attack, and
 *  that is what is saved (`ataque: null`). The fields, presets, ranges and hints all come from the server. */
export function AttackShapeForm({ value, onChange }: { value: AttackShape | null; onChange: (v: AttackShape | null) => void }) {
  const [form, setForm] = useState<ShapeForm | null>(null);
  const [error, setError] = useState('');
  const [all, setAll] = useState<boolean | null>(null);
  const load = () => {
    setError('');
    api.attackForm().then(setForm, (e) => setError((e as Error)?.message || 'Could not load the attack form.'));
  };
  useEffect(load, []);
  const spec = shapeOrNull(value);
  const showAll = all ?? (form ? startsOnAll(form, spec) : false);
  const fields = useMemo(() => (form && spec ? visibleFields(form, spec, showAll) : []), [form, spec, showAll]);

  if (!form) {
    return error ? (
      <View><Text style={st.error}>{error}</Text><Button label="RETRY" kind="plain" onPress={load} /></View>
    ) : <Text style={st.muted}>LOADING THE ATTACK FORM...</Text>;
  }
  const set = (p: AttackShape) => onChange({ ...(spec as AttackShape), ...p });
  const kind = spec ? kindOf(form, spec) : undefined;
  return (
    <View>
      <Text style={st.label}>ATTACK</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Button label="ON" kind={spec ? 'primary' : 'plain'} onPress={() => { if (!spec) onChange(firstSpec(form)); }} /></View>
        <View style={{ flex: 1 }}><Button label="OFF" kind={spec ? 'plain' : 'primary'} onPress={() => onChange(null)} /></View>
      </View>
      {!spec ? <Text style={st.muted}>Not an attack: rolls against any target.</Text> : (
        <View>
          <Choices label="TYPE" options={form.kinds.map((k) => ({ value: k.key, label: k.label }))} value={String(spec.tipo ?? '')} onPick={(k) => onChange(applyKind(form, k))} />
          {kind ? <Text style={st.muted}>{kind.hint}</Text> : null}
          <Button label={showAll ? 'ALL OPTIONS: ON' : 'ALL OPTIONS: OFF'} kind="plain" onPress={() => setAll(!showAll)} />
          {fields.map((f) => f.kind === 'choice' ? (
            <View key={f.key}>
              <Choices label={f.label} options={f.choices.map((c) => ({ value: c.key, label: choiceLabel(c.key, c.label) }))} value={String(spec[f.key] ?? '')} onPick={(v) => set({ [f.key]: v })} />
              {f.tip ? <Text style={st.muted}>{f.tip}</Text> : null}
            </View>
          ) : (
            <Stepper key={f.key} label={f.label} hint={f.tip} value={Number(spec[f.key] ?? f.min)} step={f.step}
              range={{ min: f.min, max: f.max }} onChange={(v) => set({ [f.key]: v })} />
          ))}
        </View>
      )}
    </View>
  );
}
