// Pure chat helpers (no rendering), so jest can test them.
import type { Conversation } from '../api/chat';

export function conversationTitle(c: Conversation): string {
  const t = c.type === 'DM' ? c.dm_name : c.name;
  return t || 'CHAT';
}

export function typingLine(names: string[]): string {
  if (names.length === 0) return '';
  if (names.length === 1) return `${names[0]} is typing…`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
  return `${names.length} people are typing…`;
}

const two = (n: number) => String(n).padStart(2, '0');

/** Server timestamp -> local time: HH:MM today, else DD/MM HH:MM. Unparseable text is returned as is. */
export function formatTime(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return '';
  const d = new Date(String(iso).replace(' ', 'T'));
  if (isNaN(d.getTime())) return String(iso);
  const hm = `${two(d.getHours())}:${two(d.getMinutes())}`;
  const today = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  return today ? hm : `${two(d.getDate())}/${two(d.getMonth() + 1)} ${hm}`;
}

/** Server timestamp -> local DD/MM/YYYY HH:MM (a bare date stays a date). Unparseable text is returned as is. */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const text = String(iso).trim();
  const bare = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);   // (a date alone is that calendar day, whatever the zone)
  const d = bare ? new Date(Number(bare[1]), Number(bare[2]) - 1, Number(bare[3])) : new Date(text.replace(' ', 'T'));
  if (isNaN(d.getTime())) return text;
  const date = `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`;
  return bare ? date : `${date} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** The instant of a server timestamp (it carries its writer's UTC offset); NaN when missing or unparseable. */
function instant(iso: string | null | undefined): number {
  return iso ? Date.parse(String(iso).replace(' ', 'T')) : NaN;
}

/** Newest message first by the real instant; chats without one (or with an unreadable one) last; ties by id desc. */
export function sortConversations(list: Conversation[]): Conversation[] {
  return [...list].sort((a, b) => {
    const x = instant(a.last_message_at);
    const y = instant(b.last_message_at);
    const hx = !isNaN(x);
    const hy = !isNaN(y);
    if (hx && hy && x !== y) return y - x;
    if (hx !== hy) return hx ? -1 : 1;
    return b.id - a.id;
  });
}

export function filterConversations(list: Conversation[], text: string): Conversation[] {
  const q = text.trim().toLowerCase();
  if (!q) return list;
  return list.filter((c) => conversationTitle(c).toLowerCase().includes(q));
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('');
}
