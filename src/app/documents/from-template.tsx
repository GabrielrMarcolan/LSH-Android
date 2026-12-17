import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRequireSession } from '../../notify/useRequireSession';
import { useDocuments } from '../../store/documents';
import * as api from '../../api/documents';
import type { TemplateForm } from '../../api/documents';
import { EmptyState, LoadingState } from '../../ui/States';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Button, Field } from '../../ui/kit';
import { Stepper } from '../../ui/Stepper';
import { colors, spacing, radius, type } from '../../theme';

export default function FromTemplateRoute() {
  const signedIn = useRequireSession('/documents/from-template');
  return signedIn ? <FromTemplateScreen /> : null;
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

function FromTemplateScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const templates = useDocuments((s) => s.templates);
  const [name, setName] = useState<string | null>(null);
  const [form, setForm] = useState<TemplateForm | null>(null);
  const [title, setTitle] = useState('');
  const [division, setDivision] = useState('');
  const [clearance, setClearance] = useState<number | null>(null);
  const [timestamp, setTimestamp] = useState('');
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const pickSeq = useRef(0);

  useEffect(() => { void useDocuments.getState().loadTemplates(); }, []);
  useEffect(() => () => { useDocuments.getState().clearError(); }, []);

  async function pick(n: string) {
    const mine = ++pickSeq.current;   // only the latest tap may fill the form (an older answer can arrive last)
    setName(n);
    setForm(null);
    setError('');
    setValues({});
    try {
      const f = await api.templateForm(n);
      if (mine !== pickSeq.current) return;
      setForm(f);
      setDivision(f.default_division);
      setClearance(f.default_clearance);
      setTimestamp(f.timestamp);
      setTitle('');
    } catch (e) {
      if (mine !== pickSeq.current) return;
      setName(null);
      setError((e as { message?: string }).message || 'Could not load the form.');
    }
  }

  const valueOf = (key: string, def: unknown) => values[key] ?? String(def ?? '');

  async function submit() {
    if (!form || !name) return;
    setBusy(true);
    setError('');
    useDocuments.getState().clearError();
    try {
      const out: Record<string, string> = {};
      for (const f of form.fields) out[f.key] = valueOf(f.key, f.default);
      await useDocuments.getState().createFromTemplate(name, {
        title: title.trim(), division, clearance: clearance ?? form.default_clearance, timestamp, values: out,
      });
      useDocuments.getState().setNotice('Document created.');
      router.back();
    } catch (e) {
      setError((e as { message?: string }).message || 'Could not create the document.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title="NEW FROM TEMPLATE" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl }} keyboardShouldPersistTaps="handled">
        {templates === null ? <LoadingState text="LOADING THE TEMPLATES..." />
          : templates.length === 0 ? <EmptyState title="No templates." /> : (
            <View style={{ marginBottom: spacing.md }}>
              <Text style={st.label}>Template</Text>
              {templates.map((t) => (
                <Pressable key={t.name} onPress={() => void pick(t.name)} accessibilityRole="radio" accessibilityState={{ selected: name === t.name }}
                  style={[st.card, name === t.name && st.cardOn]}>
                  <Text style={st.cardText}>{`${t.name} // ${t.doc_type}`}</Text>
                </Pressable>
              ))}
            </View>
          )}
        {name && !form && !error ? <LoadingState text="LOADING THE FORM..." /> : null}
        {form ? (
          <>
            <Field label="Title" value={title} onChangeText={setTitle} autoCapitalize="sentences" />
            <Choices label="Division" options={form.divisions} value={division} onPick={setDivision} />
            <Stepper label="Clearance" value={clearance ?? form.default_clearance} range={{ min: 1, max: form.clearance_max }} onChange={setClearance} />
            <Field label="Timestamp" value={timestamp} onChangeText={setTimestamp} />
            {form.fields.map((f) => {
              const label = f.required ? `${f.label} (required)` : f.label;
              const set = (v: string) => setValues((x) => ({ ...x, [f.key]: v }));
              if (f.type === 'choice') return <Choices key={f.key} label={label} options={f.options} value={valueOf(f.key, f.default)} onPick={set} />;
              if (f.type === 'number' || f.type === 'document_number') {
                return <Field key={f.key} label={label} value={valueOf(f.key, f.default)} onChangeText={(v) => set(v.replace(/[^0-9]/g, ''))} />;
              }
              return <Field key={f.key} label={label} value={valueOf(f.key, f.default)} onChangeText={set} multiline={f.type === 'multiline'} autoCapitalize="sentences" />;
            })}
          </>
        ) : null}
        {error ? <Text style={st.error}>{error}</Text> : null}
        {form ? <Button label="SAVE" onPress={() => void submit()} disabled={busy || !title.trim()} /> : null}
        <Button label="CANCEL" kind="plain" onPress={() => router.back()} />
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  muted: { color: colors.muted, fontSize: type.caption },
  error: { color: colors.error, marginBottom: spacing.sm },
  label: { color: colors.muted, fontSize: type.caption, marginBottom: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { color: colors.muted, fontSize: type.small, borderWidth: 1, borderColor: colors.line, borderRadius: radius.pill, overflow: 'hidden', paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  chipOn: { color: colors.accent, borderColor: colors.accent, backgroundColor: colors.cardHigh },
  card: { borderWidth: 1, borderColor: 'transparent', backgroundColor: colors.card, padding: spacing.lg, marginBottom: spacing.sm, borderRadius: radius.lg },
  cardOn: { borderColor: colors.accent },
  cardText: { color: colors.text },
});
