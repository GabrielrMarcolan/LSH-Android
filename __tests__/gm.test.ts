jest.mock('../src/native/link');
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));
import * as link from '../src/native/link';
import { useSession } from '../src/store/session';
import { useGm } from '../src/store/gm';
import type { SavedGame } from '../src/store/games';

const request = link.request as jest.Mock;
const game: SavedGame = {
  name: 'Mesa', system: 'motus', gameId: 'abc123', hosts: ['100.1.1.1'], port: 5460,
  fingerprint: 'AB:CD', host: '100.1.1.1', lastUsed: '',
};
const me = { id: 1, username: 'gm', display_name: 'GM', role: 'ADMIN', is_admin: true };
const ok = (body: unknown) => ({ status: 200, body: JSON.stringify(body) });
const fail = (status: number, error: string, message: string) => ({ status, body: JSON.stringify({ error, message }) });
const GONE = 'That account is no longer available.';
const SECRET = 'correct-horse-battery';
const row = (id: number) => ({ id, username: `u${id}`, display_name: `User ${id}`, rank: 'AGENT', credit_grade: 'E', division: null, clearance: 1, role: 'AGENT', active: 1 });
const formBody = { ranks: ['AGENT'], grades: ['E'], divisions: [''], clearance_min: 1, clearance_max: 5, roles: ['AGENT'], defaults: { display_name: 'User 5', rank: 'AGENT', credit_grade: 'E', division: '', clearance: 1, role: 'AGENT' } };
const values = { display_name: 'User 5', rank: 'AGENT', credit_grade: 'E', division: '', clearance: 2, role: 'AGENT', password: SECRET };

let server: Record<string, (body: any, method: string) => any>;
let calls: { path: string; method: string; body: any }[];

beforeEach(() => {
  request.mockReset();
  useGm.getState().reset();
  useSession.setState({ current: { game, token: 'tok', user: me } });
  calls = [];
  server = {
    gm: () => ok({ is_admin: true, can_manage_users: true, pending: { sheet_requests: 2, squad_requests: 1 } }),
    'gm/users': (_b, m) => (m === 'POST' ? ok({ id: 9 }) : ok({ users: [row(1), row(5)] })),
    'gm/users/form': () => ok(formBody),
    'gm/users/5': () => ({ status: 204, body: '' }),
    'gm/users/5/deactivate': () => ({ status: 204, body: '' }),
    'gm/users/5/phones': () => ok({ phones: [{ id: 77, device: 'Pixel', created: '2026-12-01', last_seen: null }] }),
    'gm/phones/77/revoke': () => ({ status: 204, body: '' }),
  };
  request.mockImplementation(async (url: string, _fp: string, method: string, _h: any, body: string | null) => {
    const path = url.split('/api/g/abc123/')[1];
    const parsed = body ? JSON.parse(body) : null;
    calls.push({ path, method, body: parsed });
    const key = path.split('?')[0];
    return server[key] ? server[key](parsed, method) : ok({});
  });
});

