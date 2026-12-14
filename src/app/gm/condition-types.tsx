import React, { useCallback, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useRequireSession } from '../../notify/useRequireSession';
import { useGmBattle } from '../../store/gmBattle';
import { GmBattleShell } from '../../battle/GmBattleShell';
import { LoadState, st } from '../../gm/Shell';
import { Button } from '../../ui/kit';

export default function ConditionTypesRoute() {
  const signedIn = useRequireSession('/gm/condition-types');
  return signedIn ? <ConditionTypesScreen /> : null;
}

function ConditionTypesScreen() {
  const router = useRouter();
  const list = useGmBattle((s) => s.conditionList);
  const [loadError, setLoadError] = useState<string | null>(null);
  const load = useCallback(() => {
    useGmBattle.getState().loadConditionTypes().then(() => setLoadError(null), (e) => setLoadError((e as Error)?.message || 'Could not load the conditions.'));
  }, []);
  useFocusEffect(load);

  function confirmDelete(id: number, name: string) {
    Alert.alert('DELETE CONDITION', `Delete ${name}?`, [
      { text: 'CANCEL', style: 'cancel' },
      { text: 'DELETE', style: 'destructive', onPress: () => { void useGmBattle.getState().deleteConditionType(id).catch(() => {}); } },
    ]);
  }

  return (
    <GmBattleShell title="CONDITION TYPES">
      <Button label="NEW CONDITION" onPress={() => router.push('/gm/condition-type' as any)} />
      {list === null ? <LoadState loadError={loadError} retry={load} what="THE CONDITIONS" />
        : list.types.length === 0 ? <Text style={st.muted}>No conditions of your own yet.</Text> : list.types.map((t) => (
          <View key={t.id} style={st.card}>
            <Pressable onPress={() => router.push(`/gm/condition-type?id=${t.id}` as any)} accessibilityRole="button">
              <Text style={st.name}>{t.name}</Text>
              <Text style={st.muted}>{t.summary || 'a marker'}</Text>
            </Pressable>
            <Button label="DELETE" kind="danger" onPress={() => confirmDelete(t.id, t.name)} />
          </View>
        ))}
    </GmBattleShell>
  );
}
