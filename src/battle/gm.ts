// What the GM's battle screens show, from what the PC sends. Pure: no rule lives here (the server decides what a
// tap does and refuses what is not allowed); only labels and which control is on, as the PC's BATTLE page.
import type { Brush, SessionRow } from '../api/gmBattle';
import { tileColor } from './format';

export const END_QUESTION = 'End this battle?';
export const DELETE_QUESTION = 'Delete this battle session and all its pins?';
export const OPACITY_RANGE = { min: 10, max: 100 };
export const OPACITY_STEP = 10;

/** The session selector's line, as the PC: "title  //  STATUS  //  ROUND n" (ROLLING while the round is 0). */
export function sessionLabel(row: Pick<SessionRow, 'title' | 'status' | 'battle_round'>): string {
  let label = `${row.title}  //  ${row.status}`;
  if (row.status === 'BATTLE') label += row.battle_round ? `  //  ROUND ${row.battle_round}` : '  //  ROLLING';
  return label;
}
export const sizeLabel = (row: Pick<SessionRow, 'grid_cols' | 'grid_rows'>): string => `${row.grid_cols} x ${row.grid_rows}`;

/** The session's phase from the server state (SETUP / ROLLING / BATTLE); '' while nothing is loaded. */
export const phaseOf = (state: { session?: { phase?: string } } | null): string => state?.session?.phase ?? '';

/** Which session buttons are on (the PC's rule, by phase): START in SETUP, ROLL MISSING while rolling, NEXT TURN in battle, END after SETUP. */
export function sessionButtons(phase: string): { start: boolean; missing: boolean; next: boolean; end: boolean } {
  return { start: phase === 'SETUP', missing: phase === 'ROLLING', next: phase === 'BATTLE', end: phase !== '' && phase !== 'SETUP' };
}

/** Brushes that paint one tile per tap (not MOVE PINS, PLACE DOOR or the fog brushes, which have their own modes). */
export function paintBrushes(brushes: Brush[]): Brush[] {
  return brushes.filter((b) => b.key !== null && b.key !== 'PLACE_DOOR' && b.key !== 'FOG_REVEAL' && b.key !== 'FOG_COVER');
}
export const brushColor = (brush: Brush, terrains: { name: string; color: string }[]): string =>
  brush.key === 'FLOOR' ? '#0f1a14' : tileColor(String(brush.key), terrains);

/** The pin standing on a cell (the topmost / first), or null. */
export function pinAt(pins: { id: number; grid_x: number; grid_y: number }[], x: number, y: number): any | null {
  return pins.find((p) => Number(p.grid_x) === x && Number(p.grid_y) === y) ?? null;
}
export const isDoor = (tiles: Record<string, string>, x: number, y: number): boolean => {
  const t = tiles[`${x},${y}`];
  return t === 'DOOR' || t === 'DOOR_OPEN';
};

export type TapAction = { kind: 'select'; pin: number } | { kind: 'move'; pin: number; x: number; y: number } | { kind: 'door'; x: number; y: number } | { kind: 'clear' };
/** SELECT mode: tap a pin selects it; tap an empty cell with a pin selected moves it there; tap a door with nothing selected opens / closes it. The server decides whether it is allowed. */
export function selectTap(
  state: { pins: any[]; session: { tiles?: Record<string, string> } }, selected: number | null, x: number, y: number,
): TapAction {
  const there = pinAt(state.pins, x, y);
  if (there) return { kind: 'select', pin: Number(there.id) };
  if (selected !== null) return { kind: 'move', pin: selected, x, y };
  if (isDoor(state.session.tiles ?? {}, x, y)) return { kind: 'door', x, y };
  return { kind: 'clear' };
}

/** Whole number from a text field, or null. */
export function wholeOf(text: string): number | null {
  const t = text.trim();
  return /^-?\d+$/.test(t) ? Number(t) : null;
}
export const clampTo = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));

// Background re-encoding: the PC scales the longest side to 1800 and saves JPEG 82; the server refuses over 3 MB decoded.
export const BG_MAX_SIDE = 1800;
export const BG_QUALITIES = [0.82, 0.6, 0.4];
export const BG_MAX_BYTES = 3 * 1024 * 1024;
export const BG_TOO_BIG = 'That image is too large (max 3 MB after compression).';
export const base64Bytes = (b64: string): number => Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
export function bgBox(width: number, height: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= BG_MAX_SIDE) return { width, height };
  const k = BG_MAX_SIDE / longest;
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}
