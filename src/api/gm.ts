// Typed calls to the GM endpoints of the phone service (people part). No rule lives here: the PC's logic decides
// who may manage which account and answers 403 forbidden / 400 invalid with the PC's text, which the screens
// show as is. A password is only ever a field of the body of one create / edit call: never kept, never logged.
import { authed, LshError } from './client';
import { messages as texts } from './messages';
import { useSession } from '../store/session';

export type GmMenu = { is_admin: boolean; can_manage_users: boolean; pending: { sheet_requests: number; squad_requests: number } };
export type UserRow = {
  id: number; username: string; display_name: string; rank: string; credit_grade: string; division: string | null;
  clearance: number; role: string; active: number | boolean;
};
export type UserForm = {
  ranks: string[]; grades: string[]; divisions: string[]; clearance_min: number; clearance_max: number; roles: string[];
  defaults: { username?: string; display_name: string; rank: string; credit_grade: string; division: string; clearance: number; role: string };
};
/** The fields of an account the phone sends (`password` is one-shot: '' on an edit keeps the current one). */
export type AccountValues = {
  display_name: string; rank: string; credit_grade: string; division: string; clearance: number; role: string; password: string;
};
export type PhoneSession = { id: number; device: string; created: string; created_at?: string; last_seen: string | null };

function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<any> {
  const cur = useSession.getState().current;
  if (!cur) return Promise.reject(new LshError('unauthorized', texts.unauthorized));
  return authed(cur.game, cur.token, method, path, body);
}

export async function menu(): Promise<GmMenu> {
  return call('GET', 'gm');
}

export async function users(): Promise<UserRow[]> {
  return (await call('GET', 'gm/users')).users;
}

/** The form's choices; `target` set: the edit form of that account (its defaults are the account's values). */
export async function userForm(target?: number): Promise<UserForm> {
  return call('GET', target === undefined ? 'gm/users/form' : `gm/users/form?target=${target}`);
}

/** Returns the new account's id. */
export async function createUser(username: string, values: AccountValues): Promise<number> {
  return (await call('POST', 'gm/users', { username, ...values })).id;
}

export async function updateUser(id: number, values: AccountValues): Promise<void> {
  await call('PUT', `gm/users/${id}`, values);
}

export async function deactivateUser(id: number): Promise<void> {
  await call('POST', `gm/users/${id}/deactivate`, {});
}

export async function phones(id: number): Promise<PhoneSession[]> {
  return (await call('GET', `gm/users/${id}/phones`)).phones;
}

export async function revokePhone(sid: number): Promise<void> {
  await call('POST', `gm/phones/${sid}/revoke`, {});
}
