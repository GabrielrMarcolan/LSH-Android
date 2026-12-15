jest.mock('../src/native/link');
jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    __store: store,
    getItemAsync: jest.fn(async (k: string) => store.get(k) ?? null),
    setItemAsync: jest.fn(async (k: string, v: string) => { store.set(k, v); }),
    deleteItemAsync: jest.fn(async (k: string) => { store.delete(k); }),
  };
});
import * as SecureStore from 'expo-secure-store';
import * as link from '../src/native/link';
import { useGames } from '../src/store/games';
import type { SavedGame } from '../src/store/games';
import { useSession, useLinkAlert, setBackgroundPreference, getBackgroundPreference } from '../src/store/session';
import { LshError } from '../src/api/client';
import { messages } from '../src/api/messages';

const store: Map<string, string> = (SecureStore as any).__store;
const request = link.request as jest.Mock;
const mk = (gameId: string, host = '100.1.1.1'): SavedGame => ({
  name: 'Mesa ' + gameId, system: 'motus', gameId, hosts: ['100.1.1.1', '10.0.0.2'], port: 5460,
  fingerprint: 'AB', host, lastUsed: '',
});
const user = { id: 1, username: 'ana', display_name: 'Ana', role: 'player', is_admin: false };

beforeEach(async () => {
  store.clear();
  jest.clearAllMocks();
  useGames.setState({ games: [] });
  useSession.setState({ current: null });
  useLinkAlert.setState({ message: null });
});

describe('games store', () => {
  it('saves, upserts, touches, forgets and persists JSON under "games"', async () => {
    await useGames.getState().save(mk('a'));
    await useGames.getState().save(mk('b'));
    await useGames.getState().save({ ...mk('a'), name: 'Renamed' });
    expect(useGames.getState().games.map((g) => g.gameId)).toEqual(['a', 'b']);
    expect(useGames.getState().games[0].name).toBe('Renamed');
    await useGames.getState().touch('b', '10.0.0.2');
    expect(useGames.getState().games[1].host).toBe('10.0.0.2');
    expect(useGames.getState().games[1].lastUsed).not.toBe('');
    expect(JSON.parse(store.get('games')!)).toHaveLength(2);
    await useGames.getState().forget('a');
    expect(useGames.getState().games.map((g) => g.gameId)).toEqual(['b']);

    useGames.setState({ games: [] });
    await useGames.getState().load();
    expect(useGames.getState().games.map((g) => g.gameId)).toEqual(['b']);
  });

  it('load survives garbage', async () => {
    store.set('games', '{nope');
    await useGames.getState().load();
    expect(useGames.getState().games).toEqual([]);
  });
});

