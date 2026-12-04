import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import * as link from '../native/link';
import * as client from '../api/client';
import type { User } from '../api/client';
import { messages } from '../api/messages';
import type { SavedGame } from './games';
import { useChat } from './chat';
import { useSheets } from './sheets';
import { useResources } from './resources';
import { useResearch } from './research';

type Current = { game: SavedGame; token: string; user: User };

type SessionState = {
  current: Current | null;
  signIn(game: SavedGame, token: string, user: User): Promise<void>;
  restore(game: SavedGame): Promise<boolean>;
  signOut(): Promise<void>;
};

function key(prefix: string, gameId: string): string {
  return `${prefix}_${gameId.replace(/[^A-Za-z0-9._-]/g, '_')}`;
}

export async function setBackgroundPreference(gameId: string, on: boolean): Promise<void> {
  await SecureStore.setItemAsync(key('background', gameId), on ? '1' : '0');
}

export async function getBackgroundPreference(gameId: string): Promise<boolean> {
  try { return (await SecureStore.getItemAsync(key('background', gameId))) === '1'; } catch { return false; }
}

/** Best-effort end of a session: background off, socket closed, token deleted, server told. */
async function endSession(cur: Current): Promise<void> {
  useChat.getState().reset();
  useSheets.getState().reset();
  useResources.getState().reset();
  useResearch.getState().reset();
  link.setBackgroundEnabled(false, '');
  link.disconnect(cur.game.gameId);
  await SecureStore.deleteItemAsync(key('token', cur.game.gameId));
  client.logout(cur.game, cur.token).catch(() => {}); // the token may already be dead
}

/** Forgetting a game: sign out if it is current, else revoke any stored token; delete both secure keys. */
export async function revokeGame(game: SavedGame): Promise<void> {
  const cur = useSession.getState().current;
  if (cur && cur.game.gameId === game.gameId) {
    useSession.setState({ current: null });
    await endSession(cur);
  } else {
    const token = await SecureStore.getItemAsync(key('token', game.gameId));
    if (token) client.logout(game, token).catch(() => {});
    await SecureStore.deleteItemAsync(key('token', game.gameId));
  }
  await SecureStore.deleteItemAsync(key('background', game.gameId));
}

async function activate(game: SavedGame, token: string, user: User): Promise<void> {
  useChat.getState().reset(); // the chat and sheet state belong to one signed-in game
  useSheets.getState().reset();
  useResources.getState().reset();
  useResearch.getState().reset();
  const old = useSession.getState().current;
  if (old && old.game.gameId !== game.gameId) {
    useSession.setState({ current: null });
    link.setBackgroundEnabled(false, '');
    link.disconnect(old.game.gameId);
  }
  useSession.setState({ current: { game, token, user } });
  useLinkAlert.getState().clear(); // (a problem shown for an earlier connection)
  link.connect(game.gameId, client.wsUrl(game), game.fingerprint, token, 0);
  // The native service keeps the token it was given: hand it the new one.
  if (await getBackgroundPreference(game.gameId)) link.setBackgroundEnabled(true, game.name);
}

export const useSession = create<SessionState>((set, get) => ({
  current: null,
  async signIn(game, token, user) {
    await SecureStore.setItemAsync(key('token', game.gameId), token);
    await activate(game, token, user);
  },
  async restore(game) {
    const token = await SecureStore.getItemAsync(key('token', game.gameId));
    if (!token) return false;
    try {
      const { host } = await client.hello(game); // host fallback; remembers the one that answers
      const answered = { ...game, host };
      const user = await client.me(answered, token);
      await activate(answered, token, user);
      return true;
    } catch (e) {
      if ((e as client.LshError).code === 'unauthorized') {
        await SecureStore.deleteItemAsync(key('token', game.gameId));
        return false;
      }
      throw e;
    }
  },
  async signOut() {
    const cur = get().current;
    if (!cur) return;
    set({ current: null });
    await endSession(cur);
  },
}));

/** A link problem the player must see (the Banner shows it until tapped). */
type LinkAlertState = { message: string | null; show(message: string): void; clear(): void };

export const useLinkAlert = create<LinkAlertState>((set) => ({
  message: null,
  show(message) { set({ message }); },
  clear() { set({ message: null }); },
}));

/** 4403 close reasons from the service (anything else: the game is gone). */
function refusalMessage(reason: string): string {
  if (reason === 'refused') return messages.refused;
  if (reason === 'system_unsupported') return messages.systemUnsupported;
  return messages.unknownGame;
}

/** Link errors that stop the socket for good (retrying can't fix them). */
const finalErrors: Record<string, string> = {
  PIN_MISMATCH: messages.pinMismatch,
  HTTP_426: messages.versionMismatch,
  HTTP_404: messages.unknownGame,
};

link.addLinkListener((e) => {
  if (useSession.getState().current?.game.gameId !== e.key) return;
  if (e.kind === 'event') {
    void useChat.getState().onEvent(e.data);
    void useSheets.getState().onEvent(e.data);
    void useResources.getState().onEvent(e.data);
    void useResearch.getState().onEvent(e.data);
  } else if (e.kind === 'closed' && e.code === 4401) {
    // The token is no longer valid.
    void useSession.getState().signOut();
  } else if (e.kind === 'closed' && e.code === 4403) {
    // The game is gone / refused here: say why and go back to the games list.
    useLinkAlert.getState().show(refusalMessage(e.data));
    void useSession.getState().signOut();
  } else if (e.kind === 'error' && finalErrors[e.data]) {
    useLinkAlert.getState().show(finalErrors[e.data]);
  }
});
