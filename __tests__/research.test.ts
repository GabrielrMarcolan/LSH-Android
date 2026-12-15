jest.mock('../src/native/link');
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));
import * as link from '../src/native/link';
import { useSession } from '../src/store/session';
import { useResearch } from '../src/store/research';
import type { SavedGame } from '../src/store/games';

const request = link.request as jest.Mock;
const game: SavedGame = {
  name: 'Mesa', system: 'motus', gameId: 'abc123', hosts: ['100.1.1.1'], port: 5460,
  fingerprint: 'AB:CD', host: '100.1.1.1', lastUsed: '',
};
const me = { id: 1, username: 'ana', display_name: 'Ana', role: 'PLAYER', is_admin: false };
const ok = (body: unknown) => ({ status: 200, body: JSON.stringify(body) });
const fail = (status: number, error: string, message: string) => ({ status, body: JSON.stringify({ error, message }) });
const node = (key: string, status = 'OPEN') => ({ node_key: key, name: key, status, reason: '', choice: '' });
const stateBody = (status = 'OPEN') => ({ nodes: [node('bsh_hereditario', status)], data: 20, active: null, done: 0, total: 1, ficha: { name: 'Ana1' } });

let server: Record<string, (body: any) => any>;
let calls: { path: string; method: string; body: any; headers: any }[];
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

beforeEach(() => {
  request.mockReset();
  useResearch.getState().reset();
  useSession.setState({ current: { game, token: 'tok', user: me } });
  calls = [];
  server = { research: () => ok(stateBody()) };
  request.mockImplementation(async (url: string, _fp: string, method: string, headers: any, body: string | null) => {
    const path = url.split('/api/g/abc123/')[1];
    const parsed = body ? JSON.parse(body) : null;
    calls.push({ path, method, body: parsed, headers });
    return server[path] ? server[path](parsed) : ok({});
  });
});

describe('research store', () => {
  it('loads the tree with the X-LSH-API 6 header', async () => {
    await useResearch.getState().load();
    expect(useResearch.getState().state!.nodes[0].node_key).toBe('bsh_hereditario');
    expect(calls[0].headers['X-LSH-API']).toBe('11');
  });

  it('out of focus, a resources event does not re-read the tree; focus loads it again', async () => {
    await useResearch.getState().load();
    useResearch.getState().release();
    calls.length = 0;
    await useResearch.getState().onEvent({ type: 'resources', data: {} });
    expect(calls).toHaveLength(0);
    expect(useResearch.getState().state).not.toBeNull();
    await useResearch.getState().load();
    calls.length = 0;
    await useResearch.getState().onEvent({ type: 'resources', data: {} });
    expect(calls.filter((c) => c.path === 'research')).toHaveLength(1);
  });

  it('a start refused for a missing choice keeps the screen and shows the server message', async () => {
    const message = 'Aprimoramento Hereditário: pick the attribute (VIGOR, TÉCNICA, MENTE or NÚCLEO).';
    server['research/start'] = () => fail(400, 'invalid', message);
    await useResearch.getState().load();
    await expect(useResearch.getState().start('bsh_hereditario')).rejects.toMatchObject({ code: 'invalid' });
    expect(useResearch.getState().error).toBe(message);
    expect(useResearch.getState().state!.nodes).toHaveLength(1);
    expect(calls.find((c) => c.path === 'research/start')!.body).toEqual({ node_key: 'bsh_hereditario' });
  });

  it('a start with a choice sends it and re-reads the tree', async () => {
    server['research/start'] = () => { server.research = () => ok(stateBody('DONE')); return ok({ result: 'DONE' }); };
    await useResearch.getState().load();
    expect(await useResearch.getState().start('bsh_hereditario', 'vigor')).toBe('DONE');
    expect(calls.find((c) => c.path === 'research/start')!.body).toEqual({ node_key: 'bsh_hereditario', choice: 'vigor' });
    expect(useResearch.getState().state!.nodes[0].status).toBe('DONE');
  });

  it('a resources event refreshes once, coalesced; not before the screen loaded', async () => {
    await useResearch.getState().onEvent({ type: 'resources', data: {} });
    expect(calls).toHaveLength(0);
    await useResearch.getState().load();
    calls.length = 0;
    void useResearch.getState().onEvent({ type: 'resources', data: {} });
    void useResearch.getState().onEvent({ type: 'resources', data: {} });
    void useResearch.getState().onEvent({ type: 'resources', data: {} });
    await flush(); await flush();
    expect(calls.length).toBeLessThanOrEqual(2);
    calls.length = 0;
    await useResearch.getState().onEvent({ type: 'resources', data: {} });
    expect(calls).toHaveLength(1);
  });

  it('reset clears the tree', async () => {
    await useResearch.getState().load();
    useResearch.getState().reset();
    expect(useResearch.getState().state).toBeNull();
  });
});
