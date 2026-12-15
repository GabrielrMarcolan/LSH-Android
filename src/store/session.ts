import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import * as link from '../native/link';
import * as client from '../api/client';
import type { User } from '../api/client';
import { messages } from '../api/messages';
import type { SavedGame } from './games';
import * as accounts from './accounts';
import { secureKey } from './accounts';
import { useChat } from './chat';
import { useSheets } from './sheets';
import { useResources } from './resources';
import { useResearch } from './research';
import { useMap } from './map';
import { useSquads } from './squads';
import { useDocuments } from './documents';
import { useGm } from './gm';
import { useGmCatalog } from './gmCatalog';
import { useBattle } from './battle';
import { useGmBattle } from './gmBattle';
import { useGmMap } from './gmMap';
import { useGmCampaign } from './gmCampaign';
import { useDiscord } from './discord';
import { clearAvatars } from '../chat/avatars';

type Current = { game: SavedGame; token: string; user: User };

/** What restore() found: signed in, no saved account, or a dead token (the account is removed). */
export type RestoreResult =
  | { status: 'ok' }
  | { status: 'no-account' }
  | { status: 'needs-password'; username: string };

type SessionState = {
  current: Current | null;
  signIn(game: SavedGame, token: string, user: User): Promise<void>;
  /** Signs in with the saved account of `userId` (default: the one used last). */
  restore(game: SavedGame, userId?: number): Promise<RestoreResult>;
  /** SWITCH ACCOUNT: leaves the session but keeps its account (token) for the picker. */
  switchAccount(): Promise<void>;
  /** SIGN OUT: forgets the current account on this phone (server logout + removed from the list). */
  signOut(): Promise<void>;
};

const key = secureKey;

export async function setBackgroundPreference(gameId: string, on: boolean): Promise<void> {
  await SecureStore.setItemAsync(key('background', gameId), on ? '1' : '0');
}

export async function getBackgroundPreference(gameId: string): Promise<boolean> {
  try { return (await SecureStore.getItemAsync(key('background', gameId))) === '1'; } catch { return false; }
}

// SWITCH ACCOUNT: the game whose account picker opens once the tabs have left (read once).
let pickerFor: string | null = null;

/** The game whose account picker should open after the session ended, cleared either way. */
export function takeAccountPicker(): string | null {
  const g = pickerFor;
  pickerFor = null;
  return g;
}

// useUpdate is app-wide (not per game or account), so it is deliberately not reset here.
function resetStores(): void {
  clearAvatars(); // pictures belong to one game and account
  useChat.getState().reset();
  useSheets.getState().reset();
  useResources.getState().reset();
  useResearch.getState().reset();
  useMap.getState().reset();
  useSquads.getState().reset();
  useDocuments.getState().reset();
  useGm.getState().reset();
  useGmCatalog.getState().reset();
  useBattle.getState().reset();
  useGmBattle.getState().reset();
  useGmMap.getState().reset();
  useGmCampaign.getState().reset();
  useDiscord.getState().reset();
}

/** Best-effort end of a session: stores cleared, background off, socket closed; `forget` also
 *  removes the account from this phone and tells the server (its token is revoked). */
async function endSession(cur: Current, forget: boolean): Promise<void> {
  resetStores();
  link.setBackgroundEnabled(false, '');
  link.disconnect(cur.game.gameId);
  if (!forget) return;
  await accounts.remove(cur.game.gameId, cur.user.id);
  client.logout(cur.game, cur.token).catch(() => {}); // the token may already be dead
}

/** Forgets one saved account of `game` (the current one signs out); its token is revoked. */
export async function forgetAccount(game: SavedGame, userId: number): Promise<void> {
  const cur = useSession.getState().current;
  if (cur && cur.game.gameId === game.gameId && cur.user.id === userId) {
    useSession.setState({ current: null });
    await endSession(cur, true);
    return;
  }
  const gone = await accounts.remove(game.gameId, userId);
  if (gone) client.logout(game, gone.token).catch(() => {});
}

