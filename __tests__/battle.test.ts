jest.mock('../src/native/link');
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));
import * as link from '../src/native/link';
import { useSession } from '../src/store/session';
import { useBattle, RESET_CODE } from '../src/store/battle';
import { NO_BATTLE_TEXT, PIN_GONE_TEXT } from '../src/battle/format';
import type { SavedGame } from '../src/store/games';

const request = link.request as jest.Mock;
const game: SavedGame = {
  name: 'Mesa', system: 'motus', gameId: 'abc123', hosts: ['100.1.1.1'], port: 5460,
  fingerprint: 'AB:CD', host: '100.1.1.1', lastUsed: '',
};
const me = { id: 1, username: 'ana', display_name: 'Ana', role: 'PLAYER', is_admin: false };
const ok = (body: unknown) => ({ status: 200, body: JSON.stringify(body) });
const fail = (status: number, error: string, message: string) => ({ status, body: JSON.stringify({ error, message }) });

const reaction = { id: 7, attacker: 'Thug', target: 'Raiva', label: 'Garra', options: { ESQUIVA: { value: 9 } }, counter_dice: [], perks: [], spent: '', second: false };
const pinOf = (own: boolean) => ({ id: 11, name: 'Raiva', kind: 'PLAYER', grid_x: 2, grid_y: 3, own, state: 'INTACT', hp: 8, max_hp: 10, sheet_id: 5, token_version: 2 });
let hasPin = true;
let version = 'v1';
const fullBody = () => ({
  battle: { id: 3, title: 'Docks' }, version,
  state: {
    session: { id: 3, grid_cols: 8, grid_rows: 6, phase: 'BATTLE', status: 'BATTLE', turn_pin_id: 11, tiles: {}, fog: { on: false, revealed: [] }, effects: [], log: [], battle_round: 2 },
    pins: [pinOf(hasPin), { id: 12, name: 'Thug', kind: 'ENEMY', grid_x: 4, grid_y: 4, own: false, state: 'INTACT' }],
    order: [11, 12], reactions: [reaction], requests: [],
  },
  pending: { reactions: [reaction], requests: [] },
  tokens: { 5: { version: 2, image: 'iVBORw0KGgo=' } },
  terrain_types: [],
});

let server: Record<string, (body: any, path: string) => any>;
let calls: { path: string; method: string; body: any; headers: any }[];
function route(url: string, method: string, headers: any, body: string | null) {
  const path = url.split('/api/g/abc123/')[1];
  calls.push({ path, method, body: body ? JSON.parse(body) : null, headers });
  const h = server[path] ?? server[path.split('?')[0]];
  return h ? h(body ? JSON.parse(body) : null, path) : ok({});
}
const flush = async () => { for (let i = 0; i < 60; i++) await Promise.resolve(); };

beforeEach(() => {
  request.mockReset();
  useBattle.getState().reset();
  useSession.setState({ current: { game, token: 'tok', user: me } });
  calls = [];
  hasPin = true;
  version = 'v1';
  server = { battle: () => ok(fullBody()) };
  request.mockImplementation(async (url: string, _fp: string, method: string, headers: any, body: string | null) => route(url, method, headers, body));
});

