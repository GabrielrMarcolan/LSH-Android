import React, { useState } from 'react';
import { Text, View } from 'react-native';
import type { SessionForm } from '../api/gmBattle';
import { Stepper } from '../ui/Stepper';
import { Button, Field, Row } from '../ui/kit';
import { colors, radius, spacing, type } from '../theme';
import { displayLabel } from '../ui/look';

export type SessionValues = { title: string; cols: number; rows: number };

/** The PC's New battle session / Map size dialog: name, width and height (the ranges come from the server's form). `onSubmit` gets the fields the GM touched (all of them when `all`). */
export function SessionEditor({ form, initial, all, label, busy, onSubmit, onCancel }: {
  form: SessionForm; initial?: SessionValues; all: boolean; label: string; busy: boolean;
  onSubmit: (values: Partial<SessionValues>) => void; onCancel: () => void;
}) {
  const start: SessionValues = initial ?? { title: '', cols: form.cols.default, rows: form.rows.default };
  const [title, setTitle] = useState(start.title);
  const [cols, setCols] = useState(start.cols);
  const [rows, setRows] = useState(start.rows);

  function submit() {
    const out: Partial<SessionValues> = {};
    if (all || title.trim() !== start.title) out.title = title.trim();
    if (all || cols !== start.cols) out.cols = cols;
    if (all || rows !== start.rows) out.rows = rows;
    onSubmit(out);
  }

  return (
    <View style={{ marginTop: spacing.md, padding: spacing.lg, backgroundColor: colors.card, borderRadius: radius.lg }}>
      <Text style={{ color: colors.muted, fontSize: type.caption, fontWeight: '600', marginBottom: spacing.sm }}>{displayLabel(label)}</Text>
      <Field label={form.name.label.toUpperCase()} value={title} onChangeText={(v) => setTitle(v.slice(0, form.name.max))} placeholder={form.name.placeholder} autoCapitalize="sentences" />
      <Stepper label={form.cols.label} value={cols} range={{ min: form.cols.min, max: form.cols.max }} onChange={setCols} />
      <Stepper label={form.rows.label} value={rows} range={{ min: form.rows.min, max: form.rows.max }} onChange={setRows} />
      <Row style={{ marginTop: spacing.md, gap: spacing.sm }}>
        <View style={{ flex: 1 }}><Button label="SAVE" onPress={submit} disabled={busy || (all && !title.trim())} /></View>
        <View style={{ flex: 1 }}><Button label="CANCEL" kind="plain" onPress={onCancel} /></View>
      </Row>
    </View>
  );
}
