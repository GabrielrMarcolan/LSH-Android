jest.mock('../src/native/link');
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));
import * as link from '../src/native/link';
import { useSession } from '../src/store/session';
import { useGmCampaign } from '../src/store/gmCampaign';
import type { SavedGame } from '../src/store/games';

const request = link.request as jest.Mock;
const game: SavedGame = {
  name: 'Mesa', system: 'motus', gameId: 'abc123', hosts: ['100.1.1.1'], port: 5460,
  fingerprint: 'AB:CD', host: '100.1.1.1', lastUsed: '',
};
const me = { id: 1, username: 'gm', display_name: 'GM', role: 'ADMIN', is_admin: true };
const ok = (body: unknown) => ({ status: 200, body: JSON.stringify(body) });
const none = () => ({ status: 204, body: '' });
const fail = (status: number, error: string, message: string) => ({ status, body: JSON.stringify({ error, message }) });
const flush = async () => { for (let i = 0; i < 80; i++) await Promise.resolve(); };

const campaignBody = () => ({
  settings: [{ key: 'a', label: 'A', min: 0, max: 9, value: 3 }, { key: 'b', label: 'B', min: 0, max: 9, value: 4 }],
  npc_points: [{ id: 1, name: 'Vex', balance: 10 }], npc_points_max: 1000000,
});
const bankBody = () => ({ missions: [{ id: 7, title: 'Raid', danger: 'HIGH', status: 'AVAILABLE', label: '#7 // AVAILABLE // HIGH // Raid' }] });
const formBody = () => ({
  mission_id: 7, title: 'Edit mission bank entry', status: 'AVAILABLE',
  fields: [
    { key: 'title', label: 'Title', kind: 'line', value: 'Raid' },
    { key: 'danger', label: 'Danger', kind: 'choice', value: 'LOW', choices: ['LOW', 'HIGH'] },
    { key: 'rewards', label: 'Rewards', kind: 'line', value: '' },
  ],
  enemies: [{ id: 1, label: 'Grunt // INFANTRY', checked: true }, { id: 2, label: 'Boss // ELITE', checked: false }],
});

let server: Record<string, (body: any, path: string, method: string) => any>;
let calls: { path: string; method: string; body: any }[];

beforeEach(() => {
  request.mockReset();
  useGmCampaign.getState().reset();
  useSession.setState({ current: { game, token: 'tok', user: me } });
  calls = [];
  server = {
    'gm/campaign': () => ok(campaignBody()),
    'gm/campaign/bank': (_b, _p, m) => (m === 'GET' ? ok(bankBody()) : ok({ id: 8 })),
    'gm/campaign/bank/form': () => ok(formBody()),
    'gm/campaign/enemies': () => ok({ enemies: [], categories: ['INFANTRY'] }),
  };
  request.mockImplementation(async (url: string, _fp: string, method: string, _h: any, body: string | null) => {
    const path = url.split('/api/g/abc123/')[1];
    calls.push({ path, method, body: body ? JSON.parse(body) : null });
    const h = server[path] ?? server[path.split('?')[0]];
    return h ? h(body ? JSON.parse(body) : null, path, method) : ok({});
  });
});

const sent = (path: string, method: string) => calls.filter((c) => c.path === path && c.method === method);

