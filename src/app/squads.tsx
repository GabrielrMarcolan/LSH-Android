import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useRequireSession } from '../notify/useRequireSession';
import { RESET_CODE } from '../store/resources';
import { useSquads } from '../store/squads';
import { useSession } from '../store/session';
import * as chat from '../api/chat';
import type { ChatUser } from '../api/chat';
import type { Squad } from '../api/map';
import {
  NEED_MEMBER, NO_REQUESTS, NO_SQUADS, REQUEST_SENT, isMember, leaderChoices, leaderName, memberIds, pickable, requestLine, squadLine,
  toggle, userLabel,
} from '../squads/format';
import { Toast } from '../ui/Toast';
import { Body, Button, Card, Field, Muted, Row, SectionLabel } from '../ui/kit';
import { PushedScreen } from '../ui/PushedScreen';
import { EmptyState, ErrorState, LoadingState } from '../ui/States';
import { colors, spacing, type } from '../theme';

export default function SquadsRoute() {
  const signedIn = useRequireSession('/squads');
  return signedIn ? <SquadsScreen /> : null;
}

function SquadsScreen() {
  const router = useRouter();
  const me = useSession((s) => s.current?.user);
  const squads = useSquads((s) => s.squads);
  const requests = useSquads((s) => s.requests);
  const error = useSquads((s) => s.error);
  const loadErrors = useSquads((s) => s.loadErrors);
  const [users, setUsers] = useState<ChatUser[]>([]);
  const [notice, setNotice] = useState('');
  const [fail, setFail] = useState('');
  const [busy, setBusy] = useState(false);
  const [joining, setJoining] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [chosen, setChosen] = useState<number[]>([]);
  const [leader, setLeader] = useState<number | null>(null);

  useFocusEffect(useCallback(() => {
    void useSquads.getState().loadSquads();
    void useSquads.getState().loadRequests();
    chat.users().then(setUsers, () => {});
    return () => useSquads.getState().release(['squads', 'requests']);
  }, []));
  useEffect(() => () => { useSquads.getState().clearError(); }, []);

  async function run(job: () => Promise<string>) {
    setNotice('');
    setFail('');
    useSquads.getState().clearError();
    setBusy(true);
    try {
      setNotice(await job());
    } catch (e) {
      if ((e as { code?: string }).code === RESET_CODE) return;
      if (!useSquads.getState().error) setFail((e as { message?: string }).message || 'Could not do that.');
    } finally {
      setBusy(false);
    }
  }

  if (!me) return null;
  const admin = !!me.is_admin;
  const meUser = users.find((u) => u.id === me.id) ?? null;
  const loadError = loadErrors.squads || loadErrors.requests;
  const retry = () => { void useSquads.getState().loadSquads(); void useSquads.getState().loadRequests(); };
  const leaders = leaderChoices(users, chosen, meUser, admin);
  const leaderId = leader !== null && leaders.some((u) => u.id === leader) ? leader : leaders[0]?.id ?? null;

  const toast = <Toast error={fail || error} notice={notice} onDismiss={() => { setNotice(''); setFail(''); useSquads.getState().clearError(); }} />;
  function create() {
    if (!name.trim()) { setFail('Choose a squad name, members, and a member as operations leader.'); return; }
    const ids = memberIds(chosen, me!.id, admin);
    if (chosen.length === 0 && admin) { setFail(NEED_MEMBER); return; }
    if (leaderId === null) { setFail(NEED_MEMBER); return; }
    void run(async () => {
      await useSquads.getState().create(name.trim(), ids, leaderId);
      setCreating(false); setName(''); setChosen([]); setLeader(null);
      return `SQUAD CREATED // ${name.trim()}`;
    });
  }

  function sendJoin(s: Squad) {
    void run(async () => {
      await useSquads.getState().join(s.id, text);
      setJoining(null); setText('');
      return REQUEST_SENT;
    });
  }

  return (
    <View style={{ flex: 1 }}>
      <PushedScreen title="ESQUADRÕES" onBack={() => router.back()}>
        {loadError ? <ErrorState message={loadError} onRetry={retry} /> : null}
        {squads === null && !loadError ? <LoadingState text="LOADING SQUADS..." /> : null}

        {squads !== null ? (
          <>
            <Button label={creating ? 'CANCEL' : 'CREATE SQUAD'} kind={creating ? 'plain' : 'primary'} onPress={() => setCreating(!creating)} />
            {creating ? (
              <Card>
                <Field label="SQUAD NAME" value={name} onChangeText={setName} autoCapitalize="sentences" />
                <SectionLabel>CHOOSE SQUAD MEMBERS</SectionLabel>
                {pickable(users, me.id).map((u) => {
                  const on = chosen.includes(u.id);
                  return (
                    <Pressable key={u.id} onPress={() => setChosen(toggle(chosen, u.id))} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                      <Text style={{ color: on ? colors.accent : colors.text, paddingVertical: spacing.xs }}>{`${on ? '[x]' : '[ ]'} ${userLabel(u)}`}</Text>
                    </Pressable>
                  );
                })}
                <SectionLabel>OPERATIONS LEADER</SectionLabel>
                {leaders.map((u) => (
                  <Pressable key={u.id} onPress={() => setLeader(u.id)} accessibilityRole="radio" accessibilityState={{ selected: leaderId === u.id }}>
                    <Text style={{ color: leaderId === u.id ? colors.accent : colors.text, paddingVertical: spacing.xs }}>{`${leaderId === u.id ? '◉' : '○'} ${userLabel(u)}`}</Text>
                  </Pressable>
                ))}
                <Button label="CREATE SQUAD" onPress={create} disabled={busy} />
              </Card>
            ) : null}

            {squads.length === 0 ? <EmptyState title={NO_SQUADS} /> : null}
            {squads.map((s) => {
              const lead = leaderName(s, users);
              return (
                <Card key={s.id}>
                  <Text style={{ color: isMember(s) ? colors.accent : colors.text, fontSize: type.body, fontWeight: '600' }}>{squadLine(s)}</Text>
                  {lead ? <Muted>{`LEADER: ${lead}`}</Muted> : null}
                  {joining === s.id ? (
                    <>
                      <Field label="REQUEST MESSAGE" value={text} onChangeText={setText} autoCapitalize="sentences" multiline />
                      <Row>
                        <View style={{ flex: 1 }}><Button label="SEND REQUEST" onPress={() => sendJoin(s)} disabled={busy} /></View>
                        <View style={{ flex: 1 }}><Button label="CANCEL" kind="plain" onPress={() => { setJoining(null); setText(''); }} /></View>
                      </Row>
                    </>
                  ) : (
                    <Button label="ASK TO JOIN" onPress={() => { setJoining(s.id); setText(''); }} disabled={isMember(s) || busy} />
                  )}
                </Card>
              );
            })}

            <SectionLabel>SQUAD REQUESTS</SectionLabel>
            {requests !== null && requests.length === 0 ? <EmptyState title={NO_REQUESTS} /> : null}
            {(requests ?? []).map((r) => (
              <Card key={r.id}>
                <Body>{requestLine(r)}</Body>
                <Row>
                  <View style={{ flex: 1 }}><Button label="ACCEPT" onPress={() => void run(async () => { await useSquads.getState().review(r.id, true); return `REQUEST #${r.id} APPROVED`; })} disabled={busy} /></View>
                  <View style={{ flex: 1 }}><Button label="DENY" kind="danger" onPress={() => void run(async () => { await useSquads.getState().review(r.id, false); return `REQUEST #${r.id} REJECTED`; })} disabled={busy} /></View>
                </Row>
              </Card>
            ))}
          </>
        ) : null}
      </PushedScreen>
      {toast}
    </View>
  );
}
