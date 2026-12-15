jest.mock('../src/native/link');
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));
import * as link from '../src/native/link';
import { useSession } from '../src/store/session';
import { useGm } from '../src/store/gm';
import { useGmCampaign, bankMissionGone } from '../src/store/gmCampaign';
import { useGmBattle } from '../src/store/gmBattle';
import { useGmCatalog } from '../src/store/gmCatalog';
import { useSheets } from '../src/store/sheets';
import * as avatars from '../src/chat/avatars';
import { feedback, getFeedbackSeq, toastKey } from '../src/ui/feedback';
import { formatDateTime } from '../src/chat/format';
import { mergeSettings } from '../src/gm/format';
import { CRASH_TITLE, copyCrash, dismissCrash, readCrashText } from '../src/crash/CrashGate';
import type { SavedGame } from '../src/store/games';

const request = link.request as jest.Mock;
const game: SavedGame = {
  name: 'Mesa', system: 'motus', gameId: 'abc123', hosts: ['100.1.1.1'], port: 5460,
  fingerprint: 'AB:CD', host: '100.1.1.1', lastUsed: '',
};
const me = { id: 1, username: 'gm', display_name: 'GM', role: 'ADMIN', is_admin: true };
const ok = (body: unknown) => ({ status: 200, body: JSON.stringify(body) });
const fail = (status: number, error: string, message: string) => ({ status, body: JSON.stringify({ error, message }) });
const flush = async () => { for (let i = 0; i < 80; i++) await Promise.resolve(); };

let server: Record<string, (body: any, method: string) => any>;
let calls: string[];

beforeEach(() => {
  request.mockReset();
  for (const s of [useGm, useGmCampaign, useGmBattle, useGmCatalog, useSheets]) s.getState().reset();
  useSession.setState({ current: { game, token: 'tok', user: me } });
  calls = [];
  server = {};
  request.mockImplementation(async (url: string, _fp: string, method: string, _h: any, body: string | null) => {
    const path = url.split('/api/g/abc123/')[1];
    calls.push(`${method} ${path}`);
    const h = server[path] ?? server[path.split('?')[0]];
    return h ? h(body ? JSON.parse(body) : null, method) : ok({});
  });
});

const emit = (data: unknown) => (link.addLinkListener as jest.Mock).mock.calls[0][0]({ kind: 'event', key: 'abc123', data });
const count = (s: string) => calls.filter((c) => c === s).length;

describe('crash gate', () => {
  it('shows the native crash text, nothing when there is none, and CONTINUE clears the file', () => {
    expect(CRASH_TITLE).toBe('LSH closed unexpectedly last time.');
    (link.readCrash as jest.Mock).mockReturnValueOnce('java.lang.Boom\n at x');
    expect(readCrashText()).toBe('java.lang.Boom\n at x');
    (link.readCrash as jest.Mock).mockReturnValueOnce(null);
    expect(readCrashText()).toBeNull();
    (link.readCrash as jest.Mock).mockImplementationOnce(() => { throw new Error('no module'); });
    expect(readCrashText()).toBeNull();
    expect(copyCrash('abc')).toBe(true);
    expect(link.copyText).toHaveBeenCalledWith('abc');
    (link.copyText as jest.Mock).mockImplementationOnce(() => { throw new Error('x'); });
    expect(copyCrash('abc')).toBe(false);
    dismissCrash();
    expect(link.clearCrash).toHaveBeenCalled();
  });
});

describe('toast keys', () => {
  it('feedback() is pure: the same inputs give the same key', () => {
    expect(toastKey(feedback('x', null, 3))).toBe(toastKey(feedback('x', null, 3)));
    expect(toastKey(feedback('x', null, 3))).not.toBe(toastKey(feedback('x', null, 4)));
  });
  it('two identical consecutive store failures give two different keys', async () => {
    server['gm/campaign/npc-points'] = () => fail(400, 'invalid', 'Nope.');
    const keyNow = () => toastKey(feedback(useGmCampaign.getState().error, null, getFeedbackSeq()));
    await expect(useGmCampaign.getState().setNpcPoints('Vex', 1)).rejects.toBeTruthy();
    const first = keyNow();
    expect(useGmCampaign.getState().error).toBe('Nope.');
    await expect(useGmCampaign.getState().setNpcPoints('Vex', 1)).rejects.toBeTruthy();
    expect(useGmCampaign.getState().error).toBe('Nope.');
    expect(keyNow()).not.toBe(first);
  });
});

