import React, { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { login, type LshError } from '../api/client';
import { messages } from '../api/messages';
import { useGames } from '../store/games';
import { forgetAccount, useSession } from '../store/session';
import * as accountsStore from '../store/accounts';
import type { SavedAccount } from '../store/accounts';
import { openAfterSignIn } from '../notify/pending';
import { Avatar } from '../ui/Avatar';
import { Button, Field, Muted, Screen, Title } from '../ui/kit';
import { colors, font, spacing } from '../theme';

function nameOf(a: SavedAccount): string {
  return a.displayName || a.username || 'Saved account';
}

/**
 * SIGN IN to a game. With saved accounts it is the account picker (tap a person to continue,
 * long-press to forget, ADD ANOTHER ACCOUNT for the form); without, the username/password form.
 * Params: gameId; username + expired=1 when a saved token stopped working (form prefilled).
 */
export default function Login() {
  const router = useRouter();
  const params = useLocalSearchParams<{ gameId?: string; username?: string; expired?: string }>();
  const gameId = params.gameId;
  const game = useGames((s) => s.games.find((g) => g.gameId === gameId));
  const expired = params.expired === '1';
  const [saved, setSaved] = useState<SavedAccount[] | null>(null);
  const [form, setForm] = useState(expired);
  const [username, setUsername] = useState(params.username ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(expired ? messages.unauthorized : '');
  const [busy, setBusy] = useState<number | 'form' | null>(null);

  async function reload(): Promise<SavedAccount[]> {
    const list = gameId ? await accountsStore.list(gameId) : [];
    setSaved(list);
    return list;
  }

  useEffect(() => { void reload(); }, [gameId]);

  if (!game) {
    return (
      <Screen>
        <Title>SIGN IN</Title>
        <Text style={{ color: colors.error, marginBottom: spacing.sm }}>{messages.unknownGame}</Text>
        <Button label="BACK" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  async function submit() {
    if (!game || busy !== null) return;
    setBusy('form');
    setError('');
    try {
      const device = Constants.deviceName || 'Android';
      const { token, user } = await login(game, username.trim(), password, device);
      await useSession.getState().signIn(game, token, user);
      setPassword('');
      openAfterSignIn(router, game.gameId);
    } catch (e) {
      setError((e as LshError).message || messages.unknown);
    } finally {
      setBusy(null);
    }
  }

  async function pick(a: SavedAccount) {
    if (!game || busy !== null) return;
    setBusy(a.userId);
    setError('');
    try {
      const r = await useSession.getState().restore(game, a.userId);
      if (r.status === 'ok') {
        openAfterSignIn(router, game.gameId);
        return;
      }
      await reload();
      // A dead token: that account is gone; the form asks for its password.
      setUsername(r.status === 'needs-password' ? r.username : a.username);
      setPassword('');
      setError(messages.unauthorized);
      setForm(true);
    } catch (e) {
      setError((e as LshError).message || messages.unknown);
    } finally {
      setBusy(null);
    }
  }

  function confirmForget(a: SavedAccount) {
    Alert.alert('FORGET', `Forget ${nameOf(a)} on this phone?`, [
      { text: 'CANCEL', style: 'cancel' },
      {
        text: 'FORGET', style: 'destructive', onPress: () => {
          void (async () => {
            await forgetAccount(game!, a.userId);
            const left = await reload();
            if (left.length === 0) setForm(true);
          })();
        },
      },
    ]);
  }

  function addAnother() {
    setUsername('');
    setPassword('');
    setError('');
    setForm(true);
  }

  const showForm = form || (saved !== null && saved.length === 0);

  if (!showForm) {
    return (
      <Screen>
        <Title>{game.name}</Title>
        {saved === null ? <Muted>Loading...</Muted> : <Muted>Choose an account</Muted>}
        {(saved ?? []).map((a) => (
          <Pressable
            key={a.userId}
            onPress={() => void pick(a)}
            onLongPress={() => confirmForget(a)}
            disabled={busy !== null}
            accessibilityRole="button"
            style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.panel, borderColor: colors.line,
              borderWidth: 1, borderRadius: 6, padding: spacing.md, marginTop: spacing.sm,
              opacity: busy !== null && busy !== a.userId ? 0.5 : 1 }}
          >
            {/* No userId: the picture cache belongs to the session, maybe of another game. */}
            <Avatar name={nameOf(a)} />
            <View style={{ marginLeft: spacing.md, flex: 1 }}>
              <Text style={{ color: colors.green, fontFamily: font.mono, fontWeight: '700', fontSize: 16 }}>{nameOf(a)}</Text>
              <Muted>{a.username || 'Name appears after the next sign-in'}</Muted>
              {busy === a.userId ? <Muted>Connecting...</Muted> : null}
            </View>
          </Pressable>
        ))}
        {saved && saved.length > 0 ? <Muted>Long-press an account to forget it.</Muted> : null}
        {error ? <Text style={{ color: colors.error, marginVertical: spacing.sm }}>{error}</Text> : null}
        <Button label="ADD ANOTHER ACCOUNT" onPress={addAnother} disabled={busy !== null} />
        <Button label="BACK" kind="plain" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Title>{game.name}</Title>
      <Field label="USERNAME" value={username} onChangeText={setUsername} />
      <Field label="PASSWORD" value={password} onChangeText={setPassword} secure />
      {error ? <Text style={{ color: colors.error, marginBottom: spacing.sm }}>{error}</Text> : null}
      <Button label="SIGN IN" onPress={() => void submit()} disabled={busy !== null || !username.trim() || !password} />
      <Button label="BACK" kind="plain" onPress={() => {
        if (saved && saved.length > 0) { setForm(false); setError(''); } else router.replace('/');
      }} />
    </Screen>
  );
}
