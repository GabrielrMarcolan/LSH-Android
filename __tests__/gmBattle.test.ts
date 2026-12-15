jest.mock('../src/native/link');
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));
import * as link from '../src/native/link';
import { useSession } from '../src/store/session';
import { useBattle } from '../src/store/battle';
import { useGmBattle, SESSION_GONE_TEXT, PIN_GONE_TEXT } from '../src/store/gmBattle';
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

let version = 'v1';
let bgVersion = 0;
const pins = () => [
  { id: 11, name: 'Raiva', kind: 'PLAYER', grid_x: 2, grid_y: 3, state: 'INTACT', hp: 8, max_hp: 10 },
  { id: 12, name: 'Thug', kind: 'ENEMY', grid_x: 4, grid_y: 4, state: 'INTACT', hidden: true },
];
const board = () => ({
  version,
  state: {
    session: { id: 3, title: 'Docks', grid_cols: 8, grid_rows: 6, phase: 'SETUP', status: 'SETUP', turn_pin_id: null, tiles: { '1,1': 'DOOR' }, fog: { on: false, revealed: [] }, effects: [], log: [], background_version: bgVersion },
    pins: pins(), order: [], reactions: [], requests: [],
  },
  tokens: { 5: { version: 1, image: 'iVBORw0KGgo=' } },
  terrain_types: [{ id: 1, name: 'MUD', color: '#554433' }],
  condition_choices: [], brushes: [{ key: null, label: 'MOVE PINS', tip: '' }, { key: 'WALL', label: 'PAINT WALL', tip: '' }],
  door_form: { sizes: [1, 2], default_size: 2, size_prefix: 'DOOR ', size_suffix: ' cell(s)', size_tip: '', orientations: [{ key: false, label: 'sideways' }, { key: true, label: 'down' }], orientation_tip: '' },
  fog_menu: [{ key: 'fog_on', label: 'Turn fog ON' }], requests: [], bulk: { enabled: false, accept_label: 'ACCEPT ALL', deny_label: 'DENY ALL' },
});

let server: Record<string, (body: any, path: string, method: string) => any>;
let calls: { path: string; method: string; body: any; headers: any }[];

beforeEach(() => {
  request.mockReset();
  useGmBattle.getState().reset();
  useBattle.getState().reset();
  useSession.setState({ current: { game, token: 'tok', user: me } });
  calls = [];
  version = 'v1';
  bgVersion = 0;
  server = {
    'gm/battle/3': (_b, path) => (path.includes('version=' + version) ? ok({ version, unchanged: true }) : ok(board())),
    'gm/battle/sessions': (_b, _p, m) => (m === 'POST' ? ok({ id: 9 }) : ok({ sessions: [{ id: 3, title: 'Docks', status: 'SETUP', battle_round: 0, grid_cols: 8, grid_rows: 6 }], form: { name: { label: 'Name', max: 80, placeholder: '', value: '' }, cols: { label: 'W', min: 4, max: 40, default: 20, value: 20 }, rows: { label: 'H', min: 4, max: 40, default: 15, value: 15 } } })),
    'gm/battle/3/background': () => ok({ image_b64: '/9j/AAAA', opacity: 60 }),
  };
  request.mockImplementation(async (url: string, _fp: string, method: string, headers: any, body: string | null) => {
    const path = url.split('/api/g/abc123/')[1];
    const parsed = body ? JSON.parse(body) : null;
    calls.push({ path, method, body: parsed, headers });
    const h = server[path] ?? server[path.split('?')[0]];
    return h ? h(parsed, path, method) : ok({});
  });
});

const boardCalls = () => calls.filter((c) => /^gm\/battle\/3(\?|$)/.test(c.path) && c.method === 'GET');

