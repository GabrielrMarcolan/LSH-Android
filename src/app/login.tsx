import React, { useState } from 'react';
import { Text } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { login, type LshError } from '../api/client';
import { messages } from '../api/messages';
import { useGames } from '../store/games';
import { useSession } from '../store/session';
import { openAfterSignIn } from '../notify/pending';
import { Button, Field, Screen, Title } from '../ui/kit';
import { colors, spacing } from '../theme';

export default function Login() {
  const router = useRouter();
  const { gameId } = useLocalSearchParams<{ gameId?: string }>();
  const game = useGames((s) => s.games.find((g) => g.gameId === gameId));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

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
    if (!game || busy) return;
    setBusy(true);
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
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Title>{game.name}</Title>
      <Field label="USERNAME" value={username} onChangeText={setUsername} />
      <Field label="PASSWORD" value={password} onChangeText={setPassword} secure />
      {error ? <Text style={{ color: colors.error, marginBottom: spacing.sm }}>{error}</Text> : null}
      <Button label="SIGN IN" onPress={() => void submit()} disabled={busy || !username.trim() || !password} />
      <Button label="BACK" kind="plain" onPress={() => router.replace('/')} />
    </Screen>
  );
}
