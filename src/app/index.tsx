import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGames, type SavedGame } from '../store/games';
import { useSession } from '../store/session';
import * as accounts from '../store/accounts';
import { clearPendingRoute, gameToResume, hasPendingRoute, openAfterSignIn, pendingGame } from '../notify/pending';
import type { LshError } from '../api/client';
import { Button, Muted, Screen, Title } from '../ui/kit';
import { EmptyState, ErrorState } from '../ui/States';
import { colors, radius, spacing, type } from '../theme';

function when(iso: string): string {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? 'never' : d.toLocaleString();
}

export default function Index() {
  const router = useRouter();
  const games = useGames((s) => s.games);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ game: SavedGame; message: string } | null>(null);

  useEffect(() => { void useGames.getState().load(); }, []);

  // A notification was tapped while its game was not open: restore the game its link names (the
  // game used last when it names none or that game is not saved), then open its place. Once; a
  // failure shows the usual error and RETRY and forgets the place (no other game may open it).
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || !hasPendingRoute()) return;
    const game = gameToResume(games, pendingGame());
    if (!game) return;
    resumed.current = true;
    void open(game, true);
  }, [games]);

  async function open(game: SavedGame, automatic = false) {
    setBusy(game.gameId);
    setError(null);
    try {
      // Several people saved here: the account picker (a notification restores the newest one).
      if (!automatic && (await accounts.list(game.gameId)).length > 1) {
        router.push({ pathname: '/login', params: { gameId: game.gameId } });
        return;
      }
      const r = await useSession.getState().restore(game);
      if (r.status === 'ok') openAfterSignIn(router, game.gameId);
      else if (r.status === 'needs-password') { // (SIGN IN opens the place)
        router.push({ pathname: '/login', params: { gameId: game.gameId, username: r.username, expired: '1' } });
      } else router.push({ pathname: '/login', params: { gameId: game.gameId } });
    } catch (e) {
      if (automatic) clearPendingRoute();
      setError({ game, message: (e as LshError).message || String(e) });
    } finally {
      setBusy(null);
    }
  }

  function confirmForget(game: SavedGame) {
    Alert.alert('FORGET', `Forget "${game.name}" on this phone?`, [
      { text: 'CANCEL', style: 'cancel' },
      { text: 'FORGET', style: 'destructive', onPress: () => { void useGames.getState().forget(game.gameId); } },
    ]);
  }

  return (
    <Screen>
      <Title>SAVED GAMES</Title>
      {games.length === 0 ? <EmptyState title="No games yet." body="Join one with the GM's phone invite." /> : null}
      {games.map((g) => (
        <Pressable
          key={g.gameId}
          onPress={() => open(g)}
          onLongPress={() => confirmForget(g)}
          disabled={busy !== null}
          style={({ pressed }) => [st.game, { opacity: busy && busy !== g.gameId ? 0.5 : pressed ? 0.7 : 1 }]}
        >
          <Text style={st.gameName}>{g.name}</Text>
          <Muted>{`${g.system} · last used ${when(g.lastUsed)}`}</Muted>
          {busy === g.gameId ? <Muted>Connecting...</Muted> : null}
        </Pressable>
      ))}
      {games.length > 0 ? <Muted>Long-press a game to forget it.</Muted> : null}
      {error ? (
        <ErrorState message={error.message} onRetry={() => open(error.game)} />
      ) : null}
      <View style={{ height: spacing.md }} />
      <Button label="JOIN A GAME" onPress={() => router.push('/join')} />
    </Screen>
  );
}

const st = StyleSheet.create({
  game: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.lg, marginBottom: spacing.sm },
  gameName: { color: colors.text, fontWeight: '600', fontSize: type.heading },
});