describe('gm store', () => {
  it('reads the menu caps and a refusal hides the entry', async () => {
    await useGm.getState().loadMenu();
    expect(useGm.getState().menu!.pending.sheet_requests).toBe(2);
    server.gm = () => fail(403, 'forbidden', 'Administrator privileges are required.');
    useGm.getState().reset();
    await useGm.getState().loadMenu();
    expect(useGm.getState().menu).toBeNull();
    expect(useGm.getState().menuRefused).toBe(true);
  });

  it('a users event re-reads the shown list and the open account phones', async () => {
    useGm.getState().watchUsers(true);
    await useGm.getState().open(5);
    await useGm.getState().refresh();
    calls.length = 0;
    await useGm.getState().onEvent(JSON.stringify({ type: 'users', data: {} }));
    expect(calls.map((c) => c.path)).toEqual(expect.arrayContaining(['gm/users', 'gm', 'gm/users/5/phones']));
    expect(useGm.getState().users!.map((u) => u.id)).toEqual([1, 5]);
    calls.length = 0;
    await useGm.getState().onEvent({ type: 'chat' });
    expect(calls).toEqual([]);
  });

  it('opening an account loads its form with the target', async () => {
    await useGm.getState().open(5);
    expect(calls[0].path).toBe('gm/users/form?target=5');
    expect(useGm.getState().form!.defaults.display_name).toBe('User 5');
  });

  it('never holds a password: create and save send it once and keep nothing', async () => {
    const id = await useGm.getState().createUser('newbie', values);
    expect(id).toBe(9);
    expect(JSON.stringify(useGm.getState())).not.toContain(SECRET);
    expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({ username: 'newbie', password: SECRET });
    await useGm.getState().open(5);
    await useGm.getState().saveUser(5, values);
    expect(calls.find((c) => c.method === 'PUT')!.body.password).toBe(SECRET);
    const state = useGm.getState();
    expect(JSON.stringify({ ...state, loadMenu: 0 })).not.toContain(SECRET);
    expect(JSON.stringify(state)).not.toMatch(/password/i);
    expect(state.notice).toBe('Account saved.');
  });

  it('a failed save keeps the server text and no password either', async () => {
    server['gm/users/5'] = () => fail(403, 'forbidden', 'Only an administrator can change an administrator.');
    await useGm.getState().open(5);
    await expect(useGm.getState().saveUser(5, values)).rejects.toThrow();
    expect(useGm.getState().error).toBe('Only an administrator can change an administrator.');
    expect(JSON.stringify(useGm.getState())).not.toContain(SECRET);
  });

  it('the open account deactivated or deleted elsewhere: save answers the uniform message and the screen goes back', async () => {
    await useGm.getState().open(5);
    expect(useGm.getState().form).not.toBeNull();
    server['gm/users/5'] = () => fail(403, 'forbidden', GONE);
    await expect(useGm.getState().saveUser(5, values)).rejects.toThrow(GONE);
    const s = useGm.getState();
    expect(s.revoked).toBe(5);
    expect(s.openId).toBeNull();
    expect(s.form).toBeNull();
    expect(s.error).toBe(GONE);
  });

  it('a vanished account while opening (read refused) also sends the screen back', async () => {
    server['gm/users/form'] = () => fail(403, 'forbidden', GONE);
    await useGm.getState().open(5);
    expect(useGm.getState().revoked).toBe(5);
    expect(useGm.getState().error).toBe(GONE);
  });

  it('a write refused for another account does not close the open one', async () => {
    await useGm.getState().open(5);
    server['gm/users/2/deactivate'] = () => fail(403, 'forbidden', GONE);
    await expect(useGm.getState().deactivateUser(2)).rejects.toThrow();
    expect(useGm.getState().openId).toBe(5);
  });

  it('deactivating closes the open account and says so', async () => {
    await useGm.getState().open(5);
    await useGm.getState().deactivateUser(5);
    expect(useGm.getState().openId).toBeNull();
    expect(useGm.getState().notice).toBe('Account deactivated.');
    expect(calls.some((c) => c.path === 'gm/users/5/deactivate' && c.method === 'POST')).toBe(true);
  });

  it('revoking a phone reloads the list; a gone phone shows the text and the real list', async () => {
    await useGm.getState().open(5);
    await useGm.getState().loadPhones(5);
    expect(useGm.getState().phones).toHaveLength(1);
    await useGm.getState().revokePhone(5, 77);
    expect(useGm.getState().notice).toBe('Phone session revoked.');
    server['gm/phones/77/revoke'] = () => fail(403, 'forbidden', 'That phone session is no longer available.');
    await expect(useGm.getState().revokePhone(5, 77)).rejects.toThrow();
    expect(useGm.getState().error).toBe('That phone session is no longer available.');
    expect(useGm.getState().openId).toBe(5);
  });

  it('a manager (not admin) with an open account gets a users event: phones are not asked and the account stays open', async () => {
    server.gm = () => ok({ is_admin: false, can_manage_users: true, pending: { sheet_requests: 0, squad_requests: 0 } });
    server['gm/users/5/phones'] = () => fail(403, 'forbidden', 'Administrator privileges are required.');
    useGm.getState().watchUsers(true);
    await useGm.getState().loadMenu();
    await useGm.getState().open(5);
    calls.length = 0;
    await useGm.getState().onEvent({ type: 'users' });
    expect(calls.some((c) => c.path.endsWith('/phones'))).toBe(false);
    expect(useGm.getState().openId).toBe(5);
    expect(useGm.getState().form).not.toBeNull();
    expect(useGm.getState().revoked).toBeNull();
  });

  it('a phones refusal never closes the open account', async () => {
    server['gm/users/5/phones'] = () => fail(403, 'forbidden', 'Administrator privileges are required.');
    await useGm.getState().open(5);
    await useGm.getState().loadPhones(5);
    expect(useGm.getState().openId).toBe(5);
    expect(useGm.getState().revoked).toBeNull();
    expect(useGm.getState().error).toBe('Administrator privileges are required.');
  });

  it('a refused menu is not asked again on events; a connection failure keeps its text for RETRY', async () => {
    server.gm = () => fail(403, 'forbidden', 'Manager privileges are required.');
    await useGm.getState().loadMenu();
    calls.length = 0;
    await useGm.getState().onEvent({ type: 'users' });
    expect(calls.some((c) => c.path === 'gm')).toBe(false);
    useGm.getState().reset();
    server.gm = () => fail(500, 'server', 'boom');
    await useGm.getState().loadMenu();
    expect(useGm.getState().menuRefused).toBe(false);
    expect(useGm.getState().menuError).toBeTruthy();
  });

  it('reset clears everything', async () => {
    useGm.getState().watchUsers(true);
    await useGm.getState().refresh();
    useGm.getState().reset();
    expect(useGm.getState().users).toBeNull();
    expect(useGm.getState().menu).toBeNull();
  });
});
