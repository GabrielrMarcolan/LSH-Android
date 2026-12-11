import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useRequireSession } from '../../notify/useRequireSession';
import { useGmCatalog } from '../../store/gmCatalog';
import type { ItemType } from '../../api/gm';
import { parseSpec, parseWhole, specText } from '../../gm/format';
import { Choices, GmShell, LoadState, st } from '../../gm/Shell';
import { Button, Field } from '../../ui/kit';

// The kinds the catalog knows (the server judges what is sent: this only offers them).
const KINDS = ['ARMA', 'EQUIPAMENTO', 'APETRECHO', 'CONSUMIVEL', 'MATERIAL'];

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
  const leaving = useRef(false);

  useFocusEffect(useCallback(() => { void useGmCatalog.getState().loadItemTypes(); }, []));
  useEffect(() => () => { useGmCatalog.getState().clearError(); }, []);

  const item = typeId === null ? null : types?.find((t) => t.id === typeId) ?? null;
  useEffect(() => {
    if (types && typeId !== null && !item && !leaving.current) { leaving.current = true; router.back(); }
  }, [types, typeId, item, router]);

  return (
    <GmShell title={typeId === null ? 'NEW ITEM' : item?.name ?? 'ITEM'}>
      {types === null ? <LoadState loadError={loadError} retry={() => void useGmCatalog.getState().loadItemTypes()} what="THE ITEM" />
        : typeId !== null && !item ? <Text style={st.muted}>LOADING THE ITEM...</Text>
          : <TypeForm key={typeId ?? 'new'} typeId={typeId} item={item} onSaved={() => { leaving.current = true; router.back(); }} />}
    </GmShell>
  );
}

function TypeForm({ typeId, item, onSaved }: { typeId: number | null; item: ItemType | null; onSaved: () => void }) {
  const [name, setName] = useState(item?.name ?? '');
  const [kind, setKind] = useState(item?.kind ?? KINDS[0]);
  const [slot, setSlot] = useState(item?.slot ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [spec, setSpec] = useState(item ? specText(item) : '');
  const [rRes, setRRes] = useState(String(item?.research_resources ?? 0));
  const [rData, setRData] = useState(String(item?.research_data ?? 0));
  const [active, setActive] = useState(item ? !!item.active : true);
  const [fail, setFail] = useState('');
  const [busy, setBusy] = useState(false);
  const parsed = parseSpec(spec);
  const res = parseWhole(rRes);
  const dat = parseWhole(rData);

  async function save() {
    if ('error' in parsed || res === undefined || dat === undefined) return;
    setBusy(true);
    setFail('');
    useGmCatalog.getState().clearError();
    try {
      await useGmCatalog.getState().saveType(typeId, {
        name, kind, slot, description, spec: parsed.spec, research_resources: res, research_data: dat, active,
      });
      onSaved();
    } catch { /* the store shows the server's text */ } finally { setBusy(false); }
  }

  return (
    <View>
      <Field label="NAME" value={name} onChangeText={setName} autoCapitalize="words" />
      <Choices label="KIND" options={KINDS.map((k) => ({ value: k, label: k }))} value={kind} onPick={setKind} />
      <Field label="SLOT (weapons and equipment)" value={slot} onChangeText={setSlot} />
      <Field label="DESCRIPTION" value={description} onChangeText={setDescription} autoCapitalize="sentences" multiline />
      <Field label='SPEC (JSON object, e.g. {"uso": {"vida": "1"}})' value={spec} onChangeText={setSpec} multiline />
      {'error' in parsed ? <Text style={st.error}>{parsed.error}</Text> : null}
      <Field label="RESOURCES FOR RESEARCH" value={rRes} onChangeText={setRRes} />
      <Field label="DATA FOR RESEARCH" value={rData} onChangeText={setRData} />
      <Choices<string> label="IN THE CATALOG" options={[{ value: 'yes', label: 'ACTIVE' }, { value: 'no', label: 'INACTIVE' }]} value={active ? 'yes' : 'no'} onPick={(x) => setActive(x === 'yes')} />
      {fail ? <Text style={st.error}>{fail}</Text> : null}
      <Button label={typeId === null ? 'CREATE' : 'SAVE'} onPress={() => void save()} disabled={busy || 'error' in parsed || res === undefined || dat === undefined} />
    </View>
  );
}
