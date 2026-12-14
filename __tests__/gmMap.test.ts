jest.mock('../src/native/link');
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));
jest.mock('../src/map/imageCache', () => ({
  imageFileName: jest.fn(), writeImage: jest.fn(async () => 'file:///x.png'), deleteImage: jest.fn(), adoptImage: jest.fn(() => null),
}));
import * as link from '../src/native/link';
import { useSession } from '../src/store/session';
import { useGmMap, PLOT_GONE_TEXT, UNDO_MAX } from '../src/store/gmMap';
import { toImage } from '../src/map/geometry';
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

const snap = (name = 'Docks', owner: string | null = 'NEUTRAL') => ({ name, custom_color: '', owner, polygon: [[10, 10], [50, 10], [50, 50]] });
const plots = () => [
  { id: 5, name: 'Docks', owner: 'ENEMY', actual_owner: 'ENEMY', polygon: [[10, 10], [50, 10], [50, 50]], players_see: null },
  { id: 6, name: 'Yard', owner: 'NEUTRAL', actual_owner: 'NEUTRAL', polygon: [[60, 10], [90, 10], [90, 50]], players_see: 'NEUTRAL' },
];
const mapBody = () => ({
  plots: plots(), viewer: 'Ana', viewer_id: 2, operation: null, image_stamp: '', actions: [], next_plot_name: 'Plot 7',
  map: { width: 1374, height: 831 }, owners: ['NEUTRAL', 'LSH', 'ENEMY', 'GOVERNMENT'], owner_colors: {},
});
const detailBody = (id = 5) => ({
  plot: plots().find((p) => p.id === id), snapshot: snap(), menu: [{ key: 'rename', label: 'Rename / color...', enabled: true, reason: null, group: null, checked: false }],
  style_form: { name: 'Docks', color: '', default_color: '#45db88', palette: [], color_editable: false, note: null },
  neighbours: [], gm_action_needs_npc: false, npcs: [], conquest_name_default: 'Docks',
});
const opBody = () => ({
  form: { blocker: null, users: [{ id: 2, label: 'Ana (ana)', checked: true }], squads: [], leaders: [{ kind: 'none', id: null, label: 'No named leader' }], missions: [{ id: null, label: 'None' }] },
  operation: null, requests: [{ id: 4, operation_id: 1, request_text: 'let me in', title: 'Raid', user_id: 2, display_name: 'Ana' }],
});

let server: Record<string, (body: any, path: string, method: string) => any>;
let calls: { path: string; method: string; body: any; headers: any }[];

beforeEach(() => {
  request.mockReset();
  useGmMap.getState().reset();
  useSession.setState({ current: { game, token: 'tok', user: me } });
  calls = [];
  server = {
    'gm/map': () => ok(mapBody()),
    'gm/map/player-view': () => ok({ plots: [plots()[1]], viewer: 'Ana', viewer_id: 2 }),
    'gm/map/plots/5': () => ok(detailBody(5)),
    'gm/operation': () => ok(opBody()),
  };
  request.mockImplementation(async (url: string, _fp: string, method: string, headers: any, body: string | null) => {
    const path = url.split('/api/g/abc123/')[1];
    const parsed = body ? JSON.parse(body) : null;
    calls.push({ path, method, body: parsed, headers });
    const h = server[path] ?? server[path.split('?')[0]];
    return h ? h(parsed, path, method) : ok({});
  });
});

const count = (path: string, method = 'GET') => calls.filter((c) => c.path === path && c.method === method).length;

