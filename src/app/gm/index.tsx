import React, { useCallback } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRequireSession } from '../../notify/useRequireSession';
import { useGm } from '../../store/gm';
import type { GmMenu } from '../../api/gm';
import { Toast } from '../../ui/Toast';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Button, Row } from '../../ui/kit';
import { colors, font, spacing } from '../../theme';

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
        {refused ? <Text style={st.error}>{menuError || 'Administrator privileges are required.'}</Text>
          : menu === null && menuError ? (
            <>
              <Text style={st.error}>{menuError}</Text>
              <Button label="RETRY" onPress={() => void useGm.getState().loadMenu()} />
            </>
          ) : menu === null ? <Text style={st.muted}>LOADING...</Text>
            : entries(menu).map((e) => (
              <Pressable key={e.label} onPress={() => router.push(e.route as any)} accessibilityRole="button">
                <Row style={{ justifyContent: 'space-between', marginTop: spacing.md }}>
                  <Text style={{ color: colors.text, fontFamily: font.mono }}>{e.label}</Text>
                  <Text style={{ color: colors.green, fontFamily: font.mono, fontWeight: '700' }}>OPEN</Text>
                </Row>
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
  error: { color: colors.error },
});