/** Forgetting a game: sign out if it is current, revoke every saved account; delete its secure keys. */
export async function revokeGame(game: SavedGame): Promise<void> {
  const cur = useSession.getState().current;
  if (cur && cur.game.gameId === game.gameId) {
    useSession.setState({ current: null });
    await endSession(cur, true);
  }
  for (const a of await accounts.clear(game.gameId)) client.logout(game, a.token).catch(() => {});
  await SecureStore.deleteItemAsync(key('background', game.gameId));
}

async function activate(game: SavedGame, token: string, user: User): Promise<void> {
  resetStores(); // the chat and sheet state belong to one signed-in account
  const old = useSession.getState().current;
  if (old && (old.game.gameId !== game.gameId || old.token !== token)) {
    // Another game or another account: nothing of the old one may keep running.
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

/** Saves `user`'s account with `token` as the newest; a different token it replaces is revoked. */
async function remember(game: SavedGame, token: string, user: User): Promise<void> {
  const old = await accounts.upsert(game.gameId,
    { userId: user.id, username: user.username, displayName: user.display_name || user.username, token });
  if (old && old.token !== token) client.logout(game, old.token).catch(() => {});
}

export const useSession = create<SessionState>((set, get) => ({
  current: null,
  async signIn(game, token, user) {
    await remember(game, token, user);
    await activate(game, token, user);
  },
  async restore(game, userId) {
    const saved = await accounts.list(game.gameId);
    const account = userId === undefined ? saved[0] : saved.find((a) => a.userId === userId);
    if (!account) return { status: 'no-account' };
    try {
      const { host } = await client.hello(game); // host fallback; remembers the one that answers
      const answered = { ...game, host };
      const user = await client.me(answered, account.token);
      await remember(game, account.token, user);
      if (account.userId !== user.id) await accounts.remove(game.gameId, account.userId); // legacy or renumbered: one entry per token
      await activate(answered, account.token, user);
      return { status: 'ok' };
    } catch (e) {
      if ((e as client.LshError).code === 'unauthorized') {
        // Revoked (PHONES... REVOKE) or expired: only this account goes; the form asks its password.
        await accounts.remove(game.gameId, account.userId);
        return { status: 'needs-password', username: account.username };
      }
      throw e;
    }
  },
  async switchAccount() {
    const cur = get().current;
    if (!cur) return;
    pickerFor = cur.game.gameId;
    set({ current: null });
    await endSession(cur, false);
  },
  async signOut() {
    const cur = get().current;
    if (!cur) return;
    set({ current: null });
    await endSession(cur, true);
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
  HTTP_404: messages.unknownGame,
};

/** HTTP 426 retries every 10 minutes natively: say it once, until the socket opens again. */
let versionMismatchShown = false;

link.addLinkListener((e) => {
  if (useSession.getState().current?.game.gameId !== e.key) return;
  if (e.kind === 'open') versionMismatchShown = false;
  if (e.kind === 'event') {
    void useChat.getState().onEvent(e.data);
    void useSheets.getState().onEvent(e.data);
    void useResources.getState().onEvent(e.data);
    void useResearch.getState().onEvent(e.data);
    void useMap.getState().onEvent(e.data);
    void useSquads.getState().onEvent(e.data);
    void useDocuments.getState().onEvent(e.data);
    void useGm.getState().onEvent(e.data);
    void useGmCatalog.getState().onEvent(e.data);
    void useBattle.getState().onEvent(e.data);
    void useGmBattle.getState().onEvent(e.data);
    void useGmMap.getState().onEvent(e.data);
    void useGmCampaign.getState().onEvent(e.data);
    void useDiscord.getState().onEvent(e.data);
  } else if (e.kind === 'closed' && e.code === 4401) {
    // The token is no longer valid: that account (only) is removed from this phone.
    void useSession.getState().signOut();
  } else if (e.kind === 'closed' && e.code === 4403) {
    // The game is gone / refused here: say why and go back to the games list.
    useLinkAlert.getState().show(refusalMessage(e.data));
    void useSession.getState().signOut();
  } else if (e.kind === 'error' && e.data === 'HTTP_426') {
    if (!versionMismatchShown) useLinkAlert.getState().show(messages.versionMismatch);
    versionMismatchShown = true;
  } else if (e.kind === 'error' && finalErrors[e.data]) {
    useLinkAlert.getState().show(finalErrors[e.data]);
  }
});