describe('gm map store', () => {
  it('loads the GM map with the API 10 header, then VIEW AS PLAYER adds the player view', async () => {
    await useGmMap.getState().loadMap();
    expect(useGmMap.getState().map!.plots).toHaveLength(2);
    expect(calls[0].headers['X-LSH-API']).toBe('10');
    expect(count('gm/map/player-view')).toBe(0);
    await useGmMap.getState().setView('player');
    expect(useGmMap.getState().player!.viewer).toBe('Ana');
    await useGmMap.getState().setView('gm');
    expect(useGmMap.getState().player).toBeNull();
  });

  it('is wired into the session: a map event re-reads, a reset clears everything', async () => {
    await useGmMap.getState().loadMap();
    await useGmMap.getState().openPlot(5);
    expect(useGmMap.getState().detail!.plot.id).toBe(5);
    const listener = (link.addLinkListener as jest.Mock).mock.calls[0][0];
    const before = count('gm/map');
    listener({ kind: 'event', key: 'abc123', data: { type: 'map', data: {} } });
    await flush();
    expect(count('gm/map')).toBe(before + 1);
    expect(count('gm/map/plots/5')).toBe(2);
    // a stack and a map are there; switching accounts (resetStores) must clear them
    server['gm/map/plots/5/owner'] = () => ok({ plot_id: 5, owner: 'LSH', snapshot: snap(), announce_applies: false, announced: false });
    await useGmMap.getState().setOwner(5, 'LSH', false);
    expect(useGmMap.getState().undo).toHaveLength(1);
    await useSession.getState().switchAccount();
    const s = useGmMap.getState();
    expect(s.map).toBeNull();
    expect(s.undo).toEqual([]);
    expect(s.detailId).toBeNull();
    // and nothing re-reads once reset
    const n = request.mock.calls.length;
    listener({ kind: 'event', key: 'abc123', data: { type: 'map', data: {} } });
    await flush();
    expect(request.mock.calls.length).toBe(n);
  });

  it('keeps the server snapshot of each write, newest first, 20 at most', async () => {
    await useGmMap.getState().loadMap();
    server['gm/map/plots/5/owner'] = () => ok({ plot_id: 5, owner: 'LSH', snapshot: snap('A'), announce_applies: true, announced: false });
    server['gm/map/plots/5/style'] = () => ok({ snapshot: snap('B') });
    await useGmMap.getState().setOwner(5, 'LSH', false);
    await useGmMap.getState().saveStyle(5, { name: 'New' });
    expect(useGmMap.getState().undo.map((u) => u.snapshot.name)).toEqual(['B', 'A']);
    expect(calls.find((c) => c.path === 'gm/map/plots/5/style')!.body).toEqual({ name: 'New' }); // (colour omitted = kept)
    for (let i = 0; i < 25; i++) await useGmMap.getState().saveStyle(5, { name: `n${i}` });
    expect(useGmMap.getState().undo).toHaveLength(UNDO_MAX);
  });

  it('UNDO sends the top snapshot to restore and pops it only on success', async () => {
    await useGmMap.getState().loadMap();
    server['gm/map/plots/5/owner'] = () => ok({ plot_id: 5, owner: 'LSH', snapshot: snap('A'), announce_applies: false, announced: false });
    server['gm/map/plots/5/boundary'] = () => ok({ snapshot: snap('B') });
    await useGmMap.getState().setOwner(5, 'LSH', false);
    await useGmMap.getState().saveBoundary(5, [[1, 1], [2, 2], [3, 1]]);
    server['gm/map/plots/5/restore'] = () => fail(400, 'invalid', 'Could not restore.');
    await expect(useGmMap.getState().undoLast()).rejects.toBeDefined();
    expect(useGmMap.getState().undo).toHaveLength(2);
    expect(useGmMap.getState().error).toBe('Could not restore.');
    server['gm/map/plots/5/restore'] = () => ok({ snapshot: snap('now'), plot_id: 5, changed: ['boundary'] });
    await useGmMap.getState().undoLast();
    const sent = calls.filter((c) => c.path === 'gm/map/plots/5/restore');
    expect(sent[1].body).toEqual({ snapshot: snap('B') });
    expect(useGmMap.getState().undo.map((u) => u.snapshot.name)).toEqual(['A']);
  });

  it('drops an undo entry whose territory is gone, so the stack is not stuck', async () => {
    await useGmMap.getState().loadMap();
    server['gm/map/plots/5/owner'] = () => ok({ plot_id: 5, owner: 'LSH', snapshot: snap('A'), announce_applies: false, announced: false });
    await useGmMap.getState().setOwner(5, 'LSH', false);
    server['gm/map/plots/5/restore'] = () => fail(400, 'invalid', PLOT_GONE_TEXT);
    await expect(useGmMap.getState().undoLast()).rejects.toBeDefined();
    expect(useGmMap.getState().undo).toEqual([]);
  });

  it('sends polygon points in map space exactly as given, and a refused one surfaces and re-reads', async () => {
    await useGmMap.getState().loadMap();
    // a tap at screen (300, 200) with the view scale 0.5 / offset (100, 50) is the map point (400, 300)
    const tap = toImage({ x: 300, y: 200 }, { scale: 0.5, tx: 100, ty: 50 });
    expect(tap).toEqual({ x: 400, y: 300 });
    server['gm/map/plots'] = (_b, _p, m) => (m === 'POST' ? ok({ id: 9, snapshot: null }) : ok({}));
    const id = await useGmMap.getState().createPlot([[400, 300], [500, 300], [450, 400]]);
    expect(id).toBe(9);
    expect(calls.find((c) => c.path === 'gm/map/plots' && c.method === 'POST')!.body).toEqual({ points: [[400, 300], [500, 300], [450, 400]] });
    expect(useGmMap.getState().undo).toEqual([]); // (a new plot has no snapshot)
    server['gm/map/plots/5/boundary'] = () => fail(400, 'invalid', 'Plot boundary is outside the map image.');
    const reads = count('gm/map');
    await expect(useGmMap.getState().saveBoundary(5, [[-5, 1], [2, 2], [3, 1]])).rejects.toBeDefined();
    expect(useGmMap.getState().error).toBe('Plot boundary is outside the map image.');
    expect(count('gm/map')).toBe(reads + 1); // (the refused write re-read)
  });

  it('a non-GM refusal and an unreachable PC both surface in error', async () => {
    server['gm/map/plots/5/owner'] = () => fail(403, 'forbidden', 'Administrator privileges are required.');
    await expect(useGmMap.getState().setOwner(5, 'LSH', false)).rejects.toBeDefined();
    expect(useGmMap.getState().error).toBe('Administrator privileges are required.');
    useGmMap.getState().clearError();
    request.mockRejectedValueOnce({ code: 'UNREACHABLE' });
    await expect(useGmMap.getState().setOwner(5, 'LSH', false)).rejects.toBeDefined();
    expect(useGmMap.getState().error).toBeTruthy();
  });

  it('closes the open sheet when the plot is gone', async () => {
    await useGmMap.getState().loadMap();
    await useGmMap.getState().openPlot(5);
    server['gm/map/plots/5'] = () => fail(400, 'invalid', PLOT_GONE_TEXT);
    await useGmMap.getState().refresh();
    expect(useGmMap.getState().detailId).toBeNull();
    expect(useGmMap.getState().error).toBe(PLOT_GONE_TEXT);
  });

  it('delete drops the sheet and that plot from the undo stack; the owner write sends announce', async () => {
    await useGmMap.getState().loadMap();
    await useGmMap.getState().openPlot(5);
    server['gm/map/plots/5/owner'] = () => ok({ plot_id: 5, owner: 'LSH', snapshot: snap('A'), announce_applies: true, announced: true });
    await useGmMap.getState().setOwner(5, 'LSH', true);
    expect(calls.find((c) => c.path === 'gm/map/plots/5/owner')!.body).toEqual({ owner: 'LSH', announce: true });
    expect(useGmMap.getState().notice).toMatch(/Discord/);
    server['gm/map/plots/5'] = (_b, _p, m) => (m === 'DELETE' ? ok({ snapshot: snap('A') }) : ok(detailBody(5)));
    await useGmMap.getState().deletePlot(5);
    expect(useGmMap.getState().detailId).toBeNull();
    expect(useGmMap.getState().undo).toEqual([]);
  });

  it('the GM action sends the NPC, the territory name and the announce flag', async () => {
    server['gm/map/plots/5/action'] = () => ok({ snapshot: snap(), result: {}, announced: false });
    await useGmMap.getState().runAction(5, { action: 'complete_mission', npc_id: 3, territory_name: 'Port', announce: false });
    expect(calls.find((c) => c.path === 'gm/map/plots/5/action')!.body).toEqual({ action: 'complete_mission', npc_id: 3, territory_name: 'Port', announce: false });
  });

  it('operations: loads the form, starts wrapped in values, shows a failed briefing as a notice, closes, answers requests', async () => {
    await useGmMap.getState().loadOperation();
    expect(useGmMap.getState().op!.requests[0].display_name).toBe('Ana');
    server['gm/operation/start'] = () => ok({ operation_id: 3, posted: false, error: 'HTTP 500' });
    const values = { title: 'Raid', user_ids: [2], squad_ids: [], leader_kind: 'none' as const, leader_id: null, auto_mission_id: null, manual_mission_id: null };
    const r = await useGmMap.getState().startOperation(values);
    expect(r.operation_id).toBe(3);
    expect(calls.find((c) => c.path === 'gm/operation/start')!.body).toEqual({ values });
    expect(useGmMap.getState().notice).toMatch(/started, but the Discord briefing failed/);
    expect(useGmMap.getState().error).toBeNull();
    server['gm/operation/close'] = none;
    await useGmMap.getState().closeOperation();
    server['gm/operation/requests/4'] = () => fail(400, 'invalid', 'That request was already answered.');
    await expect(useGmMap.getState().answerRequest(4, true)).rejects.toBeDefined();
    expect(useGmMap.getState().error).toBe('That request was already answered.');
    expect(count('gm/operation')).toBeGreaterThanOrEqual(3); // (every write, even the refused one, re-read)
  });

  it('an operation start refused (already ACTIVE) is an error, not a notice', async () => {
    await useGmMap.getState().loadOperation();
    server['gm/operation/start'] = () => fail(400, 'invalid', 'Close the active operation before starting another.');
    await expect(useGmMap.getState().startOperation({ title: 'x', user_ids: [], squad_ids: [], leader_kind: 'none', leader_id: null, auto_mission_id: null, manual_mission_id: null })).rejects.toBeDefined();
    expect(useGmMap.getState().error).toBe('Close the active operation before starting another.');
  });

  it('an old session cannot write into a new one (reset mid-write)', async () => {
    let release!: () => void;
    server['gm/map/plots/5/owner'] = () => new Promise((res) => { release = () => res(ok({ plot_id: 5, owner: 'LSH', snapshot: snap('A'), announce_applies: false, announced: false })); });
    const p = useGmMap.getState().setOwner(5, 'LSH', false);
    await flush();
    useGmMap.getState().reset();
    release();
    await p;
    expect(useGmMap.getState().undo).toEqual([]);
  });
});

