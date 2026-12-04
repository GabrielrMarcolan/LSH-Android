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
import * as accounts from '../src/store/accounts';
import { LEGACY_USER_ID } from '../src/store/accounts';
import type { SavedGame } from '../src/store/games';
import { useGames } from '../src/store/games';
import { forgetAccount, setBackgroundPreference, takeAccountPicker, useSession } from '../src/store/session';
import { useChat } from '../src/store/chat';
import { useSheets } from '../src/store/sheets';

const store: Map<string, string> = (SecureStore as any).__store;
const request = link.request as jest.Mock;
const game: SavedGame = {
  name: 'Mesa', system: 'motus', gameId: 'g1', hosts: ['100.1.1.1'], port: 5460, fingerprint: 'AB', host: '100.1.1.1', lastUsed: '',
};
const ana = { id: 1, username: 'ana', display_name: 'Ana', role: 'player', is_admin: false };
const bob = { id: 2, username: 'bob', display_name: 'Bob', role: 'gm', is_admin: true };
const ids = async () => (await accounts.list('g1')).map((a) => a.userId);

/** The service: hello answers; me answers the user of each live token; dead tokens get 401. */
function service(users: Record<string, typeof ana>, dead: string[] = []) {
  request.mockImplementation(async (url: string, _fp: string, _m: string, headers: Record<string, string>) => {
    if (url.endsWith('/hello')) return { status: 200, body: JSON.stringify({ name: 'Mesa', system: 'motus', state: 'ready' }) };
    const token = (headers?.Authorization ?? '').replace('Bearer ', '');
    if (dead.includes(token)) return { status: 401, body: JSON.stringify({ error: 'unauthorized', message: 'x' }) };
    if (url.endsWith('/me')) return { status: 200, body: JSON.stringify({ user: users[token] }) };
    return { status: 204, body: '' };
  });
}
const logouts = () => request.mock.calls.filter((c) => String(c[0]).endsWith('/logout')).map((c) => c[3].Authorization);

beforeEach(() => {
  store.clear();
  jest.clearAllMocks();
  useGames.setState({ games: [] });
  useSession.setState({ current: null });
  takeAccountPicker();
});

describe('accounts store', () => {
  it('upsert adds newest first, updates in place and returns what it replaced', async () => {
    expect(await accounts.upsert('g1', { userId: 1, username: 'ana', displayName: 'Ana', token: 'a1' })).toBeNull();
    await accounts.upsert('g1', { userId: 2, username: 'bob', displayName: 'Bob', token: 'b1' });
    expect(await ids()).toEqual([2, 1]);
    const old = await accounts.upsert('g1', { userId: 1, username: 'ana', displayName: 'Ana Maria', token: 'a2' });
    expect(old?.token).toBe('a1');
    const list = await accounts.list('g1');
    expect(list.map((a) => a.userId)).toEqual([1, 2]);
    expect(list[0]).toMatchObject({ displayName: 'Ana Maria', token: 'a2' });
    expect(list[0].lastUsed).not.toBe('');
    expect(JSON.parse(store.get('accounts_g1')!)).toHaveLength(2);
  });

  it('touch moves an account first; remove drops only that one; the last one deletes the key', async () => {
    await accounts.upsert('g1', { userId: 1, username: 'ana', displayName: 'Ana', token: 'a' });
    await accounts.upsert('g1', { userId: 2, username: 'bob', displayName: 'Bob', token: 'b' });
    await accounts.touch('g1', 1);
    expect(await ids()).toEqual([1, 2]);
    await accounts.touch('g1', 99); // unknown: nothing changes
    expect(await ids()).toEqual([1, 2]);
    expect((await accounts.remove('g1', 1))?.token).toBe('a');
    expect(await accounts.remove('g1', 1)).toBeNull();
    expect(await ids()).toEqual([2]);
    await accounts.remove('g1', 2);
    expect(store.has('accounts_g1')).toBe(false);
  });

  it('keeps games apart and survives garbage', async () => {
    await accounts.upsert('g1', { userId: 1, username: 'ana', displayName: 'Ana', token: 'a' });
    await accounts.upsert('g/2', { userId: 1, username: 'ana', displayName: 'Ana', token: 'x' });
    expect(store.has('accounts_g_2')).toBe(true);
    expect((await accounts.list('g1'))[0].token).toBe('a');
    store.set('accounts_g1', '{nope');
    expect(await accounts.list('g1')).toEqual([]);
    store.set('accounts_g1', JSON.stringify([{ userId: 3 }, null, { userId: 4, token: 't', username: 'd' }]));
    expect(await ids()).toEqual([4]);
  });

  it('migrate moves a stage-1 token_<game> into the list once', async () => {
    store.set('token_g1', 'legacy');
    await accounts.migrate('g1');
    expect(store.has('token_g1')).toBe(false);
    const list = await accounts.list('g1');
    expect(list).toEqual([{ userId: LEGACY_USER_ID, username: '', displayName: '', token: 'legacy', lastUsed: '' }]);
    await accounts.migrate('g1');
    expect(await accounts.list('g1')).toHaveLength(1);
  });

  it('concurrent changes do not lose an account', async () => {
    await Promise.all([1, 2, 3, 4].map((i) =>
      accounts.upsert('g1', { userId: i, username: `u${i}`, displayName: `U${i}`, token: `t${i}` })));
    expect((await ids()).sort()).toEqual([1, 2, 3, 4]);
  });

  it('clear returns every account and deletes the key', async () => {
    await accounts.upsert('g1', { userId: 1, username: 'ana', displayName: 'Ana', token: 'a' });
    store.set('token_g1', 'legacy');
    expect((await accounts.clear('g1')).map((a) => a.token).sort()).toEqual(['a', 'legacy']);
    expect(store.has('accounts_g1')).toBe(false);
    expect(store.has('token_g1')).toBe(false);
  });
});

