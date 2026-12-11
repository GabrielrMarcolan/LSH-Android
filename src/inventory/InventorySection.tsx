import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import type { InventoryRow } from '../api/resources';
import { RESET_CODE, useResources } from '../store/resources';
import { useSession } from '../store/session';
import { useGmCatalog } from '../store/gmCatalog';
import { GmGive } from './GmGive';
import { Button, Row } from '../ui/kit';
import { ItemIcon } from '../ui/ItemIcon';
import { rowIconKey } from '../ui/icons';
import { QuantityAsk } from './QuantityAsk';
import {
  canChangeLoad, donateQuestion, donateResultText, donateWorth, effectText, initialLoad, inventoryNote, itemTitle, kindLabel,
  loadQuestion, needsQuantity, resultText, rowButtons, stateText, useQuestion,
} from './format';
import { colors, font, spacing } from '../theme';

type Ask = 'donate' | 'mine' | 'shared' | 'remove' | null;

/** The ficha's INVENTÁRIO (PC InventoryPanel): EQUIP / TAKE OFF, USE, LOAD, GIVE TO RESEARCH, and MINE / SHARED
 *  to put items in the STORAGE. For an administrator also GIVE ITEM (the ficha) and REMOVE (each row). */
export function InventorySection({ sid, editable, onResult, onFail }: {
  sid: number; editable: boolean; onResult: (text: string) => void; onFail: (text: string) => void;
}) {
  const inventory = useResources((s) => s.inventory);
  const inventoryId = useResources((s) => s.inventoryId);
  const revoked = useResources((s) => s.inventoryRevoked);
  const error = useResources((s) => s.error);
  const loadError = useResources((s) => s.loadErrors.inventory);
  const admin = useSession((s) => s.current?.user.is_admin) ?? false;

  /** Runs one action: a refusal is in the store's `error` (the toast shows it); a reset is ignored. */
  async function act<T>(run: () => Promise<T>): Promise<T | undefined> {
    onResult('');
    onFail('');
    useResources.getState().clearError();
    try {
      return await run();
    } catch (e) {
      if ((e as { code?: string }).code === RESET_CODE) return undefined;
      if (!useResources.getState().error) onFail((e as { message?: string }).message || 'Could not do that.');
      return undefined;
    }
  }

  const head = <Text style={st.section}>INVENTÁRIO  ·  what this ficha has (only these can be equipped)</Text>;

  if (revoked === sid) {
    return <View>{head}<Text style={st.error}>{error || 'The server does not let you see this inventory.'}</Text></View>;
  }
  if (!inventory || inventoryId !== sid) {
    return (
      <View>
        {head}
        {loadError ? (
          <>
            <Text style={st.error}>{loadError}</Text>
            <Button label="RETRY" onPress={() => void useResources.getState().openInventory(sid)} />
          </>
        ) : <Text style={st.muted}>LOADING INVENTORY...</Text>}
      </View>
    );
  }
  return (
    <View>
      {head}
      {loadError ? <Text style={st.error}>{loadError}</Text> : null}
      {inventory.items.map((row) => (
        <ItemRow key={row.id} row={row} editable={editable} admin={admin} act={act} onResult={onResult} onFail={onFail} />
      ))}
      {admin ? <GmGive sid={sid} onResult={onResult} onFail={onFail} /> : null}
      <Text style={st.muted}>{inventoryNote(inventory.items, inventory.research_account)}</Text>
    </View>
  );
}