describe('session', () => {
  it('signIn stores the token and connects', async () => {
    await useSession.getState().signIn(mk('g1'), 'tok', user);
    expect(JSON.parse(store.get('accounts_g1')!)[0]).toMatchObject({ userId: 1, username: 'ana', displayName: 'Ana', token: 'tok' });
    expect(store.has('token_g1')).toBe(false);
    expect(link.connect).toHaveBeenCalledWith('g1', 'wss://100.1.1.1:5460/api/g/g1/ws', 'AB', 'tok', 0);
    expect(link.setBackgroundEnabled).not.toHaveBeenCalled();
    expect(useSession.getState().current?.user.username).toBe('ana');
  });

  it('signIn re-enables background notifications when the preference is on', async () => {
    await setBackgroundPreference('g1', true);
    expect(await getBackgroundPreference('g1')).toBe(true);
    await useSession.getState().signIn(mk('g1'), 'tok2', user);
    expect(link.setBackgroundEnabled).toHaveBeenCalledWith(true, 'Mesa g1');
  });

  it('restore signs in with a stage-1 token and fills its account after me', async () => {
    store.set('token_g1', 'tok');
    request.mockResolvedValue({ status: 200, body: JSON.stringify({ user }) });
    expect(await useSession.getState().restore(mk('g1'))).toEqual({ status: 'ok' });
    expect(useSession.getState().current?.token).toBe('tok');
    expect(link.connect).toHaveBeenCalled();
    expect(store.has('token_g1')).toBe(false);
    const saved = JSON.parse(store.get('accounts_g1')!);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ userId: 1, username: 'ana', token: 'tok' });
  });

  it('restore without an account says so', async () => {
    expect(await useSession.getState().restore(mk('g1'))).toEqual({ status: 'no-account' });
  });

  it('restore removes the account on 401 and asks for the password', async () => {
    store.set('token_g1', 'old');
    request.mockResolvedValue({ status: 401, body: JSON.stringify({ error: 'unauthorized', message: 'x' }) });
    expect(await useSession.getState().restore(mk('g1'))).toEqual({ status: 'needs-password', username: '' });
    expect(store.has('token_g1')).toBe(false);
    expect(store.has('accounts_g1')).toBe(false);
    expect(useSession.getState().current).toBeNull();
  });

  it('restore rethrows when the PC is unreachable and keeps the token', async () => {
    store.set('token_g1', 'tok');
    request.mockRejectedValue(Object.assign(new Error('x'), { code: 'UNREACHABLE' }));
    await expect(useSession.getState().restore(mk('g1'))).rejects.toBeInstanceOf(LshError);
    expect(JSON.parse(store.get('accounts_g1')!)[0].token).toBe('tok');
  });

  it('signOut disconnects, disables background, forgets the account and logs out', async () => {
    await useSession.getState().signIn(mk('g1'), 'tok', user);
    request.mockClear();
    await useSession.getState().signOut();
    expect(link.disconnect).toHaveBeenCalledWith('g1');
    expect(link.setBackgroundEnabled).toHaveBeenCalledWith(false, '');
    expect(store.has('accounts_g1')).toBe(false);
    expect(useSession.getState().current).toBeNull();
    expect(request.mock.calls[0][0]).toContain('/logout');
    expect(request.mock.calls[0][3].Authorization).toBe('Bearer tok');
  });

  it('a closed event with code 4401 signs out', async () => {
    await useSession.getState().signIn(mk('g1'), 'tok', user);
    (link as any).emit({ key: 'g1', kind: 'closed', data: 'token revoked', code: 4401 });
    expect(useSession.getState().current).toBeNull();
    expect(link.disconnect).toHaveBeenCalledWith('g1');
  });

  it('other close codes do not sign out', async () => {
    await useSession.getState().signIn(mk('g1'), 'tok', user);
    (link as any).emit({ key: 'g1', kind: 'closed', data: '', code: 1006 });
    (link as any).emit({ key: 'g1', kind: 'closed', data: 'game_offline', code: 1013 });
    expect(useSession.getState().current).not.toBeNull();
    expect(useLinkAlert.getState().message).toBeNull();
  });

  it.each([
    ['unknown_game', messages.unknownGame],
    ['refused', messages.refused],
    ['system_unsupported', messages.systemUnsupported],
    ['', messages.unknownGame],
  ])('a 4403 close (%s) says why and signs out of the game', async (reason, message) => {
    await useSession.getState().signIn(mk('g1'), 'tok', user);
    (link as any).emit({ key: 'g1', kind: 'closed', data: reason, code: 4403 });
    expect(useLinkAlert.getState().message).toBe(message);
    expect(useSession.getState().current).toBeNull();
    expect(link.disconnect).toHaveBeenCalledWith('g1');
    expect(link.setBackgroundEnabled).toHaveBeenCalledWith(false, '');
  });

  it.each([
    ['PIN_MISMATCH', messages.pinMismatch],
    ['HTTP_404', messages.unknownGame],
  ])('a final link error (%s) shows a banner', async (code, message) => {
    await useSession.getState().signIn(mk('g1'), 'tok', user);
    (link as any).emit({ key: 'g1', kind: 'error', data: code });
    expect(useLinkAlert.getState().message).toBe(message);
    expect(useSession.getState().current).not.toBeNull();
    useLinkAlert.getState().clear();
    expect(useLinkAlert.getState().message).toBeNull();
  });

  it('HTTP_426 shows the banner once, again after the socket opens', async () => {
    await useSession.getState().signIn(mk('g1'), 'tok', user);
    (link as any).emit({ key: 'g1', kind: 'error', data: 'HTTP_426' });
    expect(useLinkAlert.getState().message).toBe(messages.versionMismatch);
    useLinkAlert.getState().clear();
    (link as any).emit({ key: 'g1', kind: 'error', data: 'HTTP_426' });
    expect(useLinkAlert.getState().message).toBeNull();
    (link as any).emit({ key: 'g1', kind: 'open', data: '' });
    (link as any).emit({ key: 'g1', kind: 'error', data: 'HTTP_426' });
    expect(useLinkAlert.getState().message).toBe(messages.versionMismatch);
  });

  it('retried errors and other games stay quiet', async () => {
    await useSession.getState().signIn(mk('g1'), 'tok', user);
    (link as any).emit({ key: 'g1', kind: 'error', data: 'UNREACHABLE' });
    (link as any).emit({ key: 'g1', kind: 'error', data: 'HTTP_403' });
    (link as any).emit({ key: 'other', kind: 'error', data: 'PIN_MISMATCH' });
    (link as any).emit({ key: 'other', kind: 'closed', data: 'unknown_game', code: 4403 });
    expect(useLinkAlert.getState().message).toBeNull();
    expect(useSession.getState().current).not.toBeNull();
  });
});

