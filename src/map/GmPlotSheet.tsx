// The GM's panel under the map for the tapped plot: the menu the server built (operation actions, SET OWNER, battle
// map, rename / colour, boundary, neighbours, delete) and the small forms behind its entries. The server decides what
// is available and why not; every write goes through the store (which surfaces refusals in the toast).
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useGmMap } from '../store/gmMap';
import type { GmPlot, MenuEntry, PlotDetail } from '../api/gmMap';
import { ANNOUNCE_QUESTION, CHOOSE_WHO_ACTS, COLOR_RE, DELETE_QUESTION, actionCode, menuGroups, ownerOfKey, toggleId } from './gm';
import { plotOwner } from './format';
import { Button, Row } from '../ui/kit';
import { colors, radius, spacing, type } from '../theme';

type Panel = { kind: 'menu' } | { kind: 'rename' } | { kind: 'neighbours' } | { kind: 'action'; entry: MenuEntry; code: string };

export function Chip({ label, on, onPress, disabled, danger }: { label: string; on?: boolean; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on, disabled: !!disabled }}>
      <Text style={[st.chip, on && st.chipOn, danger && st.chipDanger, disabled && { opacity: 0.35 }]}>{label}</Text>
    </Pressable>
  );
}

export function GmPlotSheet({ detail, allPlots, busy, run, onClose, onEditBoundary, onBattle }: {
  detail: PlotDetail; allPlots: GmPlot[]; busy: boolean; run: <T>(call: () => Promise<T>, after?: (r: T) => void) => Promise<boolean>;
  onClose: () => void; onEditBoundary: (plotId: number) => void; onBattle: (sessionId: number) => void;
}) {
  const plot = detail.plot;
  const [panel, setPanel] = useState<Panel>({ kind: 'menu' });
  useEffect(() => { setPanel({ kind: 'menu' }); }, [plot.id]);
  const store = useGmMap.getState;
  const back = () => setPanel({ kind: 'menu' });

  function setOwner(e: MenuEntry, owner: string) {
    const before = String(plot.actual_owner ?? plot.owner ?? '');
    const send = (announce: boolean) => { void run(() => store().setOwner(plot.id, owner, announce)); };
    if (!e.announce_applies) { send(false); return; }   // (the server says whether this change posts a capture)
    Alert.alert(ANNOUNCE_QUESTION, `${plot.name}: ${before.toUpperCase()} → ${owner}`, [
      { text: 'CANCEL', style: 'cancel' },
      { text: 'NO', onPress: () => send(false) },
      { text: 'POST', onPress: () => send(true) },
    ]);
  }
  function press(e: MenuEntry) {
    const code = actionCode(e.key);
    const owner = ownerOfKey(e.key);
    if (code) setPanel({ kind: 'action', entry: e, code });
    else if (owner) setOwner(e, owner);
    else if (e.key === 'battle_map') { void run(() => store().battleFromMission(plot.id), (sid) => onBattle(sid)); }
    else if (e.key === 'rename') setPanel({ kind: 'rename' });
    else if (e.key === 'boundary') onEditBoundary(plot.id);
    else if (e.key === 'neighbours') setPanel({ kind: 'neighbours' });
    else if (e.key === 'delete') {
      Alert.alert('DELETE TERRITORY', DELETE_QUESTION(String(plot.name)), [
        { text: 'CANCEL', style: 'cancel' },
        { text: 'DELETE', style: 'destructive', onPress: () => { void run(() => store().deletePlot(plot.id), onClose); } },
      ]);
    }
  }

  const owner = plotOwner(plot);
  const seen = plot.players_see;
  return (
    <ScrollView style={st.sheet} contentContainerStyle={{ padding: spacing.md }} keyboardShouldPersistTaps="handled">
      <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={st.title} numberOfLines={1}>{String(plot.name)} <Text style={st.muted}>#{plot.id}</Text></Text>
        <Chip label="CLOSE" onPress={onClose} />
      </Row>
      <Text style={st.text}>OWNER: {owner}{plot.intervention_plot_id != null ? ' (GOVERNMENT INTERVENTION)' : ''}</Text>
      <Text style={st.muted}>PLAYERS SEE: {seen === undefined ? '—' : seen === null ? 'NOT ON THEIR MAP' : seen}</Text>
      {plot.mission ? <Text style={st.text}>MISSION: {String(plot.mission.title ?? '')} {plot.mission.danger ? `// ${plot.mission.danger}` : ''}</Text> : null}
      <View style={{ height: spacing.sm }} />
      {panel.kind === 'menu' ? (
        menuGroups(detail.menu).map((g) => (
          <View key={g.group || 'plot'} style={{ marginBottom: spacing.sm }}>
            {g.group ? <Text style={st.head}>{g.group.toUpperCase()}</Text> : null}
            <Row style={{ gap: spacing.sm, flexWrap: 'wrap' }}>
              {g.entries.map((e) => (
                <Chip key={e.key} label={`${e.checked ? '● ' : ''}${e.label}`} on={e.checked} disabled={busy || !e.enabled} danger={e.key === 'delete'} onPress={() => press(e)} />
              ))}
            </Row>
            {g.entries.filter((e) => !e.enabled && e.reason).map((e) => <Text key={e.key} style={st.warn}>{e.reason}</Text>)}
          </View>
        ))
      ) : panel.kind === 'rename' ? (
        <RenamePanel detail={detail} busy={busy} run={run} onDone={back} />
      ) : panel.kind === 'neighbours' ? (
        <NeighboursPanel detail={detail} allPlots={allPlots} busy={busy} run={run} onDone={back} />
      ) : (
        <ActionPanel detail={detail} entry={panel.entry} code={panel.code} busy={busy} run={run} onDone={back} />
      )}
    </ScrollView>
  );
}

