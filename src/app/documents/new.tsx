import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRequireSession } from '../../notify/useRequireSession';
import { useDocuments } from '../../store/documents';
import { EmptyState, LoadingState } from '../../ui/States';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Button, Field } from '../../ui/kit';
import { Stepper } from '../../ui/Stepper';
import { colors, spacing, radius, type as fontSize } from '../../theme';

export default function NewRoute() {
  const signedIn = useRequireSession('/documents/new');
  return signedIn ? <NewScreen /> : null;
}

function Choices({ label, options, value, onPick }: { label: string; options: string[]; value: string; onPick: (v: string) => void }) {
  return (
    <View style={{ marginBottom: spacing.md }}>
      <Text style={st.label}>{label}</Text>
      <View style={st.chips}>
        {options.map((o) => (
          <Pressable key={o} onPress={() => onPick(o)} accessibilityRole="radio" accessibilityState={{ selected: value === o }}>
            <Text style={[st.chip, value === o && st.chipOn]}>{o}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function NewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const form = useDocuments((s) => s.form);
  const [title, setTitle] = useState('');
  const [docType, setDocType] = useState('');
  const [division, setDivision] = useState('GENERAL');
  const [clearance, setClearance] = useState<number | null>(null);
  const [body, setBody] = useState('');
  const [extra, setExtra] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { void useDocuments.getState().loadForm(); }, []);
  useEffect(() => () => { useDocuments.getState().clearError(); }, []);

  const type = docType || form?.doc_types[0] || '';
  const fields = form?.typed_fields[type] ?? [];
  const level = clearance ?? form?.default_clearance ?? 1;
  const valueOf = (key: string, def: unknown) => extra[`${type}.${key}`] ?? String(def ?? '');

  async function submit() {
    if (!form) return;
    setBusy(true);
    setError('');
    useDocuments.getState().clearError();
    try {
      const values: Record<string, string> = {};
      for (const f of fields) values[f.key] = valueOf(f.key, f.default);
      const id = await useDocuments.getState().create({ title: title.trim(), doc_type: type, division, clearance: level, body, extra: values });
      router.replace(`/documents/${id}`);
    } catch (e) {
      setError((e as { message?: string }).message || 'Could not create the document.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title="NEW DOCUMENT" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl }} keyboardShouldPersistTaps="handled">
        {!form ? <LoadingState text="LOADING THE FORM..." /> : (
          <>
            <Field label="Title" value={title} onChangeText={setTitle} autoCapitalize="sentences" />
            <Choices label="Type" options={form.doc_types} value={type} onPick={setDocType} />
            <Choices label="Division" options={form.divisions} value={division} onPick={setDivision} />
            <Stepper label="Clearance" value={level} range={{ min: 1, max: form.clearance_max }} onChange={setClearance} />
            {fields.map((f) => f.kind === 'rank' ? (
              <Choices key={`${type}.${f.key}`} label={f.label} options={form.ranks} value={valueOf(f.key, f.default)}
                onPick={(v) => setExtra((x) => ({ ...x, [`${type}.${f.key}`]: v }))} />
            ) : (
              <Field key={`${type}.${f.key}`} label={f.label} value={valueOf(f.key, f.default)} autoCapitalize="sentences"
                onChangeText={(v) => setExtra((x) => ({ ...x, [`${type}.${f.key}`]: v }))} />
            ))}
            <Field label="Body" value={body} onChangeText={setBody} multiline autoCapitalize="sentences" />
            {error ? <Text style={st.error}>{error}</Text> : null}
            <Button label="SAVE" onPress={() => void submit()} disabled={busy || !title.trim() || !body.trim()} />
            <Button label="CANCEL" kind="plain" onPress={() => router.back()} />
          </>
        )}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  muted: { color: colors.muted, fontSize: fontSize.caption },
  error: { color: colors.error, marginBottom: spacing.sm },
  label: { color: colors.muted, fontSize: fontSize.caption, marginBottom: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { color: colors.muted, fontSize: fontSize.small, borderWidth: 1, borderColor: colors.line, borderRadius: radius.pill, overflow: 'hidden', paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  chipOn: { color: colors.accent, borderColor: colors.accent, backgroundColor: colors.cardHigh },
});
