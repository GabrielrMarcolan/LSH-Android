import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRequireSession } from '../../notify/useRequireSession';
import { useSession } from '../../store/session';
import { useSheets } from '../../store/sheets';
import { ATTRIBUTES, ATTRIBUTE_LABELS } from '../../ficha/format';
import { newSheetNote, savedToast } from '../../ficha/edit';
import { Button, Field } from '../../ui/kit';
import { Stepper } from '../../ui/Stepper';
import { colors, font, spacing } from '../../theme';

export default function NewRoute() {
  const { game } = useLocalSearchParams<{ game?: string }>();
  const signedIn = useRequireSession('/ficha/new', game);
  return signedIn ? <NewScreen /> : null;
}

function NewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const admin = useSession((s) => s.current?.user.is_admin) ?? false;
  const limit = useSheets((s) => s.attributeLimit);
  const [name, setName] = useState('');
  const [values, setValues] = useState<Record<string, number>>({ vigor: 0, tecnica: 0, mente: 0, nucleo: 0 });
  const [owner, setOwner] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { void useSheets.getState().refresh(); }, []);

  async function submit() {
    setBusy(true);
    setError('');
    useSheets.getState().clearError();
    try {
      const result = await useSheets.getState().create({
        name: name.trim(), vigor: values.vigor, tecnica: values.tecnica, mente: values.mente, nucleo: values.nucleo,
        ...(admin && owner.trim() ? { owner_discord_id: owner.trim() } : {}),
      });
      if (result && (result as { pending?: boolean }).pending) Alert.alert('FICHA', savedToast(result));
      router.back();
    } catch (e) {
      setError((e as { message?: string }).message || 'Could not create the ficha.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <View style={st.header}>
        <View style={{ width: 90 }}><Button label="BACK" kind="plain" onPress={() => router.back()} /></View>
        <Text style={st.title}>NEW FICHA</Text>
        <View style={{ width: 90 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl }} keyboardShouldPersistTaps="handled">
        <Field label="Name" value={name} onChangeText={setName} placeholder="one word, like on Discord" />
        {ATTRIBUTES.map((a) => (
          <Stepper key={a} label={ATTRIBUTE_LABELS[a]} value={values[a]} range={{ min: 0, max: limit }}
            onChange={(v) => setValues((x) => ({ ...x, [a]: v }))} />
        ))}
        {admin ? (
          <View style={{ marginTop: spacing.md }}>
            <Field label="Owner" value={owner} onChangeText={setOwner} placeholder="Discord user id (blank = yours / NPC)" />
          </View>
        ) : null}
        <Text style={st.muted}>{newSheetNote(limit)}</Text>
        {error ? <Text style={st.error}>{error}</Text> : null}
        <Button label={admin ? 'CREATE' : 'SEND TO THE GM'} onPress={() => void submit()} disabled={busy || !name.trim()} />
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.line, paddingTop: spacing.sm },
  title: { flex: 1, color: colors.green, fontFamily: font.mono, fontSize: 18, fontWeight: '700', textAlign: 'center', marginBottom: spacing.sm },
  muted: { color: colors.muted, fontSize: 12, marginVertical: spacing.md },
  error: { color: colors.error, marginBottom: spacing.sm },
});
