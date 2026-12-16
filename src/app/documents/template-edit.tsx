import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRequireSession } from '../../notify/useRequireSession';
import { useDocuments } from '../../store/documents';
import * as api from '../../api/documents';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Button, Field } from '../../ui/kit';
import { templateRenameNote } from '../../documents/format';
import { colors, spacing, radius, type } from '../../theme';

// The PC's default body for a new template.
const DEFAULT_TEMPLATE_BODY_PATTERN =
  '{title}\n\nDivision: {division}\n' +
  'Clearance: {clearance} - {clearance_name}\n\n' +
  'Prepared by {created_by} // {timestamp}';
const TYPES = ['text', 'multiline', 'number', 'choice', 'document_number'];
const INDENTS = [0, 2, 4, 8];

type Draft = { key: string; label: string; type: string; required: boolean; default: string; options: string; indent: number };

const toDraft = (f: Partial<api.TemplateField>): Draft => ({
  key: f.key ?? '', label: f.label ?? '', type: f.type ?? 'text', required: !!f.required,
  default: f.default == null ? '' : String(f.default), options: (f.options ?? []).join('\n'), indent: Number(f.indent ?? 0),
});
const fromDraft = (d: Draft): api.TemplateField => ({
  key: d.key.trim(), label: d.label.trim(), type: d.type, required: d.required, default: d.default,
  options: d.type === 'choice' ? d.options.split('\n').map((o) => o.trim()).filter(Boolean) : [], indent: d.indent,
});

export default function TemplateEditRoute() {
  const { name } = useLocalSearchParams<{ name?: string }>();
  const signedIn = useRequireSession('/documents/templates');
  return signedIn ? <TemplateEditScreen name={name ? String(name) : null} /> : null;
}

function Choices<T extends string | number>({ label, options, value, onPick }: { label: string; options: T[]; value: T; onPick: (v: T) => void }) {
  return (
    <View style={{ marginBottom: spacing.md }}>
      <Text style={st.label}>{label}</Text>
      <View style={st.chips}>
        {options.map((o) => (
          <Pressable key={String(o)} onPress={() => onPick(o)} accessibilityRole="radio" accessibilityState={{ selected: value === o }}>
            <Text style={[st.chip, value === o && st.chipOn]}>{String(o)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function TemplateEditScreen({ name: editing }: { name: string | null }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const form = useDocuments((s) => s.form);
  const [name, setName] = useState(editing ?? '');
  const [category, setCategory] = useState('GENERAL');
  const [fields, setFields] = useState<Draft[]>([]);
  const [pattern, setPattern] = useState(DEFAULT_TEMPLATE_BODY_PATTERN);
  const [open, setOpen] = useState<number | null>(null);
  const [ready, setReady] = useState(editing === null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { void useDocuments.getState().loadForm(); }, []);
  useEffect(() => {
    if (editing === null) return;
    void (async () => {
      try {
        const t = (await api.templates()).find((x) => x.name === editing);
        if (!t) { setError('Template not found.'); return; }
        setCategory(t.doc_type);
        setFields((t.fields ?? []).map(toDraft));
        setPattern(t.body_pattern ?? '');
        setReady(true);
      } catch (e) {
        setError((e as { message?: string }).message || 'Could not load the template.');
      }
    })();
  }, [editing]);

  const categories = [...(form?.doc_types ?? []), 'CUSTOM'];
  const patch = (i: number, p: Partial<Draft>) => setFields((fs) => fs.map((f, j) => (j === i ? { ...f, ...p } : f)));

  async function submit() {
    setBusy(true);
    setError('');
    try {
      await useDocuments.getState().saveTemplate(name.trim(), { doc_type: category, fields: fields.map(fromDraft), body_pattern: pattern });
      router.back();
    } catch (e) {
      setError((e as { message?: string }).message || 'Could not save the template.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title={editing === null ? 'NEW TEMPLATE' : 'EDIT TEMPLATE'} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl }} keyboardShouldPersistTaps="handled">
        {!ready ? <Text style={error ? st.error : st.muted}>{error || 'LOADING THE TEMPLATE...'}</Text> : (
          <>
            <Field label="Name" value={name} onChangeText={setName} autoCapitalize="characters" />
            {templateRenameNote(editing, name) ? <Text style={st.muted}>{templateRenameNote(editing, name)}</Text> : null}
            <Choices label="Category" options={categories} value={category} onPick={setCategory} />
            <Text style={st.label}>Fields</Text>
            {fields.map((f, i) => (
              <View key={i} style={st.card}>
                <Pressable onPress={() => setOpen(open === i ? null : i)} accessibilityRole="button">
                  <Text style={st.cardText}>{`${f.key || '(new)'} // ${f.type}${f.required ? ' // REQUIRED' : ''}`}</Text>
                </Pressable>
                {open === i ? (
                  <View style={{ marginTop: spacing.sm }}>
                    <Field label="Key" value={f.key} onChangeText={(v) => patch(i, { key: v })} />
                    <Field label="Label" value={f.label} onChangeText={(v) => patch(i, { label: v })} autoCapitalize="sentences" />
                    <Choices label="Type" options={TYPES} value={f.type} onPick={(v) => patch(i, { type: v })} />
                    <Choices label="Required" options={['YES', 'NO']} value={f.required ? 'YES' : 'NO'} onPick={(v) => patch(i, { required: v === 'YES' })} />
                    <Field label="Default" value={f.default} onChangeText={(v) => patch(i, { default: v })} autoCapitalize="sentences" />
                    {f.type === 'choice' ? <Field label="Options (one per line)" value={f.options} onChangeText={(v) => patch(i, { options: v })} multiline autoCapitalize="sentences" /> : null}
                    <Choices label="Indent" options={INDENTS} value={f.indent} onPick={(v) => patch(i, { indent: v })} />
                    <Button label="REMOVE FIELD" kind="danger" onPress={() => { setFields((fs) => fs.filter((_, j) => j !== i)); setOpen(null); }} />
                  </View>
                ) : null}
              </View>
            ))}
            <Button label="ADD FIELD" kind="plain" onPress={() => { setFields((fs) => [...fs, toDraft({})]); setOpen(fields.length); }} />
            <Field label="Body pattern" value={pattern} onChangeText={setPattern} multiline autoCapitalize="sentences" />
            {error ? <Text style={st.error}>{error}</Text> : null}
            <Button label="SAVE" onPress={() => void submit()} disabled={busy || !name.trim()} />
            <Button label="CANCEL" kind="plain" onPress={() => router.back()} />
          </>
        )}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  muted: { color: colors.muted, fontSize: type.caption },
  error: { color: colors.error, marginBottom: spacing.sm },
  title: { color: colors.accent, fontSize: type.heading, fontWeight: '700', marginBottom: spacing.md },
  label: { color: colors.muted, fontSize: type.caption, marginBottom: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { color: colors.muted, fontSize: type.small, borderWidth: 1, borderColor: colors.line, borderRadius: radius.pill, overflow: 'hidden', paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  chipOn: { color: colors.accent, borderColor: colors.accent, backgroundColor: colors.cardHigh },
  card: { backgroundColor: colors.card, padding: spacing.lg, marginBottom: spacing.sm, borderRadius: radius.lg },
  cardText: { color: colors.text },
});
