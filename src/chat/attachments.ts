// Native side of chat attachments: pick a photo or a file, and open a received one.
// The rules (limits, names, sizes) live in attachmentRules.ts; the server enforces them again.
import { Image } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import * as Sharing from 'expo-sharing';
import { Directory, File, Paths } from 'expo-file-system';
import * as api from '../api/chat';
import type { Attachment, ChatMeta } from '../api/chat';
import { base64Size, fitWithin, isOverLimit, jpgName, safeFileName, tooBigText } from './attachmentRules';
import type { Outgoing } from './attachmentRules';

// Same as the PC (qt_app.py _add_pending_attachment): thumbnails fit 280x280, JPEG quality 80.
const THUMB_MAX = 280;
const THUMB_QUALITY = 0.8;

const REENCODE_MAX = 2560;
const REENCODE_QUALITY = 0.85;

/** File.base64() never wraps lines (Android NO_WRAP), so it can go to the server as it is. */
async function readBase64(uri: string): Promise<string> {
  return new File(uri).base64();
}

function cleanB64(b64: string): string {
  return b64.replace(/\s+/g, '');
}

function sizeOf(known: number | undefined | null, uri: string): number | undefined {
  if (typeof known === 'number') return known;
  try { return new File(uri).size; } catch { return undefined; }
}

function imageSize(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => Image.getSize(uri, (width, height) => resolve({ width, height }), reject));
}

async function makeThumb(uri: string, width: number, height: number): Promise<string | null> {
  try {
    const box = fitWithin(width, height, THUMB_MAX);
    const actions = box.width < width || box.height < height ? [{ resize: box }] : [];
    const out = await ImageManipulator.manipulateAsync(uri, actions, { compress: THUMB_QUALITY, format: ImageManipulator.SaveFormat.JPEG, base64: true });
    return out.base64 ? cleanB64(out.base64) : null;
  } catch {
    return null; // the server shows the file as a chip; a missing thumb is not an error
  }
}

function nameFromUri(uri: string, fallback: string): string {
  const last = decodeURIComponent(uri.split('?')[0].split('/').pop() ?? '');
  return safeFileName(last || fallback);
}

/** Opens the gallery. null: cancelled. A photo over the limit is re-encoded (2560 max, JPEG 85); throws only if still too big. */
export async function pickPhoto(meta: ChatMeta): Promise<Outgoing | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: false, quality: 1 });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  const name = safeFileName(a.fileName || nameFromUri(a.uri, 'photo.jpg'));
  if (isOverLimit(sizeOf(a.fileSize, a.uri), meta)) {
    const box = fitWithin(a.width, a.height, REENCODE_MAX);
    const out = await ImageManipulator.manipulateAsync(a.uri, [{ resize: box }], { compress: REENCODE_QUALITY, format: ImageManipulator.SaveFormat.JPEG, base64: true });
    const data = cleanB64(out.base64 ?? '');
    const size = base64Size(data);
    if (!data || size > meta.max_attachment_bytes) throw new Error(tooBigText(meta));
    return { file_name: jpgName(name), mime_type: 'image/jpeg', data_b64: data, thumb_b64: await makeThumb(out.uri, out.width, out.height), size_bytes: size };
  }
  const data = await readBase64(a.uri);
  return {
    file_name: name,
    mime_type: a.mimeType || 'image/jpeg',
    data_b64: data,
    thumb_b64: await makeThumb(a.uri, a.width, a.height),
    size_bytes: base64Size(data),
  };
}

/** Opens the system file picker. null: cancelled. Never re-encoded; throws when over the limit (before reading it). */
export async function pickFile(meta: ChatMeta): Promise<Outgoing | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: false, copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  if (isOverLimit(sizeOf(a.size, a.uri), meta)) throw new Error(tooBigText(meta));
  const mime = a.mimeType || 'application/octet-stream';
  const data = await readBase64(a.uri);
  let thumb: string | null = null;
  if (mime.startsWith('image/')) {
    try {
      const dim = await imageSize(a.uri);
      thumb = await makeThumb(a.uri, dim.width, dim.height);
    } catch {
      thumb = null;
    }
  }
  return { file_name: safeFileName(a.name || nameFromUri(a.uri, 'file')), mime_type: mime, data_b64: data, thumb_b64: thumb, size_bytes: base64Size(data) };
}

/** Downloads the attachment, keeps it in the cache folder under its (sanitised) name and opens the share sheet. */
export async function openAttachment(a: Attachment): Promise<void> {
  const got = await api.attachment(a.id);
  const dir = new Directory(Paths.cache, `attachment-${a.id}`);
  dir.create({ idempotent: true, intermediates: true });
  const file = new File(dir, safeFileName(got.file_name || a.file_name));
  file.create({ overwrite: true });
  await file.write(got.data_b64, { encoding: 'base64' });
  if (!(await Sharing.isAvailableAsync())) throw new Error('This phone cannot open files from LSH.');
  await Sharing.shareAsync(file.uri, { mimeType: got.mime_type || a.mime_type });
}
