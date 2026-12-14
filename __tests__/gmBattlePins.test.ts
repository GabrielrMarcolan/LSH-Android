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
  { id: 11, name: 'Raiva', kind: 'PLAYER', grid_x: 2, grid_y: 3, state: 'INTACT', hp: 8, max_hp: 10, sheet_id: 5 },
  { id: 12, name: 'Thug', kind: 'ENEMY', grid_x: 4, grid_y: 4, state: 'INTACT', hp: 6, max_hp: 6, hidden: true, preset_initiative: null, move_speed: 5,
    npc_attacks: [{ nome: 'Garra', acerto: '1d20+3', dano: '2d6', categoria: 'fisico', ataque: { tipo: 'cone' } }] },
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


import { attackFormStart, pinEditBase, touchedPin, requestBody, bulkAmounts, pickSheet, addPinStart, addPinEnabled, fieldEnabled, touchedValues, menuActions, attackEntry, fireQuestion } from '../src/battle/gm';
import { routeFor } from '../src/notify/route';

const rowA = { id: 21, kind: 'DAMAGE', lines: ['Raiva → Thug'], amount: 4, amount_editable: true, accept_label: 'ACCEPT', deny_label: 'DENY', bulk: true, picker: null };
const picker = {
  options: [{ key: 'NENHUMA', label: 'none' }, { key: 'ESQUIVA', label: 'ESQ' }, { key: 'CONTRA', label: 'CONTRA' }],
  dice: [], takes_amount: true, shows_amount: true,
  perks: [{ key: 'neu_instintiva', name: 'I', label: 'I', tip: '' }, { key: 'x', name: 'X', label: 'X', tip: '' }],
  perk_enabled: { NENHUMA: [], ESQUIVA: ['neu_instintiva', 'x'], CONTRA: ['x'] }, dice_tip: '', amount_tip: '', amount_suffix: '',
};
const rowB = { ...rowA, id: 22, amount: 7, amount_editable: false, picker };

const call = (path: string, method = 'POST') => calls.filter((c) => c.path === path && c.method === method);
const boardCalls = () => calls.filter((c) => /^gm\/battle\/3(\?|$)/.test(c.path) && c.method === 'GET');

