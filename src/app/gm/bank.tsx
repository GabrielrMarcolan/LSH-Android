import React, { useCallback, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useRequireSession } from '../../notify/useRequireSession';
import { bankMissionGone, useGmCampaign } from '../../store/gmCampaign';
import type { BankForm, BankRow } from '../../api/gmCampaign';
import { CampaignShell } from '../../gm/CampaignShell';
import { Choices, LoadState, st } from '../../gm/Shell';
import { Button, Field, Row } from '../../ui/kit';
import { colors, spacing } from '../../theme';

export default function BankRoute() {
  const signedIn = useRequireSession('/gm/bank');
  return signedIn ? <BankScreen /> : null;
}

/** Where the form is: closed, loading the PC's form, or open (`id` null = a new mission). */
type Editing = { id: number | null } | null;

function BankScreen() {
  const rows = useGmCampaign((s) => s.bank);
  const form = useGmCampaign((s) => s.bankForm);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    useGmCampaign.getState().loadBank().then(() => setLoadError(null), (e) => setLoadError((e as Error)?.message || 'Could not load the mission bank.'));
  }, []);
  useFocusEffect(load);

  async function open(id: number | null) {
    setBusy(true);
    try {
      await useGmCampaign.getState().loadBankForm(id ?? undefined);
      setEditing({ id });
    } catch (e) {
      useGmCampaign.setState({ error: (e as Error)?.message || 'Could not load the mission.' });
      load(); // (the mission may be gone)
    } finally { setBusy(false); }
  }
  function close() { setEditing(null); useGmCampaign.getState().clearBankForm(); }
  function confirmDelete(r: BankRow) {
    Alert.alert('DELETE MISSION', 'Remove this mission from the bank?', [
      { text: 'CANCEL', style: 'cancel' },
      { text: 'DELETE', style: 'destructive', onPress: () => { void useGmCampaign.getState().deleteBank(r.id).catch(() => {}); } },
    ]);
  }

  if (editing && form) return <CampaignShell title={editing.id === null ? 'NEW MISSION' : 'EDIT MISSION'} onBack={close}><MissionForm form={form} id={editing.id} onDone={close} /></CampaignShell>;
  return (
    <CampaignShell title="MISSION BANK">
      {rows === null ? <LoadState loadError={loadError} retry={load} what="THE MISSION BANK" /> : (
        <View>
          <Button label="NEW" onPress={() => void open(null)} disabled={busy} />
          {rows.length === 0 ? <Text style={st.muted}>The bank is empty.</Text> : rows.map((r) => (
            <View key={r.id} style={st.card}>
              <Text style={{ color: colors.text }}>{r.label}</Text>
              <Row style={{ gap: spacing.sm, marginTop: spacing.sm }}>
                <View style={{ flex: 1 }}><Button label="EDIT" kind="plain" onPress={() => void open(r.id)} disabled={busy} /></View>
                <View style={{ flex: 1 }}><Button label="DELETE" kind="danger" onPress={() => confirmDelete(r)} disabled={busy} /></View>
              </Row>
            </View>
          ))}
        </View>
      )}
    </CampaignShell>
  );
}

/** (the form's previous-step button, not the screen header's back) */
const STEP_BACK = 'BACK';
const STEPS: { title: string; keys: string[] }[] = [
  { title: 'BASICS', keys: ['title', 'danger', 'description'] },
  { title: 'DETAILS', keys: ['threats', 'recommended_team', 'intel', 'relocation_risk', 'inferential_report', 'image_url', 'thumbnail_url'] },
  { title: 'ENEMIES & REWARDS', keys: ['rewards'] },
];

/** The PC's mission form in three steps: BASICS, DETAILS, ENEMIES & REWARDS. A text field is sent only if touched. */
function MissionForm({ form, id, onDone }: { form: BankForm; id: number | null; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(form.fields.map((f) => [f.key, f.value])));
  const [enemyIds, setEnemyIds] = useState<number[]>(() => form.enemies.filter((e) => e.checked).map((e) => e.id));
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const last = step === STEPS.length - 1;
  const set = (key: string, v: string) => setValues({ ...values, [key]: v });

  async function save() {
    setBusy(true);
    setFormError(null);
    try {
      await useGmCampaign.getState().saveBank(id, values, enemyIds);
      onDone();
    } catch (e) {
      // (the store re-read the bank after a refusal) the mission is gone: close; otherwise stay with the text
      if (bankMissionGone(id)) onDone();
      else setFormError((e as Error)?.message || 'Could not save the mission.');
    } finally { setBusy(false); }
  }

  return (
    <View>
      <Text style={st.head}>{`STEP ${step + 1}/${STEPS.length}: ${STEPS[step].title}`}</Text>
      {STEPS[step].keys.map((key) => {
        const f = form.fields.find((x) => x.key === key);
        if (!f) return null;
        return f.kind === 'choice'
          ? <Choices key={key} label={f.label.toUpperCase()} options={(f.choices ?? []).map((c) => ({ value: c, label: c }))} value={values[key]} onPick={(v) => set(key, v)} />
          : <Field key={key} label={f.label.toUpperCase()} value={values[key] ?? ''} onChangeText={(v) => set(key, v)} autoCapitalize="sentences" multiline={f.kind === 'text'} />;
      })}
      {last ? (
        <View>
          <Text style={st.label}>ENEMY ENTRIES</Text>
          {form.enemies.length === 0 ? <Text style={st.muted}>The enemy register is empty.</Text> : form.enemies.map((e) => {
            const on = enemyIds.includes(e.id);
            return (
              <Pressable key={e.id} onPress={() => setEnemyIds(on ? enemyIds.filter((x) => x !== e.id) : [...enemyIds, e.id])}
                accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={{ paddingVertical: spacing.xs }}>
                <Text style={{ color: on ? colors.accent : colors.text }}>{on ? '☑ ' : '☐ '}{e.label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {formError ? <Text style={{ color: colors.error, marginTop: spacing.sm }}>{formError}</Text> : null}
      <Row style={{ gap: spacing.sm, marginTop: spacing.lg }}>
        <View style={{ flex: 1 }}><Button label={STEP_BACK} kind="plain" disabled={step === 0 || busy} onPress={() => setStep(step - 1)} /></View>
        <View style={{ flex: 1 }}>
          {last ? <Button label="SAVE" disabled={busy || !(values.title ?? '').trim()} onPress={() => void save()} />
            : <Button label="NEXT" onPress={() => setStep(step + 1)} />}
        </View>
      </Row>
    </View>
  );
}
