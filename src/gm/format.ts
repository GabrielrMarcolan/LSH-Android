// Texts and small helpers for the GM economy / catalog / research screens. Nothing here is a rule: prices come from
// the server's table, limits and refusals from the server; this only reads, joins words and builds the PC's questions.
import type { ArsenalCatalog, CatalogItem, ItemType, ItemValues } from '../api/gm';
import type { ResearchNode } from '../api/resources';

export const deleteItemQuestion = (name: string): string => `Delete '${name}'?`;
export const revokeQuestion = (name: string): string => `Remove ${name} and everything researched under it from this agent? No DATA is returned.`;
export const deleteTypeQuestion = (name: string): string => `Delete '${name}'?`;
export const typeResultText = (result: string): string => (result === 'retired' ? 'Item retired (it is in use).' : 'Item deleted.');

/** The PC's suggested price wording: "N RESOURCES" plus " + M DATA (permanent)" when there is DATA. */
export const suggestedPriceText = (p: [number, number]): string =>
  `${p[0]} RESOURCES${p[1] ? ` + ${p[1]} DATA (permanent)` : ''}`;

/** The server's suggested price for a branch and durability (null when the table has no such row). */
export function suggestedPrice(table: ArsenalCatalog['suggested_prices'], tier: number, durability: number): [number, number] | null {
  const row = table[String(tier)]?.[durability];
  return row ? [Number(row[0]), Number(row[1])] : null;
}

/** The arsenal form's starting values: the server's defaults (an existing item: its own fields). */
export function itemFormValues(defaults: Record<string, any>, item?: CatalogItem | null): ItemValues {
  const src: Record<string, any> = item ?? defaults;
  return {
    name: String(src.name ?? ''), description: String(src.description ?? ''), category: String(src.category ?? ''), tier: Number(src.tier ?? 1),
    active: !!src.active, resource_cost: Number(src.resource_cost ?? 0), data_cost: Number(src.data_cost ?? 0),
    durability_ops: Number(src.durability_ops ?? 0), uses: Number(src.uses ?? 0), icon: String(src.icon ?? ''),
    item_type_id: src.item_type_id === undefined || src.item_type_id === null ? null : Number(src.item_type_id),
  };
}

/** "0" -> the server's word for zero ("forever" / "no limit"), else the number with its suffix. */
export function amountText(value: number, spec: { zero: string; suffix: string }): string {
  return value === 0 ? spec.zero : `${value}${spec.suffix}`;
}

export const itemLine = (i: CatalogItem): string =>
  `${i.category}  ·  BRANCH ${i.tier}  ·  ${i.resource_cost} RESOURCES + ${i.data_cost} DATA${i.active ? '' : '  ·  INACTIVE'}`;

/** An empty field = no limit (null); anything else is sent as the number it reads (the server judges it). */
export function parseLimit(text: string): number | null | undefined {
  const t = text.trim();
  if (t === '') return null;
  return /^\d+$/.test(t) ? Number(t) : undefined;
}

/** A whole number typed by the GM; undefined when it is not one. */
export function parseWhole(text: string): number | undefined {
  const t = text.trim();
  return /^\d+$/.test(t) ? Number(t) : undefined;
}

/** A GRANT on a node that needs a choice asks it first (the options are the server's `choice_options`). */
export const grantNeedsAsk = (node: ResearchNode): boolean => !!node.needs_choice;
/** GRANT is offered on nodes not done yet; REVOKE on researched ones (the server decides what it accepts). */
export const canGrant = (node: ResearchNode): boolean => String(node.status).toUpperCase() !== 'DONE';
export const canRevoke = (node: ResearchNode): boolean => String(node.status).toUpperCase() === 'DONE';

/**
 * A re-read of the campaign settings keeps what the GM is typing: a field still equal to the value the server
 * last sent takes the new value; a field with unsaved typing keeps it.
 */
export function mergeSettings(
  typed: Record<string, string>, previous: { key: string; value: unknown }[], next: { key: string; value: unknown }[],
): Record<string, string> {
  const was = new Map(previous.map((r) => [r.key, String(r.value)]));
  const out: Record<string, string> = {};
  for (const r of next) {
    const fresh = String(r.value);
    out[r.key] = r.key in typed && typed[r.key] !== was.get(r.key) ? typed[r.key] : fresh;
  }
  return out;
}
