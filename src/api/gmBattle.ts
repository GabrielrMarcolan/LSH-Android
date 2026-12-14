// Typed calls to the GM battle endpoints of the phone service (admin only: the server refuses anyone else with
// the PC's text). No rule lives here: the board, the brushes, the forms and every refusal come from the PC.
import { authed, LshError } from './client';
import { messages as texts } from './messages';
import { useSession } from '../store/session';
import type { BattleState, TokenPicture } from './battle';

export type SessionRow = {
  id: number; title: string; status: string; battle_round: number | null; grid_cols: number; grid_rows: number;
  updated_at?: string; operation_id?: number | null;
};
export type NumField = { label: string; min: number; max: number; default: number; value: number };
export type SessionForm = { name: { label: string; max: number; placeholder: string; value: string }; cols: NumField; rows: NumField };
export type Brush = { key: string | null; label: string; tip: string };
export type DoorForm = {
  sizes: number[]; default_size: number; size_prefix: string; size_suffix: string; size_tip: string;
  orientations: { key: boolean; label: string }[]; orientation_tip: string;
};
export type FogItem = { key: string; label: string; busy?: string };
export type GmBoard = {
  version?: string;
  unchanged?: boolean;
  state?: BattleState;
  tokens?: Record<string, TokenPicture>;
  terrain_types?: { id: number; name: string; color: string }[];
  condition_choices?: { name: string; rounds: number | null; summary: string; tip: string; custom: boolean }[];
  brushes?: Brush[];
  door_form?: DoorForm;
  fog_menu?: FogItem[];
  requests?: any[];
  bulk?: { enabled: boolean; accept_label: string; deny_label: string };
};
export type Background = { image_b64: string; opacity: number };
export type SessionAction = 'start' | 'next' | 'roll-missing' | 'end';

function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, timeoutMs?: number): Promise<any> {
  const cur = useSession.getState().current;
  if (!cur) return Promise.reject(new LshError('unauthorized', texts.unauthorized));
  return authed(cur.game, cur.token, method, `gm/battle/${path}`, body, timeoutMs);
}

export async function sessions(): Promise<{ sessions: SessionRow[]; form: SessionForm }> {
  return call('GET', 'sessions');
}
export async function createSession(title: string, cols: number, rows: number): Promise<number> {
  return (await call('POST', 'sessions', { title, cols, rows })).id;
}
/** Only the fields the GM touched: an omitted one keeps the stored value (read inside the save on the PC). */
export async function updateSession(sid: number, values: { title?: string; cols?: number; rows?: number }): Promise<void> {
  await call('PUT', `sessions/${sid}`, values);
}
export async function deleteSession(sid: number): Promise<void> {
  await call('DELETE', `sessions/${sid}`);
}
export async function sessionAction(sid: number, action: SessionAction): Promise<any> {
  return (await call('POST', `${sid}/${action}`, {}))?.result ?? null;
}

/** `version` = the change token on screen ('' = none); `known` = "sheet:version,..." of the pictures the phone has. */
export function board(sid: number, version: string, known: string): Promise<GmBoard> {
  const q: string[] = [];
  if (version) q.push(`version=${encodeURIComponent(version)}`);
  if (known) q.push(`known=${encodeURIComponent(known)}`);
  return call('GET', q.length ? `${sid}?${q.join('&')}` : `${sid}`);
}
export async function background(sid: number): Promise<Background | null> {
  return (await call('GET', `${sid}/background`)) ?? null;
}

export async function paint(sid: number, cells: [number, number][], tile: string): Promise<{ skipped: number[][]; message: string | null }> {
  return call('POST', `${sid}/tiles`, { cells, tile });
}
export async function fogKey(sid: number, key: string): Promise<any> {
  return (await call('POST', `${sid}/fog`, { key }))?.result ?? null;
}
export async function fogCells(sid: number, cells: [number, number][], reveal: boolean): Promise<any> {
  return (await call('POST', `${sid}/fog`, { cells, reveal }))?.result ?? null;
}
export async function placeDoor(sid: number, x: number, y: number, size: number, vertical: boolean): Promise<any> {
  return (await call('POST', `${sid}/doors`, { x, y, size, vertical }))?.result ?? null;
}
export async function toggleDoor(sid: number, x: number, y: number): Promise<any> {
  return (await call('POST', `${sid}/doors/toggle`, { x, y }))?.result ?? null;
}
/** An empty image removes the background. Big body: the upload gets a longer timeout. */
export async function setBackground(sid: number, imageB64: string, opacity?: number): Promise<void> {
  const body: Record<string, unknown> = { image_b64: imageB64 };
  if (opacity !== undefined) body.opacity = opacity;
  await call('PUT', `${sid}/background`, body, 60000);
}
export async function setOpacity(sid: number, opacity: number): Promise<void> {
  await call('PUT', `${sid}/background/opacity`, { opacity });
}

export async function movePin(pid: number, x: number, y: number): Promise<any> {
  return (await call('POST', `pins/${pid}/move`, { x, y }))?.result ?? null;
}
