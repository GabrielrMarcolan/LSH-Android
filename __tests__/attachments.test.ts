import { checkOutgoing, formatSize, safeFileName, base64Size } from '../src/chat/attachmentRules';
import type { Outgoing } from '../src/chat/attachmentRules';
import type { ChatMeta } from '../src/api/chat';

const meta: ChatMeta = { reactions: ['👍'], max_attachments: 4, max_attachment_bytes: 8 * 1024 * 1024, max_text: 4000 };
const file = (size_bytes: number): Outgoing => ({ file_name: 'a.png', mime_type: 'image/png', data_b64: 'AAAA', thumb_b64: null, size_bytes });

describe('formatSize', () => {
  it('formats bytes, KB and MB', () => {
    expect(formatSize(512)).toBe('512 B');
    expect(formatSize(0)).toBe('0 B');
    expect(formatSize(1536)).toBe('1.5 KB');
    expect(formatSize(8 * 1024 * 1024)).toBe('8.0 MB');
  });
});

describe('checkOutgoing', () => {
  it('accepts a list within the limits, and an empty one', () => {
    expect(checkOutgoing([], meta)).toBeNull();
    expect(checkOutgoing([file(10), file(20)], meta)).toBeNull();
  });
  it('refuses more files than the meta allows, with the limit in the text', () => {
    expect(checkOutgoing([1, 2, 3, 4, 5].map(() => file(1)), meta)).toBe('At most 4 files per message.');
    expect(checkOutgoing([file(1), file(1), file(1)], { ...meta, max_attachments: 2 })).toBe('At most 2 files per message.');
  });
  it('refuses a file over the byte limit, but not one of exactly the limit', () => {
    expect(checkOutgoing([file(8 * 1024 * 1024 + 1)], meta)).toBe('Each file must be under 8 MB.');
    expect(checkOutgoing([file(8 * 1024 * 1024)], meta)).toBeNull();
    expect(checkOutgoing([file(3 * 1024 * 1024)], { ...meta, max_attachment_bytes: 2 * 1024 * 1024 })).toBe('Each file must be under 2 MB.');
  });
});

describe('safeFileName', () => {
  it('strips path separators and keeps a usable name', () => {
    expect(safeFileName('../../etc/passwd')).toBe('passwd');
    expect(safeFileName('C:\\x\\y\\photo.jpg')).toBe('photo.jpg');
    expect(safeFileName('a/b.txt')).toBe('b.txt');
    expect(safeFileName('..')).toBe('attachment');
    expect(safeFileName('   ')).toBe('attachment');
    expect(safeFileName('rel\u0000atorio.pdf')).toBe('relatorio.pdf');
  });
});

describe('base64Size', () => {
  it('counts the decoded bytes', () => {
    expect(base64Size('')).toBe(0);
    expect(base64Size('QQ==')).toBe(1);
    expect(base64Size('QUI=')).toBe(2);
    expect(base64Size('QUJD')).toBe(3);
  });
});
