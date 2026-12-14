// Typed calls to the BATTLE endpoints of the phone service (player side). No game rule lives here: the state,
// the move reach and the attack preview are exactly what the server gives this player; a refusal is 403
// forbidden / 400 invalid with a player-facing message. GM battle tools stay on the PC.
import { authed, LshError } from './client';
import { messages as texts } from './messages';
import { useSession } from '../store/session';

/** Loose on purpose: only the fields the screen reads are typed (the server's `session_state`). */
export type BattleState = {
  session: { id: number; grid_cols: number; grid_rows: number; phase: string; status: string; turn_pin_id: number | null;
    tiles: Record<string, string>; fog: { on: boolean; revealed: string[] }; effects: any[]; log: string[];
    terrains?: { name: string; color: string }[]; battle_round?: number; title?: string; [extra: string]: any };
  pins: any[];
  order: number[];
  reactions: any[];
  requests: any[];
  [extra: string]: any;
};
export type TokenPicture = { version: number; image: string };
/** `battle: null` = no live battle; `unchanged` = the phone's `version` is current (no state, no pending). */
export type BattleAnswer = {
  battle: { id: number; title: string } | null;
  unchanged?: boolean;
  version?: string;
  state?: BattleState;
  pending?: { reactions: any[]; requests: any[] };
  tokens?: Record<string, TokenPicture>;
  terrain_types?: { id: number; name: string; color: string }[];
};
export type Reach = { pin_id: number; origin: number[]; cells: number[][]; budget: number; speed: number; on_turn: boolean; movable: boolean; shown: boolean; blocked: number[][] };
export type Preview = { pin_id: number | null; ability: any; valid: number[][]; blocked: number[][]; fire: number[][]; aim: number[] | null; shot: any; can_fire: boolean; reason: string; target: number | null };
export type PerkOption = { key: string; name: string; effect: string; limit: string; left: number | null; [extra: string]: any };

function call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<any> {
  const cur = useSession.getState().current;
  if (!cur) return Promise.reject(new LshError('unauthorized', texts.unauthorized));
  return authed(cur.game, cur.token, method, path, body);
}

/** `version`: the change token the phone shows ('' = none); `known`: "sheet:version,..." of the pictures it has. */
export function battle(version: string, known: string): Promise<BattleAnswer> {
  const q: string[] = [];
  if (version) q.push(`version=${encodeURIComponent(version)}`);
  if (known) q.push(`known=${encodeURIComponent(known)}`);
  return call('GET', q.length ? `battle?${q.join('&')}` : 'battle');
}
/** The background picture of the viewer's live battle (null: none). A 400 says there is no live battle for the viewer. */
export async function background(): Promise<{ image_b64: string; opacity: number } | null> {
  return (await call('GET', 'battle/background'))?.background ?? null;
}
export const reach = (pin: number): Promise<Reach> => call('GET', `battle/reach?pin=${pin}`);
export function preview(pin: number, key: string, aim?: [number, number] | null): Promise<Preview> {
  const q = `pin=${pin}&key=${encodeURIComponent(key)}` + (aim ? `&x=${aim[0]}&y=${aim[1]}` : '');
  return call('GET', `battle/preview?${q}`);
}
export const move = (pin: number, x: number, y: number): Promise<any> => call('POST', 'battle/move', { pin_id: pin, x, y });
export function attack(pin: number, key: string, aim: [number, number] | null, target: number | null): Promise<any> {
  const body: Record<string, unknown> = { pin_id: pin, key };
  if (aim) body.aim = { x: aim[0], y: aim[1] };
  if (target !== null) body.target_pin_id = target;
  return call('POST', 'battle/attack', body);
}
export const dash = (pin: number): Promise<any> => call('POST', 'battle/dash', { pin_id: pin });
export function react(requestId: number, reaction: string, counterKey?: string | null, perks: string[] = []): Promise<any> {
  const body: Record<string, unknown> = { request_id: requestId, reaction, perks };
  if (counterKey) body.counter_key = counterKey;
  return call('POST', 'battle/react', body);
}
export const initiative = (pin: number): Promise<any> => call('POST', 'battle/initiative', { pin_id: pin });
export const save = (pin: number, condition: string): Promise<any> => call('POST', 'battle/save', { pin_id: pin, condition });
export const roll = (pin: number, key: string): Promise<any> => call('POST', 'battle/roll', { pin_id: pin, key });
export async function perks(pin: number): Promise<PerkOption[]> { return (await call('GET', `battle/perks?pin=${pin}`)).perks; }
export function requestPerk(pin: number, key: string, note: string, extra: { target?: number | null; choice?: string | null; amount?: number | null } = {}): Promise<any> {
  const body: Record<string, unknown> = { pin_id: pin, key, note };
  if (extra.target) body.target_pin_id = extra.target;
  if (extra.choice) body.choice = extra.choice;
  if (extra.amount !== null && extra.amount !== undefined) body.amount = extra.amount;
  return call('POST', 'battle/perk', body);
}
export const aura = (pin: number, on: boolean): Promise<any> => call('POST', 'battle/aura', { pin_id: pin, on });
export const reforco = (pin: number): Promise<any> => call('POST', 'battle/reforco', { pin_id: pin });
