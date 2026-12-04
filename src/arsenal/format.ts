// Texts of the ARSENAL & RECURSOS screen, worded as the PC's RESOURCES page (qt_app._show_resources).
// Pure: every number and every lock reason is the server's; nothing here decides a rule.
import type { ArsenalItem, BuyResult, CartRow, FichaOption, HistoryRow, Totals } from '../api/resources';
import { formatTime } from '../chat/format';

const ROMAN: Record<number, string> = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V' };
const SEP = '  ·  ';

export const roman = (n: number): string => ROMAN[n] ?? String(n);
const whole = (v: unknown): number => Math.trunc(Number(v) || 0);
const plural = (n: number, word: string): string => `${n} ${word}${n !== 1 ? 'S' : ''}`;

/** PC `_price_text`: "R 18 · D 2", "R 18", "D 2" or "FREE". */
export function priceText(resources: unknown, data: unknown): string {
  const parts: string[] = [];
  if (whole(resources)) parts.push(`R ${whole(resources)}`);
  if (whole(data)) parts.push(`D ${whole(data)}`);
  return parts.join(' · ') || 'FREE';
}

/** PC `money_html(words=True)`: both balances, in words. */
export const moneyLine = (resources: unknown, data: unknown): string => `RESOURCES ${whole(resources)} · DATA ${whole(data)}`;

export const balanceLine = (grade: string, resources: unknown, data: unknown): string =>
  `CREDIT GRADE: ${grade} · ${moneyLine(resources, data)}`;

/** The server's `active` (true/false, or 1/0 from an older service); missing = active. */
export const isActive = (active: unknown): boolean => active === undefined || active === null || !!active;

const lasts = (ops: number): string => (ops ? `LASTS ${plural(ops, 'OPERATION')}` : 'PERMANENT');

/** The detail line under an arsenal item (PC order). `tier_cap` null/undefined = the server shows no limit. */
export function detailLine(item: ArsenalItem, _admin: boolean): string {
  const tier = whole(item.tier) || 1;
  const uses = whole(item.uses);
  const parts = [
    String(item.category || 'UTILIDADES').toUpperCase(),
    `GRADE ${item.required_grade}`,
    lasts(whole(item.durability_ops)),
    ...(uses ? [plural(uses, 'USE')] : []),
    ...(item.tier_cap !== null && item.tier_cap !== undefined ? [`YOU HAVE ${item.tier_used}/${item.tier_cap} OF TIER ${roman(tier)}`] : []),
    ...(isActive(item.active) ? [] : ['INACTIVE']),
    ...(item.locked ? [`LOCKED: ${item.locked}`] : []),
    ...(item.over_budget ? ['MORE THAN YOU HAVE'] : []),
  ];
  return parts.join(SEP);
}

export function cartDetail(row: CartRow): string {
  return [
    String(row.category || 'UTILIDADES').toUpperCase(),
    `${priceText(row.resource_cost, row.data_cost)} EACH`,
    lasts(whole(row.durability_ops)),
    ...(isActive(row.active) ? [] : ['NO LONGER SOLD']),
  ].join(SEP);
}

/** An arsenal row's title: tier, the PC's "★ NEW" badge when the server says so, the name. */
export const arsenalTitle = (item: ArsenalItem): string =>
  `${roman(whole(item.tier) || 1)}  ${item.is_new ? '★ NEW  ·  ' : ''}${item.name}`;

/** A cart row's price: the server's line total (unit × quantity, from cart_summary). */
export const cartLinePrice = (row: CartRow): string => priceText(row.line_resources, row.line_data);

/** The PC's warning under TOTAL when the cart costs more than the balance (the server's `cart_short`). */
export const NOT_ENOUGH = 'NOT ENOUGH: remove something before BUY';

/** BUY is off with an empty cart, a cart the server says is short, or a BUY already running. */
export const buyDisabled = (empty: boolean, short: boolean | undefined, busy: boolean): boolean => empty || !!short || busy;

