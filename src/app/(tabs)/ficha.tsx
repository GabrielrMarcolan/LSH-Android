import React, { useCallback, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSession } from '../../store/session';
import { useSheets } from '../../store/sheets';
import { useDiscord } from '../../store/discord';
import { linkCodeText } from '../../discord/format';
import { linkHint, sheetLine } from '../../ficha/format';
import { Button, Card, ListRow, Row, Title } from '../../ui/kit';
import { EmptyState, ErrorState } from '../../ui/States';
import { colors, font, spacing, type } from '../../theme';

function LinkDiscord() {
  const linked = useDiscord((s) => s.linked);
  const code = useDiscord((s) => s.code);
  const error = useDiscord((s) => s.error);
  const notice = useDiscord((s) => s.notice);
  const [busy, setBusy] = useState(false);
  useFocusEffect(useCallback(() => {
    void useDiscord.getState().loadLink().catch(() => {});
    return () => { useDiscord.getState().stopPolling(); useDiscord.getState().clearError(); useDiscord.getState().setNotice(null); }; // (leaving the tab stops the poll)
  }, []));
  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f(); } catch { /* the store's Toast text */ } finally { setBusy(false); } };
  const said = error ? <Text style={[st.hint, { color: colors.error }]}>{error}</Text> : notice ? <Text style={st.hint}>{notice}</Text> : null;
  if (linked === null) return said;
  if (linked) return <View>{said}<Button label="UNLINK DISCORD" kind="plain" disabled={busy} onPress={() => void run(() => useDiscord.getState().unlink())} /></View>;
  return (
    <View>
      {said}
      {code ? <Text selectable style={[st.hint, { fontFamily: font.mono }]}>{linkCodeText(code.code)}</Text> : null}
      <Button label={code ? 'NEW CODE' : 'LINK DISCORD: GET CODE'} kind="plain" disabled={busy} onPress={() => void run(() => useDiscord.getState().getCode())} />
    </View>
  );
}

export default function FichaTab() {
  const router = useRouter();
  const admin = useSession((s) => s.current?.user.is_admin) ?? false;
  const list = useSheets((s) => s.list);
  const linked = useSheets((s) => s.discordLinked);
  const waiting = useSheets((s) => s.requestsWaiting);
  const error = useSheets((s) => s.error);
  const loaded = useSheets((s) => s.version !== null);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await useSheets.getState().refresh(); } finally { setRefreshing(false); }
  }, []);
  useFocusEffect(useCallback(() => { void useSheets.getState().refresh(); }, []));

  const requests = admin ? (waiting ? `📨 REQUESTS (${waiting})` : '📨 REQUESTS') : '📨 MY REQUESTS';

  return (
    <View style={st.screen}>
      <View style={st.head}>
        <Title>FICHA</Title>
        <Row>
          <View style={{ flex: 1 }}><Button label={admin ? 'NEW FICHA' : 'NEW FICHA (ask the GM)'} onPress={() => router.push('/ficha/new')} /></View>
          <View style={{ flex: 1 }}><Button label={requests} onPress={() => router.push('/ficha/requests')} /></View>
        </Row>
        {!linked ? <Text style={st.hint}>{linkHint(admin)}</Text> : null}
        <LinkDiscord />
      </View>
      <Card style={st.listCard}>
      <FlatList
        data={list}
        keyExtractor={(s) => String(s.id)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.accent} />}
        ListEmptyComponent={!loaded && error ? (
          <ErrorState message={error} onRetry={() => { useSheets.getState().clearError(); void refresh(); }} />
        ) : <EmptyState title="No fichas yet." />}
        renderItem={({ item, index }) => {
          const line = sheetLine(item, admin);
          return (
            <ListRow
              first={index === 0}
              chevron
              right={line.down ? <View style={st.downDot} /> : undefined}
              title={line.title}
              color={line.down ? colors.error : undefined}
              subtitle={line.stats}
              onPress={() => router.push(`/ficha/${item.id}`)}
            />
          );
        }}
      />
      </Card>
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  head: { padding: spacing.lg, paddingBottom: spacing.sm },
  hint: { color: colors.muted, fontSize: type.small, marginBottom: spacing.sm },
  downDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.error },
  listCard: { flex: 1, marginHorizontal: spacing.lg, paddingVertical: spacing.xs },
});