describe('session reset', () => {
  it('forgets the avatar pictures on a sign-out', async () => {
    const spy = jest.spyOn(avatars, 'clearAvatars');
    await useSession.getState().signOut();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe('formatDateTime', () => {
  it('writes local date and time; a bare date stays a date; junk is kept', () => {
    expect(formatDateTime('2026-12-01 09:05:00')).toBe('01/12/2026 09:05');
    expect(formatDateTime('2026-12-01')).toBe('01/12/2026');
    expect(formatDateTime('whenever')).toBe('whenever');
    expect(formatDateTime(null)).toBe('');
  });
});

describe('gm users', () => {
  it('a refused save keeps the account open with the message', async () => {
    server['gm/users/form'] = () => ok({ ranks: [], grades: [], divisions: [], clearance_min: 1, clearance_max: 5, roles: [], defaults: {} });
    server['gm/users/5'] = () => fail(400, 'invalid', 'Clearance is too high.');
    await useGm.getState().open(5);
    await expect(useGm.getState().saveUser(5, {} as any)).rejects.toBeTruthy();
    expect(useGm.getState().openId).toBe(5);
    expect(useGm.getState().error).toBe('Clearance is too high.');
  });

  it('a users frame that drops the caller manager rights leaves the USERS screen', async () => {
    server['gm/users'] = () => ok({ users: [] });
    server.gm = () => ok({ is_admin: false, can_manage_users: true });
    useGm.getState().watchUsers(true);
    await useGm.getState().refresh();
    expect(useGm.getState().listRefused).toBe(false);
    server['gm/users'] = () => fail(403, 'forbidden', 'You cannot manage users.');
    await useGm.getState().onEvent({ type: 'users' });
    expect(useGm.getState().listRefused).toBe(true);
    expect(useGm.getState().users).toBeNull();
    expect(useGm.getState().error).toBe('You cannot manage users.');
    useGm.getState().watchUsers(true);   // (the screen opens again: asks afresh)
    expect(useGm.getState().listRefused).toBe(false);
  });
});

describe('gm campaign live refresh', () => {
  beforeEach(() => {
    server['gm/campaign'] = () => ok({ settings: [], npc_points: [], npc_points_max: 9 });
    server['gm/campaign/bank'] = () => ok({ missions: [{ id: 7, label: 'x' }] });
    server['gm/campaign/enemies'] = () => ok({ enemies: [], categories: [] });
    server.audit = () => ok({ rows: [], total: 0 });
  });

  it('a campaign frame and a resync re-read the loaded settings, bank, enemies and audit', async () => {
    const s = useGmCampaign.getState();
    await s.loadCampaign(); await s.loadBank(); await s.loadEnemies(); await s.loadAudit();
    calls.length = 0;
    emit({ type: 'campaign' });
    await flush();
    expect(calls.filter((c) => c.startsWith('GET gm/campaign') || c === 'GET audit').sort()).toEqual(
      ['GET audit', 'GET gm/campaign', 'GET gm/campaign/bank', 'GET gm/campaign/enemies']);
    calls.length = 0;
    emit({ type: 'resync' });
    await flush();
    expect(calls.some((c) => c.startsWith('GET audit'))).toBe(true);
  });

  it('only what is loaded is re-read', async () => {
    await useGmCampaign.getState().loadBank();
    calls.length = 0;
    emit({ type: 'campaign' });
    await flush();
    expect(calls).toEqual(['GET gm/campaign/bank']);
  });

  it('a refused bank edit re-reads the bank; the mission is gone when it left it', async () => {
    server['gm/campaign/bank/form'] = () => ok({ mission_id: 7, title: 't', status: 's', fields: [{ key: 'title', label: 'T', kind: 'line', value: 'a' }], enemies: [] });
    server['gm/campaign/bank/7'] = () => fail(403, 'forbidden', 'That mission is no longer available.');
    await useGmCampaign.getState().loadBank();
    await useGmCampaign.getState().loadBankForm(7);
    expect(bankMissionGone(7)).toBe(false);
    server['gm/campaign/bank'] = () => ok({ missions: [] });
    await expect(useGmCampaign.getState().saveBank(7, { title: 'b' }, [])).rejects.toBeTruthy();
    expect(bankMissionGone(7)).toBe(true);
    expect(bankMissionGone(null)).toBe(false);
    expect(useGmCampaign.getState().error).toBe('That mission is no longer available.');
  });

  it('mergeSettings keeps a field with unsaved typing and refreshes the untouched ones', () => {
    const before = [{ key: 'a', value: 1 }, { key: 'b', value: 2 }];
    const next = [{ key: 'a', value: 5 }, { key: 'b', value: 6 }];
    expect(mergeSettings({ a: '1', b: '99' }, before, next)).toEqual({ a: '5', b: '99' });
  });
});

describe('gm battle refresh', () => {
  const board = (bg = 0) => ({
    version: 'v1',
    state: { session: { id: 3, title: 'D', grid_cols: 4, grid_rows: 4, phase: 'SETUP', status: 'SETUP', tiles: {}, background_version: bg }, pins: [], order: [], reactions: [], requests: [] },
    tokens: {}, requests: [],
  });

  it('a failed refresh after the board loaded shows the banner text until the next success', async () => {
    server['gm/battle/3'] = () => ok(board());
    server['gm/battle/3/background'] = () => ok(null);
    await useGmBattle.getState().openSession(3);
    expect(useGmBattle.getState().loadError).toBeNull();
    request.mockImplementationOnce(async () => { throw new Error('offline'); });
    await useGmBattle.getState().refresh();
    expect(useGmBattle.getState().loadError).toBe('Could not refresh the battle.');
    await useGmBattle.getState().refresh();
    expect(useGmBattle.getState().loadError).toBeNull();
  });

  it('one background read per session at a time; a failed read sets an error', async () => {
    let release!: () => void;
    server['gm/battle/3'] = () => ok(board(4));
    server['gm/battle/3/background'] = () => new Promise((r) => { release = () => r(fail(500, 'server', 'Could not load the background.')); });
    await useGmBattle.getState().openSession(3);
    await flush();
    await useGmBattle.getState().refresh();
    server['gm/battle/3'] = () => ok({ ...board(5), version: 'v2' });
    await useGmBattle.getState().refresh();
    await flush();
    expect(count('GET gm/battle/3/background')).toBe(1);
    release();
    await flush();
    expect(useGmBattle.getState().error).toBe('Could not load the background.');
  });
});

describe('gm catalog live refresh', () => {
  it('a resources frame re-reads only the screens that are open', async () => {
    server['gm/economy'] = () => ok({ balances: [], currencies: [], range: [0, 1] });
    server['gm/arsenal'] = () => ok({ items: [] });
    useGmCatalog.getState().watch('economy', true);
    emit({ type: 'resources' });
    await flush();
    expect(calls.filter((c) => c.startsWith('GET gm/economy'))).toHaveLength(1);
    expect(calls.some((c) => c.includes('arsenal') || c.includes('item'))).toBe(false);
    useGmCatalog.getState().watch('economy', false);
    calls.length = 0;
    emit({ type: 'resources' });
    await flush();
    expect(calls).toEqual([]);
  });
});

describe('sheets list error', () => {
  it('does not say the fichas could not load while a sheet is open', async () => {
    request.mockImplementation(async () => { throw new Error('offline'); });
    useSheets.setState({ openId: 5 });
    await useSheets.getState().refresh();
    expect(useSheets.getState().error).not.toBe('Could not load the fichas.');
    useSheets.setState({ openId: null, error: null });
    await useSheets.getState().refresh();
    expect(useSheets.getState().error).toBe('Could not load the fichas.');
  });
});
