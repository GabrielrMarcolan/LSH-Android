import React, { useCallback, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useRequireSession } from '../../notify/useRequireSession';
import { useGmBattle } from '../../store/gmBattle';
import type { TerrainForm, TerrainType } from '../../api/gmBattle';
import { swatchList } from '../../battle/gm';
import { GmBattleShell } from '../../battle/GmBattleShell';
import { LoadState, st } from '../../gm/Shell';
import { Button, Field } from '../../ui/kit';
import { colors, radius, spacing } from '../../theme';

export default function TerrainTypesRoute() {
  const signedIn = useRequireSession('/gm/terrain-types');
  return signedIn ? <TerrainTypesScreen /> : null;
}

function TerrainTypesScreen() {
  const list = useGmBattle((s) => s.terrainList);
  const [loadError, setLoadError] = useState<string | null>(null);
  const load = useCallback(() => {
    useGmBattle.getState().loadTerrainTypes().then(() => setLoadError(null), (e) => setLoadError((e as Error)?.message || 'Could not load the terrain types.'));
  }, []);
  useFocusEffect(load);
  return (
    <GmBattleShell title="TERRAIN TYPES">
      {list === null ? <LoadState loadError={loadError} retry={load} what="THE TERRAIN TYPES" /> : <Editor types={list.types} form={list.form} />}
    </GmBattleShell>
  );
}

function Editor({ types, form }: { types: TerrainType[]; form: TerrainForm }) {
  const [selected, setSelected] = useState<number | null>(null);
  const current = types.find((t) => t.id === selected) ?? null;
  const [name, setName] = useState('');
  const [color, setColor] = useState(form.color.default.toLowerCase());
  const [busy, setBusy] = useState(false);

  function choose(t: TerrainType | null) {
    setSelected(t ? t.id : null);
    setName(t ? t.name : '');
    setColor((t ? t.color : form.color.default).toLowerCase());
  }
  async function save() {
    if (!name.trim()) return;
    setBusy(true);
    try {
      // (an edit sends only what changed; the server keeps the rest)
      const sent: { name?: string; color?: string } = {};
      if (!current || name.trim() !== current.name) sent.name = name.trim();
      if (!current || color.toLowerCase() !== current.color.toLowerCase()) sent.color = color;
      if (current && Object.keys(sent).length === 0) return;
      await useGmBattle.getState().saveTerrain(current ? current.id : null, sent);
      choose(null);
    } catch { /* the PC's text is in the toast */ } finally { setBusy(false); }
  }
  function confirmDelete() {
    if (!current) return;
    Alert.alert('DELETE TERRAIN', `Delete ${current.name}? ${form.tips?.delete ?? ''}`, [
      { text: 'CANCEL', style: 'cancel' },
      { text: 'DELETE', style: 'destructive', onPress: () => { void useGmBattle.getState().deleteTerrain(current.id).then(() => choose(null), () => {}); } },
    ]);
  }

  return (
    <View>
      <Text style={st.muted}>{form.intro}</Text>
      {types.length === 0 ? <Text style={st.muted}>No terrain types yet.</Text> : types.map((t) => (
        <Pressable key={t.id} onPress={() => choose(selected === t.id ? null : t)} accessibilityRole="button" accessibilityState={{ selected: selected === t.id }}>
          <View style={[st.card, { flexDirection: 'row', alignItems: 'center', gap: spacing.md }, { borderWidth: 1, borderColor: selected === t.id ? colors.accent : 'transparent' }]}>
            <View style={{ width: 22, height: 22, borderRadius: 6, backgroundColor: t.color, borderWidth: 1, borderColor: colors.line }} />
            <Text style={{ color: colors.text }}>{t.name}</Text>
          </View>
        </Pressable>
      ))}
      <Text style={st.head}>{current ? `EDIT ${current.name}` : 'NEW TERRAIN'}</Text>
      <Field label="NAME" value={name} onChangeText={(v) => setName(v.slice(0, form.name.max))} placeholder={form.name.placeholder} autoCapitalize="characters" />
      <Text style={st.label}>{form.color.title.toUpperCase()}</Text>
      <View style={[st.chips, { marginBottom: spacing.md }]}>
        {swatchList(form.color.default).map((c) => (
          <Pressable key={c} onPress={() => setColor(c)} accessibilityRole="radio" accessibilityLabel={c} accessibilityState={{ selected: color === c }}>
            <View style={{ width: 36, height: 36, borderRadius: radius.sm, backgroundColor: c, borderWidth: color === c ? 3 : 1, borderColor: color === c ? colors.text : colors.line }} />
          </Pressable>
        ))}
      </View>
      <Button label={current ? 'SAVE' : 'ADD'} onPress={() => void save()} disabled={busy || !name.trim()} />
      {current ? <Button label="NEW" kind="plain" onPress={() => choose(null)} /> : null}
      {current ? <Button label="DELETE" kind="danger" onPress={confirmDelete} disabled={busy} /> : null}
    </View>
  );
}
