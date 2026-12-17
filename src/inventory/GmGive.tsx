import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useGmCatalog } from '../store/gmCatalog';
import { parseWhole } from '../gm/format';
import { Button, Card, Field, Row, SectionLabel } from '../ui/kit';
import { colors, spacing, type } from '../theme';

/** GIVE ITEM (admins): type from the item catalog, quantity and source. The server's refusal shows in the toast. */
export function GmGive({ sid, onResult, onFail }: { sid: number; onResult: (text: string) => void; onFail: (text: string) => void }) {
  const types = useGmCatalog((s) => s.itemTypes);
  const [open, setOpen] = useState(false);
  const [typeId, setTypeId] = useState<number | null>(null);
  const [quantity, setQuantity] = useState('1');
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) void useGmCatalog.getState().loadItemTypes(); }, [open]);

  if (!open) return <Button label="GIVE ITEM" onPress={() => setOpen(true)} />;
  const n = parseWhole(quantity);
  async function give() {
    if (typeId === null || n === undefined) return;
    setBusy(true);
    onResult('');
    onFail('');
    useGmCatalog.getState().clearError();
    try {
      await useGmCatalog.getState().giveItem(sid, typeId, n, source);
      onResult('Item given.');
      setOpen(false);
      setTypeId(null);
      setQuantity('1');
      setSource('');
    } catch (e) {
      onFail((e as { message?: string }).message || 'Could not give the item.');
    } finally { setBusy(false); }
  }
  return (
    <Card>
      <SectionLabel>GIVE ITEM</SectionLabel>
      {types === null ? <Text style={{ color: colors.muted, fontSize: type.small }}>LOADING THE ITEM CATALOG...</Text> : types.filter((t) => t.active).map((t) => (
        <Pressable key={t.id} onPress={() => setTypeId(t.id)} accessibilityRole="radio" accessibilityState={{ selected: typeId === t.id }}>
          <Text style={{ color: typeId === t.id ? colors.accent : colors.text, fontSize: type.body, paddingVertical: spacing.xs }}>{`${typeId === t.id ? '◉' : '○'} ${t.name}`}</Text>
        </Pressable>
      ))}
      <Field label="QUANTITY" value={quantity} onChangeText={setQuantity} />
      <Field label="SOURCE (optional)" value={source} onChangeText={setSource} autoCapitalize="sentences" />
      <Row>
        <View style={{ flex: 1 }}><Button label="GIVE" onPress={() => void give()} disabled={busy || typeId === null || n === undefined} /></View>
        <View style={{ flex: 1 }}><Button label="CANCEL" kind="plain" onPress={() => setOpen(false)} /></View>
      </Row>
    </Card>
  );
}