function RenamePanel({ detail, busy, run, onDone }: { detail: PlotDetail; busy: boolean; run: any; onDone: () => void }) {
  const form = detail.style_form;
  const [name, setName] = useState(form.name);
  const [color, setColor] = useState(form.color);
  const [custom, setCustom] = useState('');
  const store = useGmMap.getState;
  const id = detail.plot.id;
  function save() {
    const sent: { name?: string; color?: string } = {};
    if (name.trim() !== form.name) sent.name = name.trim();
    if (form.color_editable && color !== form.color) sent.color = color;
    if (!Object.keys(sent).length) { onDone(); return; }
    void run(() => store().saveStyle(id, sent), onDone);
  }
  function addToPalette() {
    const c = custom.trim();
    void run(() => store().addColor(c), () => { if (form.color_editable && COLOR_RE.test(c)) setColor(c); setCustom(''); });
  }
  return (
    <View>
      <Text style={st.head}>NAME</Text>
      <TextInput value={name} onChangeText={setName} maxLength={100} style={st.input} placeholderTextColor={colors.muted} accessibilityLabel="Territory name" />
      <Text style={[st.head, { marginTop: spacing.md }]}>COLOUR</Text>
      {!form.color_editable ? <Text style={st.warn}>{form.note ?? 'The colour can only be chosen while LSH holds the territory.'}</Text> : null}
      {form.color_editable || form.note ? (
        <>
          <Row style={{ gap: spacing.sm, flexWrap: 'wrap' }}>
            {form.color_editable ? <Chip label="DEFAULT" on={color === ''} onPress={() => setColor('')} /> : null}
            {form.palette.map((p) => (
              <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Pressable onPress={() => { if (form.color_editable) setColor(p.hex_color); }} accessibilityRole="button" accessibilityLabel={`COLOUR ${p.name}`}>
                  <View style={[st.chip, { flexDirection: 'row', alignItems: 'center', gap: 6 }, color.toLowerCase() === p.hex_color.toLowerCase() && st.chipOn]}>
                    <View style={{ width: 12, height: 12, backgroundColor: p.hex_color, borderRadius: 6, borderWidth: 1, borderColor: colors.line }} />
                    <Text style={{ color: colors.text, fontSize: type.caption }}>{p.name}</Text>
                  </View>
                </Pressable>
                <Chip label="×" danger disabled={busy} onPress={() => Alert.alert('REMOVE COLOUR', `Remove ${p.name} from the palette?`, [
                  { text: 'CANCEL', style: 'cancel' },
                  { text: 'REMOVE', style: 'destructive', onPress: () => { void run(() => store().removeColor(p.id)); } },
                ])} />
              </View>
            ))}
          </Row>
          <Row style={{ gap: spacing.sm, alignItems: 'center', marginTop: spacing.sm }}>
            <TextInput value={custom} onChangeText={setCustom} autoCapitalize="none" autoCorrect={false} maxLength={7} placeholder="#RRGGBB" placeholderTextColor={colors.muted}
              style={[st.input, { flex: 1 }]} accessibilityLabel="Colour code" />
            {form.color_editable ? <Chip label="USE" disabled={!COLOR_RE.test(custom.trim())} onPress={() => { setColor(custom.trim()); }} /> : null}
            <Chip label="ADD TO PALETTE" disabled={busy || !custom.trim()} onPress={addToPalette} />
          </Row>
          {form.color_editable ? <Text style={st.muted}>Colour: {color || 'DEFAULT'}</Text> : null}
        </>
      ) : null}
      <Row style={{ gap: spacing.sm, marginTop: spacing.md }}>
        <View style={{ flex: 1 }}><Button label="SAVE" onPress={save} disabled={busy || !name.trim()} /></View>
        <View style={{ flex: 1 }}><Button label="CANCEL" kind="plain" onPress={onDone} /></View>
      </Row>
    </View>
  );
}

