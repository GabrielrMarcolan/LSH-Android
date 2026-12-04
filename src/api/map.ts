// Typed calls to the MAP / OPERATION / SQUADS endpoints of the phone service. No game rule lives here: fog of
// war, BP costs, who may act and the manual-recon availability all come from the PC's logic; the phone shows
// exactly the plots the server gives. A refusal is 403 forbidden / 400 invalid with a player-facing message.
import { authed, LshError } from './client';
import { messages as texts } from './messages';
import { useSession } from '../store/session';

/** Loose on purpose: only the fields the screens read are typed. */
export type MapPlot = { id: number; owner?: string; [extra: string]: any };
export type MapOperation = { id?: number; present?: boolean; [extra: string]: any } | null;
export type ManualRecon = { available: boolean; reason: string; text: string; plot_id: number | null };
export type MapState = {
  plots: MapPlot[];
  balances: any;
  operation: MapOperation;
  online: number[];
  /** The stamp of the map image the GM set ('' = none). */
  image_stamp: string;
  actions: any;
  manual_recon: ManualRecon;
};
/** `unchanged`: the phone already has this stamp; `image_b64` + `mime`: a new image; neither: no image. */
export type MapImage = { stamp: string; unchanged?: boolean; image_b64?: string; mime?: string };
export type MapActionCode = 'recon_government' | 'recon_enemy' | 'manual_recon' | 'conquer' | 'defend' | 'extract';
export type MapActionResult = { result: any; announced: boolean };
export type ActionHistory = { visible: boolean; entries: any[]; message?: string };
export type Squad = { id: number; name: string; member_count?: number; is_member?: number | boolean; [extra: string]: any };
export type SquadRequest = { id: number; display_name?: string; request_text?: string; squad_name?: string; [extra: string]: any };

function call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<any> {
  const cur = useSession.getState().current;
  if (!cur) return Promise.reject(new LshError('unauthorized', texts.unauthorized));
  return authed(cur.game, cur.token, method, path, body);
}

// ---- map
/** `plotId`: the selected plot, so the answer's manual_recon is for it. */
export const map = (plotId?: number | null): Promise<MapState> =>
  call('GET', plotId === null || plotId === undefined ? 'map' : `map?plot=${plotId}`);
/** `stamp`: the image the phone has cached ('' / omitted = none). */
export const mapImage = (stamp?: string | null): Promise<MapImage> =>
  call('GET', stamp ? `map/image?stamp=${encodeURIComponent(stamp)}` : 'map/image');
export function mapAction(action: MapActionCode, plotId?: number, success?: boolean): Promise<MapActionResult> {
  const body: Record<string, unknown> = { action };
  if (plotId !== undefined) body.plot_id = plotId;
  if (success !== undefined) body.success = success;
  return call('POST', 'map/action', body);
}
export const mapHistory = (): Promise<ActionHistory> => call('GET', 'map/history');

// ---- operation
export async function operationJoin(operationId: number, text: string): Promise<void> {
  await call('POST', 'operation/join', { operation_id: operationId, text });
}
export async function operationLeave(): Promise<void> { await call('POST', 'operation/leave'); }

// ---- squads
export async function squads(): Promise<Squad[]> { return (await call('GET', 'squads')).squads; }
export async function squadCreate(name: string, memberIds: number[], leaderId: number): Promise<number> {
  return (await call('POST', 'squads', { name, member_ids: memberIds, leader_id: leaderId })).id;
}
export async function squadJoin(squadId: number, text: string): Promise<void> {
  await call('POST', `squads/${squadId}/join`, { text });
}
export async function squadRequests(): Promise<SquadRequest[]> { return (await call('GET', 'squads/requests')).requests; }
export async function squadReview(requestId: number, accept: boolean): Promise<void> {
  await call('POST', `squads/requests/${requestId}`, { accept });
}
