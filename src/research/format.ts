// Texts and grouping for the PESQUISA screen, mirroring the PC (qt_research.py / qt_app._research_page).
// Nothing here decides availability: the status, the reason and the choices come from the server.
import type { ResearchNode, ResearchState } from '../api/resources';

// Copied from qt_research.TREE_COLORS / FALLBACK_TREE_COLOR / ACTIVE_COLOR / WARN_COLOR.
export const TREE_COLORS: Record<string, string> = { bio: '#54f5a1', pod: '#c58cff', bsh: '#ff8a5c', neu: '#5fd4ff', cel: '#ff6fae' };
export const FALLBACK_TREE_COLOR = '#9fb3a8';
export const ACTIVE_COLOR = '#ffd54a';
export const WARN_COLOR = '#ff5c6a';
export const treeColor = (tree: string): string => TREE_COLORS[tree] ?? FALLBACK_TREE_COLOR;

const ROMAN: Record<number, string> = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI' };
export const tierLabel = (tier: number): string => ROMAN[tier] ?? String(tier);

// qt_app ATTRIBUTE_LABELS (display only)
const ATTRIBUTE_LABELS: Record<string, string> = { vigor: 'VIGOR', tecnica: 'TÉCNICA', mente: 'MENTE', nucleo: 'NÚCLEO' };
export const attributeLabel = (key: string): string => ATTRIBUTE_LABELS[key] ?? '';

export const RESEARCH_HINT = "Spend DATA to research a node: it needs the one before it and it is done at once. "
  + "Tier IV capstones also cost 1 point of an attribute from your main ficha (★).";
export const NO_POWER_TEXT = "Your main ficha (★) has no PODER die yet: on the FICHAS page, set a die's TYPE to PODER first.";

/** "4 DATA + 1 VIGOR" (or "2 DATA"). */
export function costLine(node: ResearchNode): string {
  const label = attributeLabel(String(node.attr_cost || ''));
  return `${Number(node.data_cost)} DATA` + (label ? ` + 1 ${label}` : '');
}

/** The status word on a node card: the server's reason when it cannot start. */
export function statusLine(node: ResearchNode): string {
  const s = String(node.status || '').toUpperCase();
  if (s === 'DONE') return 'RESEARCHED';
  if (s === 'ACTIVE') return node.ops_left != null ? `IN THE LAB · ${node.ops_left} OPS LEFT` : 'IN THE LAB';
  if (s === 'LOCKED') return node.reason ? String(node.reason) : 'LOCKED';
  return node.reason ? String(node.reason) : 'READY';
}

/** READY = the server has no reason against starting it. */
export const isReady = (node: ResearchNode): boolean => String(node.status).toUpperCase() === 'OPEN' && !node.reason;

export type Option = { value: string; label: string };
export const needsChoice = (node: ResearchNode): string | null => (node.needs_choice ? String(node.needs_choice) : null);
export const choiceOptions = (node: ResearchNode): Option[] => (Array.isArray(node.choice_options) ? node.choice_options : []);
export const choiceLabel = (node: ResearchNode): string => {
  const o = choiceOptions(node).find((x) => x.value === node.choice);
  return o ? o.label : String(node.choice || '');
};
/** PC "PICK THE POWER": a researched power node whose power was never picked. */
export const canPickPower = (node: ResearchNode): boolean =>
  String(node.status).toUpperCase() === 'DONE' && needsChoice(node) === 'poder' && !node.choice;

export const choiceQuestion = (node: ResearchNode): string =>
  needsChoice(node) === 'poder' ? 'Which power gets +2 damage and +1 range?' : 'Which attribute (its limit and value go up 1)?';

/** The PC's "Unlock research" confirmation, with the attribute loss read from the server's ficha view. */
export function confirmText(node: ResearchNode, ficha: ResearchState['ficha']): string {
  const attr = String(node.attr_cost || '');
  const label = attributeLabel(attr);
  let paid = '';
  if (label && ficha) {
    const have = Number((ficha.atributos as any)?.[attr] ?? 0);
    paid = `\n\nYour main ficha ${ficha.name ?? ''} loses 1 ${label} (${have} → ${Math.max(0, have - 1)}). You can raise it again later.`;
  }
  return `Spend ${costLine(node)} on ${node.name}?\n\nIt is done at once.${paid}`;
}

export const startedText = (node: ResearchNode, status: unknown): string =>
  status === 'DONE' ? `RESEARCH COMPLETE // ${node.name}` : `RESEARCH STARTED // ${node.name}`;

/** "DATA 12 · IN THE LAB: X · 5/75 DONE" */
export function topLine(state: ResearchState): string {
  return `DATA ${state.data} · ${state.active ? `IN THE LAB: ${state.active.name}` : 'LAB FREE'} · ${state.done}/${state.total} DONE`;
}

export type TreeGroup = { tree: string; title: string; color: string; nodes: ResearchNode[] };
/** Trees in the order the server lists them, nodes by position; the title is the tree's root node. */
export function groupTrees(nodes: ResearchNode[]): TreeGroup[] {
  const order: string[] = [];
  const by: Record<string, ResearchNode[]> = {};
  for (const n of nodes) {
    const t = String(n.tree);
    if (!by[t]) { by[t] = []; order.push(t); }
    by[t].push(n);
  }
  return order.map((t) => {
    const list = by[t].slice().sort((a, b) => Number(a.position) - Number(b.position));
    const root = list.find((n) => !n.parent_key) ?? list[0];
    return { tree: t, title: String(root.name).toUpperCase(), color: treeColor(t), nodes: list };
  });
}
