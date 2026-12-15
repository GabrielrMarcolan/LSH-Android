jest.mock('../src/native/link');
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));
import * as link from '../src/native/link';
import { useSession } from '../src/store/session';
import { useSheets } from '../src/store/sheets';
import * as sheets from '../src/api/sheets';
import type { SavedGame } from '../src/store/games';

const request = link.request as jest.Mock;
const game: SavedGame = {
  name: 'Mesa', system: 'motus', gameId: 'abc123', hosts: ['100.1.1.1'], port: 5460,
  fingerprint: 'AB:CD', host: '100.1.1.1', lastUsed: '',
};
const me = { id: 1, username: 'ana', display_name: 'Ana', role: 'PLAYER', is_admin: false };
const ok = (body: unknown) => ({ status: 200, body: JSON.stringify(body) });
const fail = (status: number, error: string, message: string) => ({ status, body: JSON.stringify({ error, message }) });
const sheet = (id: number, version = 1, vida = 10, fv = 5) => ({
  id, name: 'Kira' + id, owner_discord_id: '123', version, updated_at: 'x', updated_by: 'GM', editable: true, rules: {},
  data: { vida: 10, vida_atual: vida, forca_vontade: 5, forca_vontade_atual: fv, atributos: { vigor: 2 }, poderes: {}, dados: {} },
});
const listBody = (items: any[], waiting = 0) => ({
  sheets: items, version: 7, attribute_limit: 5, discord_linked: true, requests_waiting: waiting,
});

let server: Record<string, (body: any, path: string) => any>;
let calls: { path: string; method: string; body: any; headers: any }[];
function route(url: string, method: string, headers: any, body: string | null) {
  const path = url.split('/api/g/abc123/')[1];
  const parsed = body ? JSON.parse(body) : null;
  calls.push({ path, method, body: parsed, headers });
  const h = server[path];
  return h ? h(parsed, path) : ok({});
}
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

beforeEach(() => {
  request.mockReset();
  useSheets.getState().reset();
  useSession.setState({ current: { game, token: 'tok', user: me } });
  calls = [];
  server = {
    sheets: () => ok(listBody([sheet(3)])),
    'sheets/3': () => ok({ sheet: sheet(3), explain: { rows: [] }, my_request: null }),
  };
  request.mockImplementation(async (url: string, _fp: string, method: string, headers: any, body: string | null) =>
    route(url, method, headers, body));
});

describe('sheets api', () => {
  it('sends X-LSH-API: 8 and the bearer token', async () => {
    await sheets.list();
    expect(calls[0].headers['X-LSH-API']).toBe('11');
    expect(calls[0].headers.Authorization).toBe('Bearer tok');
  });
  it('maps each call to its route', async () => {
    await sheets.adjust(3, -1, 2);
    await sheets.roll(3, 'vigor');
    await sheets.principal(3);
    await sheets.setToken(3, '');
    await sheets.cancelRequest(9);
    await sheets.decide(9, true, 'ok');
    const out = calls.map((c) => `${c.method} ${c.path} ${JSON.stringify(c.body)}`);
    expect(out).toEqual([
      'POST sheets/3/adjust {"vida":-1,"vontade":2}',
      'POST sheets/3/roll {"key":"vigor"}',
      'POST sheets/3/principal null',
      'POST sheets/3/token {"image_b64":""}',
      'POST sheet-requests/9/cancel null',
      'POST sheet-requests/9/decide {"accept":true,"note":"ok"}',
    ]);
  });
  it('unwraps result and fails without a session', async () => {
    server['sheets/3/update'] = () => ok({ result: { pending: true, summary: 's' } });
    expect(await sheets.update(3, { powers: { a: 1 } })).toEqual({ pending: true, summary: 's' });
    useSession.setState({ current: null });
    await expect(sheets.list()).rejects.toMatchObject({ code: 'unauthorized' });
  });
});

