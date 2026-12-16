import React, { useCallback, useEffect } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRequireSession } from '../../notify/useRequireSession';
import { useGm } from '../../store/gm';
import { Toast } from '../../ui/Toast';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Button, Card, ListRow } from '../../ui/kit';
import { EmptyState, ErrorState, LoadingState } from '../../ui/States';
import { colors, radius, spacing, type } from '../../theme';

export default function UsersRoute() {
  const signedIn = useRequireSession('/gm/users');
  return signedIn ? <UsersScreen /> : null;
}

function UsersScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const users = useGm((s) => s.users);
  const loadError = useGm((s) => s.loadError);
  const error = useGm((s) => s.error);
  const notice = useGm((s) => s.notice);
  const listRefused = useGm((s) => s.listRefused);

  useFocusEffect(useCallback(() => {
    useGm.getState().watchUsers(true);
    void useGm.getState().refresh();
    return () => useGm.getState().watchUsers(false);
  }, []));

  // (the caller lost the manager rights: the previous screen's Toast keeps the server's text)
  useEffect(() => { if (listRefused) router.back(); }, [listRefused, router]);

  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title="USERS" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl * 3 }}>
        <Button label="CREATE USER" onPress={() => router.push('/gm/user/new' as any)} />
        {loadError && users === null ? <ErrorState message={loadError} onRetry={() => void useGm.getState().refresh()} />
          : users === null ? <LoadingState text="LOADING THE ACCOUNTS..." />
            : users.length === 0 ? <EmptyState title="No accounts." /> : (
              <Card style={{ paddingVertical: spacing.xs }}>
                {users.map((u, i) => (
                  <ListRow key={u.id} first={i === 0} title={`${u.username}  ·  ${u.display_name}`}
                    subtitle={`${u.rank}  ·  GRADE ${u.credit_grade}  ·  ${u.division || '-'}
CLEARANCE ${u.clearance}  ·  ${u.role}  ·  ${u.active ? 'ACTIVE' : 'INACTIVE'}`}
                    color={u.active ? undefined : colors.muted} chevron onPress={() => router.push(`/gm/user/${u.id}` as any)} />
                ))}
              </Card>
            )}
      </ScrollView>
      <Toast error={error} notice={notice} onDismiss={() => { useGm.getState().clearError(); useGm.getState().setNotice(null); }} />
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
});