describe('gm battle pins (store)', () => {
  it('Review Focus 6: the open pin vanishes; the write answers the pin message, the board is re-read and the selection and aim close', async () => {
    await useGmBattle.getState().openSession(3);
    useGmBattle.getState().select(12);
    await useGmBattle.getState().loadAttacks(12).catch(() => {});
    server['gm/battle/pins/12'] = () => fail(400, 'invalid', PIN_GONE_TEXT);
    server['gm/battle/pins/12/menu'] = () => fail(400, 'invalid', PIN_GONE_TEXT);
    version = 'v2';
    server['gm/battle/3'] = () => ok({ ...board(), state: { ...board().state, pins: [pins()[0]] } });
    calls.length = 0;
    await expect(useGmBattle.getState().editPin(12, { hp: 3 })).rejects.toThrow(PIN_GONE_TEXT);
    const s = useGmBattle.getState();
    expect(s.error).toBe(PIN_GONE_TEXT);
    expect(boardCalls()).toHaveLength(1);
    expect(s.state!.pins.map((p: any) => p.id)).toEqual([11]);     // (the screens close on a pin that is no longer there)
    expect(s.selectedPin).toBeNull();
    expect(s.attacks).toBeNull();
  });

  it('a refused delete or action also re-reads the board; a vanished aimed pin ends the aim', async () => {
    await useGmBattle.getState().openSession(3);
    server['gm/battle/3/preview'] = () => ok({ aim: null, valid: [], fire: [], blocked: [], shot: null, can_fire: false, target: null });
    await useGmBattle.getState().startAim({ pin: 12, key: 'npc:0', label: 'Garra', index: 0, name: 'Garra' });
    expect(useGmBattle.getState().aim!.pin).toBe(12);
    server['gm/battle/pins/12/action'] = () => fail(400, 'invalid', PIN_GONE_TEXT);
    version = 'v2';
    server['gm/battle/3'] = () => ok({ ...board(), state: { ...board().state, pins: [pins()[0]] } });
    await expect(useGmBattle.getState().pinAction(12, 'adjust_hp', { delta: -1 })).rejects.toThrow();
    expect(useGmBattle.getState().aim).toBeNull();
    expect(useGmBattle.getState().error).toBe(PIN_GONE_TEXT);
  });

  it('pin edit sends only the touched fields; a linked ficha sends no HP', async () => {
    const pin = pins()[1];
    const base = pinEditBase(pin);
    expect(base).toEqual({ hp: 6, max_hp: 6, preset_initiative: 0, move_speed: 5, hidden: true, sheet_id: null });
    expect(touchedPin(base, { ...base, hidden: false })).toEqual({ hidden: false });
    expect(touchedPin(base, { ...base })).toEqual({});
    expect(touchedPin(base, { ...base, hp: 2, sheet_id: 9 })).toEqual({ sheet_id: 9 });
    expect(touchedPin(base, { ...base, move_speed: 8, preset_initiative: 12 })).toEqual({ move_speed: 8, preset_initiative: 12 });
    await useGmBattle.getState().openSession(3);
    server['gm/battle/pins/12'] = () => ok({ changes: { hidden: false }, move_speed: null });
    await useGmBattle.getState().editPin(12, touchedPin(base, { ...base, hidden: false }));
    expect(call('gm/battle/pins/12', 'PUT')[0].body).toEqual({ hidden: false });
    expect(useGmBattle.getState().notice).toBe('Pin saved.');
  });

  it('add pins sends the PC form values and selects the new pin; the menu and an action use the pin routes', async () => {
    await useGmBattle.getState().openSession(3);
    server['gm/battle/3/pins'] = () => ok({ ids: [31, 32] });
    await useGmBattle.getState().addPins({ kind: 'ENEMY', name: 'Orc', sheet_id: null, copies: 2, max_hp: 12, preset_initiative: 0, user_id: null, hidden: true });
    expect(call('gm/battle/3/pins')[0].body).toEqual({ kind: 'ENEMY', name: 'Orc', sheet_id: null, copies: 2, max_hp: 12, preset_initiative: 0, user_id: null, hidden: true });
    expect(useGmBattle.getState().notice).toBe('2 pins added.');
    server['gm/battle/pins/11/menu'] = () => ok({ items: [{ key: 'adjust_hp', label: 'Damage 1', args: { pin_id: 11, delta: -1 }, enabled: true, busy: '' }] });
    const items = await useGmBattle.getState().pinMenu(11);
    expect(menuActions(items)).toHaveLength(1);
    server['gm/battle/pins/11/action'] = () => ok({ result: null });
    await useGmBattle.getState().pinAction(11, 'adjust_hp', { pin_id: 11, delta: -1 });
    expect(call('gm/battle/pins/11/action')[0].body).toEqual({ key: 'adjust_hp', args: { pin_id: 11, delta: -1 } });
  });

  it('conditions, saves, hp and vitals send the PC bodies', async () => {
    await useGmBattle.getState().openSession(3);
    server['gm/battle/pins/11/save'] = () => ok({ passed: true, message: 'SAVE vs BLEED // PASSED — it ended' });
    await useGmBattle.getState().addCondition(11, { name: 'BLEED', rounds: null, by: 12 });
    await useGmBattle.getState().removeCondition(11, 'BLEED X');
    await useGmBattle.getState().rollSave(11, 'BLEED');
    await useGmBattle.getState().adjustVitals(11, -1, 0);
    expect(call('gm/battle/pins/11/conditions')[0].body).toEqual({ name: 'BLEED', rounds: null, by: 12 });
    expect(call('gm/battle/pins/11/conditions/BLEED%20X', 'DELETE')).toHaveLength(1);
    expect(call('gm/battle/pins/11/save')[0].body).toEqual({ condition: 'BLEED' });
    expect(call('gm/battle/pins/11/vitals')[0].body).toEqual({ vida: -1, fv: 0 });
    expect(useGmBattle.getState().notice).toMatch(/^SAVE vs BLEED/);
  });

  it('NPC attacks: edit sends expected_name and no shape; delete and fire carry the name; a refusal reads the attacks again', async () => {
    await useGmBattle.getState().openSession(3);
    const rows = [{ index: 0, name: 'Garra', text: 'Garra  ⌖', tip: '', shape_text: 'cone', enabled: true }];
    server['gm/battle/pins/12/attacks'] = (_b, _p, m) => (m === 'GET' ? ok({ attacks: rows, form: { max_attacks: 8 }, live: true, empty_text: 'none' }) : ok({ attacks: [] }));
    const entry = attackEntry({ name: ' Garra 2 ', acerto: '1d20', dano: '2d6', categoria: 'arma', on_hit: '' });
    await useGmBattle.getState().editAttack(12, 0, entry, 'Garra', false);
    const put = call('gm/battle/pins/12/attacks/0', 'PUT')[0].body;
    expect(put).toEqual({ entry: { name: 'Garra 2', acerto: '1d20', dano: '2d6', categoria: 'arma', on_hit: '' }, expected_name: 'Garra' });
    expect(JSON.stringify(put)).not.toMatch(/ataque|shape/);
    expect(useGmBattle.getState().attacks!.attacks).toHaveLength(1);
    await useGmBattle.getState().editAttack(12, 0, entry, 'Garra', true);
    expect(call('gm/battle/pins/12/attacks/0', 'PUT')[1].body.copy).toBe(true);
    await useGmBattle.getState().addAttack(12, entry);
    expect(call('gm/battle/pins/12/attacks')[0].body).toEqual({ entry: put.entry });
    await useGmBattle.getState().deleteAttack(12, 0, 'Garra');
    expect(call('gm/battle/pins/12/attacks/0?name=Garra', 'DELETE')).toHaveLength(1);
    calls.length = 0;
    server['gm/battle/pins/12/attacks/0'] = () => fail(400, 'invalid', 'That attack changed on the PC. Reopen the pin.');
    await expect(useGmBattle.getState().editAttack(12, 0, entry, 'Gone', false)).rejects.toThrow('That attack changed');
    expect(useGmBattle.getState().error).toBe('That attack changed on the PC. Reopen the pin.');
    expect(call('gm/battle/pins/12/attacks', 'GET')).toHaveLength(1);
  });

  it('aim and fire: the server preview decides the target; fire sends the name, the cell and the target; the aim closes (also on a refusal)', async () => {
    await useGmBattle.getState().openSession(3);
    const p = (aim: number[] | null) => ({ aim, valid: [[1, 1]], fire: [], blocked: [], can_fire: !!aim, reason: '', target: aim ? 11 : null, shot: aim ? { hits: [{ name: 'Raiva' }] } : null });
    server['gm/battle/3/preview'] = (_b, path) => ok(p(path.includes('x=2') ? [2, 3] : null));
    await useGmBattle.getState().startAim({ pin: 12, key: 'npc:0', label: 'Garra', index: 0, name: 'Garra' });
    expect(calls.find((c) => c.path.startsWith('gm/battle/3/preview'))!.path).toBe('gm/battle/3/preview?pin=12&key=npc%3A0');
    await useGmBattle.getState().aimAt(2, 3);
    expect(useGmBattle.getState().preview.target).toBe(11);
    expect(fireQuestion('Garra', ['Raiva'])).toBe('Attack with Garra: Raiva?');
    server['gm/battle/pins/12/attacks/0/fire'] = () => ok({ result: {}, message: '⚔ Garra: ACERTO 14' });
    await useGmBattle.getState().fireAim();
    expect(call('gm/battle/pins/12/attacks/0/fire')[0].body).toEqual({ expected_name: 'Garra', aim: { x: 2, y: 3 }, target_pin_id: 11 });
    expect(useGmBattle.getState().aim).toBeNull();
    expect(useGmBattle.getState().notice).toBe('⚔ Garra: ACERTO 14');

    await useGmBattle.getState().startAim({ pin: 12, key: 'npc:0', label: 'Garra', index: 0, name: 'Garra' });
    await useGmBattle.getState().aimAt(2, 3);
    server['gm/battle/pins/12/attacks/0/fire'] = () => fail(400, 'invalid', 'That attack changed on the PC. Reopen the pin.');
    await expect(useGmBattle.getState().fireAim()).rejects.toThrow();
    expect(useGmBattle.getState().aim).toBeNull();
  });

  it('a ficha pin attack goes to the pin attack route with the key', async () => {
    await useGmBattle.getState().openSession(3);
    server['gm/battle/3/preview'] = () => ok({ aim: [4, 4], valid: [], fire: [], blocked: [], can_fire: true, target: 12, shot: { hits: [] } });
    await useGmBattle.getState().startAim({ pin: 11, key: 'Soco', label: 'Soco', index: null, name: null });
    await useGmBattle.getState().aimAt(4, 4);
    server['gm/battle/pins/11/attack'] = () => ok({ label: 'Soco', expr: '1d6', modo: 'q', details: [3], total: 3, target: 'Thug' });
    await useGmBattle.getState().fireAim();
    expect(call('gm/battle/pins/11/attack')[0].body).toEqual({ key: 'Soco', aim: { x: 4, y: 4 }, target_pin_id: 12 });
  });
});