describe('forget and session switching', () => {
  it('forget deletes token, accounts and background keys, and revokes a stored token', async () => {
    await useGames.getState().save(mk('g1'));
    store.set('token_g1', 'tok');
    store.set('background_g1', '1');
    request.mockResolvedValue({ status: 204, body: '' });
    await useGames.getState().forget('g1');
    expect(store.has('token_g1')).toBe(false);
    expect(store.has('accounts_g1')).toBe(false);
    expect(store.has('background_g1')).toBe(false);
    expect(request.mock.calls[0][0]).toContain('/logout');
    expect(request.mock.calls[0][3].Authorization).toBe('Bearer tok');
  });

  it('forget of the current game signs out first', async () => {
    await useGames.getState().save(mk('g1'));
    await useSession.getState().signIn(mk('g1'), 'tok', user);
    await useGames.getState().forget('g1');
    expect(useSession.getState().current).toBeNull();
    expect(link.disconnect).toHaveBeenCalledWith('g1');
    expect(link.setBackgroundEnabled).toHaveBeenCalledWith(false, '');
    expect(store.has('token_g1')).toBe(false);
  });

  it('restore falls back to the second host', async () => {
    store.set('token_g1', 'tok');
    const g = mk('g1');
    await useGames.getState().save(g);
    request.mockImplementation(async (url: string) => {
      if (url.startsWith('https://100.1.1.1')) throw Object.assign(new Error('x'), { code: 'UNREACHABLE' });
      if (url.endsWith('/hello')) return { status: 200, body: JSON.stringify({ name: 'M', system: 'motus', state: 'ready' }) };
      return { status: 200, body: JSON.stringify({ user }) };
    });
    expect(await useSession.getState().restore(g)).toEqual({ status: 'ok' });
    expect(useSession.getState().current?.game.host).toBe('10.0.0.2');
    expect(link.connect).toHaveBeenCalledWith('g1', 'wss://10.0.0.2:5460/api/g/g1/ws', 'AB', 'tok', 0);
  });

  it('signing in to another game disconnects the old one', async () => {
    await useSession.getState().signIn(mk('g1'), 'tok', user);
    await useSession.getState().signIn(mk('g2'), 'tok2', user);
    expect(link.disconnect).toHaveBeenCalledWith('g1');
    expect(link.setBackgroundEnabled).toHaveBeenCalledWith(false, '');
    expect(useSession.getState().current?.game.gameId).toBe('g2');
  });
});
