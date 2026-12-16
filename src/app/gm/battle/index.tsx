import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRequireSession } from '../../../notify/useRequireSession';
import { useGmBattle } from '../../../store/gmBattle';
import { SessionEditor, type SessionValues } from '../../../battle/SessionEditor';
import { sessionLabel, sizeLabel } from '../../../battle/gm';
import { Toast } from '../../../ui/Toast';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { Button, Card, ListRow } from '../../../ui/kit';
import { EmptyState, ErrorState, LoadingState } from '../../../ui/States';
import { colors, radius, spacing, type } from '../../../theme';

export default function GmBattleListRoute() {
  const signedIn = useRequireSession('/gm/battle');
  return signedIn ? <GmBattleList /> : null;
}

function GmBattleList() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const sessions = useGmBattle((s) => s.sessions);
  const form = useGmBattle((s) => s.sessionForm);
  const loadError = useGmBattle((s) => s.loadError);
  const error = useGmBattle((s) => s.error);
  const notice = useGmBattle((s) => s.notice);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);

  useFocusEffect(useCallback(() => {
    useGmBattle.getState().watchList(true);
    void useGmBattle.getState().loadSessions();
    return () => { useGmBattle.getState().watchList(false); };
  }, []));

  async function create(values: Partial<SessionValues>) {
    setBusy(true);
    useGmBattle.getState().clearError();
    try {
      const id = await useGmBattle.getState().createSession(values.title ?? '', values.cols ?? 0, values.rows ?? 0);
      setCreating(false);
      router.push(`/gm/battle/${id}` as any);
    } catch { /* the store shows the PC's text */ } finally { setBusy(false); }
  }

  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title="BATTLE" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl * 3 }} keyboardShouldPersistTaps="handled">
        {creating && form ? (
          <SessionEditor form={form} all label="NEW SESSION" busy={busy} onSubmit={(v) => { void create(v); }} onCancel={() => setCreating(false)} />
        ) : <Button label="NEW SESSION" onPress={() => setCreating(true)} disabled={!form} />}
        {sessions === null ? (
          loadError ? <ErrorState message={loadError} onRetry={() => void useGmBattle.getState().loadSessions()} /> : <LoadingState text="LOADING..." />
        ) : sessions.length === 0 ? <EmptyState title="No battle sessions yet: NEW SESSION." />
          : (
            <Card style={{ paddingVertical: spacing.xs, marginTop: spacing.sm }}>
              {sessions.map((row, i) => (
                <ListRow key={row.id} first={i === 0} title={sessionLabel(row)} subtitle={`${sizeLabel(row)} cells`} chevron
                  onPress={() => router.push(`/gm/battle/${row.id}` as any)} />
              ))}
            </Card>
          )}
      </ScrollView>
      <Toast error={error} notice={notice} onDismiss={() => { useGmBattle.getState().clearError(); useGmBattle.getState().setNotice(null); }} />
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
});
