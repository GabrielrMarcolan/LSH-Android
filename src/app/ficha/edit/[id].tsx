import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRequireSession } from '../../../notify/useRequireSession';
import { useSession } from '../../../store/session';
import { useSheets } from '../../../store/sheets';
import { ATTRIBUTES, ATTRIBUTE_LABELS, POWERS, POWER_LABELS, refusalAlert } from '../../../ficha/format';
import {
  EQUIPMENT_SLOTS, MODES, RESISTANCE_LABELS, RESISTANCE_TYPES, SLOT_LABELS, advancedText, attributeRange, collectChanges,
  formFromSheet, hasDuplicateDice, isDirty, newDie, shouldReload, savedToast, type DieForm, type EditForm,
} from '../../../ficha/edit';
import type { Sheet } from '../../../api/sheets';
import { Button } from '../../../ui/kit';
import { Stepper } from '../../../ui/Stepper';
import { colors, font, spacing } from '../../../theme';

export default function EditRoute() {
  const { id, game } = useLocalSearchParams<{ id: string; game?: string }>();
  const signedIn = useRequireSession(`/ficha/edit/${id}`, game);
  return signedIn ? <EditScreen /> : null;
}

function EditScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const sid = Number(id);
  const admin = useSession((s) => s.current?.user.is_admin) ?? false;
  const opened = useSheets((s) => s.opened);
  const changedElsewhere = useSheets((s) => s.changedElsewhere);
  const revoked = useSheets((s) => s.revoked);
  const storeError = useSheets((s) => s.error);
  const limit = useSheets((s) => s.attributeLimit);
  // The form is filled from the sheet, and again on REFRESH, after a save, or when the sheet changed
  // elsewhere while the form has no unsaved edits (never over unsaved edits).
  const [original, setOriginal] = useState<Sheet | null>(null);
  const [form, setForm] = useState<EditForm | null>(null);
  const [notice, setNotice] = useState('');
  const [good, setGood] = useState('');
  const [busy, setBusy] = useState(false);
  const leaving = useRef(false);

  useFocusEffect(useCallback(() => {
    if (useSheets.getState().opened?.sheet.id !== sid && !leaving.current) void useSheets.getState().open(sid);
  }, [sid]));

  const current = opened && opened.sheet.id === sid ? opened.sheet : null;
  const load = useCallback((sheet: Sheet) => { setOriginal(sheet); setForm(formFromSheet(sheet)); }, []);
  useEffect(() => { if (current && !original) load(current); }, [current, original, load]);

  const dirty = original !== null && form !== null && isDirty(original, form, admin);
  useEffect(() => {
    if (current && original && shouldReload(dirty, original.version, current.version)) load(current);
  }, [current, original, dirty, load]);
  useEffect(() => { useSheets.getState().setEditing(dirty); }, [dirty]);
  useEffect(() => () => { useSheets.getState().setEditing(false); }, []);

  useEffect(() => {
    if (revoked !== sid || useSheets.getState().revoked !== sid || leaving.current) return;
    leaving.current = true;
    const text = refusalAlert(navigation.isFocused(), storeError);
    if (text) Alert.alert('FICHA', text);
    router.back();
  }, [revoked, sid, storeError, router, navigation]);

  function leave() {
    leaving.current = true;
    router.back();
  }
  function back() {
    if (!dirty) return leave();
    Alert.alert('Ficha', 'Discard unsaved changes?', [
      { text: 'CANCEL', style: 'cancel' },
      { text: 'DISCARD', style: 'destructive', onPress: leave },
    ]);
  }
  function refreshForm() {
    if (!current) return;
    setNotice(''); setGood('');
    load(current);
    useSheets.getState().setEditing(false);
  }

  async function save() {
    if (!original || !form) return;
    const changes = collectChanges(original, form, admin);
    if (Object.keys(changes).length === 0) return;
    if (hasDuplicateDice(form.dice)) { setNotice('Two dice have the same name.'); setGood(''); return; }
    setBusy(true); setNotice(''); setGood('');
    useSheets.getState().clearError();
    try {
      const result = await useSheets.getState().save(sid, changes);
      setGood(savedToast(result));
      const fresh = useSheets.getState().opened;
      if (fresh && fresh.sheet.id === sid) load(fresh.sheet); // a player's request leaves the ficha as it was
    } catch (e) {
      setNotice((e as { message?: string }).message || 'Could not save.');
    } finally {
      setBusy(false);
    }
  }

  const patch = (p: Partial<EditForm>) => setForm((f) => (f ? { ...f, ...p } : f));
  const setDie = (i: number, p: Partial<DieForm>) =>
    setForm((f) => (f ? { ...f, dice: f.dice.map((d, j) => (j === i ? { ...d, ...p } : d)) } : f));

  const shownError = notice || storeError || '';
  const caps: Record<string, number> = current?.rules?.attribute_caps ?? {};
  const perPower = Number(current?.rules?.power_per_type ?? 0);
  const hasAdvanced = form?.dice.some((d) => original && advancedText(original.data.dados?.custom?.[d.origin ?? '']) !== '') ?? false;

  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <View style={st.header}>
        <View style={{ width: 90 }}><Button label="BACK" kind="plain" onPress={back} /></View>
        <Text style={st.title} numberOfLines={1}>{original ? `EDIT ${original.name}` : 'EDIT'}</Text>
        <View style={{ width: 90 }} />
      </View>
      {!form || !original ? (
        <Text style={shownError ? st.errorBig : st.empty}>{shownError || 'Loading…'}</Text>
      ) : (
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl }} keyboardShouldPersistTaps="handled">
          {changedElsewhere ? (
            <View style={st.warn}>
              <Text style={st.warnText}>This ficha changed elsewhere (Discord?). Save or REFRESH.</Text>
              <Button label="REFRESH" onPress={refreshForm} />
            </View>
          ) : null}
          {shownError ? <Text style={st.error}>{shownError}</Text> : good ? <Text style={st.good}>{good}</Text> : dirty ? <Text style={st.muted}>Unsaved changes</Text> : null}

          <Text style={st.section}>ATTRIBUTES</Text>
          {ATTRIBUTES.map((a) => (
            <View key={a}>
              <Stepper
                label={ATTRIBUTE_LABELS[a]} value={form.attributes[a]}
                range={attributeRange(caps[a] ?? limit, Number(original.data.atributos?.[a] ?? 0))}
                hint={`0 to ${caps[a] ?? limit} (the GM's attribute limit)`}
                onChange={(v) => patch({ attributes: { ...form.attributes, [a]: v } })}
              />
              <View style={st.modes}>
                {MODES.map((m) => (
                  <View key={m} style={{ flex: 1 }}>
                    <Button label={m} kind={form.modes[a] === m ? 'primary' : 'plain'} onPress={() => patch({ modes: { ...form.modes, [a]: m } })} />
                  </View>
                ))}
              </View>
            </View>
          ))}

          <Text style={st.section}>POWERS</Text>
          {POWERS.map((p) => (
            <Stepper
              key={p} label={POWER_LABELS[p]} value={form.powers[p]}
              range={{ min: 0, max: Math.max(perPower, Number(original.data.poderes?.[p] ?? 0)) }}
              hint={`0 to ${perPower}`}
              onChange={(v) => patch({ powers: { ...form.powers, [p]: v } })}
            />
          ))}

          <Text style={st.section}>CUSTOM DICE</Text>
          {form.dice.map((d, i) => {
            const extra = advancedText(d.origin !== null ? original.data.dados?.custom?.[d.origin] : undefined);
            return (
              <View key={d.uid ?? i} style={st.die}>
                <TextInput style={st.input} value={d.name} onChangeText={(v) => setDie(i, { name: v })} placeholder="name" placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} />
                <TextInput style={st.input} value={d.expr} onChangeText={(v) => setDie(i, { expr: v })} placeholder="1d6+2" placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} />
                <View style={st.modes}>
                  {MODES.map((m) => (
                    <View key={m} style={{ flex: 1 }}>
                      <Button label={m} kind={d.modo === m ? 'primary' : 'plain'} onPress={() => setDie(i, { modo: m })} />
                    </View>
                  ))}
                </View>
                {extra ? <Text style={st.muted}>{extra}</Text> : null}
                <Button label="REMOVE" kind="danger" onPress={() => patch({ dice: form.dice.filter((_, j) => j !== i) })} />
              </View>
            );
          })}
          {form.dice.length === 0 ? <Text style={st.muted}>No custom dice.</Text> : null}
          {hasAdvanced ? <Text style={st.muted}>Attack details: edit on the PC.</Text> : null}
          <Button label="ADD DIE" onPress={() => patch({ dice: [...form.dice, newDie()] })} />

          {admin ? (
            <View>
              <Text style={st.section}>EQUIPMENT (GM)</Text>
              {[...EQUIPMENT_SLOTS, 'apetrecho1', 'apetrecho2'].map((slot) => (
                <View key={slot} style={{ marginBottom: spacing.sm }}>
                  <Text style={st.muted}>{SLOT_LABELS[slot]}</Text>
                  <TextInput style={st.input} value={form.equipment[slot] ?? ''} autoCapitalize="none" autoCorrect={false}
                    onChangeText={(v) => patch({ equipment: { ...form.equipment, [slot]: v } })} />
                </View>
              ))}
              <Stepper label="MOVEMENT BONUS" value={form.movement_bonus} onChange={(v) => patch({ movement_bonus: v })} />
              {RESISTANCE_TYPES.map((k) => (
                <Stepper key={k} label={`RESISTANCE ${RESISTANCE_LABELS[k]}`} value={form.resistance[k]}
                  onChange={(v) => patch({ resistance: { ...form.resistance, [k]: v } })} />
              ))}
            </View>
          ) : null}

          <View style={{ height: spacing.lg }} />
          <Button label={admin ? 'SAVE' : 'SEND TO THE GM'} onPress={() => void save()} disabled={!dirty || busy} />
        </ScrollView>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.line, paddingTop: spacing.sm },
  title: { flex: 1, color: colors.green, fontFamily: font.mono, fontSize: 18, fontWeight: '700', textAlign: 'center', marginBottom: spacing.sm },
  empty: { color: colors.muted, textAlign: 'center', padding: spacing.xl },
  muted: { color: colors.muted, fontSize: 12, marginBottom: spacing.sm },
  error: { color: colors.error, marginBottom: spacing.sm },
  errorBig: { color: colors.error, textAlign: 'center', padding: spacing.xl },
  good: { color: colors.green, marginBottom: spacing.sm },
  section: { color: colors.green, fontFamily: font.mono, fontWeight: '700', fontSize: 14, marginTop: spacing.md, marginBottom: spacing.sm },
  modes: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  die: { borderWidth: 1, borderColor: colors.line, borderRadius: 6, padding: spacing.sm, marginBottom: spacing.md, gap: spacing.xs },
  input: { backgroundColor: colors.panel, color: colors.text, borderWidth: 1, borderColor: colors.line, borderRadius: 6, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, fontSize: 15 },
  warn: { borderWidth: 1, borderColor: colors.amber, borderRadius: 6, padding: spacing.md, marginBottom: spacing.md },
  warnText: { color: colors.amber, marginBottom: spacing.sm },
});