import { captureMayApply, findPlots, menuGroups, actionCode, ownerOfKey, toggleId, addPoint } from '../src/map/gm';
describe('gm map helpers', () => {
  it('asks about the Discord post only when LSH is on one side of the change', () => {
    expect(captureMayApply('ENEMY', 'LSH')).toBe(true);
    expect(captureMayApply('lsh', 'NEUTRAL')).toBe(true);
    expect(captureMayApply('ENEMY', 'NEUTRAL')).toBe(false);
    expect(captureMayApply('LSH', 'LSH')).toBe(false);
  });
  it('FIND filters the loaded plots by name; groups the menu; parses keys; toggles ids; rounds tapped points', () => {
    expect(findPlots(plots(), 'dock').map((p) => p.id)).toEqual([5]);
    expect(findPlots(plots(), '  ')).toEqual([]);
    const menu = [
      { key: 'action:conquer', label: 'A', enabled: true, reason: null, group: 'Operation action', checked: false },
      { key: 'owner:LSH', label: 'LSH', enabled: true, reason: null, group: 'Set owner', checked: true },
      { key: 'owner:ENEMY', label: 'ENEMY', enabled: true, reason: null, group: 'Set owner', checked: false },
      { key: 'rename', label: 'R', enabled: true, reason: null, group: null, checked: false },
    ];
    expect(menuGroups(menu).map((g) => [g.group, g.entries.length])).toEqual([['Operation action', 1], ['Set owner', 2], ['', 1]]);
    expect(actionCode('action:conquer')).toBe('conquer');
    expect(ownerOfKey('owner:LSH')).toBe('LSH');
    expect(actionCode('rename')).toBeNull();
    expect(toggleId([1, 2], 2)).toEqual([1]);
    expect(toggleId([1], 3)).toEqual([1, 3]);
    expect(addPoint([], { x: 10.04, y: 20.96 })).toEqual([[10, 21]]);
  });
});
