import React, { useCallback } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRequireSession } from '../../notify/useRequireSession';
import { useGm } from '../../store/gm';
import type { GmMenu } from '../../api/gm';
import { Toast } from '../../ui/Toast';
import { displayLabel } from '../../ui/look';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Card, ListRow } from '../../ui/kit';
import { ErrorState, LoadingState } from '../../ui/States';
import { colors, spacing } from '../../theme';

export default function GmRoute() {
  const signedIn = useRequireSession('/gm');
  return signedIn ? <GmScreen /> : null;
}

type Entry = { label: string; route: string; show: boolean };

/** The menu's entries, by what the server's caps allow. Later steps append their admin-only entries here. */
function entries(m: GmMenu): Entry[] {
  const list: Entry[] = [
    { label: 'USERS', route: '/gm/users', show: m.can_manage_users },
    { label: `SHEET REQUESTS (${m.pending.sheet_requests})`, route: '/ficha/requests', show: m.is_admin },
    { label: `SQUAD REQUESTS (${m.pending.squad_requests})`, route: '/squads', show: m.is_admin },
    { label: 'ECONOMY', route: '/gm/economy', show: m.is_admin },
    { label: 'ARSENAL CATALOG', route: '/gm/arsenal', show: m.is_admin },
    { label: 'ITEM TYPES', route: '/gm/item-types', show: m.is_admin },
    { label: 'RESEARCH (GM)', route: '/gm/research', show: m.is_admin },
    { label: 'BATTLE', route: '/gm/battle', show: m.is_admin },
    { label: 'TERRAIN TYPES', route: '/gm/terrain-types', show: m.is_admin },
    { label: 'CONDITION TYPES', route: '/gm/condition-types', show: m.is_admin },
    { label: 'OPERATIONS', route: '/gm/operations', show: m.is_admin },
    { label: 'CAMPAIGN', route: '/gm/campaign', show: m.is_admin },
    { label: 'MISSION BANK', route: '/gm/bank', show: m.is_admin },
    { label: 'ENEMY REGISTER', route: '/gm/enemies', show: m.is_admin },
    { label: 'DISCORD WEBHOOKS', route: '/gm/discord', show: m.is_admin },
  ];
  return list.filter((e) => e.show);
}

function GmScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const menu = useGm((s) => s.menu);
  const refused = useGm((s) => s.menuRefused);
  const menuError = useGm((s) => s.menuError);
  const error = useGm((s) => s.error);
  const notice = useGm((s) => s.notice);

  useFocusEffect(useCallback(() => { void useGm.getState().loadMenu(); }, []));

  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title="GM" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl * 3 }}>
        {refused ? <ErrorState message={menuError || 'Administrator privileges are required.'} />
          : menu === null && menuError ? <ErrorState message={menuError} onRetry={() => void useGm.getState().loadMenu()} />
            : menu === null ? <LoadingState text="LOADING..." />
              : (
                <Card style={{ paddingVertical: spacing.xs }}>
                  {entries(menu).map((e, i) => (
                    <ListRow key={e.label} first={i === 0} title={displayLabel(e.label)} chevron onPress={() => router.push(e.route as any)} />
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
