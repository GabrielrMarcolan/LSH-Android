// Typed calls to the GM map and operation endpoints of the phone service (admin only: the server refuses anyone
// else with the PC's text). No rule lives here: the menu, the forms, the snapshots and every refusal come from the PC.
import { authed, LshError } from './client';
import { messages as texts } from './messages';
import { useSession } from '../store/session';
import type { MapPlot } from './map';

/** What UNDO puts back, as the server returns it from every plot write (owner null = a Government intervention plot). */
export type PlotSnapshot = { name: string; custom_color: string; owner: string | null; polygon: number[][] };
export type GmPlot = MapPlot & { actual_owner?: string; players_see?: string | null; intervention_plot_id?: number | null };
export type GmMapState = {
  plots: GmPlot[];
  viewer: string;
  viewer_id: number;
  operation: any;
  image_stamp: string;
  actions: any;
  next_plot_name: string;
  map: { width: number; height: number };
  owners: string[];
  owner_colors: Record<string, string>;
};
export type PlayerView = { plots: MapPlot[]; viewer: string; viewer_id: number };
/** `announce_applies` (owner entries): setting it posts a capture. `needs_npc` / `choose_npc` (action entries): an NPC must / may act. All from the server. */
export type MenuEntry = {
  key: string; label: string; enabled: boolean; reason: string | null; group: string | null; checked: boolean;
  announce_applies?: boolean; needs_npc?: boolean; choose_npc?: boolean;
};
export type PaletteColor = { id: number; name: string; hex_color: string };
export type StyleForm = { name: string; color: string; default_color: string; palette: PaletteColor[]; color_editable: boolean; note: string | null };
export type Npc = { id: number; name: string; balance: number };
export type PlotDetail = {
  plot: GmPlot; snapshot: PlotSnapshot; menu: MenuEntry[]; style_form: StyleForm; neighbours: number[];
  gm_action_needs_npc: boolean; npcs: Npc[]; conquest_name_default: string;
};
export type OwnerResult = { plot_id: number; owner: string; snapshot: PlotSnapshot; announce_applies: boolean; announced: boolean };
export type ActionBody = { action: string; npc_id?: number; success?: boolean; territory_name?: string; announce?: boolean };
export type ActionResult = { snapshot: PlotSnapshot | null; result: any; announced: boolean };
export type RestoreResult = { snapshot: PlotSnapshot; plot_id: number; changed: string[] };

export type StartForm = {
  blocker: string | null;
  users: { id: number; label: string; checked: boolean }[];
  squads: { id: number; label: string; checked: boolean }[];
  leaders: { kind: 'none' | 'player' | 'npc'; id: number | null; label: string }[];
  missions: { id: number | null; label: string }[];
};
export type JoinRequest = { id: number; operation_id: number; request_text: string; title: string; user_id: number; display_name: string };
export type OperationData = { form: StartForm; operation: any; requests: JoinRequest[] };
export type StartValues = {
  title: string; user_ids: number[]; squad_ids: number[]; leader_kind: 'none' | 'player' | 'npc'; leader_id: number | null;
  auto_mission_id: number | null; manual_mission_id: number | null;
};
export type StartResult = { operation_id: number; posted: boolean; error?: string };

function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, timeoutMs?: number): Promise<any> {
  const cur = useSession.getState().current;
  if (!cur) return Promise.reject(new LshError('unauthorized', texts.unauthorized));
  return authed(cur.game, cur.token, method, `gm/${path}`, body, timeoutMs);
}

export const gmMap = (): Promise<GmMapState> => call('GET', 'map');
export const playerView = (): Promise<PlayerView> => call('GET', 'map/player-view');
export const plotDetail = (id: number): Promise<PlotDetail> => call('GET', `map/plots/${id}`);
/** `points` are in map space (the PC's scene: 1374 x 831). */
export const createPlot = (points: number[][]): Promise<{ id: number; snapshot: null }> => call('POST', 'map/plots', { points });
export const saveBoundary = (id: number, points: number[][]): Promise<{ snapshot: PlotSnapshot }> => call('PUT', `map/plots/${id}/boundary`, { points });
/** Only the fields the GM touched: an omitted one keeps the stored value. `color: ''` clears it. */
export const saveStyle = (id: number, values: { name?: string; color?: string }): Promise<{ snapshot: PlotSnapshot }> => call('PUT', `map/plots/${id}/style`, values);
export const setOwner = (id: number, owner: string, announce: boolean): Promise<OwnerResult> => call('PUT', `map/plots/${id}/owner`, { owner, announce });
export const setNeighbours = (id: number, ids: number[]): Promise<{ snapshot: PlotSnapshot; added: number[]; removed: number[] }> => call('PUT', `map/plots/${id}/neighbours`, { ids });
export const deletePlot = (id: number): Promise<{ snapshot: PlotSnapshot }> => call('DELETE', `map/plots/${id}`);
export const plotAction = (id: number, body: ActionBody): Promise<ActionResult> => call('POST', `map/plots/${id}/action`, body);
export const restore = (id: number, snapshot: PlotSnapshot): Promise<RestoreResult> => call('POST', `map/plots/${id}/restore`, { snapshot });
export const addColor = (color: string, name?: string): Promise<{ recoloured_plots: number }> => call('POST', 'map/colors', name ? { color, name } : { color });
export const removeColor = (id: number): Promise<{ reset_plots: number }> => call('DELETE', `map/colors/${id}`);
export const setMapImage = (imageB64: string): Promise<{ stamp: string }> => call('PUT', 'map/image', { image_b64: imageB64 }, 60000);
export const battleFromMission = (plotId: number): Promise<{ session_id: number; created: boolean; message: string }> => call('POST', 'battle/from-mission', { plot_id: plotId });

export const operation = (): Promise<OperationData> => call('GET', 'operation');
export const startOperation = (values: StartValues): Promise<StartResult> => call('POST', 'operation/start', { values });
export async function closeOperation(): Promise<void> { await call('POST', 'operation/close', {}); }
export async function answerRequest(id: number, approve: boolean): Promise<void> { await call('POST', `operation/requests/${id}`, { approve }); }
