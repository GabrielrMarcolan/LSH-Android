jest.mock('../src/native/link');
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));
import * as link from '../src/native/link';
import { useSession } from '../src/store/session';
import { useResources } from '../src/store/resources';
import * as api from '../src/api/resources';
import type { SavedGame } from '../src/store/games';

const request = link.request as jest.Mock;
const game: SavedGame = {
  name: 'Mesa', system: 'motus', gameId: 'abc123', hosts: ['100.1.1.1'], port: 5460,
  fingerprint: 'AB:CD', host: '100.1.1.1', lastUsed: '',
};
const me = { id: 1, username: 'ana', display_name: 'Ana', role: 'PLAYER', is_admin: false };
const ok = (body: unknown) => ({ status: 200, body: JSON.stringify(body) });
const noContent = () => ({ status: 204, body: '' });
const fail = (status: number, error: string, message: string) => ({ status, body: JSON.stringify({ error, message }) });

let balance = { resources: 100, data: 20 };
let cart: any[] = [];
const arsenalBody = () => ({
  offer: { grade: 'AGENTE', resources: balance.resources, data: balance.data, tier_grades: {}, items: [{ id: 1, name: 'Medkit' }] },
  cart, cart_total: { resources: cart.length * 10, data: cart.length * 2 },
  standard: [], standard_total: { resources: 0, data: 0 }, limits: {}, fichas: [{ id: 3, name: 'Ana1', main: true }],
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
const count = (path: string) => calls.filter((c) => c.path === path).length;
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

beforeEach(() => {
  request.mockReset();
  useResources.getState().reset();
  useSession.setState({ current: { game, token: 'tok', user: me } });
  calls = [];
  balance = { resources: 100, data: 20 };
  cart = [];
  server = {
    arsenal: () => ok(arsenalBody()),
    storage: () => ok({ mine: [], shared: [] }),
    'economy/history': () => ok({ history: [{ reason: 'Arsenal: x' }] }),
    'sheets/3/inventory': () => ok({ items: [{ id: 9, name: 'Kit', quantity: 1 }] }),
  };
  request.mockImplementation(async (url: string, _fp: string, method: string, headers: any, body: string | null) =>
    route(url, method, headers, body));
});

describe('sheets frame', () => {
  it('re-reads the storage on a sheets frame so a newly linked ficha reaches the pickers', async () => {
    await useResources.getState().loadStorage();
    server.storage = () => ok({ mine: [], shared: [], fichas: [{ id: 5, name: 'New', main: false }] });
    await useResources.getState().onEvent({ type: 'sheets', data: {} });
    expect(useResources.getState().storage!.fichas).toEqual([{ id: 5, name: 'New', main: false }]);
  });
});

describe('resources api', () => {
  it('sends X-LSH-API: 8 and the bearer token', async () => {
    await api.arsenal();
    expect(calls[0].headers['X-LSH-API']).toBe('11');
    expect(calls[0].headers.Authorization).toBe('Bearer tok');
  });
  it('maps each call to its route and body', async () => {
    server['arsenal/buy'] = () => ok({ result: { items: [], resources: 0, data: 0, where: 'your STORAGE', sheet: null } });
    await api.cartAdd(1); await api.cartRemove(1); await api.cartClear();
    await api.buy(null); await api.buy(0); await api.buy(3);
    await api.standardSave(); await api.standardApply(); await api.history();
    await api.equip(5, true); await api.useItem(5); await api.setLoad(5, 'Denso'); await api.donate(5, 2);
    await api.store(5, 1, true); await api.take(7, 3, 1); await api.research(); await api.researchStart('a'); await api.researchStart('a', 'vigor');
    await api.researchChoice('a', 'fogo'); await api.inventory(3);
    expect(calls.map((c) => `${c.method} ${c.path} ${JSON.stringify(c.body)}`)).toEqual([
      'POST arsenal/cart/add {"item_id":1}', 'POST arsenal/cart/remove {"item_id":1}', 'POST arsenal/cart/clear null',
      'POST arsenal/buy {"sheet_id":null}', 'POST arsenal/buy {"sheet_id":0}', 'POST arsenal/buy {"sheet_id":3}',
      'POST arsenal/standard/save null', 'POST arsenal/standard/apply null', 'GET economy/history null',
      'POST inventory/5/equip {"equipped":true}', 'POST inventory/5/use null', 'POST inventory/5/load {"load":"Denso"}',
      'POST inventory/5/donate {"quantity":2}', 'POST inventory/5/store {"quantity":1,"shared":true}',
      'POST storage/7/take {"sheet_id":3,"quantity":1}', 'GET research null', 'POST research/start {"node_key":"a"}',
      'POST research/start {"node_key":"a","choice":"vigor"}', 'POST research/choice {"node_key":"a","choice":"fogo"}',
      'GET sheets/3/inventory null',
    ]);
  });
});

describe('arsenal store', () => {
  it('loads the arsenal, the history, the storage and the open ficha inventory', async () => {
    const s = useResources.getState();
    await s.loadArsenal(); await s.loadHistory(); await s.loadStorage(); await s.openInventory(3);
    const g = useResources.getState();
    expect(g.arsenal!.cart_total).toEqual({ resources: 0, data: 0 });
    expect(g.history![0].reason).toBe('Arsenal: x');
    expect(g.storage).toEqual({ mine: [], shared: [] });
    expect(g.inventory!.items[0].name).toBe('Kit');
  });

  it('a refused BUY keeps the cart and the balances and sets the error (Review Focus 1)', async () => {
    server['arsenal/cart/add'] = () => { cart = [{ item_id: 1, name: 'Medkit', quantity: 3 }]; return noContent(); };
    server['arsenal/buy'] = () => fail(400, 'invalid', 'The cart costs RESOURCES 30 · DATA 6; you have RESOURCES 100 · DATA 5. REMOVE something.');
    await useResources.getState().loadArsenal();
    await useResources.getState().cartAdd(1);
    await flush();
    await expect(useResources.getState().buy(null)).rejects.toMatchObject({ code: 'invalid' });
    const g = useResources.getState();
    expect(g.error).toMatch(/REMOVE something/);
    expect(g.arsenal!.cart).toHaveLength(1);
    expect(g.arsenal!.offer.resources).toBe(100);
    expect(g.lastBuy).toBeNull();
  });

  it('BUY with no main ficha says where the server put it', async () => {
    server['arsenal/buy'] = () => ok({ result: { items: ['Badge'], resources: 5, data: 1, where: 'your STORAGE', sheet: null } });
    const r = await useResources.getState().buy(null);
    expect(r.where).toBe('your STORAGE');
    expect(useResources.getState().lastBuy!.where).toBe('your STORAGE');
    expect(calls.find((c) => c.path === 'arsenal/buy')!.body).toEqual({ sheet_id: null });
  });

  it('a buy that works refreshes the arsenal', async () => {
    server['arsenal/buy'] = () => { balance = { resources: 85, data: 18 }; return ok({ result: { items: [], resources: 15, data: 2, where: "Ana1's INVENTÁRIO", sheet: 'Ana1' } }); };
    await useResources.getState().loadArsenal();
    await useResources.getState().buy(3);
    await flush();
    expect(useResources.getState().arsenal!.offer.resources).toBe(85);
  });

  it('five add taps are five requests in order; a refused one does not block the rest', async () => {
    let n = 0;
    server['arsenal/cart/add'] = (b) => {
      n += 1;
      return n === 2 ? fail(400, 'invalid', 'The operator or item is unavailable.') : noContent();
    };
    await useResources.getState().loadArsenal();
    const taps = [1, 2, 3, 4, 5].map((id) => useResources.getState().cartAdd(id).then(() => 'ok', () => 'refused'));
    expect(await Promise.all(taps)).toEqual(['ok', 'refused', 'ok', 'ok', 'ok']);
    await flush();
    expect(calls.filter((c) => c.path === 'arsenal/cart/add').map((c) => c.body.item_id)).toEqual([1, 2, 3, 4, 5]);
    expect(useResources.getState().error).toBe('The operator or item is unavailable.');
    expect(count('arsenal')).toBe(2); // the first load + one re-read after the last tap
  });

  it('a screen out of focus releases its areas: an event re-reads only open screens', async () => {
    const s = useResources.getState();
    await s.loadArsenal(); await s.loadHistory(); await s.loadStorage();
    s.release(['arsenal', 'history']);           // the ARSENAL lost focus; the STORAGE is still open
    calls.length = 0;
    await s.onEvent({ type: 'resources', data: {} });
    expect(count('arsenal')).toBe(0);
    expect(count('economy/history')).toBe(0);
    expect(count('storage')).toBe(1);
    expect(useResources.getState().arsenal).not.toBeNull();   // what was loaded stays for the next focus
    s.release(['storage']);
    calls.length = 0;
    await s.onEvent({ type: 'resources', data: {} });
    expect(calls).toHaveLength(0);
    // focus again: it loads and follows events again
    await s.loadArsenal();
    calls.length = 0;
    await s.onEvent({ type: 'resources', data: {} });
    expect(count('arsenal')).toBe(1);
  });

  it('the arsenal keeps the server cart summary and the storage its fichas', async () => {
    server.arsenal = () => ok({ ...arsenalBody(), cart: [{ id: 1, name: 'Medkit', quantity: 3, line_resources: 30, line_data: 6 }],
      cart_total: { resources: 30, data: 6 }, cart_short: true });
    server.storage = () => ok({ mine: [], shared: [], fichas: [{ id: 3, name: 'Ana1', main: true }] });
    const s = useResources.getState();
    await s.loadArsenal(); await s.loadStorage();
    expect(useResources.getState().arsenal!.cart_short).toBe(true);
    expect(useResources.getState().arsenal!.cart[0].line_resources).toBe(30);
    expect(useResources.getState().storage!.fichas).toEqual([{ id: 3, name: 'Ana1', main: true }]);
  });

  it('a resources event refreshes every loaded screen once, coalesced (Review Focus 2)', async () => {
    const s = useResources.getState();
    await s.loadArsenal(); await s.loadStorage(); await s.openInventory(3);
    calls.length = 0;
    void s.onEvent({ type: 'resources', data: {} });
    void s.onEvent('{"type":"resources","data":{}}');
    void s.onEvent({ type: 'resources', data: {} });
    await flush(); await flush();
    expect(count('arsenal')).toBeLessThanOrEqual(2);
    expect(count('arsenal')).toBeGreaterThanOrEqual(1);
    expect(count('storage')).toBe(count('arsenal'));
    expect(count('sheets/3/inventory')).toBe(count('arsenal'));
    expect(count('economy/history')).toBe(0); // not loaded: not asked
    // a single event is exactly one pass
    calls.length = 0;
    await s.onEvent({ type: 'resources', data: {} });
    expect(count('arsenal')).toBe(1);
  });

  it('ignores other events and bad frames', async () => {
    await useResources.getState().loadArsenal();
    calls.length = 0;
    await useResources.getState().onEvent({ type: 'chat', data: {} });
    await useResources.getState().onEvent('not json');
    expect(calls).toHaveLength(0);
  });

  it('a 403 on the open inventory read revokes it; a 400 on an action only sets the text', async () => {
    server['sheets/3/inventory'] = () => fail(403, 'forbidden', 'That ficha is not yours.');
    await useResources.getState().openInventory(3);
    expect(useResources.getState().inventoryRevoked).toBe(3);
    expect(useResources.getState().inventoryId).toBeNull();
    expect(useResources.getState().error).toBe('That ficha is not yours.');
    server['sheets/3/inventory'] = () => ok({ items: [] });
    await useResources.getState().openInventory(3);
    server['inventory/9/donate'] = () => fail(400, 'invalid', 'There are only 1 of Kit.');
    await expect(useResources.getState().donate(9, 5)).rejects.toBeTruthy();
    expect(useResources.getState().inventoryId).toBe(3);
    expect(useResources.getState().error).toBe('There are only 1 of Kit.');
    useResources.getState().clearError();
    expect(useResources.getState().error).toBeNull();
  });

  it('reset makes late answers harmless', async () => {
    let release!: () => void;
    server.arsenal = () => new Promise((r) => { release = () => r(ok(arsenalBody())); }) as any;
    const p = useResources.getState().loadArsenal();
    await flush();
    useResources.getState().reset();
    release(); await p; await flush();
    expect(useResources.getState().arsenal).toBeNull();
  });
});

describe('fix round 1', () => {
  it('after a reset mid-queue, new taps still trigger the single re-read', async () => {
    let release!: () => void;
    server['arsenal/cart/add'] = () => new Promise((r) => { release = () => r(noContent()); }) as any;
    await useResources.getState().loadArsenal();
    const old = [1, 2, 3].map((id) => useResources.getState().cartAdd(id).then(() => 'ok', (e) => e.code));
    await flush();
    useResources.getState().reset();
    release(); await flush();
    expect((await Promise.all(old)).slice(1)).toEqual(['reset', 'reset']);
    server['arsenal/cart/add'] = () => noContent();
    await useResources.getState().loadArsenal();
    calls.length = 0;
    await useResources.getState().cartAdd(4);
    await useResources.getState().cartAdd(5);
    await flush();
    expect(count('arsenal')).toBe(2);
  });

  it('a load error belongs to its area: another area succeeding does not clear it', async () => {
    server.arsenal = () => fail(500, 'boom', 'x');
    const s = useResources.getState();
    await s.loadArsenal(); await s.loadStorage();
    expect(useResources.getState().loadErrors.arsenal).toBe('Could not load the arsenal.');
    expect(useResources.getState().loadErrors.storage).toBeNull();
    server.arsenal = () => ok(arsenalBody());
    await s.refresh();
    expect(useResources.getState().loadErrors.arsenal).toBeNull();
    expect(useResources.getState().arsenal).not.toBeNull();
  });

  it('closeInventory clears a stale revoked value', async () => {
    server['sheets/3/inventory'] = () => fail(403, 'forbidden', 'No.');
    await useResources.getState().openInventory(3);
    expect(useResources.getState().inventoryRevoked).toBe(3);
    useResources.getState().closeInventory();
    expect(useResources.getState().inventoryRevoked).toBeNull();
  });

  it('BUY waits behind pending cart taps', async () => {
    const order: string[] = [];
    let release!: () => void;
    server['arsenal/cart/add'] = (b) => { order.push('add' + b.item_id); return b.item_id === 1 ? new Promise((r) => { release = () => r(noContent()); }) as any : noContent(); };
    server['arsenal/buy'] = () => { order.push('buy'); return ok({ result: { items: [], resources: 0, data: 0, where: 'x', sheet: null } }); };
    const p = [useResources.getState().cartAdd(1), useResources.getState().cartAdd(2), useResources.getState().buy(null)];
    await flush();
    expect(order).toEqual(['add1']);
    release(); await Promise.all(p);
    expect(order).toEqual(['add1', 'add2', 'buy']);
  });
});
