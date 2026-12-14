jest.mock('../src/native/link');
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));
jest.mock('../src/map/imageCache', () => ({
  imageFileName: jest.fn(),
  writeImage: jest.fn(async (stamp: string) => `file:///cache/map-${stamp}.png`),
  deleteImage: jest.fn(),
  adoptImage: jest.fn(() => null),
}));
import * as link from '../src/native/link';
import { useSession } from '../src/store/session';
import { useMap, RESET_CODE } from '../src/store/map';
import { useSquads } from '../src/store/squads';
import * as api from '../src/api/map';
import { writeImage, deleteImage, adoptImage } from '../src/map/imageCache';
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

let stamp = '';
const mapBody = (plot: string | null = null) => ({
  plots: [{ id: 5, owner: 'NEUTRAL' }], balances: [], operation: { id: 2, present: true }, online: [1], image_stamp: stamp,
  actions: [], manual_recon: { available: plot !== null, reason: plot ? 'AVAILABLE' : 'SELECT_PLOT', text: 'x', plot_id: plot === null ? null : Number(plot) },
});

let server: Record<string, (body: any, path: string) => any>;
let calls: { path: string; method: string; body: any; headers: any }[];
function route(url: string, method: string, headers: any, body: string | null) {
  const path = url.split('/api/g/abc123/')[1];
  const parsed = body ? JSON.parse(body) : null;
  calls.push({ path, method, body: parsed, headers });
  const key = path.split('?')[0] === 'map' ? path : path.split('?')[0] === 'map/image' ? 'map/image' : path;
  const h = server[key] ?? server[path.split('?')[0]];
  return h ? h(parsed, path) : ok({});
}
const count = (prefix: string) => calls.filter((c) => c.path === prefix || c.path.startsWith(`${prefix}?`)).length;
const flush = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };

beforeEach(() => {
  request.mockReset();
  (writeImage as jest.Mock).mockClear();
  (deleteImage as jest.Mock).mockClear();
  useMap.getState().reset();
  useSquads.getState().reset();
  (deleteImage as jest.Mock).mockClear();
  (adoptImage as jest.Mock).mockReset().mockReturnValue(null);
  useSession.setState({ current: { game, token: 'tok', user: me } });
  calls = [];
  stamp = '';
  server = {
    map: () => ok(mapBody()),
    'map/history': () => ok({ visible: true, entries: [{ id: 1 }] }),
    'map/image': () => ok({ stamp: '' }),
    squads: () => ok({ squads: [{ id: 1, name: 'Alpha', member_count: 2, is_member: 1 }] }),
    'squads/requests': () => ok({ requests: [{ id: 9, display_name: 'Caio' }] }),
  };
  request.mockImplementation(async (url: string, _fp: string, method: string, headers: any, body: string | null) =>
    route(url, method, headers, body));
});

describe('map api', () => {
  it('sends API 5 and maps each call to its route and body', async () => {
    await api.map(); await api.map(7); await api.mapImage(); await api.mapImage('a b');
    await api.mapAction('recon_enemy'); await api.mapAction('defend', 3, false); await api.mapAction('conquer', 3);
    await api.mapHistory(); await api.operationJoin(2, 'hi'); await api.operationLeave();
    await api.squads(); await api.squadCreate('A', [1, 2], 1); await api.squadJoin(4, 'me'); await api.squadRequests(); await api.squadReview(9, true);
    expect(calls[0].headers['X-LSH-API']).toBe('10');
    expect(calls[0].headers.Authorization).toBe('Bearer tok');
    expect(calls.map((c) => `${c.method} ${c.path} ${JSON.stringify(c.body)}`)).toEqual([
      'GET map null', 'GET map?plot=7 null', 'GET map/image null', 'GET map/image?stamp=a%20b null',
      'POST map/action {"action":"recon_enemy"}', 'POST map/action {"action":"defend","plot_id":3,"success":false}',
      'POST map/action {"action":"conquer","plot_id":3}', 'GET map/history null',
      'POST operation/join {"operation_id":2,"text":"hi"}', 'POST operation/leave null',
      'GET squads null', 'POST squads {"name":"A","member_ids":[1,2],"leader_id":1}', 'POST squads/4/join {"text":"me"}',
      'GET squads/requests null', 'POST squads/requests/9 {"accept":true}',
    ]);
  });
});