function ItemRow({ row, editable, admin, act, onResult, onFail }: {
  row: InventoryRow; editable: boolean; admin: boolean; act: <T>(run: () => Promise<T>) => Promise<T | undefined>;
  onResult: (text: string) => void; onFail: (text: string) => void;
}) {
  const b = rowButtons(row);
  const [picked, setPicked] = useState(() => initialLoad(row, b.loads));
  const [ask, setAsk] = useState<Ask>(null);
  const res = useResources.getState;

  async function run<T>(fn: () => Promise<T>, done?: (r: T) => string): Promise<void> {
    const r = await act(fn);
    if (r !== undefined && done) { const text = done(r); if (text) onResult(text); }
  }

  const equip = () => void run(() => res().equip(row.id, !row.equipped));
  const use = () => Alert.alert('USE', useQuestion(row.name), [
    { text: 'CANCEL', style: 'cancel' },
    { text: 'USE', onPress: () => void run(() => res().useItem(row.id), resultText) },
  ]);
  function changeLoad() {
    if (!canChangeLoad(row, picked)) return;
    const go = () => void run(() => res().setLoad(row.id, picked), resultText);
    if (!b.swapCost) return go();
    Alert.alert('LOAD', loadQuestion(row.name, picked, b.swapCost), [
      { text: 'CANCEL', style: 'cancel' }, { text: 'LOAD', onPress: go },
    ]);
  }
  function donate() {
    if (needsQuantity(row)) { setAsk('donate'); return; }
    Alert.alert('GIVE TO RESEARCH', donateQuestion(row.name), [
      { text: 'CANCEL', style: 'cancel' },
      { text: 'GIVE', onPress: () => void run(() => res().donate(row.id, 1), (r) => donateResultText(row.name, r)) },
    ]);
  }
  function store(shared: boolean) {
    if (needsQuantity(row)) { setAsk(shared ? 'shared' : 'mine'); return; }
    void run(() => res().store(row.id, 1, shared), resultText);
  }
  function confirmAsk(n: number) {
    const which = ask;
    setAsk(null);
    if (which === 'remove') {
      onResult('');
      onFail('');
      useGmCatalog.getState().clearError();
      useGmCatalog.getState().removeItem(row.id, n).then(() => onResult('Item removed.'), (e) => onFail((e as { message?: string }).message || 'Could not remove the item.'));
    } else if (which === 'donate') void run(() => res().donate(row.id, n), (r) => donateResultText(row.name, r));
    else if (which) void run(() => res().store(row.id, n, which === 'shared'), resultText);
  }

  return (
    <View style={[st.item, row.equipped && { borderColor: colors.green }]}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ marginRight: spacing.sm }}><ItemIcon iconKey={rowIconKey(row)} category={row.icon_category} size={32} /></View>
        <Text style={[st.name, row.equipped && { color: colors.green }]}>{itemTitle(row)}</Text>
        <Text style={st.kind}>{kindLabel(row)}</Text>
      </Row>
      {stateText(row) ? <Text style={st.state}>{stateText(row)}</Text> : null}
      {effectText(row) ? <Text style={st.muted}>{effectText(row)}</Text> : null}
      {row.description ? <Text style={st.muted}>{String(row.description) + (row.source ? `\nFrom: ${row.source}` : '')}</Text> : null}

      {b.equip ? <Button label={b.equipLabel} onPress={equip} disabled={!editable} /> : null}
      {b.use ? <Button label="USE" onPress={use} disabled={!editable} /> : null}
      {b.loads.length ? (
        <View style={{ marginTop: spacing.xs }}>
          <Text style={st.muted}>{`LOAD${b.swapCost ? ` (changing costs ${b.swapCost}, paid now)` : ''}`}</Text>
          <Row style={{ flexWrap: 'wrap' }}>
            {b.loads.map((l) => (
              <Pressable key={l} onPress={() => setPicked(l)} accessibilityRole="radio" accessibilityState={{ selected: l === picked }}>
                <Text style={{ color: l === picked ? colors.green : colors.text, fontFamily: font.mono, paddingVertical: spacing.xs, paddingRight: spacing.md }}>
                  {`${l === picked ? '◉' : '○'} ${l}`}
                </Text>
              </Pressable>
            ))}
          </Row>
          <Button label="LOAD" onPress={changeLoad} disabled={!editable || !canChangeLoad(row, picked)} />
        </View>
      ) : null}
      {b.donate ? <>
        <Button label="GIVE TO RESEARCH" onPress={donate} disabled={!editable} />
        <Text style={st.muted}>{donateWorth(row)}</Text>
      </> : null}
      <Text style={st.muted}>PUT AWAY IN THE STORAGE:</Text>
      <Row>
        <View style={{ flex: 1 }}><Button label="MINE" kind="plain" onPress={() => store(false)} disabled={!editable} /></View>
        <View style={{ flex: 1 }}><Button label="SHARED" kind="plain" onPress={() => store(true)} disabled={!editable} /></View>
      </Row>
      {admin ? <Button label="REMOVE" kind="danger" onPress={() => setAsk('remove')} /> : null}
      {ask ? (
        <QuantityAsk
          name={row.name}
          verb={ask === 'donate' ? '' : ask === 'remove' ? 'remove' : ask === 'shared' ? 'put in the shared storage' : 'put in your storage'}
          max={Number(row.quantity)}
          initial={ask === 'donate' || ask === 'remove' ? 1 : Number(row.quantity)}
          okLabel={ask === 'donate' ? 'GIVE' : ask === 'remove' ? 'REMOVE' : 'PUT AWAY'}
          onOk={confirmAsk}
          onCancel={() => setAsk(null)}
        />
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  section: { color: colors.green, fontFamily: font.mono, fontWeight: '700', fontSize: 14, marginTop: spacing.md, marginBottom: spacing.sm },
  muted: { color: colors.muted, fontSize: 12, marginBottom: spacing.xs },
  error: { color: colors.error, marginBottom: spacing.sm },
  item: { borderWidth: 1, borderColor: colors.line, borderRadius: 6, padding: spacing.md, marginBottom: spacing.sm },
  name: { color: colors.text, fontFamily: font.mono, fontWeight: '700', fontSize: 14, flex: 1 },
  kind: { color: colors.muted, fontFamily: font.mono, fontSize: 12 },
  state: { color: colors.amber, fontFamily: font.mono, fontSize: 12, marginBottom: spacing.xs },
});