describe('gm campaign store', () => {
  it('SAVE sends only the changed settings keys', async () => {
    await useGmCampaign.getState().loadCampaign();
    await useGmCampaign.getState().saveSettings({ a: 3, b: 9 });
    expect(sent('gm/campaign/settings', 'PUT')[0].body).toEqual({ b: 9 });
    // nothing changed: no call at all
    await useGmCampaign.getState().saveSettings({ a: 3, b: 4 });
    expect(sent('gm/campaign/settings', 'PUT')).toHaveLength(1);
  });

  it('a bank EDIT omits untouched fields and the enemies when unchanged; NEW sends everything', async () => {
    await useGmCampaign.getState().loadBank();
    await useGmCampaign.getState().loadBankForm(7);
    await useGmCampaign.getState().saveBank(7, { title: 'Raid', danger: 'HIGH', rewards: '' }, [1]);
    expect(sent('gm/campaign/bank/7', 'PUT')[0].body).toEqual({ danger: 'HIGH' });
    await useGmCampaign.getState().saveBank(7, { title: 'Raid', danger: 'LOW', rewards: '10 BP' }, [2, 1]);
    expect(sent('gm/campaign/bank/7', 'PUT')[1].body).toEqual({ rewards: '10 BP', enemy_ids: [2, 1] });
    await useGmCampaign.getState().saveBank(null, { title: 'New', danger: 'LOW', rewards: '' }, []);
    expect(sent('gm/campaign/bank', 'POST')[0].body).toEqual({ title: 'New', danger: 'LOW', rewards: '', enemy_ids: [] });
  });

  it('a refused write shows the PC text and re-reads the bank', async () => {
    await useGmCampaign.getState().loadBank();
    server['gm/campaign/bank/7'] = (_b, _p, m) => (m === 'DELETE' ? fail(400, 'invalid', 'That mission is no longer in the bank.') : ok({}));
    const before = sent('gm/campaign/bank', 'GET').length;
    await expect(useGmCampaign.getState().deleteBank(7)).rejects.toBeTruthy();
    expect(useGmCampaign.getState().error).toBe('That mission is no longer in the bank.');
    expect(sent('gm/campaign/bank', 'GET').length).toBe(before + 1);
  });

  it('an unreachable PC still surfaces an error', async () => {
    await useGmCampaign.getState().loadCampaign();
    request.mockImplementation(async () => { throw new Error('boom'); });
    await expect(useGmCampaign.getState().setNpcPoints('Vex', 5)).rejects.toBeTruthy();
    expect(useGmCampaign.getState().error).toBeTruthy();
  });

  it('NPC points SET sends name and balance; government returns the placements', async () => {
    server['gm/campaign/government'] = () => ok({ plots: [{ id: 3, name: 'Docks' }] });
    await useGmCampaign.getState().setNpcPoints('Vex', 25);
    expect(sent('gm/campaign/npc-points', 'PUT')[0].body).toEqual({ name: 'Vex', balance: 25 });
    expect(await useGmCampaign.getState().government()).toEqual([{ id: 3, name: 'Docks' }]);
  });

  it('the audit entry stays hidden on 403 and shows when allowed', async () => {
    server.audit = () => fail(403, 'forbidden', 'Audit log access requires clearance level 3.');
    await useGmCampaign.getState().probeAudit();
    expect(useGmCampaign.getState().auditAllowed).toBe(false);
    server.audit = () => ok({ rows: [], lines: ['x'], text: 'x' });
    await useGmCampaign.getState().probeAudit();
    expect(useGmCampaign.getState().auditAllowed).toBe(true);
    await useGmCampaign.getState().loadAudit();
    expect(useGmCampaign.getState().audit!.lines).toEqual(['x']);
  });

  it('a connection failure on the probe does not hide the entry', async () => {
    server.audit = () => ok({ rows: [], lines: [], text: '' });
    await useGmCampaign.getState().probeAudit();
    request.mockImplementation(async () => { throw new Error('offline'); });
    await useGmCampaign.getState().probeAudit();
    expect(useGmCampaign.getState().auditAllowed).toBe(true);
  });

  it('is wired into the session: resync re-reads what is loaded, a reset clears everything', async () => {
    await useGmCampaign.getState().loadCampaign();
    await useGmCampaign.getState().loadBank();
    const listener = (link.addLinkListener as jest.Mock).mock.calls[0][0];
    listener({ kind: 'event', key: 'abc123', data: { type: 'resync' } });
    await flush();
    expect(sent('gm/campaign', 'GET')).toHaveLength(2);
    expect(sent('gm/campaign/bank', 'GET')).toHaveLength(2);
    await useSession.getState().switchAccount();
    const s = useGmCampaign.getState();
    expect(s.campaign).toBeNull();
    expect(s.bank).toBeNull();
    const n = request.mock.calls.length;
    listener({ kind: 'event', key: 'abc123', data: { type: 'resync' } });
    await flush();
    expect(request.mock.calls.length).toBe(n);
  });

  it('a write finishing after a reset leaves the new session alone', async () => {
    await useGmCampaign.getState().loadCampaign();
    let release!: () => void;
    server['gm/campaign/npc-points'] = () => new Promise((r) => { release = () => r(ok({ npc_points: [] })); });
    const p = useGmCampaign.getState().setNpcPoints('Vex', 1);
    await flush();
    useGmCampaign.getState().reset();
    release();
    await p;
    expect(useGmCampaign.getState().notice).toBeNull();
    expect(useGmCampaign.getState().campaign).toBeNull();
  });
});
