import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRequireSession } from '../../../notify/useRequireSession';
import { useGm } from '../../../store/gm';
import type { AccountValues } from '../../../api/gm';
import { AccountForm } from '../../../gm/AccountForm';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { Button } from '../../../ui/kit';
import { colors, spacing, type } from '../../../theme';

export default function NewUserRoute() {
  const signedIn = useRequireSession('/gm/user/new');
  return signedIn ? <NewUserScreen /> : null;
}

function NewUserScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const form = useGm((s) => s.form);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    useGm.getState().close();
    void useGm.getState().loadForm();
  }, []);
  useEffect(() => () => { useGm.getState().clearError(); }, []);

  async function submit(username: string, values: AccountValues) {
    setBusy(true);
    setError('');
    useGm.getState().clearError();
    try {
      await useGm.getState().createUser(username.trim(), values);
      router.back();
    } catch (e) {
      setError((e as { message?: string }).message || 'Could not create the account.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title="CREATE USER" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl }} keyboardShouldPersistTaps="handled">
        {!form ? <Text style={st.muted}>LOADING THE FORM...</Text> : (
          <>
            <AccountForm form={form} create submitLabel="SAVE" busy={busy} onSubmit={submit} />
            {error ? <Text style={st.error}>{error}</Text> : null}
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
});
