// Saved accounts of a game on this phone (Google-style: tap a person to sign in). One SecureStore
// key per game, `accounts_<game>`, holds JSON [{userId, username, displayName, token, lastUsed}],
// newest first. Only session tokens are kept: a password is never stored.
import * as SecureStore from 'expo-secure-store';

export type SavedAccount = { userId: number; username: string; displayName: string; token: string; lastUsed: string };

/** The user of a token saved before accounts existed (`token_<game>`): known after its first restore. */
export const LEGACY_USER_ID = -1;

/** A SecureStore key for `gameId` (keys allow only [A-Za-z0-9._-]). */
export function secureKey(prefix: string, gameId: string): string {
  return `${prefix}_${gameId.replace(/[^A-Za-z0-9._-]/g, '_')}`;
}

// Read-modify-write of one key: run one change at a time so concurrent calls never lose an account.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

function valid(a: any): a is SavedAccount {
  return a && typeof a === 'object' && typeof a.userId === 'number' && typeof a.token === 'string' && a.token !== '';
}

async function read(gameId: string): Promise<SavedAccount[]> {
  try {
    const raw = await SecureStore.getItemAsync(secureKey('accounts', gameId));
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(valid).map((a) => ({
      userId: a.userId, username: String(a.username ?? ''), displayName: String(a.displayName ?? ''),
      token: a.token, lastUsed: String(a.lastUsed ?? ''),
    }));
  } catch {
    return []; // unreadable: start empty
  }
}

async function write(gameId: string, accounts: SavedAccount[]): Promise<void> {
  const k = secureKey('accounts', gameId);
  if (accounts.length === 0) await SecureStore.deleteItemAsync(k);
  else await SecureStore.setItemAsync(k, JSON.stringify(accounts));
}

/** Moves a pre-accounts `token_<game>` into the list (as LEGACY_USER_ID) and deletes that key. */
async function migrateNow(gameId: string): Promise<SavedAccount[]> {
  const legacyKey = secureKey('token', gameId);
  let token: string | null = null;
  try { token = await SecureStore.getItemAsync(legacyKey); } catch { token = null; }
  const accounts = await read(gameId);
  if (!token) return accounts;
  if (!accounts.some((a) => a.token === token)) {
    const others = accounts.filter((a) => a.userId !== LEGACY_USER_ID);
    others.push({ userId: LEGACY_USER_ID, username: '', displayName: '', token, lastUsed: '' });
    await write(gameId, others);
  }
  await SecureStore.deleteItemAsync(legacyKey);
  return read(gameId);
}

export function migrate(gameId: string): Promise<void> {
  return serial(async () => { await migrateNow(gameId); });
}

/** The game's accounts, newest first (a pre-accounts token is migrated first). */
export function list(gameId: string): Promise<SavedAccount[]> {
  return serial(() => migrateNow(gameId));
}

/** Adds or updates the account of `account.userId` as the newest. Returns the one it replaced (or null). */
export function upsert(gameId: string, account: Omit<SavedAccount, 'lastUsed'>): Promise<SavedAccount | null> {
  return serial(async () => {
    const accounts = await migrateNow(gameId);
    const old = accounts.find((a) => a.userId === account.userId) ?? null;
    const fresh: SavedAccount = {
      userId: account.userId, username: account.username, displayName: account.displayName,
      token: account.token, lastUsed: new Date().toISOString(),
    };
    await write(gameId, [fresh, ...accounts.filter((a) => a.userId !== account.userId)]);
    return old;
  });
}

/** Removes the account of `userId`; returns it (or null when it was not saved). */
export function remove(gameId: string, userId: number): Promise<SavedAccount | null> {
  return serial(async () => {
    const accounts = await migrateNow(gameId);
    const gone = accounts.find((a) => a.userId === userId) ?? null;
    if (gone) await write(gameId, accounts.filter((a) => a.userId !== userId));
    return gone;
  });
}

/** Marks the account of `userId` as used now (it becomes the newest). */
export function touch(gameId: string, userId: number): Promise<void> {
  return serial(async () => {
    const accounts = await migrateNow(gameId);
    const a = accounts.find((x) => x.userId === userId);
    if (!a) return;
    await write(gameId, [{ ...a, lastUsed: new Date().toISOString() }, ...accounts.filter((x) => x !== a)]);
  });
}

/** Removes every account of the game; returns them (so their tokens can be revoked). */
export function clear(gameId: string): Promise<SavedAccount[]> {
  return serial(async () => {
    const accounts = await migrateNow(gameId);
    await write(gameId, []);
    return accounts;
  });
}
