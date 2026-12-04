import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useRequireSession } from '../notify/useRequireSession';
import { RESET_CODE, useResources } from '../store/resources';
import type { StorageRow } from '../api/resources';
import { QuantityAsk } from '../inventory/QuantityAsk';
import {
  STORAGE_EMPTY, STORAGE_HINT, fichaLabel, needsQuantity, pickedFicha, resultText, storageDetails, storageFichas, storageTitle,
} from '../inventory/format';
import { Toast } from '../ui/Toast';
import { ItemIcon } from '../ui/ItemIcon';
import { rowIconKey } from '../ui/icons';
import { Body, Button, Muted, Row, Screen, Title } from '../ui/kit';
import { colors, font, spacing } from '../theme';

export default function StorageRoute() {
  const signedIn = useRequireSession('/storage');
  return signedIn ? <StorageScreen /> : null;
}

function StorageScreen() {
  const router = useRouter();
  const storage = useResources((s) => s.storage);
  const error = useResources((s) => s.error);
  const loadError = useResources((s) => s.loadErrors.storage);
  const [notice, setNotice] = useState('');
  const [fail, setFail] = useState('');
  const [picked, setPicked] = useState<number | null>(null);
  const [asking, setAsking] = useState<{ row: StorageRow; shared: boolean } | null>(null);

  useFocusEffect(useCallback(() => {
    void useResources.getState().loadStorage();
    // out of focus: a `resources` event no longer re-reads the STORAGE (focus reloads it)
    return () => useResources.getState().release(['storage']);
  }, []));
  useEffect(() => () => { useResources.getState().clearError(); }, []);

  // the fichas come with the STORAGE (the PC's picker); null = not here yet
  const fichas = storageFichas(storage);
  const target = pickedFicha(fichas ?? [], picked);

  async function take(row: StorageRow, quantity: number) {
    if (!target) return;
    setNotice('');
    setFail('');
    useResources.getState().clearError();
    try {
      setNotice(resultText(await useResources.getState().take(row.id, target.id, quantity)));
    } catch (e) {
      if ((e as { code?: string }).code === RESET_CODE) return;
      if (!useResources.getState().error) setFail((e as { message?: string }).message || 'Could not do that.');
    }
  }

  function onTake(row: StorageRow, shared: boolean) {
    if (needsQuantity(row)) setAsking({ row, shared });
    else void take(row, 1);
  }

  const toast = <Toast error={fail || error} notice={notice} onDismiss={() => { setNotice(''); setFail(''); useResources.getState().clearError(); }} />;

  const header = (
    <Row style={{ justifyContent: 'space-between' }}>
      <Title>STORAGE</Title>
      <Pressable onPress={() => router.back()} accessibilityRole="button"><Text style={{ color: colors.muted, fontFamily: font.mono }}>BACK</Text></Pressable>
    </Row>
  );

  const renderRows = (rows: StorageRow[], shared: boolean) => {
    if (!rows.length) return <Muted>{shared ? STORAGE_EMPTY.shared : STORAGE_EMPTY.mine}</Muted>;
    return (
      <>
        {rows.map((r) => (
          <View key={r.id} style={{ borderBottomWidth: 1, borderBottomColor: colors.line, paddingVertical: spacing.sm }}>
            <Row>
              <View style={{ marginRight: spacing.sm }}><ItemIcon iconKey={rowIconKey(r)} category={r.icon_category} size={32} /></View>
              <Text style={{ color: colors.text, fontWeight: '700', flex: 1 }}>{storageTitle(r)}</Text>
            </Row>
            <Muted>{storageDetails(r, shared)}</Muted>
            <Button label="TAKE ▸" onPress={() => onTake(r, shared)} disabled={!target} />
            {asking && asking.row.id === r.id && asking.shared === shared ? (
              <QuantityAsk
                name={r.name} verb="take" max={Number(r.quantity)} initial={Number(r.quantity)} okLabel="TAKE"
                onOk={(n) => { setAsking(null); void take(r, n); }} onCancel={() => setAsking(null)}
              />
            ) : null}
          </View>
        ))}
      </>
    );
  };

  if (!storage) {
    return (
      <View style={{ flex: 1 }}>
        <Screen>
          {header}
          {loadError ? (
            <>
              <Text style={{ color: colors.error, marginBottom: spacing.sm }}>{loadError}</Text>
              <Button label="RETRY" onPress={() => void useResources.getState().loadStorage()} />
            </>
          ) : <Muted>LOADING THE STORAGE...</Muted>}
        </Screen>
        {toast}
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        {header}
        <Muted>{STORAGE_HINT}</Muted>
        <Text style={{ color: colors.muted, fontFamily: font.mono, marginTop: spacing.md, marginBottom: spacing.xs }}>FICHA (TAKE puts the item in its INVENTÁRIO)</Text>
        {fichas === null ? <Muted>LOADING...</Muted> : fichas.length === 0 ? <Body>{'NO FICHA LINKED (PREFERENCES > LINK DISCORD)'}</Body> : fichas.map((f) => (
          <Pressable key={f.id} onPress={() => setPicked(f.id)} accessibilityRole="radio" accessibilityState={{ selected: f.id === target?.id }}>
            <Text style={{ color: f.id === target?.id ? colors.green : colors.text, fontFamily: font.mono, paddingVertical: spacing.xs }}>
              {`${f.id === target?.id ? '◉' : '○'} ${fichaLabel(f)}`}
            </Text>
          </Pressable>
        ))}
        {loadError ? <Text style={{ color: colors.error, marginTop: spacing.sm }}>{loadError}</Text> : null}

        <Text style={{ color: colors.green, fontFamily: font.mono, fontWeight: '700', marginTop: spacing.lg, marginBottom: spacing.sm }}>MY STORAGE</Text>
        {renderRows(storage.mine, false)}
        <Text style={{ color: colors.green, fontFamily: font.mono, fontWeight: '700', marginTop: spacing.lg, marginBottom: spacing.sm }}>SHARED STORAGE</Text>
        {renderRows(storage.shared, true)}
        <View style={{ height: 120 }} />
      </Screen>
      {toast}
    </View>
  );
}
