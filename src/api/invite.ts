// 0.1.1: a named import. The phone bundle takes pako's ES build, which has no default export:
// `import pako from 'pako'` was undefined there and every invite read as "damaged".
import { inflate } from 'pako';
import { messages } from './messages';

export type PhoneInvite = {
  name: string;
  system: string;
  gameId: string;
  hosts: string[];
  port: number;
  fingerprint: string;
};

const PREFIX = 'LSHM1';
const PC_PREFIX = 'LSH1';
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Same tolerant cleaning as Python invites.clean. */
function clean(text: string): string {
  let raw = String(text ?? '').replace(/\s+/g, '').replace(/-/g, '').toUpperCase();
  const start = raw.indexOf(PREFIX);
  if (start > 0) raw = raw.slice(start);
  return raw.replace(/[^A-Z2-7]+$/, '');
}

/** RFC 4648 base32 decode, no padding. Throws on a character outside the alphabet or an impossible length. */
function base32Decode(body: string): Uint8Array {
  const rest = body.length % 8;
  if (rest === 1 || rest === 3 || rest === 6) throw new Error('length');
  const out: number[] = [];
  let bits = 0;
  let acc = 0;
  for (const ch of body) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) throw new Error('alphabet');
    acc = (acc << 5) | v;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((acc >> bits) & 0xff);
      acc &= (1 << bits) - 1;
    }
  }
  return Uint8Array.from(out);
}

/** Strict UTF-8 to text: TextDecoder where the engine has it, else by hand (throws on bad bytes). */
function utf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return decodeURIComponent(binary.replace(/[\s\S]/g, (ch) => '%' + ch.charCodeAt(0).toString(16).padStart(2, '0')));
}

export function decodePhoneInvite(text: string): PhoneInvite {
  const raw = clean(text);
  if (raw.includes(PC_PREFIX) && !raw.includes(PREFIX)) throw new Error(messages.pcCode);
  if (!raw.startsWith(PREFIX) || raw.length <= PREFIX.length) throw new Error(messages.damaged);
  let data: any;
  try {
    const bytes = inflate(base32Decode(raw.slice(PREFIX.length)));
    data = JSON.parse(utf8(bytes));
  } catch {
    throw new Error(messages.damaged);
  }
  const ok =
    data !== null && typeof data === 'object' && !Array.isArray(data) &&
    data.v === 1 &&
    Array.isArray(data.h) && data.h.length > 0 &&
    data.h.every((h: unknown) => typeof h === 'string' && h.trim() !== '') &&
    typeof data.p === 'number' && Number.isInteger(data.p) && data.p >= 1 && data.p <= 65535 &&
    typeof data.g === 'string' && data.g !== '' &&
    typeof data.n === 'string' && data.n !== '' &&
    typeof data.s === 'string' &&
    typeof data.f === 'string';
  if (!ok) throw new Error(messages.damaged);
  return { name: data.n, system: data.s, gameId: data.g, hosts: [...data.h], port: data.p, fingerprint: data.f };
}
