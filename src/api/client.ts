// Calls to the phone service on the GM's PC, through the pinned lsh-link native module.
// No game rule lives here: this only moves JSON.
import * as link from '../native/link';
import { messages } from './messages';
import type { SavedGame } from '../store/games';
import { useGames } from '../store/games';

export class LshError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'LshError';
    this.code = code;
  }
}

export type User = { id: number; username: string; display_name: string; role: string; is_admin: boolean };

const HELLO_TIMEOUT_MS = 10000;
const CALL_TIMEOUT_MS = 15000;

const SERVER_ERRORS: Record<string, string> = {
  bad_login: messages.badLogin,
  rate_limited: messages.rateLimited,
  game_offline: messages.gameOffline,
  system_unsupported: messages.systemUnsupported,
  refused: messages.refused,
  app_too_old: messages.appTooOld,
  service_too_old: messages.serviceTooOld,
  unknown_game: messages.unknownGame,
  unauthorized: messages.unauthorized,
  forbidden_network: messages.forbiddenNetwork,
  bad_request: messages.badRequest,
  too_large: messages.tooLarge,
};

function hostPart(host: string): string {
  return host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
}

function baseUrl(game: SavedGame, host: string): string {
  return `https://${hostPart(host)}:${game.port}/api/g/${game.gameId}`;
}

export function wsUrl(game: SavedGame): string {
  return `wss://${hostPart(game.host)}:${game.port}/api/g/${game.gameId}/ws`;
}

/** The phone service API level this app speaks (sent as X-LSH-API; the native WebSocket sends it too). */
export const API_LEVEL = 10;

function headers(token?: string, json?: boolean): Record<string, string> {
  const h: Record<string, string> = { 'X-LSH-API': String(API_LEVEL) };
  if (json) h['Content-Type'] = 'application/json';
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

function linkError(e: unknown): LshError {
  const code = (e as { code?: string } | null)?.code;
  if (code === 'PIN_MISMATCH') return new LshError('pin_mismatch', messages.pinMismatch);
  if (code === 'UNREACHABLE' || code === 'TIMEOUT') return new LshError('unreachable', messages.unreachable);
  return new LshError('unreachable', messages.unreachable);
}

function httpError(status: number, body: string): LshError {
  let code = '';
  let serverMessage = '';
  try {
    const parsed = JSON.parse(body);
    code = String(parsed?.error ?? '');
    serverMessage = String(parsed?.message ?? '');
  } catch { /* not JSON */ }
  const text = SERVER_ERRORS[code];
  if (text) return new LshError(code, text);
  // Chat rule refusals: the server's text is already player-facing English.
  if (code === 'forbidden') return new LshError(code, serverMessage || messages.forbidden);
  if (code === 'invalid') return new LshError(code, serverMessage || messages.invalid);
  return new LshError(code || `http_${status}`, serverMessage || messages.unknown);
}

async function call(url: string, game: SavedGame, method: 'GET' | 'POST' | 'PUT' | 'DELETE', hdrs: Record<string, string>,
  body: string | null, timeoutMs: number): Promise<any> {
  let res: link.HttpResult;
  try {
    res = await link.request(url, game.fingerprint, method, hdrs, body, timeoutMs);
  } catch (e) {
    throw linkError(e);
  }
  if (res.status < 200 || res.status >= 300) throw httpError(res.status, res.body);
  if (res.status === 204 || !res.body) return null;
  try { return JSON.parse(res.body); } catch { throw new LshError('bad_response', messages.unknown); }
}

/** Tries game.host, then the other hosts, 10 s each. A wrong key stops at once. The host that answers is remembered. */
export async function hello(game: SavedGame): Promise<{ name: string; system: string; state: string; host: string }> {
  const order = [game.host, ...game.hosts].filter((h, i, all) => h && all.indexOf(h) === i);
  let last: LshError = new LshError('unreachable', messages.unreachable);
  for (const host of order) {
    try {
      const data = await call(`${baseUrl(game, host)}/hello`, game, 'GET', headers(), null, HELLO_TIMEOUT_MS);
      try { await useGames.getState().touch(game.gameId, host); } catch { /* a failed save must not fail hello */ }
      return { ...data, host };
    } catch (e) {
      const err = e as LshError;
      if (err.code !== 'unreachable') throw err; // pin mismatch or an answer from the service: stop here
      last = err;
    }
  }
  throw last;
}

export async function login(game: SavedGame, username: string, password: string, device: string):
  Promise<{ token: string; user: User }> {
  return call(`${baseUrl(game, game.host)}/login`, game, 'POST', headers(undefined, true),
    JSON.stringify({ username, password, device }), CALL_TIMEOUT_MS);
}

export async function me(game: SavedGame, token: string): Promise<User> {
  const data = await call(`${baseUrl(game, game.host)}/me`, game, 'GET', headers(token), null, CALL_TIMEOUT_MS);
  return data.user;
}

export async function logout(game: SavedGame, token: string): Promise<void> {
  await call(`${baseUrl(game, game.host)}/logout`, game, 'POST', headers(token), null, CALL_TIMEOUT_MS);
}

/** A signed-in call to /api/g/{gameId}/{path} on game.host. `body` is sent as JSON (POST). */
export async function authed(game: SavedGame, token: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string,
  body?: unknown, timeoutMs: number = CALL_TIMEOUT_MS): Promise<any> {
  const json = body !== undefined;
  return call(`${baseUrl(game, game.host)}/${path}`, game, method, headers(token, json),
    json ? JSON.stringify(body) : null, timeoutMs);
}