describe('battle store', () => {
  it('loads the battle with the API 6 header and keeps the pictures', async () => {
    await useBattle.getState().loadBattle();
    const s = useBattle.getState();
    expect(calls[0].path).toBe('battle');
    expect(calls[0].headers['X-LSH-API']).toBe('11');
    expect(s.battle).toEqual({ id: 3, title: 'Docks' });
    expect(s.reactions).toHaveLength(1);
    expect(s.tokens['5'].version).toBe(2);
    await useBattle.getState().refresh();
    expect(calls.filter((c) => c.path !== 'battle/background')[1].path).toBe('battle?version=v1&known=5%3A2');
  });

  it('reads the background once per background_version, and drops it with the battle', async () => {
    const withBg = (n: number) => { const b = fullBody(); (b.state.session as any).background_version = n; return b; };
    let n = 1;
    server.battle = () => ok(withBg(n));
    server['battle/background'] = () => ok({ background: { image_b64: '/9j/AAAA', opacity: 55 } });
    await useBattle.getState().loadBattle();
    await flush();
    expect(useBattle.getState().background).toEqual({ image_b64: '/9j/AAAA', opacity: 55 });
    await useBattle.getState().refresh();
    await flush();
    expect(calls.filter((c) => c.path === 'battle/background')).toHaveLength(1);
    n = 2;
    version = 'v2';
    server['battle/background'] = () => ok({ background: null });
    await useBattle.getState().refresh();
    await flush();
    expect(calls.filter((c) => c.path === 'battle/background')).toHaveLength(2);
    expect(useBattle.getState().background).toBeNull();
  });

  it('keeps the state AND the pending reactions when the server answers unchanged', async () => {
    await useBattle.getState().loadBattle();
    server.battle = () => ok({ battle: { id: 3, title: 'Docks' }, unchanged: true, version: 'v1' });
    await useBattle.getState().refresh();
    const s = useBattle.getState();
    expect(s.state?.pins).toHaveLength(2);
    expect(s.reactions).toEqual([reaction]);
    expect(s.version).toBe('v1');
    // a full answer replaces them
    version = 'v2';
    server.battle = () => ok({ ...fullBody(), pending: { reactions: [], requests: [] }, state: { ...fullBody().state, reactions: [] } });
    await useBattle.getState().refresh();
    expect(useBattle.getState().reactions).toEqual([]);
  });

  it('shows no battle with no message at first, and with the server text when a battle ends', async () => {
    server.battle = () => ok({ battle: null });
    await useBattle.getState().loadBattle();
    expect(useBattle.getState().battle).toBeNull();
    expect(useBattle.getState().message).toBeNull();
    server.battle = () => ok(fullBody());
    await useBattle.getState().refresh();
    expect(useBattle.getState().battle).not.toBeNull();
    server.battle = () => ok({ battle: null });
    await useBattle.getState().refresh();
    const s = useBattle.getState();
    expect(s.battle).toBeNull();
    expect(s.state).toBeNull();
    expect(s.message).toBe(NO_BATTLE_TEXT);
  });

  it('drops to the no-battle state when my pin leaves, until it is back', async () => {
    await useBattle.getState().loadBattle();
    hasPin = false; version = 'v2';
    await useBattle.getState().refresh();
    expect(useBattle.getState().droppedFor).toBe(3);
    expect(useBattle.getState().message).toBe(PIN_GONE_TEXT);
    version = 'v3';
    await useBattle.getState().refresh();
    expect(useBattle.getState().droppedFor).toBe(3);
    hasPin = true; version = 'v4';
    await useBattle.getState().refresh();
    expect(useBattle.getState().droppedFor).toBeNull();
    expect(useBattle.getState().message).toBeNull();
  });

  it('a spectator that never had a pin just sees the board', async () => {
    hasPin = false;
    await useBattle.getState().loadBattle();
    expect(useBattle.getState().droppedFor).toBeNull();
    expect(useBattle.getState().state).not.toBeNull();
  });

  it('refreshes on battle events only while the screen wants them', async () => {
    await useBattle.getState().onEvent({ type: 'battle' });
    expect(calls).toHaveLength(0);
    await useBattle.getState().loadBattle();
    calls = [];
    await useBattle.getState().onEvent(JSON.stringify({ type: 'battle_react' }));
    await useBattle.getState().onEvent({ type: 'battle_turn' });
    await useBattle.getState().onEvent({ type: 'chat' });
    expect(calls.filter((c) => c.path.startsWith('battle')).length).toBe(2);
    useBattle.getState().release();
    calls = [];
    await useBattle.getState().onEvent({ type: 'battle' });
    expect(calls).toHaveLength(0);
  });

  it('move: out of turn the server only files a request; a refusal keeps the board and sets error', async () => {
    await useBattle.getState().loadBattle();
    server['battle/move'] = () => ok({ pending: true });
    const r = await useBattle.getState().moveTo(3, 3);
    expect(r.pending).toBe(true);
    expect(calls.find((c) => c.path === 'battle/move')?.body).toEqual({ pin_id: 11, x: 3, y: 3 });
    server['battle/move'] = () => fail(400, 'invalid', 'That cell is a wall.');
    await expect(useBattle.getState().moveTo(1, 1)).rejects.toThrow('That cell is a wall.');
    expect(useBattle.getState().error).toBe('That cell is a wall.');
    expect(useBattle.getState().state).not.toBeNull();
    useBattle.getState().clearError();
    expect(useBattle.getState().error).toBeNull();
  });

  it('a "no live battle" refusal sends the screen to the no-battle state with that text', async () => {
    await useBattle.getState().loadBattle();
    server['battle/dash'] = () => fail(400, 'invalid', NO_BATTLE_TEXT);
    server.battle = () => ok({ battle: null });
    await expect(useBattle.getState().dash()).rejects.toThrow();
    expect(useBattle.getState().battle).toBeNull();
    expect(useBattle.getState().message).toBe(NO_BATTLE_TEXT);
  });

  it('MOVE reads the server reach; ATTACK reads the server preview and CONFIRM sends the aim and target', async () => {
    await useBattle.getState().loadBattle();
    server['battle/reach'] = () => ok({ pin_id: 11, origin: [2, 3], cells: [[2, 4, 1]], budget: 5, speed: 5, on_turn: true, movable: true, shown: true, blocked: [] });
    await useBattle.getState().startMove();
    expect(calls.find((c) => c.path === 'battle/reach?pin=11')).toBeTruthy();
    expect(useBattle.getState().mode).toBe('move');
    expect(useBattle.getState().reach?.cells).toEqual([[2, 4, 1]]);

    server['battle/preview'] = (_b, path) => ok(path.includes('x=')
      ? { pin_id: 11, valid: [[4, 4]], blocked: [], fire: [], aim: [4, 4], shot: { ok: true }, can_fire: true, reason: '', target: 12 }
      : { pin_id: 11, valid: [[4, 4]], blocked: [], fire: [], aim: null, shot: null, can_fire: false, reason: '', target: null });
    await useBattle.getState().startAim('Garra');
    expect(useBattle.getState().mode).toBe('aim');
    expect(useBattle.getState().reach).toBeNull();
    await useBattle.getState().aimAt(4, 4);
    expect(calls.some((c) => c.path === 'battle/preview?pin=11&key=Garra&x=4&y=4')).toBe(true);
    server['battle/attack'] = () => ok({ label: 'Garra', total: 5 });
    await useBattle.getState().confirmAttack();
    expect(calls.find((c) => c.path === 'battle/attack')?.body).toEqual({ pin_id: 11, key: 'Garra', aim: { x: 4, y: 4 }, target_pin_id: 12 });
    expect(useBattle.getState().mode).toBe('idle');
    expect(useBattle.getState().preview).toBeNull();
  });

  it('CONFIRM refuses a preview that is not for the cell aimed at now', async () => {
    await useBattle.getState().loadBattle();
    server['battle/preview'] = () => ok({ pin_id: 11, valid: [], blocked: [], fire: [], aim: [4, 4], shot: { ok: true }, can_fire: true, reason: '', target: 12 });
    await useBattle.getState().startAim('Garra');
    await useBattle.getState().aimAt(4, 4);
    useBattle.setState({ aimCell: [5, 5] });              // (a second tap whose preview has not arrived)
    const before = calls.length;
    await expect(useBattle.getState().confirmAttack()).rejects.toThrow();
    expect(calls.slice(before).some((c) => c.path === 'battle/attack')).toBe(false);
  });

  it('a state change re-reads the overlay the screen is showing', async () => {
    await useBattle.getState().loadBattle();
    server['battle/reach'] = () => ok({ pin_id: 11, origin: [2, 3], cells: [], budget: 0, speed: 5, on_turn: true, movable: true, shown: true, blocked: [] });
    await useBattle.getState().startMove();
    const before = calls.filter((c) => c.path.startsWith('battle/reach')).length;
    version = 'v2';
    await useBattle.getState().refresh();
    await flush();
    expect(calls.filter((c) => c.path.startsWith('battle/reach')).length).toBe(before + 1);
  });

  it('reacts with the perks and the counter die, and sends the other actions', async () => {
    await useBattle.getState().loadBattle();
    server['battle/react'] = () => ok({ texto: 'dodged', applied: true });
    await useBattle.getState().react(7, 'CONTRA', 'Garra', ['neu_instintiva']);
    expect(calls.find((c) => c.path === 'battle/react')?.body).toEqual({ request_id: 7, reaction: 'CONTRA', perks: ['neu_instintiva'], counter_key: 'Garra' });
    server['battle/initiative'] = () => ok(14);
    expect(await useBattle.getState().initiative()).toBe(14);
    expect(calls.find((c) => c.path === 'battle/initiative')?.body).toEqual({ pin_id: 11 });
    await useBattle.getState().setAura(true);
    await useBattle.getState().roll('vigor');
    await useBattle.getState().save('Burning');
    await useBattle.getState().reforco();
    await useBattle.getState().requestPerk('p', 'why', { target: 12, choice: 'x', amount: 2 });
    const bodies = Object.fromEntries(calls.filter((c) => c.method === 'POST').map((c) => [c.path, c.body]));
    expect(bodies['battle/aura']).toEqual({ pin_id: 11, on: true });
    expect(bodies['battle/roll']).toEqual({ pin_id: 11, key: 'vigor' });
    expect(bodies['battle/save']).toEqual({ pin_id: 11, condition: 'Burning' });
    expect(bodies['battle/reforco']).toEqual({ pin_id: 11 });
    expect(bodies['battle/perk']).toEqual({ pin_id: 11, key: 'p', note: 'why', target_pin_id: 12, choice: 'x', amount: 2 });
  });

  it('a reset (sign-out) forgets everything and an answer of the old session changes nothing', async () => {
    await useBattle.getState().loadBattle();
    let release: (v: any) => void = () => {};
    server['battle/dash'] = () => new Promise((resolve) => { release = resolve; }) as any;
    request.mockImplementation(async (url: string, _fp: string, method: string, headers: any, body: string | null) => {
      const path = url.split('/api/g/abc123/')[1];
      if (path === 'battle/dash') return new Promise((resolve) => { release = resolve; });
      return route(url, method, headers, body);
    });
    const p = useBattle.getState().dash().catch((e) => e);
    await flush();
    useBattle.getState().reset();
    expect(useBattle.getState().state).toBeNull();
    calls = [];
    release(ok(5));
    await p;
    await flush();
    expect(useBattle.getState().state).toBeNull();
    expect(calls.filter((c) => c.path.startsWith('battle'))).toHaveLength(0);
    const after = await useBattle.getState().roll('d20').catch((e) => e);
    expect(after).toBeInstanceOf(Error); // (no pin: nothing is sent)
    expect(RESET_CODE).toBeTruthy();
  });
});
