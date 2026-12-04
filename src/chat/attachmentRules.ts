// Pure attachment helpers (no native modules), so jest can test them.
import type { ChatMeta } from '../api/chat';

export type Outgoing = { file_name: string; mime_type: string; data_b64: string; thumb_b64: string | null; size_bytes: number };

const MB = 1024 * 1024;

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < MB) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / MB).toFixed(1)} MB`;
}

/** Decoded size of a base64 string without line breaks. */
export function base64Size(b64: string): number {
  if (!b64) return 0;
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
}

/** "8" for 8 MiB, "1.5" for 1.5 MiB. */
function mbText(bytes: number): string {
  const mb = bytes / MB;
  return Number.isInteger(mb) ? String(mb) : mb.toFixed(1);
}

export function tooBigText(meta: ChatMeta): string {
  return `Each file must be under ${mbText(meta.max_attachment_bytes)} MB.`;
}

export function tooManyText(meta: ChatMeta): string {
  return `At most ${meta.max_attachments} files per message.`;
}

/** The text to show before sending, or null when the list is fine. The server has the last word. */
export function checkOutgoing(list: Outgoing[], meta: ChatMeta): string | null {
  if (list.length > meta.max_attachments) return tooManyText(meta);
  if (list.some((f) => f.size_bytes > meta.max_attachment_bytes)) return tooBigText(meta);
  return null;
}

/** Error text when one more file cannot be added to the pending list, else null. */
export function checkCanAdd(pendingCount: number, meta: ChatMeta): string | null {
  return pendingCount >= meta.max_attachments ? tooManyText(meta) : null;
}

/** Size reported by a picker (undefined when unknown) against the limit; true: do not even read it. */
export function isOverLimit(size: number | undefined | null, meta: ChatMeta): boolean {
  return typeof size === 'number' && size > meta.max_attachment_bytes;
}

/** Size that fits inside max x max, keeping the ratio; never enlarges. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** A name ending in .jpg: replaces the extension of a re-encoded photo. */
export function jpgName(name: string): string {
  const base = safeFileName(name).replace(/\.[^.]*$/, '');
  return `${base || 'photo'}.jpg`;
}

/** A file name that cannot leave its folder: no path parts, no control characters. */
export function safeFileName(name: string): string {
  const last = String(name ?? '').split(/[\\/]/).pop() ?? '';
  const clean = last.replace(/[\u0000-\u001f<>:"|?*]/g, '').trim();
  return clean === '' || /^\.+$/.test(clean) ? 'attachment' : clean;
}
