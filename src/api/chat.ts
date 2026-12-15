// Typed calls to the chat endpoints of the phone service. No chat rule lives here: the PC's logic
// layer decides what is allowed and answers 403 forbidden / 400 invalid with a player-facing message.
import { authed, LshError } from './client';
import { messages as texts } from './messages';
import { useSession } from '../store/session';

export type Conversation = {
  id: number; type: string; name: string | null; dm_name: string | null; dm_user_id: number | null;
  squad_id: number | null; created_by: number | null; last_message_at: string | null;
  unread_count: number; latest_unread_at: string | null;
};
export type Attachment = { id: number; file_name: string; mime_type: string; size_bytes: number; thumb_b64: string | null };
export type Reaction = { emoji: string; count: number; mine: boolean; names: string[] };
export type Message = {
  id: number; sender_id: number; message_text: string; created_at: string; display_name: string;
  attachments: Attachment[]; reactions: Reaction[];
};
export type ChatMeta = { reactions: string[]; max_attachments: number; max_attachment_bytes: number; max_text: number };
export type ChatUser = { id: number; username: string; display_name: string; rank: string | null; division: string | null; role: string };
export type Member = { id: number; username: string; display_name: string; division: string | null; rank: string | null };
export type Notification = {
  id: number; category: string; title: string; body: string; actor_id: number | null;
  conversation_id?: number | null; created_at?: string; read_at?: string | null; actor_name?: string | null;
};
export type OutgoingAttachment = { file_name: string; mime_type: string; data_b64: string; thumb_b64?: string };
export type Avatar = { version: number; image_b64: string };

const SEND_TIMEOUT_MS = 300000;
const ATTACHMENT_TIMEOUT_MS = 60000;

function call(method: 'GET' | 'POST', path: string, body?: unknown, timeoutMs?: number): Promise<any> {
  const cur = useSession.getState().current;
  if (!cur) return Promise.reject(new LshError('unauthorized', texts.unauthorized));
  return authed(cur.game, cur.token, method, path, body, timeoutMs);
}

export async function meta(): Promise<ChatMeta> {
  return call('GET', 'chat/meta');
}

export async function users(): Promise<ChatUser[]> {
  return (await call('GET', 'users')).users;
}

export async function conversations(): Promise<Conversation[]> {
  return (await call('GET', 'chat/conversations')).conversations;
}

export async function openDm(userId: number): Promise<number> {
  return (await call('POST', 'chat/dm', { user_id: userId })).id;
}

export async function createGroup(name: string, memberIds: number[]): Promise<number> {
  return (await call('POST', 'chat/groups', { name, member_ids: memberIds })).id;
}

/** Query string of `messages`: `mark=0` asks the server not to mark the chat read (an older service ignores it). */
export function messagesQuery(after?: number, mark: boolean = true): string {
  const parts: string[] = [];
  if (after !== undefined) parts.push(`after=${after}`);
  if (!mark) parts.push('mark=0');
  return parts.length ? `?${parts.join('&')}` : '';
}

/** Without `after`: the latest 100. With it: the messages newer than `after`. Marks the chat read unless `mark` is false. */
export async function messages(cid: number, after?: number, opts?: { mark?: boolean }): Promise<Message[]> {
  return (await call('GET', `chat/c/${cid}/messages${messagesQuery(after, opts?.mark ?? true)}`)).messages;
}

/** `clientId`: one per message, the same on a retry (the server stores that message once). */
export async function send(cid: number, text: string, attachments: OutgoingAttachment[], clientId?: string): Promise<number> {
  const body = clientId ? { text, attachments, client_id: clientId } : { text, attachments };
  return (await call('POST', `chat/c/${cid}/messages`, body, SEND_TIMEOUT_MS)).id;
}

export async function markRead(cid: number): Promise<void> {
  await call('POST', `chat/c/${cid}/read`);
}

export async function setTyping(cid: number, on: boolean): Promise<void> {
  await call('POST', `chat/c/${cid}/typing`, { typing: on });
}

export async function members(cid: number): Promise<Member[]> {
  return (await call('GET', `chat/c/${cid}/members`)).members;
}

export async function leave(cid: number): Promise<void> {
  await call('POST', `chat/c/${cid}/leave`);
}

export async function remove(cid: number): Promise<void> {
  await call('POST', `chat/c/${cid}/delete`);
}

export async function react(mid: number, emoji: string): Promise<Reaction[]> {
  return (await call('POST', `chat/messages/${mid}/reactions`, { emoji })).reactions;
}

export async function attachment(aid: number): Promise<{ file_name: string; mime_type: string; data_b64: string }> {
  return call('GET', `chat/attachments/${aid}`, undefined, ATTACHMENT_TIMEOUT_MS);
}

export async function notifications(unreadOnly?: boolean): Promise<{ notifications: Notification[]; unread: number }> {
  return call('GET', `notifications${unreadOnly ? '?unread=1' : ''}`);
}

/** `ids` omitted: every notification. */
export async function readNotifications(ids?: number[]): Promise<void> {
  await call('POST', 'notifications/read', ids ? { ids } : {});
}

export async function presence(): Promise<number[]> {
  return (await call('POST', 'presence')).online;
}

/** `known`: user id -> the picture version this phone already has (0: none). */
export async function avatars(ids: number[], known: Record<number, number>): Promise<Record<string, Avatar>> {
  const k = Object.entries(known).map(([id, v]) => `${id}:${v}`).join(',');
  const path = `avatars?ids=${ids.join(',')}${k ? `&known=${k}` : ''}`;
  return (await call('GET', path)).pictures;
}
