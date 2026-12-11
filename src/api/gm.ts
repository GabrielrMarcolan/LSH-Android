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

// ---- economy, arsenal catalog, item types, give / remove, research (admin only: the server refuses anyone else)
export type Balance = { id: number; username: string; display_name: string; credit_grade: string; resources_balance: number; data_balance: number };
export type EconomyView = { balances: Balance[]; currencies: string[]; range: [number, number] };
export type LedgerRow = { id: number; currency: string; amount: number; reason: string; created_at: string };
export type CatalogItem = {
  id: number; name: string; description?: string; category: string; tier: number; active: number | boolean; resource_cost: number;
  data_cost: number; durability_ops?: number; uses?: number; icon?: string; item_type_id?: number | null; [extra: string]: any;
};
export type ArsenalForm = {
  categories: { key: string; label: string }[]; branches: { tier: number; label: string }[]; icons: { key: string; label: string }[];
  becomes: { id: number | null; label: string }[];
  durability: { min: number; max: number; zero: string; suffix: string }; uses: { min: number; max: number; zero: string; suffix: string };
  cost_range: [number, number];
  defaults: Record<string, any>;
};
export type ArsenalCatalog = {
  items: CatalogItem[]; tier_grades: Record<string, string>; tier_limits: { tier: number; max_items: number | null }[];
  grade_limits: { credit_grade: string; tier: number; max_items: number | null }[]; credit_grades: string[]; form: ArsenalForm;
  /** The server's table: tier -> [[resources, data] per durability in operations (0 = forever)]. */
  suggested_prices: Record<string, [number, number][]>;
};
export type ItemValues = {
  name: string; description: string; category: string; tier: number; active: boolean; resource_cost: number; data_cost: number;
  durability_ops: number; uses: number; icon: string; item_type_id: number | null;
};
export type ItemType = {
  id: number; name: string; kind: string; kind_label?: string; slot?: string; description?: string; spec: Record<string, any>;
  research_resources: number; research_data: number; active: boolean; owned?: number; arsenal?: string[]; text?: string; [extra: string]: any;
};
/** What the phone sends for an item type: never the spec (attack, bonus and use details are edited on the PC; an edit
 *  without it keeps the stored one). */
export type ItemTypeValues = {
  name: string; kind: string; slot: string; description: string; research_resources: number; research_data: number; active: boolean;
};
/** The editor's choices, from the server: `needs_spec` kinds cannot be created from the phone. */
export type ItemTypeChoices = { kinds: { key: string; label: string; needs_spec: boolean }[]; slots: { key: string; label: string }[] };
export type ItemTypeList = ItemTypeChoices & { items: ItemType[] };
export type NodeForm = { cost_range: [number, number]; cost_suffix: string; attr_costs: { key: string; label: string }[] };

export const economy = (): Promise<EconomyView> => call('GET', 'gm/economy');
/** `amount` and `reason` go as typed: the PC's limits and messages come back from the server. */
export async function adjustEconomy(userId: number, currency: string, amount: string, reason: string): Promise<{ currency: string; balance: number }> {
  return call('POST', 'gm/economy/adjust', { user_id: userId, currency, amount, reason });
}
export async function economyHistory(userId: number): Promise<LedgerRow[]> {
  return (await call('GET', `gm/economy/${userId}/history`)).history;
}
export const arsenalCatalog = (): Promise<ArsenalCatalog> => call('GET', 'gm/arsenal');
export async function createArsenalItem(v: ItemValues): Promise<number> { return (await call('POST', 'gm/arsenal/items', v)).id; }
export async function updateArsenalItem(id: number, v: ItemValues): Promise<number> { return (await call('PUT', `gm/arsenal/items/${id}`, v)).id; }
export async function deleteArsenalItem(id: number): Promise<void> { await call('DELETE', `gm/arsenal/items/${id}`); }
export async function setTierGrade(tier: number, grade: string): Promise<void> { await call('PUT', 'gm/arsenal/tier-grade', { tier, required_grade: grade }); }
export async function setGradeLimit(grade: string, tier: number, max: number | null): Promise<void> {
  await call('PUT', 'gm/arsenal/grade-limit', { credit_grade: grade, tier, max_items: max });
}
export const itemTypes = (): Promise<ItemTypeList> => call('GET', 'gm/item-types');
export async function createItemType(v: ItemTypeValues): Promise<number> { return (await call('POST', 'gm/item-types', v)).id; }
export async function updateItemType(id: number, v: ItemTypeValues): Promise<number> { return (await call('PUT', `gm/item-types/${id}`, v)).id; }
export async function deleteItemType(id: number): Promise<string> { return (await call('DELETE', `gm/item-types/${id}`)).result; }
export async function giveItem(sheetId: number, typeId: number, quantity: number, source: string): Promise<number> {
  return (await call('POST', `gm/sheets/${sheetId}/give`, { type_id: typeId, quantity, source })).row;
}
export async function removeItem(row: number, quantity: number): Promise<void> { await call('POST', `gm/inventory/${row}/remove`, { quantity }); }
export const researchOf = (userId: number): Promise<import('./resources').ResearchState> => call('GET', `gm/research?user=${userId}`);
export const researchForm = (): Promise<NodeForm> => call('GET', 'gm/research/form');
export async function grantResearch(userId: number, key: string, choice?: string): Promise<void> {
  await call('POST', 'gm/research/grant', choice ? { user_id: userId, node_key: key, choice } : { user_id: userId, node_key: key });
}
export async function revokeResearch(userId: number, key: string): Promise<void> { await call('POST', 'gm/research/revoke', { user_id: userId, node_key: key }); }
export async function saveNode(key: string, name: string, effect: string, dataCost: number, attrCost: string): Promise<void> {
  await call('PUT', `gm/research/nodes/${encodeURIComponent(key)}`, { name, effect, data_cost: dataCost, attr_cost: attrCost });
}
