// Texts and button rules of the INVENTÁRIO / STORAGE, worded as the PC (qt_inventory.InventoryPanel and
// qt_app's STORAGE tab). Pure: what a row can do comes from the fields the server sends (slot, kind,
// spec.cargas, research_*); nothing here invents a rule, and the server still refuses what is not allowed.
import type { InventoryRow, Storage, StorageRow } from '../api/resources';

const SEP = ' · ';
const whole = (v: unknown): number => Math.trunc(Number(v) || 0);

/** PC "ITEM" + "QTY": "Kit  ×2". */
export const itemTitle = (row: { name: string; quantity: number }): string =>
  row.name + (whole(row.quantity) > 1 ? `  ×${whole(row.quantity)}` : '');

export const kindLabel = (row: { kind_label?: string; kind?: string; [extra: string]: any }): string => String(row.kind_label || row.kind || '');

/** PC "STATE": "✔ EQUIPPED · loaded: Denso · retired · 2 uses left". */
export function stateText(row: InventoryRow): string {
  const parts: string[] = [];
  if (row.equipped) parts.push('✔ EQUIPPED');
  if (row.load) parts.push(`loaded: ${row.load}`);
  if (row.active === false) parts.push('retired');
  if (row.life) parts.push(String(row.life));
  return parts.join(SEP);
}

/** PC "WHAT IT DOES". */
export const effectText = (row: InventoryRow): string => String(row.effect ?? row.text ?? '');

export type RowButtons = {
  /** The item has a slot: EQUIP / TAKE OFF. */
  equip: boolean;
  equipLabel: 'EQUIP' | 'TAKE OFF';
  /** Consumables only. */
  use: boolean;
  /** The names of the item's loads (spec.cargas); empty = no LOAD. */
  loads: string[];
  /** What the load costs to change, if the spec says (spec.troca). */
  swapCost: string;
  /** The item is worth RESOURCES / DATA to research. */
  donate: boolean;
};

export function rowButtons(row: InventoryRow): RowButtons {
  const spec = (row.spec ?? {}) as { cargas?: { nome?: string }[]; troca?: string };
  const loads = (spec.cargas ?? []).map((c) => String(c?.nome ?? '')).filter(Boolean);
  return {
    equip: !!row.slot,
    equipLabel: row.equipped ? 'TAKE OFF' : 'EQUIP',
    use: row.kind === 'CONSUMIVEL',
    loads,
    swapCost: spec.troca ? String(spec.troca) : '',
    donate: !!(row.research_resources || row.research_data),
  };
}

/** The load picked at first: the one the item holds now, else the first. */
export const initialLoad = (row: InventoryRow, loads: string[]): string => (row.load && loads.includes(row.load) ? String(row.load) : loads[0] ?? '');

/** PC: LOAD does nothing when the picked load is the current one. */
export const canChangeLoad = (row: InventoryRow, picked: string): boolean => !!picked && picked !== row.load;

export const loadQuestion = (name: string, load: string, swap: string): string => `Load ${name} with ${load}? It costs ${swap} now.`;
export const useQuestion = (name: string): string => `Use ${name}? One unit is spent.`;
export const donateQuestion = (name: string): string => `Give ${name} to research? It leaves the inventory.`;

/** PC tooltip: "Give it to research: 3 RESOURCES + 1 DATA each". */
export function donateWorth(row: InventoryRow): string {
  const worth = [
    row.research_resources ? `${row.research_resources} RESOURCES` : '',
    row.research_data ? `${row.research_data} DATA` : '',
  ].filter(Boolean).join(' + ');
  return worth ? `Give it to research: ${worth} each` : 'Worth nothing to research (the GM sets it)';
}

/** PC note under the table. */
export function inventoryNote(items: InventoryRow[], account: { display_name: string } | null | undefined): string {
  if (!items.length) return 'Empty: the GM gives items (mission loot).';
  return account ? `Research pays ${account.display_name}.` : 'No player account is linked to this ficha: GIVE TO RESEARCH needs one.';
}

export const donateResultText = (name: string, r: { resources?: number; data?: number; account?: string }): string =>
  `${name} given to research: ${[r.resources ? `+${r.resources} RESOURCES` : '', r.data ? `+${r.data} DATA` : ''].filter(Boolean).join(' ')} for ${r.account}`;

/** The text of a result that is not already a sentence (equip answers true / false). */
export const resultText = (r: unknown): string => (typeof r === 'string' ? r : '');

// ---- quantity (QInputDialog.getInt(…, 1, 1, quantity))
/** More than one in the stack = ask how many; one = no question. */
export const needsQuantity = (row: { quantity: number }): boolean => whole(row.quantity) > 1;
export const quantityQuestion = (name: string, verb: string): string => `How many ${name}${verb ? ` to ${verb}` : ''}?`;
/** A whole number from 1 to the row's quantity, else null. */
export function parseQuantity(text: string, max: number): number | null {
  const t = text.trim();
  if (!/^\d{1,9}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= Math.max(1, whole(max)) ? n : null;
}

// ---- STORAGE
export const STORAGE_HINT = 'Put items away between operations: in MY STORAGE they\'re safe and don\'t wear out; the SHARED STORAGE is everyone\'s (anyone takes, anyone gives). Not in the middle of a battle.';
export const STORAGE_EMPTY = {
  mine: '(empty: MINE puts an item here)',
  shared: '(empty: anyone can SHARE an item)',
} as const;
export const storageHeading = (sheetName: string): string => (sheetName ? `IN ${sheetName.toUpperCase()}'S INVENTÁRIO` : 'NO FICHA LINKED (PREFERENCES > LINK DISCORD)');

/** PC `_storage_title`: "Kit  ×2  (equipped)". */
export const storageTitle = (row: StorageRow): string =>
  row.name + (whole(row.quantity || 1) > 1 ? `  ×${row.quantity}` : '') + (row.equipped ? '  (equipped)' : '');

/** PC `_storage_details`: kind | life | loaded: X (+ "FROM added_by" in the shared one). */
export function storageDetails(row: StorageRow, shared = false): string {
  const parts = [kindLabel(row)];
  if (row.life) parts.push(String(row.life));
  const load = row.state && typeof row.state === 'object' ? (row.state as { carga?: string }).carga : '';
  if (load) parts.push(`loaded: ${load}`);
  let text = parts.filter(Boolean).join('  |  ');
  if (shared && row.added_by) text += `  |  FROM ${row.added_by}`;
  return text;
}

/** TAKE needs a ficha to put it in. */
export type FichaChoice = { id: number; name: string; main: boolean };
export const fichaLabel = (f: FichaChoice): string => (f.main ? '★ ' : '') + f.name;
/** The fichas TAKE can put items in, as the server lists them with the STORAGE (the PC's picker: the
 *  player's own, ★ main first; the GM every ficha by name). null = not loaded yet (show LOADING). */
export function storageFichas(storage: Storage | null | undefined): FichaChoice[] | null {
  const list = storage?.fichas;
  if (!Array.isArray(list)) return null;
  return list.map((f) => ({ id: f.id, name: f.name, main: !!f.main }));
}
export const pickedFicha = (fichas: FichaChoice[], picked: number | null): FichaChoice | null => fichas.find((f) => f.id === picked) ?? fichas[0] ?? null;
