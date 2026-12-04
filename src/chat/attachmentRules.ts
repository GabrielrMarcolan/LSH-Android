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

/** The text to show before sending, or null when the list is fine. The server has the last word. */
export function checkOutgoing(list: Outgoing[], meta: ChatMeta): string | null {
  if (list.length > meta.max_attachments) return `At most ${meta.max_attachments} files per message.`;
  if (list.some((f) => f.size_bytes > meta.max_attachment_bytes)) {
    return `Each file must be under ${Math.round(meta.max_attachment_bytes / MB)} MB.`;
  }
  return null;
}

/** A file name that cannot leave its folder: no path parts, no control characters. */
export function safeFileName(name: string): string {
  const last = String(name ?? '').split(/[\\/]/).pop() ?? '';
  const clean = last.replace(/[\u0000-\u001f<>:"|?*]/g, '').trim();
  return clean === '' || /^\.+$/.test(clean) ? 'attachment' : clean;
}
