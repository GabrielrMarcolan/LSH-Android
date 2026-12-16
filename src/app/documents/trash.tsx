import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRequireSession } from '../../notify/useRequireSession';
import { useDocuments } from '../../store/documents';
import { NOT_IN_TRASH, RESTORED, rowLine, stamp } from '../../documents/format';
import { Toast } from '../../ui/Toast';
import { EmptyState, LoadingState } from '../../ui/States';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Button } from '../../ui/kit';
import { colors, spacing, radius, type } from '../../theme';

export default function TrashRoute() {
  const signedIn = useRequireSession('/documents/trash');
  return signedIn ? <TrashScreen /> : null;
}

function TrashScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const trash = useDocuments((s) => s.trash);
  const error = useDocuments((s) => s.error);
  const loadError = useDocuments((s) => s.loadError);
  const [notice, setNotice] = useState('');
  const [fail, setFail] = useState('');
  const [busy, setBusy] = useState(false);

  useFocusEffect(useCallback(() => {
    useDocuments.getState().watchTrash(true);
    void useDocuments.getState().refresh();
    return () => useDocuments.getState().watchTrash(false);
  }, []));
  useEffect(() => () => { useDocuments.getState().clearError(); }, []);

  async function restore(id: number) {
    setBusy(true);
    setNotice('');
    setFail('');
    useDocuments.getState().clearError();
    try {
      setNotice((await useDocuments.getState().restore(id)) ? RESTORED : NOT_IN_TRASH);
    } catch (e) {
      if (!useDocuments.getState().error) setFail((e as { message?: string }).message || 'Could not restore it.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title="TRASH" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl * 3 }}>
        {loadError && trash === null ? <Text style={st.error}>{loadError}</Text>
          : trash === null ? <LoadingState text="LOADING THE TRASH..." />
            : trash.length === 0 ? <EmptyState title="The trash is empty." /> : trash.map((d) => (
              <View key={d.id} style={st.card}>
                <Text style={st.docTitle}>{d.title}</Text>
                <Text style={st.muted}>{`${rowLine(d)}  ·  deleted ${stamp(d.deleted_at)}`}</Text>
                <Button label="RESTORE" onPress={() => void restore(d.id)} disabled={busy} />
              </View>
            ))}
      </ScrollView>
      <Toast error={fail || error} notice={notice} onDismiss={() => { setNotice(''); setFail(''); useDocuments.getState().clearError(); }} />
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  muted: { color: colors.muted, fontSize: type.caption, marginBottom: spacing.sm },
  error: { color: colors.error, marginBottom: spacing.sm },
  card: { backgroundColor: colors.card, padding: spacing.lg, marginBottom: spacing.sm, borderRadius: radius.lg },
  docTitle: { color: colors.text, fontWeight: '600', marginBottom: spacing.xs },
});