function NeighboursPanel({ detail, allPlots, busy, run, onDone }: { detail: PlotDetail; allPlots: GmPlot[]; busy: boolean; run: any; onDone: () => void }) {
  const [ids, setIds] = useState<number[]>(detail.neighbours);
  const store = useGmMap.getState;
  const others = allPlots.filter((p) => p.id !== detail.plot.id);
  return (
    <View>
      <Text style={st.head}>MANUAL NEIGHBOURS</Text>
      {others.map((p) => (
        <Pressable key={p.id} onPress={() => setIds(toggleId(ids, p.id))} accessibilityRole="checkbox" accessibilityState={{ checked: ids.includes(p.id) }} style={{ paddingVertical: spacing.xs }}>
          <Text style={{ color: ids.includes(p.id) ? colors.accent : colors.text }}>{ids.includes(p.id) ? '☑ ' : '☐ '}{String(p.name)}</Text>
        </Pressable>
      ))}
      <Row style={{ gap: spacing.sm, marginTop: spacing.md }}>
        <View style={{ flex: 1 }}><Button label="SAVE" onPress={() => { void run(() => store().setNeighbours(detail.plot.id, ids), onDone); }} disabled={busy} /></View>
        <View style={{ flex: 1 }}><Button label="CANCEL" kind="plain" onPress={onDone} /></View>
      </Row>
    </View>
  );
}

function ActionPanel({ detail, entry, code, busy, run, onDone }: { detail: PlotDetail; entry: MenuEntry; code: string; busy: boolean; run: any; onDone: () => void }) {
  const [npc, setNpc] = useState<number | null>(null);
  const [name, setName] = useState(detail.conquest_name_default);
  const [success, setSuccess] = useState(true);
  const store = useGmMap.getState;
  const needsNpc = !!entry.needs_npc;
  const showNpc = !!entry.choose_npc;
  function perform() {
    const body: any = { action: code };
    if (npc !== null) body.npc_id = npc;
    if (code === 'defend') body.success = success;
    if (code === 'complete_mission') body.territory_name = name.trim();
    if (code === 'conquer') body.announce = true;
    void run(() => store().runAction(detail.plot.id, body), onDone);
  }
  return (
    <View>
      <Text style={st.head}>{entry.label.toUpperCase()}</Text>
      {showNpc ? (
        <>
          <Text style={st.muted}>{needsNpc ? CHOOSE_WHO_ACTS : `${CHOOSE_WHO_ACTS} (optional)`}</Text>
          <Row style={{ gap: spacing.sm, flexWrap: 'wrap', marginVertical: spacing.sm }}>
            {!needsNpc ? <Chip label="ME" on={npc === null} onPress={() => setNpc(null)} /> : null}
            {detail.npcs.map((n) => <Chip key={n.id} label={`${n.name} (${n.balance})`} on={npc === n.id} onPress={() => setNpc(n.id)} />)}
          </Row>
        </>
      ) : null}
      {code === 'complete_mission' ? (
        <>
          <Text style={st.head}>TERRITORY NAME</Text>
          <TextInput value={name} onChangeText={setName} maxLength={100} style={st.input} accessibilityLabel="Territory name" />
        </>
      ) : null}
      {code === 'defend' ? (
        <Row style={{ gap: spacing.sm, marginVertical: spacing.sm }}>
          <Chip label="DEFENSE SUCCEEDED" on={success} onPress={() => setSuccess(true)} />
          <Chip label="DEFENSE FAILED" on={!success} onPress={() => setSuccess(false)} />
        </Row>
      ) : null}
      <Row style={{ gap: spacing.sm, marginTop: spacing.md }}>
        <View style={{ flex: 1 }}><Button label="PERFORM ACTION" onPress={perform} disabled={busy || (needsNpc && npc === null) || (code === 'complete_mission' && !name.trim())} /></View>
        <View style={{ flex: 1 }}><Button label="CANCEL" kind="plain" onPress={onDone} /></View>
      </Row>
    </View>
  );
}

const st = StyleSheet.create({
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  title: { flex: 1, color: colors.accent, fontSize: type.heading, fontWeight: '600' },
  head: { color: colors.muted, fontSize: type.caption, fontWeight: '600', marginBottom: spacing.xs },
  text: { color: colors.text, fontSize: type.small },
  muted: { color: colors.muted, fontSize: type.caption },
  warn: { color: colors.warning, fontSize: type.caption, marginTop: 2 },
  chip: { color: colors.muted, fontSize: type.small, borderWidth: 1, borderColor: colors.line, borderRadius: radius.pill, overflow: 'hidden', paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  chipOn: { color: colors.accent, borderColor: colors.accent },
  chipDanger: { color: colors.error, borderColor: colors.error },
  input: { color: colors.text, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
});