describe('gm battle requests (store)', () => {
  it('ACCEPT sends the row amount and its reaction pick; DENY sends only accept:false', async () => {
    await useGmBattle.getState().openSession(3);
    server['gm/battle/requests/21/resolve'] = () => ok({ result: null });
    server['gm/battle/requests/22/resolve'] = () => ok({ result: null });
    expect(requestBody(rowA, { amount: 9 }, true)).toEqual({ accept: true, amount: 9 });
    expect(requestBody(rowA, undefined, true)).toEqual({ accept: true, amount: 4 });
    expect(requestBody(rowB, undefined, true)).toEqual({ accept: true });                       // (no amount box, picker on NENHUMA)
    expect(requestBody(rowB, { choice: 'ESQUIVA', perks: ['neu_instintiva', 'x'] }, true)).toEqual({ accept: true, choice: 'ESQUIVA', perks: ['neu_instintiva', 'x'] });
    expect(requestBody(rowB, { choice: 'CONTRA', counter: 5, perks: ['neu_instintiva', 'x'] }, true)).toEqual({ accept: true, choice: 'CONTRA', counter_amount: 5, perks: ['x'] });
    expect(requestBody(rowA, { amount: 9 }, false)).toEqual({ accept: false });
    await useGmBattle.getState().resolveRequest(21, requestBody(rowA, { amount: 9 }, true));
    await useGmBattle.getState().resolveRequest(22, requestBody(rowB, undefined, false));
    expect(call('gm/battle/requests/21/resolve')[0].body).toEqual({ accept: true, amount: 9 });
    expect(call('gm/battle/requests/22/resolve')[0].body).toEqual({ accept: false });
  });

  it('ACCEPT ALL sends every id with its own amount (null where there is no box) and reports the skipped ones', async () => {
    await useGmBattle.getState().openSession(3);
    expect(bulkAmounts([rowA, rowB], { 21: { amount: 2 } })).toEqual({ 21: 2, 22: null });
    server['gm/battle/requests/resolve-all'] = () => ok({ done: [21], skipped: [22] });
    const r = await useGmBattle.getState().resolveAll([21, 22], true, bulkAmounts([rowA, rowB], { 21: { amount: 2 } }));
    expect(r.skipped).toEqual([22]);
    expect(call('gm/battle/requests/resolve-all')[0].body).toEqual({ ids: [21, 22], accept: true, amounts: { 21: 2, 22: null } });
    expect(useGmBattle.getState().notice).toBe('1 answered, 1 already answered elsewhere.');
  });

  it('a request answered on the PC: the uniform message surfaces and the board is read again', async () => {
    await useGmBattle.getState().openSession(3);
    server['gm/battle/requests/21/resolve'] = () => fail(400, 'invalid', 'That request was already answered.');
    calls.length = 0;
    await expect(useGmBattle.getState().resolveRequest(21, { accept: true, amount: 4 })).rejects.toThrow('already answered');
    expect(useGmBattle.getState().error).toBe('That request was already answered.');
    expect(boardCalls()).toHaveLength(1);
  });
});