describe('map store', () => {
  it('loads the map and history (a second load during the first is coalesced), shows exactly the server plots', async () => {
    const s = useMap.getState();
    await Promise.all([s.loadMap(), s.loadHistory()]);
    expect(useMap.getState().map?.plots).toEqual([{ id: 5, owner: 'NEUTRAL' }]);
    expect(useMap.getState().history?.entries).toHaveLength(1);
    expect(count('map')).toBeLessThanOrEqual(2);
    expect(count('map/history')).toBeLessThanOrEqual(2);
  });

  it('a map event or resync re-reads once; coalesces a burst; ignores other events', async () => {
    await useMap.getState().loadMap();
    calls.length = 0;
    void useMap.getState().onEvent({ type: 'map', data: {} });
    void useMap.getState().onEvent('{"type":"map","data":{}}');
    void useMap.getState().onEvent({ type: 'resync' });
    await flush();
    expect(count('map')).toBeLessThanOrEqual(2);
    await useMap.getState().onEvent({ type: 'chat' });
    await useMap.getState().onEvent('bad');
    const n = count('map');
    await useMap.getState().onEvent({ type: 'resync' });
    expect(count('map')).toBe(n + 1);
  });

  it('selecting a plot re-reads the map with ?plot= and takes the availability from the server', async () => {
    server.map = (_b, path) => ok(mapBody(path.includes('plot=') ? path.split('plot=')[1] : null));
    await useMap.getState().loadMap();
    expect(useMap.getState().map?.manual_recon.available).toBe(false);
    await useMap.getState().selectPlot(5);
    expect(useMap.getState().selectedPlotId).toBe(5);
    expect(calls[calls.length - 1].path).toBe('map?plot=5');
    expect(useMap.getState().map?.manual_recon).toMatchObject({ available: true, plot_id: 5 });
    await useMap.getState().selectPlot(null);
    expect(calls[calls.length - 1].path).toBe('map');
  });

  it('a selected plot the server refuses clears the selection and reloads', async () => {
    server.map = (_b, path) => (path.includes('plot=') ? fail(400, 'invalid', 'No such plot') : ok(mapBody()));
    await useMap.getState().loadMap();
    await useMap.getState().selectPlot(99);
    expect(useMap.getState().selectedPlotId).toBeNull();
    expect(useMap.getState().map).not.toBeNull();
    expect(useMap.getState().loadErrors.map).toBeNull();
  });

  it('a first load that fails sets loadErrors and is retried; a later failure with data stays silent', async () => {
    server.map = () => fail(500, 'boom', '');
    await useMap.getState().loadMap();
    expect(useMap.getState().loadErrors.map).toBe('Could not load the map.');
    server.map = () => ok(mapBody());
    await useMap.getState().onEvent({ type: 'map' });
    expect(useMap.getState().loadErrors.map).toBeNull();
    server.map = () => fail(500, 'boom', '');
    await useMap.getState().onEvent({ type: 'map' });
    expect(useMap.getState().loadErrors.map).toBeNull();
    expect(useMap.getState().map).not.toBeNull();
  });

  it('release stops event re-reads for the area', async () => {
    await useMap.getState().loadMap();
    useMap.getState().release(['map']);
    calls.length = 0;
    await useMap.getState().onEvent({ type: 'map' });
    expect(count('map')).toBe(0);
  });

  it('actions run in order, a refusal sets error and does not stop the next, the map is re-read once', async () => {
    await useMap.getState().loadMap();
    calls.length = 0;
    let n = 0;
    server['map/action'] = () => (++n === 1 ? fail(403, 'forbidden', 'Not enough BP') : ok({ result: { ok: 1 }, announced: true }));
    const a = useMap.getState().perform('recon_government');
    const b = useMap.getState().perform('conquer', 5);
    await expect(a).rejects.toMatchObject({ code: 'forbidden' });
    expect(await b).toEqual({ result: { ok: 1 }, announced: true });
    await flush();
    expect(useMap.getState().error).toBe('Not enough BP');
    expect(useMap.getState().lastAction?.announced).toBe(true);
    expect(calls.map((c) => c.path)).toEqual(['map/action', 'map/action', 'map']);
    useMap.getState().clearError();
    expect(useMap.getState().error).toBeNull();
  });

  it('join and leave the operation', async () => {
    server['operation/join'] = () => noContent();
    server['operation/leave'] = () => noContent();
    await useMap.getState().joinOperation(2, 'let me in');
    await useMap.getState().leaveOperation();
    expect(calls.filter((c) => c.path.startsWith('operation')).map((c) => c.path)).toEqual(['operation/join', 'operation/leave']);
  });

  it('reset rejects queued actions with RESET_CODE and ignores late answers', async () => {
    let release!: () => void;
    server['map/action'] = () => new Promise((r) => { release = () => r(ok({ result: {}, announced: false })); });
    const a = useMap.getState().perform('recon_enemy');
    const b = useMap.getState().perform('recon_government');
    await flush();
    useMap.getState().reset();
    release();
    await expect(a).resolves.toBeDefined();
    await expect(b).rejects.toMatchObject({ code: RESET_CODE });
    expect(useMap.getState().lastAction).toBeNull();
    expect(useMap.getState().error).toBeNull();
  });
});

