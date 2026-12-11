import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { AccountValues, UserForm } from '../api/gm';
import { Button, Field } from '../ui/kit';
import { Stepper } from '../ui/Stepper';
import { colors, font, spacing } from '../theme';

function Choices({ label, options, value, onPick }: { label: string; options: string[]; value: string; onPick: (v: string) => void }) {
  return (
    <View style={{ marginBottom: spacing.md }}>
      <Text style={st.label}>{label}</Text>
      <View style={st.chips}>
        {options.map((o) => (
          <Pressable key={o || 'none'} onPress={() => onPick(o)} accessibilityRole="radio" accessibilityState={{ selected: value === o }}>
            <Text style={[st.chip, value === o && st.chipOn]}>{o || '(NONE)'}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** The create / edit account fields, from the server's `form` (choices and defaults). The password lives only in
 *  this component's state: it is handed to `onSubmit` once and wiped right after the request, win or lose. */
export function AccountForm({ form, create, submitLabel, busy, onSubmit }: {
  form: UserForm; create: boolean; submitLabel: string; busy: boolean;
  onSubmit: (username: string, values: AccountValues) => Promise<void>;
}) {
  const d = form.defaults;
  const [username, setUsername] = useState('');
  const [display, setDisplay] = useState(d.display_name);
  const [password, setPassword] = useState('');
  const [rank, setRank] = useState(d.rank);
  const [grade, setGrade] = useState(d.credit_grade);
  const [division, setDivision] = useState(d.division);
  const [clearance, setClearance] = useState(d.clearance);
  const [role, setRole] = useState(d.role);

  async function submit() {
    const values: AccountValues = {
      display_name: display, rank, credit_grade: grade, division, clearance, role, password,
    };
    try {
      await onSubmit(username, values);
    } finally {
      setPassword('');
    }
  }

  const ready = (!create || (username.trim() && password)) && display.trim();
  return (
    <>
      {create ? <Field label="Username" value={username} onChangeText={setUsername} /> : null}
      <Field label="Display name" value={display} onChangeText={setDisplay} autoCapitalize="words" />
      <Field label={create ? 'Password (10+ characters)' : 'New password (optional)'} value={password} onChangeText={setPassword} secure
        placeholder={create ? undefined : 'Leave blank to keep current password'} />
      <Choices label="Rank" options={form.ranks} value={rank} onPick={setRank} />
      <Choices label="Credit grade" options={form.grades} value={grade} onPick={setGrade} />
      <Choices label="Division" options={form.divisions} value={division} onPick={setDivision} />
      <Stepper label="Clearance" value={clearance} range={{ min: form.clearance_min, max: form.clearance_max }} onChange={setClearance} />
      <Choices label="Role" options={form.roles} value={role} onPick={setRole} />
      <Button label={submitLabel} onPress={() => void submit()} disabled={busy || !ready} />
    </>
  );
}

const st = StyleSheet.create({
  label: { color: colors.muted, fontFamily: font.mono, fontSize: 12, marginBottom: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { color: colors.muted, fontFamily: font.mono, fontSize: 12, borderWidth: 1, borderColor: colors.line, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  chipOn: { color: colors.green, borderColor: colors.green },
});
