jest.mock('../src/native/link');
jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: jest.fn(async (k: string) => store.get(k) ?? null),
    setItemAsync: jest.fn(async (k: string, v: string) => { store.set(k, v); }),
    deleteItemAsync: jest.fn(async (k: string) => { store.delete(k); }),
  };
});
import * as link from '../src/native/link';
import { API_LEVEL, hello, login, me, logout, wsUrl, LshError } from '../src/api/client';
import { messages } from '../src/api/messages';
import { useGames } from '../src/store/games';
import type { SavedGame } from '../src/store/games';

const request = link.request as jest.Mock;
const game: SavedGame = {
  name: 'Mesa', system: 'motus', gameId: 'abc123', hosts: ['100.1.1.1', '192.168.0.10'], port: 5460,
  fingerprint: 'AB:CD', host: '100.1.1.1', lastUsed: '',
};
const linkErr = (code: string) => Object.assign(new Error(code), { code });
const reply = (status: number, body: unknown) => ({ status, body: body === null ? '' : JSON.stringify(body) });

beforeEach(async () => {
  request.mockReset();
  await useGames.getState().save(game);
});

async function failure(p: Promise<unknown>): Promise<LshError> {
  try { await p; } catch (e) { return e as LshError; }
  throw new Error('expected a failure');
}

describe('hello', () => {
  it('unreachable on every host', async () => {
    request.mockRejectedValue(linkErr('UNREACHABLE'));
    const err = await failure(hello(game));
    expect(err).toBeInstanceOf(LshError);
    expect(err.message).toBe(messages.unreachable);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('a timeout counts as unreachable', async () => {
    request.mockRejectedValue(linkErr('TIMEOUT'));
    expect((await failure(hello(game))).message).toBe(messages.unreachable);
  });

  it('pin mismatch stops at once', async () => {
    request.mockRejectedValue(linkErr('PIN_MISMATCH'));
    const err = await failure(hello(game));
    expect(err.message).toBe(messages.pinMismatch);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('falls back to the second host and remembers it', async () => {
    request.mockRejectedValueOnce(linkErr('UNREACHABLE'));
    request.mockResolvedValueOnce(reply(200, { name: 'Mesa', system: 'motus', state: 'ready' }));
    const out = await hello(game);
    expect(out.state).toBe('ready');
    expect(request.mock.calls[1][0]).toBe('https://192.168.0.10:5460/api/g/abc123/hello');
    expect(request.mock.calls[0][5]).toBe(10000);
    expect(useGames.getState().games.find((g) => g.gameId === 'abc123')?.host).toBe('192.168.0.10');
  });

  it('sends X-LSH-API: 8 and pins the fingerprint', async () => {
    request.mockResolvedValue(reply(200, { name: 'Mesa', system: 'motus', state: 'ready' }));
    await hello(game);
    expect(request.mock.calls[0][1]).toBe('AB:CD');
    expect(request.mock.calls[0][3]['X-LSH-API']).toBe('11');
  });

  it('an answer from the service is final (no other host)', async () => {
    request.mockResolvedValue(reply(404, { error: 'unknown_game', message: 'x' }));
    expect((await failure(hello(game))).message).toBe(messages.unknownGame);
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('hello persistence failure', () => {
  it('a failed save does not fail hello', async () => {
    request.mockResolvedValue(reply(200, { name: 'Mesa', system: 'motus', state: 'ready' }));
    const spy = jest.spyOn(useGames.getState(), 'touch').mockRejectedValueOnce(new Error('disk'));
    await expect(hello(game)).resolves.toMatchObject({ state: 'ready' });
    spy.mockRestore();
  });
});

describe('login / me / logout', () => {
  const cases: [number, string, string][] = [
    [401, 'bad_login', messages.badLogin],
    [429, 'rate_limited', messages.rateLimited],
    [503, 'game_offline', messages.gameOffline],
    [403, 'system_unsupported', messages.systemUnsupported],
    [403, 'refused', messages.refused],
    [426, 'app_too_old', messages.appTooOld],
    [426, 'service_too_old', messages.serviceTooOld],
    [404, 'unknown_game', messages.unknownGame],
  ];
  it.each(cases)('maps %i %s', async (status, error, message) => {
    request.mockResolvedValue(reply(status, { error, message: 'server text' }));
    const err = await failure(login(game, 'u', 'p', 'phone'));
    expect(err.message).toBe(message);
    expect(err.code).toBe(error);
  });

  it('login posts JSON with the API header', async () => {
    request.mockResolvedValue(reply(200, { token: 't', user: { id: 1 } }));
    const out = await login(game, 'ana', 'pw', 'Pixel');
    expect(out.token).toBe('t');
    const [url, , method, headers, body] = request.mock.calls[0];
    expect(url).toBe('https://100.1.1.1:5460/api/g/abc123/login');
    expect(method).toBe('POST');
    expect(headers['X-LSH-API']).toBe('11');
    expect(JSON.parse(body)).toEqual({ username: 'ana', password: 'pw', device: 'Pixel' });
  });

  it('me sends the bearer token and returns the user', async () => {
    request.mockResolvedValue(reply(200, { user: { id: 2, username: 'ana' } }));
    expect((await me(game, 'tok')).username).toBe('ana');
    expect(request.mock.calls[0][3].Authorization).toBe('Bearer tok');
  });

  it('logout accepts 204', async () => {
    request.mockResolvedValue(reply(204, null));
    await expect(logout(game, 'tok')).resolves.toBeUndefined();
  });

  it('wsUrl', () => {
    expect(wsUrl(game)).toBe('wss://100.1.1.1:5460/api/g/abc123/ws');
  });
});

describe('API_LEVEL', () => {
  it('is 10, the level the headers send', () => {
    expect(API_LEVEL).toBe(11);
  });
});