describe('useSheets', () => {
  it('refresh loads the list and the extras', async () => {
    server.sheets = () => ok(listBody([sheet(3), sheet(4)], 2));
    await useSheets.getState().refresh();
    const s = useSheets.getState();
    expect(s.list.map((x) => x.id)).toEqual([3, 4]);
    expect([s.version, s.attributeLimit, s.discordLinked, s.requestsWaiting]).toEqual([7, 5, true, 2]);
  });

  it('five adjusts send five requests in order and apply the server values', async () => {
    await useSheets.getState().refresh();
    await useSheets.getState().open(3);
    calls.length = 0;
    let n = 10;
    const resolvers: (() => void)[] = [];
    let started = 0;
    server['sheets/3/adjust'] = (body) => {
      n += body.vida;
      return ok({ vida_atual: n, forca_vontade_atual: 5 });
    };
    // slow the first answer: later taps must still wait their turn
    const base = request.getMockImplementation()!;
    request.mockImplementation(async (...a: any[]) => {
      if (String(a[0]).endsWith('/adjust')) {
        started += 1;
        if (started === 1) await new Promise<void>((r) => resolvers.push(r));
      }
      return base(...a);
    });
    const ps = [-1, -1, -5, 1, -1].map((dv) => useSheets.getState().adjust(3, dv, 0));
    await flush();
    expect(started).toBe(1); // nothing overtakes the first tap
    resolvers[0]();
    await Promise.all(ps);
    const sent = calls.filter((c) => c.path.endsWith('/adjust')).map((c) => c.body.vida);
    expect(sent).toEqual([-1, -1, -5, 1, -1]);
    const s = useSheets.getState();
    expect(s.opened!.sheet.data.vida_atual).toBe(3);
    expect(s.list[0].data.vida_atual).toBe(3);
  });

  it('a failed tap does not stop the taps behind it', async () => {
    await useSheets.getState().refresh();
    let k = 0;
    server['sheets/3/adjust'] = (body) => (++k === 1 ? fail(400, 'invalid', 'nope') : ok({ vida_atual: 8, forca_vontade_atual: 5 }));
    const a = useSheets.getState().adjust(3, -1, 0);
    const b = useSheets.getState().adjust(3, -1, 0);
    await expect(a).rejects.toMatchObject({ code: 'invalid' });
    await b;
    expect(useSheets.getState().list[0].data.vida_atual).toBe(8);
    expect(useSheets.getState().error).toBe('nope');
  });

  it('a sheets event refreshes the open sheet', async () => {
    await useSheets.getState().open(3);
    server['sheets/3'] = () => ok({ sheet: sheet(3, 2, 4), explain: {}, my_request: null });
    await useSheets.getState().onEvent({ type: 'sheets', data: {} });
    const s = useSheets.getState();
    expect(s.opened!.sheet.version).toBe(2);
    expect(s.opened!.sheet.data.vida_atual).toBe(4);
    expect(s.changedElsewhere).toBe(false);
  });

  it('with the edit form dirty, a remote change sets changedElsewhere', async () => {
    await useSheets.getState().open(3);
    useSheets.getState().setEditing(true);
    server['sheets/3'] = () => ok({ sheet: sheet(3, 2), explain: {}, my_request: null });
    await useSheets.getState().onEvent('{"type":"sheets","data":{}}');
    expect(useSheets.getState().changedElsewhere).toBe(true);
    useSheets.getState().setEditing(false);
    expect(useSheets.getState().changedElsewhere).toBe(false);
  });

  it('a refresh with the same version leaves a dirty form alone', async () => {
    await useSheets.getState().open(3);
    useSheets.getState().setEditing(true);
    await useSheets.getState().onEvent({ type: 'sheets', data: {} });
    expect(useSheets.getState().changedElsewhere).toBe(false);
  });

  it('403 on open: revoked, the server text, closed', async () => {
    server['sheets/3'] = () => fail(403, 'forbidden', 'That ficha is not yours.');
    await useSheets.getState().open(3);
    const s = useSheets.getState();
    expect(s.revoked).toBe(3);
    expect(s.error).toBe('That ficha is not yours.');
    expect(s.openId).toBeNull();
    expect(s.opened).toBeNull();
  });

  it('403 on a later refresh of the open sheet revokes it too', async () => {
    await useSheets.getState().open(3);
    server['sheets/3'] = () => fail(403, 'forbidden', 'Moved.');
    await useSheets.getState().onEvent({ type: 'sheets', data: {} });
    expect(useSheets.getState().revoked).toBe(3);
  });

  it('clearError forgets a refusal; a first open that fails on the network sets the error', async () => {
    await useSheets.getState().open(3);
    server['sheets/3/update'] = () => fail(400, 'invalid', 'Too high.');
    await expect(useSheets.getState().save(3, {})).rejects.toBeTruthy();
    expect(useSheets.getState().error).toBe('Too high.');
    useSheets.getState().clearError();
    expect(useSheets.getState().error).toBeNull();
    useSheets.getState().close();
    server['sheets/4'] = () => { throw new Error('offline'); };
    await useSheets.getState().open(4);
    const s = useSheets.getState();
    expect(s.error).toBeTruthy();
    expect(s.openId).toBe(4);
    expect(s.revoked).toBeNull();
  });

  it('a later successful open clears the error its failed load set, but not another one', async () => {
    server['sheets/4'] = () => { throw new Error('offline'); };
    await useSheets.getState().open(4);
    expect(useSheets.getState().error).toBeTruthy();
    server['sheets/4'] = () => ok({ sheet: sheet(4), explain: {}, my_request: null });
    await useSheets.getState().onEvent({ type: 'sheets', data: {} });
    expect(useSheets.getState().opened!.sheet.id).toBe(4);
    expect(useSheets.getState().error).toBeNull();
    server['sheets/4/update'] = () => fail(400, 'invalid', 'Too high.');
    await expect(useSheets.getState().save(4, {})).rejects.toBeTruthy();
    await useSheets.getState().onEvent({ type: 'sheets', data: {} });
    expect(useSheets.getState().error).toBe('Too high.');
  });

  it('a failed list fetch with nothing loaded sets the error; a later success clears it', async () => {
    server.sheets = () => { throw new Error('offline'); };
    await useSheets.getState().refresh();
    expect(useSheets.getState().error).toBe('Could not load the fichas.');
    expect(useSheets.getState().version).toBeNull();
    server.sheets = () => ok(listBody([sheet(3)]));
    await useSheets.getState().refresh();
    expect(useSheets.getState().error).toBeNull();
    expect(useSheets.getState().list).toHaveLength(1);
  });

  it('a failed list fetch while a list is shown stays silent', async () => {
    await useSheets.getState().refresh();
    server.sheets = () => { throw new Error('offline'); };
    await useSheets.getState().refresh();
    expect(useSheets.getState().error).toBeNull();
    expect(useSheets.getState().list).toHaveLength(1);
  });

  it('400 on save keeps the sheet open and sets the error', async () => {
    await useSheets.getState().open(3);
    server['sheets/3/update'] = () => fail(400, 'invalid', 'Too high.');
    await expect(useSheets.getState().save(3, { attributes: { vigor: 99 } })).rejects.toMatchObject({ code: 'invalid' });
    const s = useSheets.getState();
    expect(s.openId).toBe(3);
    expect(s.revoked).toBeNull();
    expect(s.error).toBe('Too high.');
  });

  it('400 on roll keeps the sheet open', async () => {
    await useSheets.getState().open(3);
    server['sheets/3/roll'] = () => fail(400, 'invalid', 'No such die.');
    await expect(useSheets.getState().roll(3, 'x')).rejects.toBeTruthy();
    expect(useSheets.getState().openId).toBe(3);
    expect(useSheets.getState().error).toBe('No such die.');
  });

  it('a roll is kept as lastRoll', async () => {
    const r = { name: 'Kira', label: 'VIGOR', expr: '2d6', modo: 'x', details: '3+4', total: 7, text: 't' };
    server['sheets/3/roll'] = () => ok(r);
    await useSheets.getState().roll(3, 'vigor');
    expect(useSheets.getState().lastRoll).toEqual(r);
  });

  it('a player save returns pending; after the refresh open.myRequest is set and the sheet is unchanged', async () => {
    await useSheets.getState().open(3);
    const myRequest = { id: 9, sheet_id: 3, requester_id: 1, requester_name: 'Ana', status: 'PENDING', summary: 'VIGOR 2→3', payload: {} };
    server['sheets/3/update'] = () => {
      server['sheets/3'] = () => ok({ sheet: sheet(3), explain: {}, my_request: myRequest });
      return ok({ result: { request_id: 9, summary: 'VIGOR 2→3', pending: true } });
    };
    const result = await useSheets.getState().save(3, { attributes: { vigor: 3 } });
    expect(result.pending).toBe(true);
    const s = useSheets.getState();
    expect(s.opened!.myRequest).toEqual(myRequest);
    expect(s.opened!.sheet.data.atributos.vigor).toBe(2);
  });

  it('a sheet_request event refreshes', async () => {
    await useSheets.getState().open(3);
    calls.length = 0;
    await useSheets.getState().onEvent({ type: 'sheet_request', data: { id: 9, status: 'ACCEPTED', summary: 's' } });
    expect(calls.map((c) => c.path).sort()).toEqual(['sheets', 'sheets/3']);
  });

  it('simultaneous refreshes coalesce into one extra pass', async () => {
    await useSheets.getState().refresh();
    calls.length = 0;
    await Promise.all([useSheets.getState().refresh(), useSheets.getState().refresh(), useSheets.getState().refresh()]);
    expect(calls.filter((c) => c.path === 'sheets')).toHaveLength(2);
  });

  it('remove closes the deleted open sheet unless it became a request', async () => {
    await useSheets.getState().open(3);
    server['sheets/3/delete'] = () => ok({ result: { pending: true } });
    await useSheets.getState().remove(3);
    expect(useSheets.getState().openId).toBe(3);
    // the GM's delete answers {"result": null}; the sheet is then gone for the refresh that follows
    server['sheets/3/delete'] = () => ok({ result: null });
    server['sheets/3'] = () => fail(400, 'invalid', 'That ficha does not exist.');
    expect(await useSheets.getState().remove(3)).toBeNull();
    const s = useSheets.getState();
    expect([s.openId, s.error, s.revoked]).toEqual([null, null, null]);
  });

  it('400 on the open sheet fetch means it is gone: revoked like a 403', async () => {
    server['sheets/3'] = () => fail(400, 'invalid', 'That ficha does not exist.');
    await useSheets.getState().open(3);
    let s = useSheets.getState();
    expect([s.revoked, s.error, s.openId, s.opened]).toEqual([3, 'That ficha does not exist.', null, null]);
    server['sheets/3'] = () => ok({ sheet: sheet(3), explain: {}, my_request: null });
    await useSheets.getState().open(3);
    server['sheets/3'] = () => fail(400, 'invalid', 'Gone.');
    await useSheets.getState().onEvent({ type: 'sheets', data: {} });
    s = useSheets.getState();
    expect([s.revoked, s.openId, s.opened]).toEqual([3, null, null]);
  });

  it('a successful save ends editing, so its own version bump is not "changed elsewhere"', async () => {
    await useSheets.getState().open(3);
    useSheets.getState().setEditing(true);
    server['sheets/3/update'] = () => {
      server['sheets/3'] = () => ok({ sheet: sheet(3, 2), explain: {}, my_request: null });
      return ok({ result: { pending: false } });
    };
    await useSheets.getState().save(3, { attributes: { vigor: 3 } });
    expect(useSheets.getState().opened!.sheet.version).toBe(2);
    expect(useSheets.getState().changedElsewhere).toBe(false);
  });

  it('close(id) ignores another sheet; reset drops late answers', async () => {
    await useSheets.getState().open(3);
    useSheets.getState().close(4);
    expect(useSheets.getState().openId).toBe(3);
    const releases: (() => void)[] = [];
    const base = request.getMockImplementation()!;
    request.mockImplementation(async (...a: any[]) => {
      await new Promise<void>((r) => { releases.push(r); });
      return base(...a);
    });
    const p = useSheets.getState().refresh();
    await flush();
    useSheets.getState().reset();
    releases.forEach((r) => r());
    await p;
    expect(useSheets.getState().list).toEqual([]);
    expect(useSheets.getState().openId).toBeNull();
  });
});

describe('requestsVersion', () => {
  it('goes up on sheets, sheet_request and resync events (the requests screen re-reads), not on others', async () => {
    const v0 = useSheets.getState().requestsVersion;
    await useSheets.getState().onEvent({ type: 'sheet_request', data: {} });
    expect(useSheets.getState().requestsVersion).toBe(v0 + 1);
    await useSheets.getState().onEvent({ type: 'sheets', data: {} });
    await useSheets.getState().onEvent({ type: 'resync' });
    expect(useSheets.getState().requestsVersion).toBe(v0 + 3);
    await useSheets.getState().onEvent({ type: 'chat', data: {} });
    expect(useSheets.getState().requestsVersion).toBe(v0 + 3);
  });
});
