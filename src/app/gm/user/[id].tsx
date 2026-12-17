import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRequireSession } from '../../../notify/useRequireSession';
import { useSession } from '../../../store/session';
import { useGm } from '../../../store/gm';
import type { AccountValues } from '../../../api/gm';
import { formatDateTime } from '../../../chat/format';
import { AccountForm } from '../../../gm/AccountForm';
import { Toast } from '../../../ui/Toast';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { Button, Row } from '../../../ui/kit';
import { colors, spacing, type } from '../../../theme';

export default function UserRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const signedIn = useRequireSession(`/gm/user/${id}`);
  return signedIn ? <UserScreen /> : null;
}

function UserScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const uid = Number(id);
  const admin = useSession((s) => s.current?.user.is_admin) ?? false;
  const form = useGm((s) => s.form);
  const openId = useGm((s) => s.openId);
  const phones = useGm((s) => s.phones);
  const username = useGm((s) => s.users?.find((u) => u.id === uid)?.username ?? `#${uid}`);
  const revoked = useGm((s) => s.revoked);
  const error = useGm((s) => s.error);
  const notice = useGm((s) => s.notice);
  const [fail, setFail] = useState('');
  const [busy, setBusy] = useState(false);
  const leaving = useRef(false);

  useFocusEffect(useCallback(() => {
    if (leaving.current) return;
    void useGm.getState().open(uid).then(() => { if (admin) void useGm.getState().loadPhones(uid); });
  }, [uid, admin]));
  // (leaving never clears error / notice: when the server refused this account, the list's Toast shows why)
  useEffect(() => () => { useGm.getState().close(uid); }, [uid]);

  // The server refused THIS account (or it is gone): the list shows why (its Toast keeps the text); go back, once.
  useEffect(() => {
    if (revoked !== uid || leaving.current) return;
    leaving.current = true;
    router.back();
  }, [revoked, uid, router]);

  async function save(_username: string, values: AccountValues) {
    setBusy(true);
    setFail('');
    useGm.getState().clearError();
    try {
      await useGm.getState().saveUser(uid, values);
    } catch (e) {
      if (!useGm.getState().error) setFail((e as { message?: string }).message || 'Could not save.');
    } finally {
      setBusy(false);
    }
  }

  function confirmDeactivate() {
    Alert.alert('DEACTIVATE USER', `Deactivate ${username}?`, [
      { text: 'CANCEL', style: 'cancel' },
      { text: 'DEACTIVATE', style: 'destructive', onPress: () => { void deactivate(); } },
    ]);
  }

  async function deactivate() {
    setBusy(true);
    setFail('');
    useGm.getState().clearError();
    try {
      await useGm.getState().deactivateUser(uid);
      leaving.current = true;
      router.back();
    } catch (e) {
      if (!useGm.getState().error) setFail((e as { message?: string }).message || 'Could not deactivate.');
    } finally {
      setBusy(false);
    }
  }

  async function revoke(sid: number) {
    useGm.getState().clearError();
    try { await useGm.getState().revokePhone(uid, sid); } catch { /* the store shows why */ }
  }

  const ready = form !== null && openId === uid;
  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title={username} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl * 3 }} keyboardShouldPersistTaps="handled">
        {!ready ? <Text style={st.muted}>LOADING THE ACCOUNT...</Text> : (
          <>
            <AccountForm key={uid} form={form} create={false} submitLabel="SAVE" busy={busy} onSubmit={save} />
            {fail ? <Text style={st.error}>{fail}</Text> : null}
            <Button label="DEACTIVATE" kind="danger" onPress={confirmDeactivate} disabled={busy} />
            {admin ? (
              <View style={{ marginTop: spacing.lg }}>
                <Text style={st.head}>PHONES</Text>
                {phones === null ? <Text style={st.muted}>LOADING...</Text>
                  : phones.length === 0 ? <Text style={st.muted}>No phones signed in.</Text> : phones.map((p) => (
                    <Row key={p.id} style={{ justifyContent: 'space-between', marginTop: spacing.sm }}>
                      <View style={{ flex: 1 }}>
                        <Text style={st.name}>{p.device || 'Phone'}</Text>
                        <Text style={st.muted}>{`${formatDateTime(p.created)}${p.last_seen ? `  ·  last seen ${formatDateTime(p.last_seen)}` : ''}`}</Text>
                      </View>
                      <View style={{ minWidth: 120 }}><Button small label="REVOKE" kind="danger" onPress={() => void revoke(p.id)} /></View>
                    </Row>
                  ))}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
      <Toast error={error} notice={notice} onDismiss={() => { useGm.getState().clearError(); useGm.getState().setNotice(null); }} />
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  muted: { color: colors.muted, fontSize: type.caption },
  error: { color: colors.error, marginBottom: spacing.sm },
  head: { color: colors.muted, fontSize: type.caption, fontWeight: '600' },
  name: { color: colors.text, fontSize: type.body, fontWeight: '600' },
});