describe('map image (Review Focus 4)', () => {
  it('the map data shows before the image arrives, never blocked by it', async () => {
    stamp = 's1';
    let release!: () => void;
    server['map/image'] = () => new Promise((r) => { release = () => r(ok({ stamp: 's1', image_b64: 'AAAA', mime: 'image/png' })); });
    await useMap.getState().loadMap(); // resolves although the image is still pending
    expect(useMap.getState().map?.image_stamp).toBe('s1');
    expect(useMap.getState().imageUri).toBeNull();
    release();
    await flush();
    expect(useMap.getState().imageUri).toBe('file:///cache/map-s1.png');
    expect(useMap.getState().imageStamp).toBe('s1');
    expect(writeImage).toHaveBeenCalledWith('s1', 'AAAA', 'image/png');
  });

  it('a failing image request leaves the map alone and is retried by the next event', async () => {
    stamp = 's1';
    server['map/image'] = () => fail(500, 'boom', '');
    await useMap.getState().loadMap();
    await flush();
    expect(useMap.getState().map).not.toBeNull();
    expect(useMap.getState().imageUri).toBeNull();
    server['map/image'] = () => ok({ stamp: 's1', image_b64: 'AAAA', mime: 'image/png' });
    await useMap.getState().onEvent({ type: 'map' });
    await flush();
    expect(useMap.getState().imageUri).toBe('file:///cache/map-s1.png');
  });

  it('an unchanged stamp is never downloaded again (not even asked for)', async () => {
    stamp = 's1';
    server['map/image'] = () => ok({ stamp: 's1', image_b64: 'AAAA', mime: 'image/png' });
    await useMap.getState().loadMap();
    await flush();
    expect(count('map/image')).toBe(1);
    await useMap.getState().onEvent({ type: 'map' });
    await useMap.getState().onEvent({ type: 'map' });
    await flush();
    expect(count('map/image')).toBe(1);
    expect(writeImage).toHaveBeenCalledTimes(1);
  });

  it('a new stamp sends the cached one, writes the new file and deletes the old', async () => {
    stamp = 's1';
    server['map/image'] = (_b, path) => ok({ stamp: path.includes('stamp=s1') ? 's2' : 's1', image_b64: 'BBBB', mime: 'image/png' });
    await useMap.getState().loadMap();
    await flush();
    stamp = 's2';
    await useMap.getState().onEvent({ type: 'map' });
    await flush();
    expect(calls.filter((c) => c.path.startsWith('map/image')).map((c) => c.path)).toEqual(['map/image', 'map/image?stamp=s1']);
    expect(useMap.getState().imageUri).toBe('file:///cache/map-s2.png');
    expect(deleteImage).toHaveBeenCalledWith('file:///cache/map-s1.png');
  });

  it('{unchanged:true} keeps the cached file', async () => {
    stamp = 's1';
    server['map/image'] = () => ok({ stamp: 's1', image_b64: 'AAAA', mime: 'image/png' });
    await useMap.getState().loadMap();
    await flush();
    // the map reports another stamp, but the server says the phone's s1 is still current
    stamp = 's2';
    server['map/image'] = () => ok({ unchanged: true, stamp: 's2' });
    useMap.setState({ imageStamp: 's2' }); // (the server compared with the cached stamp and found it equal)
    await useMap.getState().onEvent({ type: 'map' });
    await flush();
    expect(writeImage).toHaveBeenCalledTimes(1);
    expect(deleteImage).not.toHaveBeenCalled();
    expect(useMap.getState().imageUri).toBe('file:///cache/map-s1.png');
  });

  it('a cache file of an earlier session with the wanted stamp is adopted: no map/image request', async () => {
    stamp = 's1';
    (adoptImage as jest.Mock).mockImplementation((st: string) => (st === 's1' ? 'file:///cache/map-s1.png' : null));
    await useMap.getState().loadMap();
    await flush();
    expect(count('map/image')).toBe(0);
    expect(useMap.getState().imageUri).toBe('file:///cache/map-s1.png');
    expect(useMap.getState().imageStamp).toBe('s1');
    useMap.getState().reset(); // the file stays for the next session
    expect(deleteImage).not.toHaveBeenCalled();
  });

  it('the GM removing the image deletes the cached file', async () => {
    stamp = 's1';
    server['map/image'] = () => ok({ stamp: 's1', image_b64: 'AAAA', mime: 'image/png' });
    await useMap.getState().loadMap();
    await flush();
    stamp = '';
    await useMap.getState().onEvent({ type: 'map' });
    await flush();
    expect(useMap.getState().imageUri).toBeNull();
    expect(deleteImage).toHaveBeenCalledWith('file:///cache/map-s1.png');
  });
});