describe('gm battle types (store)', () => {
  it('terrain types: save sends only the touched fields and the list is read again', async () => {
    let types = [{ id: 1, name: 'MUD', color: '#554433' }];
    server['gm/battle/terrain-types'] = (_b, _p, m) => (m === 'GET' ? ok({ types, form: { title: 'T', intro: '', name: { max: 20, placeholder: '' }, color: { default: '#6b8e23', title: 'c' }, tips: {} } }) : ok({ id: 2 }));
    server['gm/battle/terrain-types/1'] = () => ok({ id: 1 });
    await useGmBattle.getState().loadTerrainTypes();
    await useGmBattle.getState().saveTerrain(1, { color: '#112233' });
    await useGmBattle.getState().saveTerrain(null, { name: 'LAMA', color: '#6b8e23' });
    expect(call('gm/battle/terrain-types/1', 'PUT')[0].body).toEqual({ color: '#112233' });
    expect(call('gm/battle/terrain-types')[0].body).toEqual({ name: 'LAMA', color: '#6b8e23' });
    types = [];
    server['gm/battle/terrain-types/1'] = () => none();
    await useGmBattle.getState().deleteTerrain(1);
    expect(useGmBattle.getState().terrainList!.types).toEqual([]);
  });

  it('condition types: a refusal on save keeps the text and still reads the list; edits send the touched values', async () => {
    const form = { title: 'C', fields: [{ key: 'name', type: 'text', label: 'Name' }, { key: 'efeito', type: 'choice', label: 'E', default: 'NENHUM' }, { key: 'fixo', type: 'int', label: 'F', enabled_by: 'efeito', default: 0 }, { key: 'save_on', type: 'bool', label: 'S' }, { key: 'save_cd', type: 'int', label: 'cd', enabled_by: 'save_on', default: 12 }] };
    server['gm/battle/condition-types'] = (_b, _p, m) => (m === 'GET' ? ok({ types: [], form, defaults: {} }) : ok({ id: 5 }));
    server['gm/battle/condition-types/5'] = () => fail(400, 'invalid', 'That condition type no longer exists.');
    await expect(useGmBattle.getState().saveConditionType(5, { values: { fixo: 3 } })).rejects.toThrow();
    expect(call('gm/battle/condition-types/5', 'PUT')[0].body).toEqual({ values: { fixo: 3 } });
    expect(useGmBattle.getState().error).toBe('That condition type no longer exists.');
    expect(useGmBattle.getState().conditionList).not.toBeNull();
    const f = form.fields as any[];
    expect(fieldEnabled(f[2], { efeito: 'NENHUM' })).toBe(false);
    expect(fieldEnabled(f[2], { efeito: 'DANO' })).toBe(true);
    expect(fieldEnabled(f[4], { save_on: false })).toBe(false);
    expect(touchedValues(f, { name: 'A', efeito: 'DANO', fixo: 1 }, { name: 'B', efeito: 'DANO', fixo: 2 })).toEqual({ fixo: 2 });
  });
});

