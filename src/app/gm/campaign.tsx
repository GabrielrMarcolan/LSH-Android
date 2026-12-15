import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useRequireSession } from '../../notify/useRequireSession';
import { useGmCampaign } from '../../store/gmCampaign';
import type { CampaignData } from '../../api/gmCampaign';
import { mergeSettings } from '../../gm/format';
import { CampaignShell } from '../../gm/CampaignShell';
import { LoadState, st } from '../../gm/Shell';
import { Button, Field, Row } from '../../ui/kit';
import { colors, font, spacing } from '../../theme';

export default function CampaignRoute() {
  const signedIn = useRequireSession('/gm/campaign');
  return signedIn ? <CampaignScreen /> : null;
}

const GOVERNMENT_NOTE = 'Government intervention placements are generated and fixed when an operation starts.';

function CampaignScreen() {
  const data = useGmCampaign((s) => s.campaign);
  const [loadError, setLoadError] = useState<string | null>(null);
  const load = useCallback(() => {
    useGmCampaign.getState().loadCampaign().then(() => setLoadError(null), (e) => setLoadError((e as Error)?.message || 'Could not load the campaign.'));
  }, []);
  useFocusEffect(load);
  return (
    <CampaignShell title="CAMPAIGN">
      {data === null ? <LoadState loadError={loadError} retry={load} what="THE CAMPAIGN" /> : <Tools data={data} />}
    </CampaignShell>
  );
}

function Tools({ data }: { data: CampaignData }) {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(data.settings.map((r) => [r.key, String(r.value)])));
  const seen = useRef(data.settings);
  useEffect(() => {
    // (a re-read, e.g. on the `campaign` frame, must not wipe a field the GM is typing in)
    const before = seen.current;
    seen.current = data.settings;
    setValues((typed) => mergeSettings(typed, before, data.settings));
  }, [data.settings]);
  const [busy, setBusy] = useState(false);
  const [npc, setNpc] = useState<string | null>(null);
  const [balance, setBalance] = useState('');
  const [newName, setNewName] = useState('');
  const [newBalance, setNewBalance] = useState('0');
  const [placements, setPlacements] = useState<string[] | null>(null);
  const store = useGmCampaign.getState;

  async function run(call: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    try { await call(); return true; } catch { return false; } finally { setBusy(false); }
  }
  const numbers = (): Record<string, number> | null => {
    const out: Record<string, number> = {};
    for (const r of data.settings) {
      const raw = (values[r.key] ?? '').trim();
      const n = Number(raw);
      if (raw === '' || !Number.isInteger(n) || n < r.min || n > r.max) return null;
      out[r.key] = n;
    }
    return out;
  };
  const parsed = numbers();
  const addBalanceOk = /^\d+$/.test(newBalance) && Number(newBalance) <= data.npc_points_max;
  const balanceOk = /^\d+$/.test(balance) && Number(balance) <= data.npc_points_max;

  return (
    <View>
      <Text style={st.head}>SETTINGS</Text>
      {data.settings.map((r) => (
        <Field key={r.key} label={`${r.label.toUpperCase()} (${r.min}-${r.max})`} value={values[r.key] ?? ''}
          onChangeText={(v) => setValues({ ...values, [r.key]: v.replace(/[^0-9-]/g, '') })} />
      ))}
      {data.settings.filter((r) => !/^-?\d+$/.test((values[r.key] ?? '').trim())).map((r) => <Text key={r.key} style={st.muted}>{`${r.label} must be a whole number.`}</Text>)}
      <Button label="SAVE SETTINGS" disabled={busy || !parsed} onPress={() => { if (parsed) void run(() => store().saveSettings(parsed)); }} />

      <Text style={st.head}>NPC POINTS</Text>
      {data.npc_points.length === 0 ? <Text style={st.muted}>No NPCs yet.</Text> : data.npc_points.map((n) => (
        <View key={n.id} style={st.card}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={{ color: colors.text, fontFamily: font.mono }}>{n.name}</Text>
            <Text style={{ color: colors.green, fontFamily: font.mono }}>{n.balance}</Text>
          </Row>
          {npc === n.name ? (
            <View style={{ marginTop: spacing.sm }}>
              <Text style={st.label}>{`BASE POINTS FOR ${n.name.toUpperCase()} (0-${data.npc_points_max})`}</Text>
              <TextInput value={balance} onChangeText={(v) => setBalance(v.replace(/\D/g, ''))} keyboardType="number-pad" accessibilityLabel="New balance"
                style={{ color: colors.text, borderWidth: 1, borderColor: colors.line, borderRadius: 6, padding: spacing.sm, fontFamily: font.mono }} />
              <Row style={{ gap: spacing.sm, marginTop: spacing.sm }}>
                <View style={{ flex: 1 }}><Button label="SAVE" disabled={busy || !balanceOk}
                  onPress={() => { void run(() => store().setNpcPoints(n.name, Number(balance))).then((ok) => { if (ok) setNpc(null); }); }} /></View>
                <View style={{ flex: 1 }}><Button label="CANCEL" kind="plain" onPress={() => setNpc(null)} /></View>
              </Row>
            </View>
          ) : <Button label="SET" kind="plain" onPress={() => { setNpc(n.name); setBalance(String(n.balance)); }} />}
        </View>
      ))}

      <View style={st.card}>
        <Text style={st.label}>{`ADD NPC (BASE POINTS 0-${data.npc_points_max})`}</Text>
        <Field label="Name" value={newName} onChangeText={setNewName} autoCapitalize="words" />
        <Field label="Base points" value={newBalance} onChangeText={(v) => setNewBalance(v.replace(/\D/g, ''))} />
        <Button label="ADD NPC" disabled={busy || !newName.trim() || !addBalanceOk}
          onPress={() => { void run(() => store().setNpcPoints(newName.trim(), Number(newBalance))).then((ok) => { if (ok) { setNewName(''); setNewBalance('0'); } }); }} />
      </View>

      <Text style={st.head}>GOVERNMENT INTERVENTION</Text>
      <Text style={st.muted}>{GOVERNMENT_NOTE}</Text>
      <Button label="VIEW ACTIVE PLACEMENTS" disabled={busy} onPress={() => {
        setBusy(true); store().government().then((p) => setPlacements(p.map((x) => `${x.name} // #${x.id}`)), () => {}).finally(() => setBusy(false));
      }} />
      {placements ? (placements.length ? placements : ['No active placements.']).map((l) => <Text key={l} style={st.muted}>{l}</Text>) : null}
    </View>
  );
}
