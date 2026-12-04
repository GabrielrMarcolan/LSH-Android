// Typed calls to the RESOURCES / INVENTÁRIO / STORAGE / RESEARCH endpoints of the phone service. No game
// rule lives here: prices, totals, grades, tier limits, lock reasons and research availability all come from
// the PC's logic; a refusal is 403 forbidden / 400 invalid with a player-facing message.
import { authed, LshError } from './client';
import { messages as texts } from './messages';
import { useSession } from '../store/session';

/** Loose on purpose: only the fields the screens read are typed. `icon_key`: the arsenal icon the PC draws for the
 *  row (arsenal_icons.icon_for: the server decides; an older service doesn't send it), `icon_category`: the arsenal
 *  item's category for an INVENTÁRIO / STORAGE row ('' = not from the arsenal). */
export type ArsenalItem = {
  id: number; name: string; locked?: string; over_budget?: boolean; active?: boolean; icon_key?: string;
  /** What it does ('ARMA: hit ..., damage ...'; '' = nothing to show) and the NEW badge: the server's. */
  effect?: string; is_new?: boolean; [extra: string]: any;
};
export type Offer = {
  grade: string; resources: number; data: number; tier_grades: Record<string, string>; items: ArsenalItem[];
  [extra: string]: any;
};
export type CartRow = {
  id?: number; item_id?: number; name: string; quantity: number; icon_key?: string;
  /** The row's price (unit × quantity), from the server's cart summary (cart rows only). */
  line_resources?: number; line_data?: number; [extra: string]: any;
};
export type Totals = { resources: number; data: number };
export type FichaOption = { id: number; name: string; main: boolean };
export type Arsenal = {
  offer: Offer; cart: CartRow[]; cart_total: Totals;
  /** The cart costs more than the balance ("NOT ENOUGH": BUY is off). */
  cart_short?: boolean;
  standard: CartRow[]; standard_total: Totals;
  limits: Record<string, any>; fichas: FichaOption[];
};
export type BuyResult = { items: string[]; resources: number; data: number; where: string; sheet: string | null };
export type HistoryRow = { reason: string; [extra: string]: any };
export type InventoryRow = {
  id: number; name: string; quantity: number; equipped?: boolean; icon_key?: string; icon_category?: string; [extra: string]: any;
};
export type Inventory = { items: InventoryRow[]; [extra: string]: any };
export type StorageRow = { id: number; name: string; quantity: number; icon_key?: string; icon_category?: string; [extra: string]: any };
/** `fichas`: where TAKE can put an item (the PC's STORAGE picker: the GM gets every ficha, by name). */
export type Storage = { mine: StorageRow[]; shared: StorageRow[]; fichas?: FichaOption[] };
export type ResearchNode = { node_key: string; name: string; status: string; reason: string; choice: string; [extra: string]: any };
export type ResearchState = {
  nodes: ResearchNode[]; data: number; active: ResearchNode | null; done: number; total: number;
  ficha: Record<string, any> | null;
};

function call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<any> {
  const cur = useSession.getState().current;
  if (!cur) return Promise.reject(new LshError('unauthorized', texts.unauthorized));
  return authed(cur.game, cur.token, method, path, body);
}

// ---- arsenal + cart
export const arsenal = (): Promise<Arsenal> => call('GET', 'arsenal');
export async function cartAdd(itemId: number): Promise<void> { await call('POST', 'arsenal/cart/add', { item_id: itemId }); }
export async function cartRemove(itemId: number): Promise<void> { await call('POST', 'arsenal/cart/remove', { item_id: itemId }); }
export async function cartClear(): Promise<void> { await call('POST', 'arsenal/cart/clear'); }
/** `sheetId`: null = the main ficha, 0 = the STORAGE, else one of the player's fichas. */
export async function buy(sheetId: number | null): Promise<BuyResult> {
  return (await call('POST', 'arsenal/buy', { sheet_id: sheetId })).result;
}
export async function standardSave(): Promise<any> { return (await call('POST', 'arsenal/standard/save')).result; }
export async function standardApply(): Promise<any> { return (await call('POST', 'arsenal/standard/apply')).result; }
export async function history(): Promise<HistoryRow[]> { return (await call('GET', 'economy/history')).history; }

// ---- inventory + storage
export const inventory = (sheetId: number): Promise<Inventory> => call('GET', `sheets/${sheetId}/inventory`);
export async function equip(row: number, equipped: boolean): Promise<any> {
  return (await call('POST', `inventory/${row}/equip`, { equipped })).result;
}
export async function useItem(row: number): Promise<any> { return (await call('POST', `inventory/${row}/use`)).result; }
export async function setLoad(row: number, load: string): Promise<any> {
  return (await call('POST', `inventory/${row}/load`, { load })).result;
}
export async function donate(row: number, quantity: number): Promise<any> {
  return (await call('POST', `inventory/${row}/donate`, { quantity })).result;
}
export async function store(row: number, quantity: number, shared: boolean): Promise<any> {
  return (await call('POST', `inventory/${row}/store`, { quantity, shared })).result;
}
export const storage = (): Promise<Storage> => call('GET', 'storage');
export async function take(storageId: number, sheetId: number, quantity: number): Promise<any> {
  return (await call('POST', `storage/${storageId}/take`, { sheet_id: sheetId, quantity })).result;
}

// ---- research
export const research = (): Promise<ResearchState> => call('GET', 'research');
/** `choice` only for a node that asks for one (the server refuses a start without it). */
export async function researchStart(nodeKey: string, choice?: string): Promise<any> {
  const body: Record<string, string> = { node_key: nodeKey };
  if (choice !== undefined) body.choice = choice;
  return (await call('POST', 'research/start', body)).result;
}
export async function researchChoice(nodeKey: string, choice: string): Promise<any> {
  return (await call('POST', 'research/choice', { node_key: nodeKey, choice })).result;
}