describe('gm battle form rules (pure)', () => {
  const form: any = {
    kinds: ['ENEMY', 'PLAYER', 'ALLY'], default_kind: 'ENEMY', users: [], sheets: [],
    max_hp: { min: 1, max: 9999, default: 10 }, preset: { min: 0, max: 99, default: 0, zero_text: 'ROLL d20' }, copies: { min: 1, max: 12, default: 1, tip: '' },
    enables: { ENEMY: { preset: true, player: false, copies: true }, PLAYER: { preset: false, player: true, copies: false }, ALLY: { preset: false, player: false, copies: true } },
    ficha_rule: { sets_max_hp: true, disables_max_hp: true, disables_copies: true, fills_empty_name: true, owner_makes_player: true }, labels: {},
  };
  it('a ficha sets the VIDA, fills the name, locks the copies and an owner makes it a PLAYER', () => {
    const start = addPinStart(form);
    expect(addPinEnabled(form, start)).toMatchObject({ preset: true, copies: true, maxHp: true });
    const next = pickSheet(form, { ...start, copies: 3 }, { id: 4, name: 'Raiva', owner_name: 'Ana', label: 'Raiva', vida: 14, owner_user_id: 7 });
    expect(next).toMatchObject({ sheet_id: 4, max_hp: 14, name: 'Raiva', copies: 1, kind: 'PLAYER', user_id: 7 });
    expect(addPinEnabled(form, next)).toMatchObject({ player: true, preset: false, copies: false, maxHp: false });
    expect(pickSheet(form, { ...start, name: 'Orc' }, { id: 4, name: 'Raiva', owner_name: null, label: 'Raiva', vida: 14, owner_user_id: null }).name).toBe('Orc');
  });
  it('a battle request notification opens that session', () => {
    expect(routeFor('lsh://gm/battle/7')).toBe('/gm/battle/7');
    expect(routeFor('lsh://gm/battle/7?game=abc')).toBe('/gm/battle/7');
    expect(routeFor('lsh://gm/battle/x')).toBeNull();
    expect(routeFor('lsh://gm/battle')).toBeNull();
  });
});

