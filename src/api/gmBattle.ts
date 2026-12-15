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
  session_form?: SessionForm;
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
  await call('PUT', `${sid}`, values);
}
export async function deleteSession(sid: number): Promise<void> {
  await call('DELETE', `${sid}`);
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

// ------------------------------------------------------------------ pins
export type PinFormSheet = { id: number; name: string; owner_name: string | null; label: string; vida: number; owner_user_id: number | null };
export type NumRange = { min: number; max: number; default: number };
export type PinForm = {
  kinds: string[]; default_kind: string;
  users: { id: number; name: string }[]; sheets: PinFormSheet[];
  max_hp: NumRange; preset: NumRange & { zero_text: string }; copies: NumRange & { tip: string };
  enables: Record<string, { preset: boolean; player: boolean; copies: boolean }>;
  ficha_rule: { sets_max_hp: boolean; disables_max_hp: boolean; disables_copies: boolean; fills_empty_name: boolean; owner_makes_player: boolean };
  labels: Record<string, string>;
};
export type AddPinValues = {
  kind: string; name: string; sheet_id: number | null; copies: number; max_hp: number; preset_initiative: number; user_id: number | null; hidden: boolean;
};
export type MenuItem = {
  key: string | null; label: string; args: Record<string, any>; enabled: boolean; busy: string;
  items?: MenuItem[]; separator?: boolean; tip?: string;
};
/** Only the fields the GM touched (an omitted one keeps the stored value, read inside the save on the PC). */
export type PinEdit = { hp?: number; max_hp?: number; preset_initiative?: number; hidden?: boolean; sheet_id?: number | null; move_speed?: number };
export type ConditionAdd = { name: string; rounds?: number | null; by?: number; origem?: string };

export function pinForm(sid: number): Promise<PinForm> { return call('GET', `${sid}/pins/form`); }
export async function addPins(sid: number, values: AddPinValues): Promise<number[]> {
  return (await call('POST', `${sid}/pins`, values)).ids;
}
export async function pinMenu(pid: number, cell?: [number, number], selected?: number | null): Promise<MenuItem[]> {
  const q: string[] = [];
  if (cell) q.push(`cell=${cell[0]},${cell[1]}`);
  if (selected !== undefined && selected !== null) q.push(`selected=${selected}`);
  return (await call('GET', `pins/${pid}/menu${q.length ? `?${q.join('&')}` : ''}`)).items;
}
export async function pinAction(pid: number, key: string, args: Record<string, any>): Promise<any> {
  return (await call('POST', `pins/${pid}/action`, { key, args }))?.result ?? null;
}
export function editPin(pid: number, sent: PinEdit): Promise<{ changes: Record<string, any>; move_speed: number | null }> {
  return call('PUT', `pins/${pid}`, sent);
}
export async function deletePin(pid: number): Promise<void> { await call('DELETE', `pins/${pid}`); }
export async function adjustHp(pid: number, delta: number): Promise<any> { return (await call('POST', `pins/${pid}/hp`, { delta }))?.result ?? null; }
export async function adjustVitals(pid: number, vida: number, fv: number): Promise<any> {
  return (await call('POST', `pins/${pid}/vitals`, { vida, fv }))?.result ?? null;
}
export async function addCondition(pid: number, body: ConditionAdd): Promise<any> { return (await call('POST', `pins/${pid}/conditions`, body))?.result ?? null; }
export async function removeCondition(pid: number, name: string): Promise<any> {
  return (await call('DELETE', `pins/${pid}/conditions/${encodeURIComponent(name)}`))?.result ?? null;
}
export function rollSave(pid: number, condition: string): Promise<{ passed: boolean; message: string }> { return call('POST', `pins/${pid}/save`, { condition }); }
export function pinRoll(pid: number, key: string): Promise<any> { return call('POST', `pins/${pid}/roll`, { key }); }
export function pinAttack(pid: number, key: string, aim: [number, number] | null, target: number | null): Promise<any> {
  const body: Record<string, unknown> = { key };
  if (aim) body.aim = { x: aim[0], y: aim[1] };
  if (target !== null) body.target_pin_id = target;
  return call('POST', `pins/${pid}/attack`, body);
}
/** The aim preview of `key` for a pin (`npc:N` = the pin's saved attack N); `aim` null = the cells that can be aimed at. */
export function preview(sid: number, pin: number, key: string, aim?: [number, number] | null): Promise<any> {
  return call('GET', `${sid}/preview?pin=${pin}&key=${encodeURIComponent(key)}${aim ? `&x=${aim[0]}&y=${aim[1]}` : ''}`);
}

// ------------------------------------------------------------------ NPC attacks
export type AttackRow = { index: number; name: string; text: string; tip: string; shape_text: string | null; enabled: boolean };
export type AttackForm = {
  name: { label: string; max: number; placeholder: string };
  acerto: { label: string; placeholder: string; tip: string };
  dano: { label: string; placeholder: string };
  categoria: { label: string; default: string; choices: { key: string; label: string }[]; tip: string };
  ataque: { label: string; single: string };
  condicao: { label: string; placeholder: string; tip: string };
  max_attacks: number;
};
export type AttackList = { attacks: AttackRow[]; form: AttackForm; live: boolean; empty_text: string };
/** `ataque`: the shape spec; null clears it; omitted keeps the stored one. */
export type AttackEntry = { name: string; acerto: string; dano: string; categoria: string; on_hit: string; ataque?: Record<string, any> | null };

export function attacks(pid: number): Promise<AttackList> { return call('GET', `pins/${pid}/attacks`); }
export async function addAttack(pid: number, entry: AttackEntry): Promise<any[]> { return (await call('POST', `pins/${pid}/attacks`, { entry })).attacks; }
export async function editAttack(pid: number, index: number, entry: AttackEntry, expectedName: string, copy: boolean): Promise<any[]> {
  const body: Record<string, unknown> = { entry, expected_name: expectedName };
  if (copy) body.copy = true;
  return (await call('PUT', `pins/${pid}/attacks/${index}`, body)).attacks;
}
export async function deleteAttack(pid: number, index: number, name: string): Promise<void> {
  await call('DELETE', `pins/${pid}/attacks/${index}?name=${encodeURIComponent(name)}`);
}
export function fireAttack(pid: number, index: number, expectedName: string, aim: [number, number] | null, target: number | null): Promise<{ result: any; message: string }> {
  const body: Record<string, unknown> = { expected_name: expectedName };
  if (aim) body.aim = { x: aim[0], y: aim[1] };
  if (target !== null) body.target_pin_id = target;
  return call('POST', `pins/${pid}/attacks/${index}/fire`, body);
}

// ------------------------------------------------------------------ requests
export type PickerOption = { key: string; label: string };
export type Picker = {
  options: PickerOption[]; dice: string[]; takes_amount: boolean; shows_amount: boolean;
  perks: { key: string; name: string; label: string; tip: string }[]; perk_enabled: Record<string, string[]>;
  dice_tip: string; amount_tip: string; amount_suffix: string;
};
export type RequestRow = {
  id: number; kind: string; lines: string[]; amount: number; amount_editable: boolean; accept_label: string; deny_label: string;
  picker: Picker | null; bulk: boolean;
};
export type ResolveBody = { accept: boolean; amount?: number; choice?: string; dice?: string; counter_amount?: number; perks?: string[] };
export async function resolveRequest(rid: number, body: ResolveBody): Promise<any> { return (await call('POST', `requests/${rid}/resolve`, body))?.result ?? null; }
export function resolveAll(ids: number[], accept: boolean, amounts: Record<string, number | null>): Promise<{ done: number[]; skipped: number[] }> {
  return call('POST', 'requests/resolve-all', { ids, accept, amounts });
}

// ------------------------------------------------------------------ terrain and condition types
export type TerrainForm = { title: string; intro: string; name: { max: number; placeholder: string }; color: { default: string; title: string }; tips: Record<string, string> };
export type TerrainType = { id: number; name: string; color: string };
export function terrainTypes(): Promise<{ types: TerrainType[]; form: TerrainForm }> { return call('GET', 'terrain-types'); }
export async function saveTerrain(id: number | null, values: { name?: string; color?: string }): Promise<number> {
  return (await call(id === null ? 'POST' : 'PUT', id === null ? 'terrain-types' : `terrain-types/${id}`, values)).id;
}
export async function deleteTerrain(id: number): Promise<void> { await call('DELETE', `terrain-types/${id}`); }

export type CondField = {
  key: string; type: 'text' | 'choice' | 'int' | 'bool'; label: string; max?: number; placeholder?: string; default?: any;
  choices?: { key: string; label: string }[]; min?: number; zero_text?: string; suffix?: string; prefix?: string; text?: string;
  tip?: string; editable?: boolean; enabled_by?: string;
};
export type CondValues = Record<string, any>;
export type ConditionType = { id: number; name: string; summary: string; values: CondValues; config?: any };
export type ConditionTypes = { types: ConditionType[]; form: { title: string; fields: CondField[] }; defaults: CondValues };
export function conditionTypes(): Promise<ConditionTypes> { return call('GET', 'condition-types'); }
/** `values` = the form field keys (not the name); on an edit only the touched ones (the server keeps the rest). */
export async function saveConditionType(id: number | null, body: { name?: string; values?: CondValues }): Promise<number> {
  return (await call(id === null ? 'POST' : 'PUT', id === null ? 'condition-types' : `condition-types/${id}`, body)).id;
}
export async function deleteConditionType(id: number): Promise<void> { await call('DELETE', `condition-types/${id}`); }
