// Typed calls to the Discord endpoints of the phone service: the GM's webhooks (status only: the phone never
// receives a URL) and the caller's own Discord link.
import { authed, LshError } from './client';
import { messages as texts } from './messages';
import { useSession } from '../store/session';

export type WebhookStatus = { missions: boolean; developer: boolean; battle: boolean; captures: boolean };
/** A channel's URL ('' clears it) and/or the captures switch; `test` sends a test message to each channel with a URL. */
export type WebhookValues = { missions?: string; developer?: string; battle?: string; captures?: boolean; test?: boolean };
export type WebhookResult = { sent: string[]; status: WebhookStatus };
export type LinkCode = { code: string; minutes: number };

function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<any> {
  const cur = useSession.getState().current;
  if (!cur) return Promise.reject(new LshError('unauthorized', texts.unauthorized));
  return authed(cur.game, cur.token, method, path, body);
}

export const webhooks = (): Promise<WebhookStatus> => call('GET', 'gm/discord');
export const saveWebhooks = (values: WebhookValues): Promise<WebhookResult> => call('PUT', 'gm/discord', values);
export const linkStatus = async (): Promise<boolean> => !!(await call('GET', 'me/discord')).linked;
export const linkCode = (): Promise<LinkCode> => call('POST', 'me/discord/code', {});
export async function unlink(): Promise<void> { await call('DELETE', 'me/discord'); }