describe('gm battle review fixes', () => {
  it('the pin menu request carries the other pin as `selected`', async () => {
    await useGmBattle.getState().openSession(3);
    server['gm/battle/pins/12/menu'] = () => ok({ items: [] });
    await useGmBattle.getState().pinMenu(12, 11);
    await useGmBattle.getState().pinMenu(12);
    const menus = calls.filter((c) => c.path.startsWith('gm/battle/pins/12/menu'));
    expect(menus[0].path).toBe('gm/battle/pins/12/menu?selected=11');
    expect(menus[1].path).toBe('gm/battle/pins/12/menu');
  });
  it('an attack form keeps the name it opened with; a board that changed meanwhile sends the old name and the server refuses', async () => {
    const opened = { nome: 'Garra', acerto: '1d20', dano: '1d6', categoria: 'fisico' };
    expect(attackFormStart(opened, 'Garra')).toBe(opened);
    expect(attackFormStart({ ...opened, nome: 'Mordida' }, 'Garra')).toBeNull();     // (reordered / renamed on the PC: no form)
    await useGmBattle.getState().openSession(3);
    const expected = String(opened.nome);                                          // (captured at open)
    server['gm/battle/pins/12/attacks'] = (_b, _p, m) => (m === 'GET' ? ok({ attacks: [], form: { max_attacks: 8 }, live: true, empty_text: '' }) : ok({ attacks: [] }));
    server['gm/battle/pins/12/attacks/0'] = (b) => (b.expected_name === 'Mordida' ? ok({ attacks: [] }) : fail(400, 'invalid', 'That attack changed on the PC. Reopen the pin.'));
    await expect(useGmBattle.getState().editAttack(12, 0, attackEntry({ name: 'Garra', acerto: '', dano: '', categoria: 'fisico', on_hit: '' }), expected, false)).rejects.toThrow('changed on the PC');
    expect(call('gm/battle/pins/12/attacks/0', 'PUT')[0].body.expected_name).toBe('Garra');
  });
});
