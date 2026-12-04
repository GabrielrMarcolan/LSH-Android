import { checkOutgoing, formatSize, safeFileName, base64Size, checkCanAdd, isOverLimit, fitWithin, jpgName, tooBigText } from '../src/chat/attachmentRules';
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

describe('limit decisions', () => {
  it('writes the limit without rounding it away', () => {
    expect(tooBigText(meta)).toBe('Each file must be under 8 MB.');
    expect(tooBigText({ ...meta, max_attachment_bytes: 1.5 * 1024 * 1024 })).toBe('Each file must be under 1.5 MB.');
  });
  it('blocks adding when the pending list is full', () => {
    expect(checkCanAdd(3, meta)).toBeNull();
    expect(checkCanAdd(4, meta)).toBe('At most 4 files per message.');
  });
  it('knows an oversized file from the picker size, and trusts nothing when unknown', () => {
    expect(isOverLimit(8 * 1024 * 1024 + 1, meta)).toBe(true);
    expect(isOverLimit(8 * 1024 * 1024, meta)).toBe(false);
    expect(isOverLimit(undefined, meta)).toBe(false);
    expect(isOverLimit(null, meta)).toBe(false);
  });
  it('fits an image inside the box keeping its ratio, never enlarging', () => {
    expect(fitWithin(4000, 3000, 2560)).toEqual({ width: 2560, height: 1920 });
    expect(fitWithin(3000, 4000, 2560)).toEqual({ width: 1920, height: 2560 });
    expect(fitWithin(800, 600, 2560)).toEqual({ width: 800, height: 600 });
  });
  it('renames a re-encoded photo to .jpg', () => {
    expect(jpgName('IMG_1.HEIC')).toBe('IMG_1.jpg');
    expect(jpgName('a.b.png')).toBe('a.b.jpg');
    expect(jpgName('noext')).toBe('noext.jpg');
  });
});
