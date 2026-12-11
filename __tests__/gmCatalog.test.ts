jest.mock('../src/native/link');
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));
import * as link from '../src/native/link';
import { useSession } from '../src/store/session';
import { useGmCatalog } from '../src/store/gmCatalog';
import { canGrant, canRevoke, deleteItemQuestion, grantNeedsAsk, parseLimit, parseSpec, revokeQuestion, suggestedPrice } from '../src/gm/format';
import { choiceOptions } from '../src/research/format';
import type { SavedGame } from '../src/store/games';

const request = link.request as jest.Mock;
const game: SavedGame = {
  name: 'Mesa', system: 'motus', gameId: 'abc123', hosts: ['100.1.1.1'], port: 5460,
  fingerprint: 'AB:CD', host: '100.1.1.1', lastUsed: '',
};
const me = { id: 1, username: 'gm', display_name: 'GM', role: 'ADMIN', is_admin: true };
const ok = (body: unknown) => ({ status: 200, body: JSON.stringify(body) });
const fail = (status: number, error: string, message: string) => ({ status, body: JSON.stringify({ error, message }) });
const none = { status: 204, body: '' };
const CHOICE = 'Pick the attribute (its limit and value go up 1).';
const node = (key: string, status: string, extra = {}) => ({ node_key: key, name: key.toUpperCase(), status, reason: '', choice: '', tier: 1, position: 1, tree: 'bsh', parent_key: null, data_cost: 2, attr_cost: '', ...extra });
const researchBody = (hereditary: any) => ({
  nodes: [node('bio', 'OPEN'), node('bsh_hereditario', hereditary.status, { needs_choice: 'atributo', choice: hereditary.choice ?? '', choice_options: [{ value: 'vigor', label: 'VIGOR' }, { value: 'mente', label: 'MENTE' }] })],
  data: 10, active: null, done: 0, total: 2, ficha: null,
});

let server: Record<string, (body: any, method: string) => any>;
let calls: { path: string; method: string; body: any }[];
let hereditary: { status: string; choice?: string };

beforeEach(() => {
  request.mockReset();
  useGmCatalog.getState().reset();
  useSession.setState({ current: { game, token: 'tok', user: me } });
  calls = [];
  hereditary = { status: 'OPEN' };
  server = {
    'gm/economy': () => ok({ balances: [{ id: 5, username: 'ana', display_name: 'Ana', credit_grade: 'AGENTE', resources_balance: 100, data_balance: 0 }], currencies: ['RESOURCES', 'DATA'], range: [-1000000, 1000000] }),
    'gm/economy/adjust': (b) => (b.amount === '-500' ? fail(400, 'invalid', 'That adjustment would make the balance negative.') : ok({ currency: b.currency, balance: 7 })),
    'gm/economy/5/history': () => ok({ history: [{ id: 1, currency: 'DATA', amount: 7, reason: 'Loot', created_at: 'x' }] }),
    'gm/arsenal/items/9': (_b, m) => (m === 'DELETE' ? none : fail(400, 'invalid', 'That item no longer exists.')),
    'gm/arsenal': () => ok({ items: [], tier_grades: {}, tier_limits: [], grade_limits: [], credit_grades: ['RECRUTA'], form: {}, suggested_prices: { 1: [[10, 1], [12, 2]] } }),
    'gm/research': () => ok(researchBody(hereditary)),
    'gm/research/form': () => ok({ cost_range: [0, 50], cost_suffix: ' DATA', attr_costs: [{ key: '', label: 'none' }] }),
    'gm/research/grant': (b) => {
      if (b.node_key === 'bsh_hereditario') {
        if (!b.choice || b.choice === 'luck') return fail(400, 'invalid', CHOICE);
        hereditary = { status: 'DONE', choice: b.choice };
      }
      return none;
    },
    'gm/research/revoke': () => { hereditary = { status: 'OPEN' }; return none; },
    'gm/research/nodes/bio': () => none,
    'gm/sheets/3/give': () => ok({ row: 8 }),
    'gm/inventory/8/remove': () => none,
  };
  request.mockImplementation(async (url: string, _fp: string, method: string, _h: any, body: string | null) => {
    const path = url.split('/api/g/abc123/')[1];
    const parsed = body ? JSON.parse(body) : null;
    calls.push({ path, method, body: parsed });
    const key = path.split('?')[0];
    return server[key] ? server[key](parsed, method) : ok({});
  });
});

