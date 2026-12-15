import React, { useCallback, useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRequireSession } from '../../notify/useRequireSession';
import { useGm } from '../../store/gm';
import { Toast } from '../../ui/Toast';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Button } from '../../ui/kit';
import { colors, font, spacing } from '../../theme';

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
        {loadError && users === null ? (
          <>
            <Text style={st.error}>{loadError}</Text>
            <Button label="RETRY" onPress={() => void useGm.getState().refresh()} />
          </>
        ) : users === null ? <Text style={st.muted}>LOADING THE ACCOUNTS...</Text>
          : users.length === 0 ? <Text style={st.muted}>No accounts.</Text> : users.map((u) => (
            <Pressable key={u.id} onPress={() => router.push(`/gm/user/${u.id}` as any)} accessibilityRole="button" style={[st.card, !u.active && { opacity: 0.55 }]}>
              <Text style={st.name}>{`${u.username}  ·  ${u.display_name}`}</Text>
              <Text style={st.muted}>{`${u.rank}  ·  GRADE ${u.credit_grade}  ·  ${u.division || '-'}`}</Text>
              <Text style={st.muted}>{`CLEARANCE ${u.clearance}  ·  ${u.role}  ·  ${u.active ? 'ACTIVE' : 'INACTIVE'}`}</Text>
            </Pressable>
          ))}
      </ScrollView>
      <Toast error={error} notice={notice} onDismiss={() => { useGm.getState().clearError(); useGm.getState().setNotice(null); }} />
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  muted: { color: colors.muted, fontSize: 12 },
  error: { color: colors.error, marginBottom: spacing.sm },
  card: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, padding: spacing.md, marginTop: spacing.sm, borderRadius: 6 },
  name: { color: colors.text, fontFamily: font.mono, fontWeight: '700', marginBottom: spacing.xs },
});
