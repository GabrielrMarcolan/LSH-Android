import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useRequireSession } from '../../notify/useRequireSession';
import { useGmCatalog } from '../../store/gmCatalog';
import type { ItemType, ItemTypeChoices } from '../../api/gm';
import { parseWhole } from '../../gm/format';
import { Choices, GmShell, LoadState, st } from '../../gm/Shell';
import { Button, Field } from '../../ui/kit';

export default function ItemTypeRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const signedIn = useRequireSession(id ? `/gm/item-type?id=${id}` : '/gm/item-type');
  return signedIn ? <ItemTypeScreen /> : null;
}

function ItemTypeScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const typeId = id ? Number(id) : null;
  const types = useGmCatalog((s) => s.itemTypes);
  const loadError = useGmCatalog((s) => s.loadError);
  const choices = useGmCatalog((s) => s.typeChoices);
  const leaving = useRef(false);

  useFocusEffect(useCallback(() => { void useGmCatalog.getState().loadItemTypes(); }, []));
  // (no clear-on-leave: a refusal's text stays for the list's toast)

  const item = typeId === null ? null : types?.find((t) => t.id === typeId) ?? null;
  useEffect(() => {
    if (types && typeId !== null && !item && !leaving.current) { leaving.current = true; router.back(); }
  }, [types, typeId, item, router]);

  return (
    <GmShell title={typeId === null ? 'NEW ITEM' : item?.name ?? 'ITEM'}>
      {types === null || choices === null ? <LoadState loadError={loadError} retry={() => void useGmCatalog.getState().loadItemTypes()} what="THE ITEM" />
        : typeId !== null && !item ? <Text style={st.muted}>LOADING THE ITEM...</Text>
          : <TypeForm key={typeId ?? 'new'} choices={choices} typeId={typeId} item={item} onSaved={() => { leaving.current = true; router.back(); }} />}
    </GmShell>
  );
}

function TypeForm({ typeId, item, choices, onSaved }: { typeId: number | null; item: ItemType | null; choices: ItemTypeChoices; onSaved: () => void }) {
  // A NEW item cannot be a kind that needs its attack / effect (those details are edited on the PC).
  const kinds = choices.kinds.filter((k) => typeId !== null || !k.needs_spec);
  const [name, setName] = useState(item?.name ?? '');
  const [kind, setKind] = useState(item?.kind ?? kinds[0]?.key ?? '');
  const [slot, setSlot] = useState(item?.slot || choices.slots[0]?.key || '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [rRes, setRRes] = useState(String(item?.research_resources ?? 0));
  const [rData, setRData] = useState(String(item?.research_data ?? 0));
  const [active, setActive] = useState(item ? !!item.active : true);
  const [busy, setBusy] = useState(false);
  const res = parseWhole(rRes);
  const dat = parseWhole(rData);
  const summary = item?.text || '';

  async function save() {
    if (res === undefined || dat === undefined) return;
    setBusy(true);
    useGmCatalog.getState().clearError();
    try {
      // (no spec: an edit keeps the stored one on the server)
      await useGmCatalog.getState().saveType(typeId, {
        name, kind, slot: kind === 'EQUIPAMENTO' ? slot : '', description, research_resources: res, research_data: dat, active,
      });
      onSaved();
    } catch { /* the store shows the server's text */ } finally { setBusy(false); }
  }

  return (
    <View>
      <Field label="NAME" value={name} onChangeText={setName} autoCapitalize="words" />
      <Choices label="KIND" options={kinds.map((k) => ({ value: k.key, label: k.label }))} value={kind} onPick={setKind} />
      {kind === 'EQUIPAMENTO'
        ? <Choices label="WORN ON" options={choices.slots.map((s) => ({ value: s.key, label: s.label }))} value={slot} onPick={setSlot} /> : null}
      <Field label="DESCRIPTION" value={description} onChangeText={setDescription} autoCapitalize="sentences" multiline />
      {typeId !== null ? <Text style={st.muted}>{summary ? `DETAILS: ${summary}` : 'DETAILS: none'}</Text> : null}
      <Text style={st.muted}>Attack, bonus and use details are edited on the PC.</Text>
      <Field label="RESOURCES FOR RESEARCH" value={rRes} onChangeText={setRRes} />
      <Field label="DATA FOR RESEARCH" value={rData} onChangeText={setRData} />
      <Choices<string> label="IN THE CATALOG" options={[{ value: 'yes', label: 'ACTIVE' }, { value: 'no', label: 'INACTIVE' }]} value={active ? 'yes' : 'no'} onPick={(x) => setActive(x === 'yes')} />
      <Button label={typeId === null ? 'CREATE' : 'SAVE'} onPress={() => void save()} disabled={busy || res === undefined || dat === undefined} />
    </View>
  );
}