export function cartTotalLine(total: Totals, haveR: unknown, haveD: unknown, empty = false): string {
  if (empty) return 'THE CART IS EMPTY: ADD items from the arsenal.';
  return `TOTAL  ${moneyLine(total.resources, total.data)}${SEP}you have ${whole(haveR)} · ${whole(haveD)}`;
}

export const buyLabel = (total: Totals, empty: boolean): string => (empty ? 'BUY' : `BUY (${priceText(total.resources, total.data)})`);

export const buyQuestion = (total: Totals, where: string): string =>
  `Pay (${priceText(total.resources, total.data)}) and put everything in ${where}?\n\nThe cart empties.`;

export const buyResultText = (r: BuyResult): string => `BOUGHT (${priceText(r.resources, r.data)}) → ${r.where}: ${r.items.join(', ')}`;

export function standardStatus(rows: CartRow[], total: Totals): string {
  if (!rows.length) return 'NO STANDARD LOADOUT SAVED';
  const count = rows.reduce((n, r) => n + whole(r.quantity), 0);
  const names = rows.map((r) => r.name + (whole(r.quantity) > 1 ? ` ×${r.quantity}` : '')).join(', ');
  return `STANDARD LOADOUT: ${count} ITEM(S) · ${priceText(total.resources, total.data)} FOR ALL OF IT: ${names}`;
}

export const saveStandardText = (count: unknown): string => `STANDARD LOADOUT SAVED // ${count} ITEM TYPE(S)`;

export function applyStandardText(r: { added?: number; owned?: number; skipped?: string[] } | null): string {
  const added = whole(r?.added);
  let text = added ? `STANDARD LOADOUT IN THE CART: ${added} ITEM(S)` : 'NOTHING MISSING FROM THE STANDARD LOADOUT';
  if (whole(r?.owned)) text += ` (${r!.owned} carried or in the cart already)`;
  if (r?.skipped?.length) text += ` // LEFT OUT: ${r.skipped[0]}`;
  return `${text}. BUY pays for it.`;
}

/** "YOU CARRY + CART, BY TIER (grade): RAMIFICAÇÃO I: used/cap" from the server's limits (GM: nothing). */
export function slotsLine(limits: Record<string, any>, admin: boolean): string {
  if (admin) return '';
  const grade = String(limits?.grade ?? '').toUpperCase();
  const caps: Record<string, number> = limits?.caps ?? {};
  const used: Record<string, number> = limits?.used ?? {};
  const keys = Object.keys(caps).sort((a, b) => Number(a) - Number(b));
  if (!keys.length) return `NO TIER LIMITS FOR ${grade}`;
  const slots = keys.filter((k) => caps[k] || used[k]).map((k) => `RAMIFICAÇÃO ${roman(Number(k))}: ${used[k] ?? 0}/${caps[k]}`);
  // (the PC prints the header even when no tier has a slot to show)
  return `YOU CARRY + CART, BY TIER (${grade}): ${slots.join(SEP)}`.trimEnd();
}

/** One economy ledger row: "-15 RESOURCES · reason · 10:20" (device-local time, as the chat: HH:MM today,
 *  else DD/MM HH:MM; rows carry their writer's UTC offset). */
export function historyLine(row: HistoryRow, now: Date = new Date()): string {
  const amount = whole(row.amount);
  const when = formatTime(row.created_at ? String(row.created_at) : '', now);
  return [`${amount > 0 ? '+' : ''}${amount} ${row.currency ?? ''}`.trim(), row.reason, ...(when ? [when] : [])].join(' · ');
}

/** BUY FOR choices: the player's fichas in the server's order (★ main first), then the STORAGE (id 0). */
export function buyForOptions(fichas: FichaOption[]): { id: number; label: string }[] {
  return [
    ...fichas.map((f) => ({ id: f.id, label: `${f.main ? '★ ' : ''}${f.name}'s INVENTÁRIO` })),
    { id: 0, label: 'MY STORAGE' },
  ];
}

// (moved to ../ui/feedback with the Toast; kept here for the arsenal's callers)
export { feedback } from '../ui/feedback';