describe('squads store', () => {
  it('loads squads and requests, refreshes on the map event, release stops it', async () => {
    await Promise.all([useSquads.getState().loadSquads(), useSquads.getState().loadRequests()]);
    expect(useSquads.getState().squads?.[0].name).toBe('Alpha');
    expect(useSquads.getState().requests?.[0].display_name).toBe('Caio');
    const [s0, r0] = [count('squads'), count('squads/requests')];
    await useSquads.getState().onEvent({ type: 'map' });
    expect([count('squads'), count('squads/requests')]).toEqual([s0 + 1, r0 + 1]);
    useSquads.getState().release(['requests']);
    await useSquads.getState().onEvent({ type: 'resync' });
    expect([count('squads'), count('squads/requests')]).toEqual([s0 + 2, r0 + 1]);
  });

  it('create / join / review go through the queue; a refusal sets error; one re-read after', async () => {
    await useSquads.getState().loadSquads();
    calls.length = 0;
    server['squads'] = (b) => (b ? ok({ id: 7 }) : ok({ squads: [] }));
    server['squads/7/join'] = () => fail(400, 'invalid', 'Already asked');
    const id = await useSquads.getState().create('B', [1], 1);
    expect(id).toBe(7);
    await expect(useSquads.getState().join(7, 'x')).rejects.toMatchObject({ code: 'invalid' });
    expect(useSquads.getState().error).toBe('Already asked');
    await flush();
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST squads', 'GET squads', 'POST squads/7/join', 'GET squads']);
    useSquads.getState().clearError();
    expect(useSquads.getState().error).toBeNull();
  });

  it('load errors per area, and reset rejects queued writes', async () => {
    server.squads = () => fail(500, 'boom', '');
    await useSquads.getState().loadSquads();
    expect(useSquads.getState().loadErrors.squads).toBe('Could not load the squads.');
    let release!: () => void;
    server['squads/requests/9'] = () => new Promise((r) => { release = () => r(noContent()); });
    const a = useSquads.getState().review(9, true);
    const b = useSquads.getState().review(9, false);
    await flush();
    useSquads.getState().reset();
    release();
    await a;
    await expect(b).rejects.toMatchObject({ code: RESET_CODE });
    expect(useSquads.getState().squads).toBeNull();
  });
});

describe('imageCache names', () => {
  it('file names are reversible', () => {
    const { imageFileName, stampOfFileName } = jest.requireActual('../src/map/imageCache');
    for (const st of ['s1', '2026-12-04T10:00:00/x y', 'a%b']) {
      expect(stampOfFileName(imageFileName(st, 'image/jpeg'))).toBe(st);
    }
    expect(stampOfFileName('notes.txt')).toBeNull();
  });
});
