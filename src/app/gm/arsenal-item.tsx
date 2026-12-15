import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useRequireSession } from '../../notify/useRequireSession';
import { useGmCatalog } from '../../store/gmCatalog';
import type { ArsenalCatalog, ItemValues } from '../../api/gm';
import { amountText, itemFormValues, parseWhole, suggestedPrice, suggestedPriceText } from '../../gm/format';
import { Choices, GmShell, LoadState, st } from '../../gm/Shell';
import { Button, Field } from '../../ui/kit';
import { Stepper } from '../../ui/Stepper';

export default function ArsenalItemRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const signedIn = useRequireSession(id ? `/gm/arsenal-item?id=${id}` : '/gm/arsenal-item');
  return signedIn ? <ArsenalItemScreen /> : null;
}

function ArsenalItemScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const itemId = id ? Number(id) : null;
  const arsenal = useGmCatalog((s) => s.arsenal);
  const loadError = useGmCatalog((s) => s.loadError);
  const leaving = useRef(false);

  useFocusEffect(useCallback(() => { void useGmCatalog.getState().loadArsenal(); }, []));
  // (no clear-on-leave: a refusal's text stays for the list's toast)

  const item = itemId === null ? null : arsenal?.items.find((i) => i.id === itemId) ?? null;
  // The item was deleted meanwhile (on the PC): back to the list, which shows the server's text if a save was refused.
  useEffect(() => {
    if (arsenal && itemId !== null && !item && !leaving.current) { leaving.current = true; router.back(); }
  }, [arsenal, itemId, item, router]);

  const title = itemId === null ? 'NEW ITEM' : item?.name ?? 'ITEM';
  return (
    <GmShell title={title}>
      {arsenal === null ? <LoadState loadError={loadError} retry={() => void useGmCatalog.getState().loadArsenal()} what="THE ITEM" />
        : itemId !== null && !item ? <Text style={st.muted}>LOADING THE ITEM...</Text>
          : <ItemForm key={itemId ?? 'new'} arsenal={arsenal} itemId={itemId} initial={itemFormValues(arsenal.form.defaults, item)}
            onSaved={() => { leaving.current = true; router.back(); }} />}
    </GmShell>
  );
}

function ItemForm({ arsenal, itemId, initial, onSaved }: { arsenal: ArsenalCatalog; itemId: number | null; initial: ItemValues; onSaved: () => void }) {
  const form = arsenal.form;
  const [v, setV] = useState<ItemValues>(initial);
  const [resources, setResources] = useState(String(initial.resource_cost));
  const [data, setData] = useState(String(initial.data_cost));
  const [busy, setBusy] = useState(false);
  const suggested = suggestedPrice(arsenal.suggested_prices, v.tier, v.durability_ops);
  const set = <K extends keyof ItemValues>(k: K, val: ItemValues[K]) => setV((p) => ({ ...p, [k]: val }));
  const cost = parseWhole(resources);
  const dataCost = parseWhole(data);

  async function save() {
    if (cost === undefined || dataCost === undefined) return;
    setBusy(true);
    useGmCatalog.getState().clearError();
    try {
      await useGmCatalog.getState().saveItem(itemId, { ...v, resource_cost: cost, data_cost: dataCost });
      onSaved();
    } catch { /* the store shows the server's text */ } finally { setBusy(false); }
  }

  return (
    <View>
      <Field label="NAME" value={v.name} onChangeText={(t) => set('name', t)} autoCapitalize="words" />
      <Field label="DESCRIPTION" value={v.description} onChangeText={(t) => set('description', t)} autoCapitalize="sentences" multiline />
      <Choices label="CATEGORY" options={form.categories.map((c) => ({ value: c.key, label: c.label }))} value={v.category} onPick={(x) => set('category', x)} />
      <Choices label="BRANCH" options={form.branches.map((b) => ({ value: b.tier, label: b.label }))} value={v.tier} onPick={(x) => set('tier', x)} />
      <Choices label="ICON" options={[{ value: '', label: '' }, ...form.icons.map((c) => ({ value: c.key, label: c.label }))]} value={v.icon} onPick={(x) => set('icon', x)} />
      <Choices<number | null> label="BECOMES (the catalog item it gives)" options={form.becomes.map((b) => ({ value: b.id, label: b.label }))} value={v.item_type_id} onPick={(x) => set('item_type_id', x)} />
      <Stepper label="DURABILITY" hint={amountText(v.durability_ops, form.durability)} value={v.durability_ops}
        range={{ min: form.durability.min, max: form.durability.max }} onChange={(x) => set('durability_ops', x)} />
      <Stepper label="USES" hint={amountText(v.uses, form.uses)} value={v.uses}
        range={{ min: form.uses.min, max: form.uses.max }} onChange={(x) => set('uses', x)} />
      <Field label="RESOURCES COST" value={resources} onChangeText={setResources} />
      <Field label="DATA COST" value={data} onChangeText={setData} />
      {suggested ? (
        <View style={{ marginBottom: 8 }}>
          <Text style={st.muted}>{`SUGGESTED PRICE: ${suggestedPriceText(suggested)}`}</Text>
          <Button label="USE THE SUGGESTED PRICE" kind="plain" onPress={() => { setResources(String(suggested[0])); setData(String(suggested[1])); }} />
        </View>
      ) : null}
      <Choices<string> label="IN THE ARSENAL" options={[{ value: 'yes', label: 'ACTIVE' }, { value: 'no', label: 'INACTIVE' }]} value={v.active ? 'yes' : 'no'} onPick={(x) => set('active', x === 'yes')} />
      <Button label={itemId === null ? 'CREATE' : 'SAVE'} onPress={() => void save()} disabled={busy || cost === undefined || dataCost === undefined} />
    </View>
  );
}