describe('saved accounts in a session', () => {
  it('Review Focus 2: switching accounts resets the stores and re-arms background with the other token', async () => {
    service({ a: ana, b: bob });
    await setBackgroundPreference('g1', true);
    await useSession.getState().signIn(game, 'a', ana);
    await useSession.getState().signIn(game, 'b', bob);
    expect(await ids()).toEqual([2, 1]);
    // Bob's data in the stores.
    useChat.setState({ conversations: [{ id: 9, title: 'bob only' }] as any, messages: { 9: [{ id: 1 }] } as any });
    useSheets.setState({ list: [{ id: 5, name: 'bob sheet' }] as any });

    await useSession.getState().switchAccount();
    expect(useSession.getState().current).toBeNull();
    expect(takeAccountPicker()).toBe('g1');
    expect(link.disconnect).toHaveBeenLastCalledWith('g1');
    expect(link.setBackgroundEnabled).toHaveBeenLastCalledWith(false, '');
    expect(logouts()).toEqual([]); // the token stays valid for the picker
    expect(await ids()).toEqual([2, 1]);
    expect(useChat.getState().conversations).toEqual([]);
    expect(useSheets.getState().list).toEqual([]);

    jest.clearAllMocks();
    service({ a: ana, b: bob });
    expect(await useSession.getState().restore(game, 1)).toEqual({ status: 'ok' });
    expect(useSession.getState().current).toMatchObject({ token: 'a', user: { id: 1 } });
    expect(link.connect).toHaveBeenCalledWith('g1', 'wss://100.1.1.1:5460/api/g/g1/ws', 'AB', 'a', 0);
    expect(link.setBackgroundEnabled).toHaveBeenLastCalledWith(true, 'Mesa');
    // The service is handed Ana's socket: connect(a) happens before background is re-armed.
    const connectAt = (link.connect as jest.Mock).mock.invocationCallOrder.at(-1)!;
    const armAt = (link.setBackgroundEnabled as jest.Mock).mock.invocationCallOrder.at(-1)!;
    expect(connectAt).toBeLessThan(armAt);
    expect(useChat.getState().conversations).toEqual([]);
    expect(useChat.getState().messages).toEqual({});
    expect(useSheets.getState().list).toEqual([]);
    expect(await ids()).toEqual([1, 2]);
    expect(logouts()).toEqual([]);
  });

  it('picking another account while one is open closes the old one first', async () => {
    service({ a: ana, b: bob });
    await useSession.getState().signIn(game, 'a', ana);
    await accounts.upsert('g1', { userId: 2, username: 'bob', displayName: 'Bob', token: 'b' });
    jest.clearAllMocks();
    service({ a: ana, b: bob });
    expect(await useSession.getState().restore(game, 2)).toEqual({ status: 'ok' });
    expect(link.setBackgroundEnabled).toHaveBeenCalledWith(false, '');
    expect(link.disconnect).toHaveBeenCalledWith('g1');
    expect(link.connect).toHaveBeenLastCalledWith('g1', expect.any(String), 'AB', 'b', 0);
    expect(useSession.getState().current?.user.id).toBe(2);
  });

  it('Review Focus 3: a revoked token removes only that account and asks for its password', async () => {
    await accounts.upsert('g1', { userId: 1, username: 'ana', displayName: 'Ana', token: 'a' });
    await accounts.upsert('g1', { userId: 2, username: 'bob', displayName: 'Bob', token: 'b' });
    service({ b: bob }, ['a']);
    expect(await useSession.getState().restore(game, 1)).toEqual({ status: 'needs-password', username: 'ana' });
    expect(useSession.getState().current).toBeNull();
    expect(link.connect).not.toHaveBeenCalled();
    const left = await accounts.list('g1');
    expect(left.map((a) => [a.userId, a.token])).toEqual([[2, 'b']]);
    expect(await useSession.getState().restore(game)).toEqual({ status: 'ok' }); // Bob still works
    expect(useSession.getState().current?.token).toBe('b');
  });

  it('restore drops a saved entry whose userId differs from the user me() returns', async () => {
    await accounts.upsert('g1', { userId: 5, username: 'ana', displayName: 'Ana', token: 'a' });
    service({ a: ana });
    expect(await useSession.getState().restore(game, 5)).toEqual({ status: 'ok' });
    const left = await accounts.list('g1');
    expect(left.map((a) => [a.userId, a.token])).toEqual([[1, 'a']]);
  });

  it('restore without a user id uses the account used last', async () => {
    await accounts.upsert('g1', { userId: 1, username: 'ana', displayName: 'Ana', token: 'a' });
    await accounts.upsert('g1', { userId: 2, username: 'bob', displayName: 'Bob', token: 'b' });
    await accounts.touch('g1', 1);
    service({ a: ana, b: bob });
    expect(await useSession.getState().restore(game)).toEqual({ status: 'ok' });
    expect(useSession.getState().current?.user.username).toBe('ana');
    expect(await useSession.getState().restore(game, 42)).toEqual({ status: 'no-account' });
  });

  it('a 4401 removes only the current account', async () => {
    service({ a: ana, b: bob });
    await useSession.getState().signIn(game, 'a', ana);
    await useSession.getState().signIn(game, 'b', bob);
    (link as any).emit({ key: 'g1', kind: 'closed', data: 'token revoked', code: 4401 });
    expect(useSession.getState().current).toBeNull();
    await new Promise((r) => setTimeout(r, 0));
    const left = await accounts.list('g1');
    expect(left.map((a) => [a.userId, a.token])).toEqual([[1, 'a']]);
  });

  it('signing in the same user again revokes the token it replaces', async () => {
    service({ a: ana, a2: ana });
    await useSession.getState().signIn(game, 'a', ana);
    await useSession.getState().signIn(game, 'a2', ana);
    expect(logouts()).toEqual(['Bearer a']);
    expect((await accounts.list('g1')).map((a) => a.token)).toEqual(['a2']);
  });

  it('forgetAccount of another account revokes it and keeps the open session', async () => {
    service({ a: ana, b: bob });
    await accounts.upsert('g1', { userId: 2, username: 'bob', displayName: 'Bob', token: 'b' });
    await useSession.getState().signIn(game, 'a', ana);
    await forgetAccount(game, 2);
    expect(logouts()).toEqual(['Bearer b']);
    expect(useSession.getState().current?.token).toBe('a');
    expect(await ids()).toEqual([1]);
    await forgetAccount(game, 1); // the open one: signs out
    expect(useSession.getState().current).toBeNull();
    expect(logouts()).toEqual(['Bearer b', 'Bearer a']);
    expect(store.has('accounts_g1')).toBe(false);
  });

  it('forgetting the game revokes every saved account', async () => {
    service({ a: ana, b: bob });
    await useGames.getState().save(game);
    await useSession.getState().signIn(game, 'a', ana);
    await accounts.upsert('g1', { userId: 2, username: 'bob', displayName: 'Bob', token: 'b' });
    await useGames.getState().forget('g1');
    expect(logouts().sort()).toEqual(['Bearer a', 'Bearer b']);
    expect(store.has('accounts_g1')).toBe(false);
    expect(useSession.getState().current).toBeNull();
  });
});
