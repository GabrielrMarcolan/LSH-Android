import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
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
import { Body, Button, Field, Muted, Row, Screen, Title } from '../ui/kit';
import { colors, font, spacing } from '../theme';

export default function SquadsRoute() {
  const signedIn = useRequireSession('/squads');
  return signedIn ? <SquadsScreen /> : null;
}

const box = { marginTop: spacing.sm, padding: spacing.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel } as const;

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
  const header = (
    <Row style={{ justifyContent: 'space-between' }}>
      <Title>ESQUADRÕES</Title>
      <Pressable onPress={() => router.back()} accessibilityRole="button"><Text style={{ color: colors.muted, fontFamily: font.mono }}>BACK</Text></Pressable>
    </Row>
  );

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
      <Screen>
        {header}
        {loadError ? (
          <>
            <Text style={{ color: colors.error, marginBottom: spacing.sm }}>{loadError}</Text>
            <Button label="RETRY" onPress={retry} />
          </>
        ) : null}
        {squads === null && !loadError ? <Muted>LOADING SQUADS...</Muted> : null}

        {squads !== null ? (
          <>
            <Button label={creating ? 'CANCEL' : 'CREATE SQUAD'} kind={creating ? 'plain' : 'primary'} onPress={() => setCreating(!creating)} />
            {creating ? (
              <View style={box}>
                <Field label="SQUAD NAME" value={name} onChangeText={setName} autoCapitalize="sentences" />
                <Text style={{ color: colors.muted, fontFamily: font.mono, marginBottom: spacing.xs }}>CHOOSE SQUAD MEMBERS</Text>
                {pickable(users, me.id).map((u) => {
                  const on = chosen.includes(u.id);
                  return (
                    <Pressable key={u.id} onPress={() => setChosen(toggle(chosen, u.id))} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                      <Text style={{ color: on ? colors.green : colors.text, fontFamily: font.mono, paddingVertical: spacing.xs }}>{`${on ? '[x]' : '[ ]'} ${userLabel(u)}`}</Text>
                    </Pressable>
                  );
                })}
                <Text style={{ color: colors.muted, fontFamily: font.mono, marginTop: spacing.sm, marginBottom: spacing.xs }}>OPERATIONS LEADER</Text>
                {leaders.map((u) => (
                  <Pressable key={u.id} onPress={() => setLeader(u.id)} accessibilityRole="radio" accessibilityState={{ selected: leaderId === u.id }}>
                    <Text style={{ color: leaderId === u.id ? colors.green : colors.text, fontFamily: font.mono, paddingVertical: spacing.xs }}>{`${leaderId === u.id ? '◉' : '○'} ${userLabel(u)}`}</Text>
                  </Pressable>
                ))}
                <Button label="CREATE SQUAD" onPress={create} disabled={busy} />
              </View>
            ) : null}

            {squads.length === 0 ? <Muted>{NO_SQUADS}</Muted> : null}
            {squads.map((s) => {
              const lead = leaderName(s, users);
              return (
                <View key={s.id} style={box}>
                  <Text style={{ color: isMember(s) ? colors.green : colors.text, fontFamily: font.mono }}>{squadLine(s)}</Text>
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
                </View>
              );
            })}

            <Text style={{ color: colors.green, fontFamily: font.mono, fontWeight: '700', marginTop: spacing.md }}>SQUAD REQUESTS</Text>
            {requests !== null && requests.length === 0 ? <Muted>{NO_REQUESTS}</Muted> : null}
            {(requests ?? []).map((r) => (
              <View key={r.id} style={box}>
                <Body>{requestLine(r)}</Body>
                <Row>
                  <View style={{ flex: 1 }}><Button label="ACCEPT" onPress={() => void run(async () => { await useSquads.getState().review(r.id, true); return `REQUEST #${r.id} APPROVED`; })} disabled={busy} /></View>
                  <View style={{ flex: 1 }}><Button label="DENY" kind="danger" onPress={() => void run(async () => { await useSquads.getState().review(r.id, false); return `REQUEST #${r.id} REJECTED`; })} disabled={busy} /></View>
                </Row>
              </View>
            ))}
          </>
        ) : null}
      </Screen>
      {toast}
    </View>
  );
}