describe('gm battle store', () => {
  it('opens a session: board, pictures, brushes and forms, with the API 11 header', async () => {
    await useGmBattle.getState().openSession(3);
    const s = useGmBattle.getState();
    expect(s.state!.session.title).toBe('Docks');
    expect(s.tokens[5].version).toBe(1);
    expect(s.brushes.map((b) => b.label)).toContain('PAINT WALL');
    expect(s.doorForm!.default_size).toBe(2);
    expect(s.terrainTypes[0].name).toBe('MUD');
    expect(calls[0].headers['X-LSH-API']).toBe('11');
  });

  it('re-reads by version: an unchanged answer keeps the board, a new version replaces it', async () => {
    await useGmBattle.getState().openSession(3);
    calls.length = 0;
    await useGmBattle.getState().refresh();
    expect(boardCalls()[0].path).toContain('version=v1');
    expect(boardCalls()[0].path).toContain('known=5%3A1');
    expect(useGmBattle.getState().state!.pins).toHaveLength(2);
    version = 'v2';
    server['gm/battle/3'] = () => ok({ ...board(), state: { ...board().state, pins: [pins()[0]] } });
    await useGmBattle.getState().refresh();
    expect(useGmBattle.getState().version).toBe('v2');
    expect(useGmBattle.getState().state!.pins).toHaveLength(1);
  });

  it('a battle event for the open session re-reads; another session or another type does not', async () => {
    await useGmBattle.getState().openSession(3);
    calls.length = 0;
    await useGmBattle.getState().onEvent(JSON.stringify({ type: 'battle', data: { session_id: 8 } }));
    await useGmBattle.getState().onEvent({ type: 'chat' });
    expect(calls).toEqual([]);
    await useGmBattle.getState().onEvent(JSON.stringify({ type: 'battle', data: { session_id: 3 } }));
    expect(boardCalls()).toHaveLength(1);
    useGmBattle.getState().reset();
    await useGmBattle.getState().onEvent({ type: 'battle', data: { session_id: 3 } });
    expect(boardCalls()).toHaveLength(1);
  });

  it('a background read asked for during another read is queued (one) and runs after it', async () => {
    await useGmBattle.getState().openSession(3);
    await flush();
    calls.length = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    server['gm/battle/3/background'] = () => gate.then(() => ok({ image_b64: '/9j/AAAA', opacity: 60 }));
    version = 'v2'; bgVersion = 1;
    await useGmBattle.getState().refresh();
    await flush();
    version = 'v3'; bgVersion = 2;
    await useGmBattle.getState().refresh();
    await flush();
    version = 'v4'; bgVersion = 3;
    await useGmBattle.getState().refresh();
    await flush();
    const bg = () => calls.filter((c) => c.path === 'gm/battle/3/background').length;
    expect(bg()).toBe(1);          // the others wait
    release();
    await flush();
    expect(bg()).toBe(2);          // only one queued read, for the newest version
  });

  it('reads the background when the session background_version changes, not otherwise', async () => {
    await useGmBattle.getState().openSession(3);
    await flush();
    expect(useGmBattle.getState().background!.opacity).toBe(60);
    calls.length = 0;
    version = 'v2';
    await useGmBattle.getState().refresh();
    await flush();
    expect(calls.some((c) => c.path === 'gm/battle/3/background')).toBe(false);
    version = 'v3'; bgVersion = 1;
    server['gm/battle/3/background'] = () => ok(null);
    await useGmBattle.getState().refresh();
    await flush();
    expect(calls.some((c) => c.path === 'gm/battle/3/background')).toBe(true);
    expect(useGmBattle.getState().background).toBeNull();
  });

  it('paint sends one cell and the tile; the PC message about skipped cells is the notice', async () => {
    await useGmBattle.getState().openSession(3);
    server['gm/battle/3/tiles'] = () => ok({ skipped: [[2, 3]], message: 'MAP // 1 cell(s) with a pin on them stayed free (a wall would trap it)' });
    await useGmBattle.getState().paint(2, 3, 'WALL');
    expect(calls.find((c) => c.path === 'gm/battle/3/tiles')!.body).toEqual({ cells: [[2, 3]], tile: 'WALL' });
    expect(useGmBattle.getState().notice).toMatch(/stayed free/);
  });

  it('sends move, door, fog and session actions with the PC bodies', async () => {
    await useGmBattle.getState().openSession(3);
    await useGmBattle.getState().movePin(11, 5, 5);
    await useGmBattle.getState().toggleDoor(1, 1);
    await useGmBattle.getState().placeDoor(0, 0, 2, true);
    await useGmBattle.getState().fogCell(3, 3, false);
    await useGmBattle.getState().fogMenuAction('reveal_all');
    await useGmBattle.getState().runSession(3, 'roll-missing');
    const by = (p: string) => calls.find((c) => c.path === p)!;
    expect(by('gm/battle/pins/11/move').body).toEqual({ x: 5, y: 5 });
    expect(by('gm/battle/3/doors/toggle').body).toEqual({ x: 1, y: 1 });
    expect(by('gm/battle/3/doors').body).toEqual({ x: 0, y: 0, size: 2, vertical: true });
    expect(calls.filter((c) => c.path === 'gm/battle/3/fog').map((c) => c.body)).toEqual([{ cells: [[3, 3]], reveal: false }, { key: 'reveal_all' }]);
    expect(by('gm/battle/3/roll-missing').method).toBe('POST');
  });

  it('a refused write shows the PC text and re-reads the board (the pin is gone)', async () => {
    await useGmBattle.getState().openSession(3);
    useGmBattle.getState().select(12);
    calls.length = 0;
    server['gm/battle/pins/12/move'] = () => fail(400, 'invalid', PIN_GONE_TEXT);
    version = 'v2';
    server['gm/battle/3'] = () => ok({ ...board(), state: { ...board().state, pins: [pins()[0]] } });
    await expect(useGmBattle.getState().movePin(12, 1, 1)).rejects.toThrow(PIN_GONE_TEXT);
    const s = useGmBattle.getState();
    expect(s.error).toBe(PIN_GONE_TEXT);
    expect(boardCalls()).toHaveLength(1);
    expect(s.state!.pins).toHaveLength(1);
    expect(s.selectedPin).toBeNull();
  });

  it('every write failure surfaces: a 500 and an unreachable PC keep their text in error', async () => {
    await useGmBattle.getState().openSession(3);
    server['gm/battle/3/next'] = () => ({ status: 500, body: 'oops' });
    await expect(useGmBattle.getState().runSession(3, 'next')).rejects.toThrow();
    expect(useGmBattle.getState().error).toBeTruthy();
    useGmBattle.getState().clearError();
    request.mockImplementation(async () => { throw Object.assign(new Error('x'), { code: 'UNREACHABLE' }); });
    await expect(useGmBattle.getState().paint(1, 1, 'WALL')).rejects.toThrow();
    expect(useGmBattle.getState().error).toMatch(/reach|connect|PC/i);
  });

  it('a session gone while open drops the board and sets gone with the PC text', async () => {
    await useGmBattle.getState().openSession(3);
    server['gm/battle/3/tiles'] = () => fail(400, 'invalid', SESSION_GONE_TEXT);
    await expect(useGmBattle.getState().paint(1, 1, 'WALL')).rejects.toThrow();
    const s = useGmBattle.getState();
    expect(s.gone).toBe(3);
    expect(s.sid).toBeNull();
    expect(s.state).toBeNull();
    expect(s.error).toBe(SESSION_GONE_TEXT);
  });

  it('a board read refused as gone does the same', async () => {
    server['gm/battle/3'] = () => fail(400, 'invalid', SESSION_GONE_TEXT);
    await useGmBattle.getState().openSession(3);
    expect(useGmBattle.getState().gone).toBe(3);
    expect(useGmBattle.getState().error).toBe(SESSION_GONE_TEXT);
  });

  it('a non-admin refusal on open keeps the PC text as loadError', async () => {
    server['gm/battle/3'] = () => fail(403, 'forbidden', 'Administrator privileges are required.');
    await useGmBattle.getState().openSession(3);
    expect(useGmBattle.getState().loadError).toBe('Administrator privileges are required.');
    expect(useGmBattle.getState().state).toBeNull();
  });

  it('lists the sessions only while the list is watched; create / delete send the PC bodies', async () => {
    await useGmBattle.getState().loadSessions();
    expect(calls).toEqual([]);
    useGmBattle.getState().watchList(true);
    await useGmBattle.getState().loadSessions();
    expect(useGmBattle.getState().sessions![0].title).toBe('Docks');
    expect(useGmBattle.getState().sessionForm!.cols.default).toBe(20);
    expect(await useGmBattle.getState().createSession('New', 10, 12)).toBe(9);
    expect(calls.find((c) => c.method === 'POST' && c.path === 'gm/battle/sessions')!.body).toEqual({ title: 'New', cols: 10, rows: 12 });
    server['gm/battle/3'] = none;
    await useGmBattle.getState().saveSession(3, { title: 'X' });
    expect(calls.find((c) => c.method === 'PUT')!.body).toEqual({ title: 'X' });
    await useGmBattle.getState().deleteSession(3);
    expect(calls.some((c) => c.method === 'DELETE' && c.path === 'gm/battle/3')).toBe(true);
  });

  it('background upload and opacity send the PC bodies; an empty image removes it', async () => {
    await useGmBattle.getState().openSession(3);
    server['gm/battle/3/background'] = (b, _p, m) => (m === 'PUT' ? none() : ok({ image_b64: '/9j/AAAA', opacity: 60 }));
    server['gm/battle/3/background/opacity'] = none;
    await useGmBattle.getState().setBackground('/9j/QQ==');
    await useGmBattle.getState().setOpacity(40);
    await useGmBattle.getState().removeBackground();
    const puts = calls.filter((c) => c.method === 'PUT').map((c) => c.body);
    expect(puts).toEqual([{ image_b64: '/9j/QQ==' }, { opacity: 40 }, { image_b64: '' }]);
  });
});

describe('gm battle store wiring (session store)', () => {
  it('a link battle event reaches the store through the session fan-out; sign-out resets it', async () => {
    await useGmBattle.getState().openSession(3);
    calls.length = 0;
    (link as any).emit({ kind: 'event', key: 'abc123', data: JSON.stringify({ type: 'battle', data: { session_id: 3 } }) } as any);
    await flush();
    expect(boardCalls()).toHaveLength(1);
    await useSession.getState().signOut();
    expect(useGmBattle.getState().state).toBeNull();
    expect(useGmBattle.getState().sid).toBeNull();
    expect(useGmBattle.getState().tokens).toEqual({});
  });
});
