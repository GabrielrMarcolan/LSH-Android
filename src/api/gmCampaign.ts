// Typed calls to the GM campaign endpoints and the audit log of the phone service. The PC decides everything
// (the settings list and limits, the mission form, every refusal); the phone only mirrors it.
import { authed, LshError } from './client';
import { messages as texts } from './messages';
import { useSession } from '../store/session';

export type SettingRow = { key: string; label: string; min: number; max: number; value: number };
export type NpcBalance = { id: number; name: string; balance: number };
export type CampaignData = { settings: SettingRow[]; npc_points: NpcBalance[]; npc_points_max: number };
export type BankRow = { id: number; title: string; danger: string; status: string; label: string };
export type BankField = { key: string; label: string; kind: 'line' | 'text' | 'choice'; value: string; choices?: string[] };
export type BankEnemy = { id: number; label: string; checked: boolean };
export type BankForm = { mission_id: number | null; title: string; fields: BankField[]; enemies: BankEnemy[]; status: string | null };
/** What the NEW / EDIT body carries: the text fields by key and, when changed, the checked enemy ids. */
export type BankBody = Record<string, string | number[]>;
export type Enemy = { id: number; name: string; category: string; equipment: string; notes: string };
export type EnemyData = { enemies: Enemy[]; categories: string[] };
export type EnemyBody = { name: string; category?: string; equipment?: string; notes?: string };
export type AuditData = { rows: unknown[]; lines: string[]; text: string };

function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<any> {
  const cur = useSession.getState().current;
  if (!cur) return Promise.reject(new LshError('unauthorized', texts.unauthorized));
  return authed(cur.game, cur.token, method, path, body);
}

export const campaign = (): Promise<CampaignData> => call('GET', 'gm/campaign');
export const saveSettings = (values: Record<string, number>): Promise<{ settings: SettingRow[] }> => call('PUT', 'gm/campaign/settings', values);
export const setNpcPoints = (name: string, balance: number): Promise<{ npc_points: NpcBalance[] }> => call('PUT', 'gm/campaign/npc-points', { name, balance });
export const government = (): Promise<{ plots: { id: number; name: string }[] }> => call('POST', 'gm/campaign/government', {});
export const bank = (): Promise<{ missions: BankRow[] }> => call('GET', 'gm/campaign/bank');
export const bankForm = (id?: number): Promise<BankForm> => call('GET', id === undefined ? 'gm/campaign/bank/form' : `gm/campaign/bank/form?id=${id}`);
export const createBank = (body: BankBody): Promise<{ id: number }> => call('POST', 'gm/campaign/bank', body);
export const editBank = (id: number, body: BankBody): Promise<{ id: number }> => call('PUT', `gm/campaign/bank/${id}`, body);
export async function deleteBank(id: number): Promise<void> { await call('DELETE', `gm/campaign/bank/${id}`); }
export const enemies = (): Promise<EnemyData> => call('GET', 'gm/campaign/enemies');
export const saveEnemy = (body: EnemyBody): Promise<{ id: number }> => call('POST', 'gm/campaign/enemies', body);
export async function deleteEnemy(id: number): Promise<void> { await call('DELETE', `gm/campaign/enemies/${id}`); }
export const audit = (limit?: number): Promise<AuditData> => call('GET', limit ? `audit?limit=${limit}` : 'audit');
