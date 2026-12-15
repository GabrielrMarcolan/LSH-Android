import React, { useCallback, useEffect } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useRequireSession } from '../../notify/useRequireSession';
import { useGmCatalog } from '../../store/gmCatalog';
import { deleteTypeQuestion } from '../../gm/format';
import { GmShell, LoadState, st } from '../../gm/Shell';
import { Button } from '../../ui/kit';

export default function ItemTypesRoute() {
  const signedIn = useRequireSession('/gm/item-types');
  return signedIn ? <ItemTypesScreen /> : null;
}

function ItemTypesScreen() {
  const router = useRouter();
  const types = useGmCatalog((s) => s.itemTypes);
  const loadError = useGmCatalog((s) => s.loadError);

  useFocusEffect(useCallback(() => {
    void useGmCatalog.getState().loadItemTypes();
    useGmCatalog.getState().watch('itemTypes', true);
    return () => useGmCatalog.getState().watch('itemTypes', false);
  }, []));
  useEffect(() => () => { useGmCatalog.getState().clearError(); }, []);

  function confirmDelete(id: number, name: string) {
    Alert.alert('DELETE', deleteTypeQuestion(name), [
      { text: 'CANCEL', style: 'cancel' },
      { text: 'DELETE', style: 'destructive', onPress: () => { void useGmCatalog.getState().deleteType(id).catch(() => {}); } },
    ]);
  }

  return (
    <GmShell title="ITEM TYPES">
      <Button label="NEW ITEM" onPress={() => router.push('/gm/item-type' as any)} />
      {types === null ? <LoadState loadError={loadError} retry={() => void useGmCatalog.getState().loadItemTypes()} what="THE ITEM CATALOG" />
        : types.length === 0 ? <Text style={st.muted}>No items.</Text> : types.map((t) => (
          <View key={t.id} style={[st.card, !t.active && { opacity: 0.55 }]}>
            <Pressable onPress={() => router.push(`/gm/item-type?id=${t.id}` as any)} accessibilityRole="button">
              <Text style={st.name}>{t.name}</Text>
              <Text style={st.muted}>{`${t.kind_label ?? t.kind}${t.text ? `  ·  ${t.text}` : ''}${t.active ? '' : '  ·  INACTIVE'}`}</Text>
              <Text style={st.muted}>{`OWNED ${t.owned ?? 0}${t.arsenal?.length ? `  ·  SOLD AS ${t.arsenal.join(', ')}` : ''}`}</Text>
            </Pressable>
            <Button label="DELETE" kind="danger" onPress={() => confirmDelete(t.id, t.name)} />
          </View>
        ))}
    </GmShell>
  );
}
