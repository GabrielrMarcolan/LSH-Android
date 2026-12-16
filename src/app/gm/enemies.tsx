import React, { useCallback, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useRequireSession } from '../../notify/useRequireSession';
import { useGmCampaign } from '../../store/gmCampaign';
import type { Enemy, EnemyData } from '../../api/gmCampaign';
import { CampaignShell } from '../../gm/CampaignShell';
import { Choices, LoadState, st } from '../../gm/Shell';
import { Button, Field } from '../../ui/kit';
import { colors, spacing } from '../../theme';

export default function EnemiesRoute() {
  const signedIn = useRequireSession('/gm/enemies');
  return signedIn ? <EnemiesScreen /> : null;
}

function EnemiesScreen() {
  const data = useGmCampaign((s) => s.enemies);
  const [loadError, setLoadError] = useState<string | null>(null);
  const load = useCallback(() => {
    useGmCampaign.getState().loadEnemies().then(() => setLoadError(null), (e) => setLoadError((e as Error)?.message || 'Could not load the enemy register.'));
  }, []);
  useFocusEffect(load);
  return (
    <CampaignShell title="ENEMY REGISTER">
      {data === null ? <LoadState loadError={loadError} retry={load} what="THE ENEMY REGISTER" /> : <Register data={data} />}
    </CampaignShell>
  );
}

function Register({ data }: { data: EnemyData }) {
  const [selected, setSelected] = useState<number | null>(null);
  const current = data.enemies.find((e) => e.id === selected) ?? null;
  const [name, setName] = useState('');
  const [category, setCategory] = useState(data.categories[0] ?? '');
  const [equipment, setEquipment] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  function choose(e: Enemy | null) {
    setSelected(e ? e.id : null);
    setName(e ? e.name : '');
    setCategory(e ? e.category : data.categories[0] ?? '');
    setEquipment(e ? e.equipment : '');
    setNotes(e ? e.notes : '');
  }
  async function save() {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await useGmCampaign.getState().saveEnemy({ name: name.trim(), category, equipment, notes });
      choose(null);
    } catch { /* the PC's text is in the toast */ } finally { setBusy(false); }
  }
  function confirmDelete() {
    if (!current) return;
    Alert.alert('DELETE ENEMY', 'Delete this registry entry?', [
      { text: 'CANCEL', style: 'cancel' },
      { text: 'DELETE', style: 'destructive', onPress: () => { void useGmCampaign.getState().deleteEnemy(current.id).then(() => choose(null), () => choose(null)); } },
    ]);
  }

  return (
    <View>
      {data.enemies.length === 0 ? <Text style={st.muted}>No enemies registered.</Text> : data.enemies.map((e) => (
        <Pressable key={e.id} onPress={() => choose(selected === e.id ? null : e)} accessibilityRole="button" accessibilityState={{ selected: selected === e.id }}>
          <View style={[st.card, selected === e.id && { borderColor: colors.accent }]}>
            <Text style={{ color: colors.text }}>{e.name} <Text style={st.muted}>// {e.category}</Text></Text>
          </View>
        </Pressable>
      ))}
      <Text style={st.head}>{current ? `EDIT ${current.name}` : 'NEW ENEMY'}</Text>
      {/* (the register keys an enemy by its name: a new name is a new entry, the same name updates it) */}
      {current ? <Text style={[st.label, { marginBottom: spacing.md }]}>{`NAME: ${current.name}`}</Text>
        : <Field label="NAME" value={name} onChangeText={setName} autoCapitalize="words" />}
      <Choices label="CATEGORY" options={data.categories.map((c) => ({ value: c, label: c }))} value={category} onPick={setCategory} />
      <Field label="EQUIPMENT" value={equipment} onChangeText={setEquipment} autoCapitalize="sentences" />
      <Field label="NOTES" value={notes} onChangeText={setNotes} autoCapitalize="sentences" multiline />
      <Button label={current ? 'SAVE' : 'ADD'} onPress={() => void save()} disabled={busy || !name.trim()} />
      {current ? <Button label="NEW" kind="plain" onPress={() => choose(null)} /> : null}
      {current ? <Button label="DELETE" kind="danger" onPress={confirmDelete} disabled={busy} /> : null}
    </View>
  );
}
