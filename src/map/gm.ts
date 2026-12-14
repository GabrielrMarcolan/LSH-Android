// Small pure helpers of the GM map screens. No game rule lives here: what a menu entry does, whether it is
// allowed and every refusal come from the server; these only group, filter and word what the server sent.
import type { MenuEntry } from '../api/gmMap';
import type { MapPlot } from '../api/map';

/** The prompt before a capture is posted. Only asked when LSH is on one side of the change (the server decides, and posts only then). */
export const ANNOUNCE_QUESTION = 'Post the capture to Discord?';
export const DELETE_QUESTION = (name: string): string => `Delete ${name}?`;
export const CLOSE_QUESTION = 'Close the operation?';
export const CHOOSE_WHO_ACTS = 'Choose who acts';
export const MAP_IMAGE_TOO_BIG = 'That image is too large (max 8 MB after compression).';
export const MAP_IMAGE_MAX_BYTES = 7 * 1024 * 1024 + 512 * 1024;
export const MAP_IMAGE_MAX_SIDE = 2400;
export const MAP_IMAGE_QUALITIES = [0.9, 0.8, 0.6, 0.4];

/** Whether the "Post the capture?" question is worth asking: the plot is LSH's before or becomes LSH's. */
export function captureMayApply(before: string | null | undefined, owner: string): boolean {
  const was = String(before ?? '').toUpperCase();
  const now = owner.toUpperCase();
  return was !== now && (was === 'LSH' || now === 'LSH');
}

/** FIND: plots whose name contains the text (case-insensitive), in name order. */
export function findPlots<T extends MapPlot>(plots: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return plots.filter((p) => String(p.name ?? '').toLowerCase().includes(q)).sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

/** The menu entries under their group heading, in the server's order (ungrouped entries have an empty heading). */
export function menuGroups(menu: MenuEntry[]): { group: string; entries: MenuEntry[] }[] {
  const out: { group: string; entries: MenuEntry[] }[] = [];
  for (const e of menu) {
    const group = e.group ?? '';
    const last = out[out.length - 1];
    if (last && last.group === group) last.entries.push(e);
    else out.push({ group, entries: [e] });
  }
  return out;
}

/** `action:conquer` -> `conquer`; null for other entries. */
export const actionCode = (key: string): string | null => (key.startsWith('action:') ? key.slice(7) : null);
export const ownerOfKey = (key: string): string | null => (key.startsWith('owner:') ? key.slice(6) : null);

export const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/** Toggles `id` in a checklist of ids. */
export const toggleId = (ids: number[], id: number): number[] => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

export function undoLabel(top: { what: string; name: string } | undefined): string {
  return top ? `UNDO: ${top.what} of ${top.name}` : 'UNDO';
}

/** A boundary being drawn: the points as map-space [x, y] pairs. */
export const addPoint = (points: number[][], p: { x: number; y: number }): number[][] => [...points, [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]];