describe('gm catalog store', () => {
  it('adjusts a balance sending what was typed, and re-reads the economy and the shown history', async () => {
    await useGmCatalog.getState().loadEconomy();
    await useGmCatalog.getState().loadHistory(5);
    calls.length = 0;
    await useGmCatalog.getState().adjust(5, 'DATA', '7', 'Loot');
    expect(calls[0]).toEqual({ path: 'gm/economy/adjust', method: 'POST', body: { user_id: 5, currency: 'DATA', amount: '7', reason: 'Loot' } });
    expect(calls.map((c) => c.path)).toEqual(expect.arrayContaining(['gm/economy', 'gm/economy/5/history']));
    expect(useGmCatalog.getState().notice).toBe('Balance adjusted.');
  });

  it("a refused adjustment keeps the server's text and rethrows", async () => {
    await expect(useGmCatalog.getState().adjust(5, 'DATA', '-500', 'Fine')).rejects.toThrow();
    expect(useGmCatalog.getState().error).toBe('That adjustment would make the balance negative.');
  });

  it("a refused edit of an item that is gone says why", async () => {
    await expect(useGmCatalog.getState().saveItem(9, {} as any)).rejects.toThrow();
    expect(useGmCatalog.getState().error).toBe('That item no longer exists.');
    await useGmCatalog.getState().deleteItem(9);
    expect(calls.some((c) => c.method === 'DELETE' && c.path === 'gm/arsenal/items/9')).toBe(true);
  });

  it('reads the suggested price from the server table, never computing it', async () => {
    await useGmCatalog.getState().loadArsenal();
    const table = useGmCatalog.getState().arsenal!.suggested_prices;
    expect(suggestedPrice(table, 1, 1)).toEqual([12, 2]);
    expect(suggestedPrice(table, 4, 0)).toBeNull();
  });

  it('Review Focus 5: a node that needs a choice is asked first from the server options; without or with a wrong choice the server refuses and nothing changes', async () => {
    await useGmCatalog.getState().loadResearch(5);
    const n = useGmCatalog.getState().research!.state.nodes.find((x) => x.node_key === 'bsh_hereditario')!;
    expect(grantNeedsAsk(n)).toBe(true);
    expect(canGrant(n)).toBe(true);
    expect(choiceOptions(n).map((o) => o.value)).toEqual(['vigor', 'mente']);
    await expect(useGmCatalog.getState().grant(5, 'bsh_hereditario')).rejects.toThrow();
    expect(useGmCatalog.getState().error).toBe(CHOICE);
    expect(calls.at(-1)!.body).toEqual({ user_id: 5, node_key: 'bsh_hereditario' });
    useGmCatalog.getState().clearError();
    await expect(useGmCatalog.getState().grant(5, 'bsh_hereditario', 'luck')).rejects.toThrow();
    expect(useGmCatalog.getState().error).toBe(CHOICE);
    expect(useGmCatalog.getState().research!.state.nodes.find((x) => x.node_key === 'bsh_hereditario')!.status).toBe('OPEN');
    // with an offered choice: sent with it, then the tree is re-read
    useGmCatalog.getState().clearError();
    await useGmCatalog.getState().grant(5, 'bsh_hereditario', 'vigor');
    expect(calls.find((c) => c.path === 'gm/research/grant' && c.body.choice === 'vigor')!.body).toEqual({ user_id: 5, node_key: 'bsh_hereditario', choice: 'vigor' });
    const done = useGmCatalog.getState().research!.state.nodes.find((x) => x.node_key === 'bsh_hereditario')!;
    expect(done.status).toBe('DONE');
    expect(canRevoke(done)).toBe(true);
    await useGmCatalog.getState().revoke(5, 'bsh_hereditario');
    expect(useGmCatalog.getState().research!.state.nodes.find((x) => x.node_key === 'bsh_hereditario')!.status).toBe('OPEN');
  });

  it('a node without a choice is granted at once', async () => {
    await useGmCatalog.getState().loadResearch(5);
    const bio = useGmCatalog.getState().research!.state.nodes.find((x) => x.node_key === 'bio')!;
    expect(grantNeedsAsk(bio)).toBe(false);
    await useGmCatalog.getState().grant(5, 'bio');
    expect(calls.find((c) => c.path === 'gm/research/grant')!.body).toEqual({ user_id: 5, node_key: 'bio' });
  });

  it('give and remove call the GM routes', async () => {
    await useGmCatalog.getState().giveItem(3, 2, 4, 'Loot');
    expect(calls[0]).toEqual({ path: 'gm/sheets/3/give', method: 'POST', body: { type_id: 2, quantity: 4, source: 'Loot' } });
    await useGmCatalog.getState().removeItem(8, 1);
    expect(calls.find((c) => c.path === 'gm/inventory/8/remove')!.body).toEqual({ quantity: 1 });
  });

  it('a reset drops the answer of a read that was in flight', async () => {
    const p = useGmCatalog.getState().loadEconomy();
    useGmCatalog.getState().reset();
    await p;
    expect(useGmCatalog.getState().economy).toBeNull();
  });
});

describe('gm format', () => {
  it('uses the PC wording for confirmations', () => {
    expect(deleteItemQuestion('Medkit')).toBe("Delete 'Medkit'?");
    expect(revokeQuestion('Bio')).toBe('Remove Bio and everything researched under it from this agent? No DATA is returned.');
  });
  it('parses limits and specs', () => {
    expect(parseLimit('')).toBeNull();
    expect(parseLimit('4')).toBe(4);
    expect(parseLimit('x')).toBeUndefined();
    expect(parseSpec('')).toEqual({ spec: {} });
    expect(parseSpec('{"a":1}')).toEqual({ spec: { a: 1 } });
    expect('error' in parseSpec('[1]')).toBe(true);
    expect('error' in parseSpec('{bad')).toBe(true);
  });
});
