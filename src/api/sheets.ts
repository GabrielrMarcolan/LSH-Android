// Typed calls to the sheet (ficha) endpoints of the phone service. No game rule lives here: the PC's
// SheetService decides what is allowed, computes VIDA/FV/limits/costs, and answers 403 forbidden /
// 400 invalid with a player-facing message. A player's edit, new ficha or delete becomes a request.
import { authed, LshError } from './client';
import { messages as texts } from './messages';
import { useSession } from '../store/session';

/** The ficha data. Loose on purpose: only the fields the screens read are typed. */
export type SheetData = Record<string, any> & {
  vida: number; vida_atual: number; forca_vontade: number; forca_vontade_atual: number;
  atributos: Record<string, number>; poderes: Record<string, number>; dados: Record<string, any>;
  principal?: boolean;
};
export type Sheet = {
  id: number; name: string; owner_discord_id: string | null; version: number; updated_at: string;
  updated_by: string; data: SheetData; rules: Record<string, any>;
  /** Present when the server knows who is asking: may this user edit it (directly or by request)? */
  editable?: boolean;
  [extra: string]: any;
};
/** `explain_ficha` + the viewer's context: rows of "what total = parts", perks, equipment, battle. */
export type Explain = Record<string, any>;
export type SheetRequest = {
  id: number; sheet_id: number | null; requester_id: number; requester_name: string; status: string;
  summary: string; payload: Record<string, any>; [extra: string]: any;
};
export type Roll = { name: string; label: string; expr: string; modo: string; details: string; total: number; text: string };
export type SheetList = {
  sheets: Sheet[]; version: number | string; attribute_limit: number; discord_linked: boolean; requests_waiting: number;
};
export type SheetDetail = { sheet: Sheet; explain: Explain; my_request: SheetRequest | null };
/** What create/update/delete return: `pending` is true when a player's change went to the GM as a request. */
export type SheetResult = { pending?: boolean; summary?: string; request_id?: number | null; [extra: string]: any };
export type UpdateChanges = {
  attributes?: Record<string, any>; powers?: Record<string, any>; custom_dice?: Record<string, any>;
  modes?: Record<string, any>; equipment?: Record<string, any>; movement_bonus?: number; resistance?: Record<string, any>;
};
export type NewSheet = { name: string; vigor: number; tecnica: number; mente: number; nucleo: number; owner_discord_id?: string | number };

const TOKEN_TIMEOUT_MS = 60000;

function call(method: 'GET' | 'POST', path: string, body?: unknown, timeoutMs?: number): Promise<any> {
  const cur = useSession.getState().current;
  if (!cur) return Promise.reject(new LshError('unauthorized', texts.unauthorized));
  return authed(cur.game, cur.token, method, path, body, timeoutMs);
}

export async function list(): Promise<SheetList> {
  return call('GET', 'sheets');
}

export async function get(id: number): Promise<SheetDetail> {
  return call('GET', `sheets/${id}`);
}

export async function create(values: NewSheet): Promise<SheetResult> {
  return (await call('POST', 'sheets', values)).result;
}

export async function update(id: number, changes: UpdateChanges): Promise<SheetResult> {
  return (await call('POST', `sheets/${id}/update`, changes)).result;
}

/** A ± of VIDA / FORÇA DE VONTADE; the answer is the server's new current values. */
export async function adjust(id: number, vida: number, vontade: number): Promise<{ vida_atual: number; forca_vontade_atual: number }> {
  return call('POST', `sheets/${id}/adjust`, { vida, vontade });
}

export async function roll(id: number, key: string): Promise<Roll> {
  return call('POST', `sheets/${id}/roll`, { key });
}

export async function principal(id: number): Promise<void> {
  await call('POST', `sheets/${id}/principal`);
}

export async function remove(id: number): Promise<SheetResult | null> {
  return (await call('POST', `sheets/${id}/delete`)).result;
}

/** `b64` "" removes the pin picture. */
export async function setToken(id: number, b64: string): Promise<void> {
  await call('POST', `sheets/${id}/token`, { image_b64: b64 }, TOKEN_TIMEOUT_MS);
}

export async function requests(): Promise<{ pending: SheetRequest[]; done: SheetRequest[] }> {
  return call('GET', 'sheet-requests');
}

export async function cancelRequest(rid: number): Promise<void> {
  await call('POST', `sheet-requests/${rid}/cancel`);
}

export async function decide(rid: number, accept: boolean, note: string): Promise<void> {
  await call('POST', `sheet-requests/${rid}/decide`, { accept, note });
}
