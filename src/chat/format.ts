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

export function sortConversations(list: Conversation[]): Conversation[] {
  return [...list].sort((a, b) => {
    const x = a.last_message_at ?? '';
    const y = b.last_message_at ?? '';
    if (x !== y) return x < y ? 1 : -1;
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
