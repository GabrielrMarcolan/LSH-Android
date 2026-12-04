// Native side of chat attachments: pick a photo or a file, and open a received one.
// The rules (limits, names, sizes) live in attachmentRules.ts; the server enforces them again.
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import * as Sharing from 'expo-sharing';
import { Directory, File, Paths } from 'expo-file-system';
import * as api from '../api/chat';
import type { Attachment } from '../api/chat';
import { base64Size, safeFileName } from './attachmentRules';
import type { Outgoing } from './attachmentRules';

// Same as the PC (qt_app.py _add_pending_attachment): thumbnails fit 280x280, JPEG quality 80.
const THUMB_MAX = 280;
const THUMB_QUALITY = 0.8;

/** Base64 without line breaks: the server decodes it strictly. */
async function readBase64(uri: string): Promise<string> {
  return (await new File(uri).base64()).replace(/\s+/g, '');
}

async function makeThumb(uri: string, width: number, height: number): Promise<string | null> {
  try {
    const scale = Math.min(1, THUMB_MAX / Math.max(width, height, 1));
    const actions = scale < 1 ? [{ resize: { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) } }] : [];
    const out = await ImageManipulator.manipulateAsync(uri, actions, { compress: THUMB_QUALITY, format: ImageManipulator.SaveFormat.JPEG, base64: true });
    return out.base64 ? out.base64.replace(/\s+/g, '') : null;
  } catch {
    return null; // the server shows the file as a chip; a missing thumb is not an error
  }
}

function nameFromUri(uri: string, fallback: string): string {
  const last = decodeURIComponent(uri.split('?')[0].split('/').pop() ?? '');
  return safeFileName(last || fallback);
}

/** Opens the gallery. null: cancelled, or no permission to read the photos. */
export async function pickPhoto(): Promise<Outgoing | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: false, quality: 1 });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  const data = await readBase64(a.uri);
  return {
    file_name: safeFileName(a.fileName || nameFromUri(a.uri, 'photo.jpg')),
    mime_type: a.mimeType || 'image/jpeg',
    data_b64: data,
    thumb_b64: await makeThumb(a.uri, a.width, a.height),
    size_bytes: base64Size(data),
  };
}

/** Opens the system file picker. null: cancelled. */
export async function pickFile(): Promise<Outgoing | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: false, copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  const data = await readBase64(a.uri);
  return {
    file_name: safeFileName(a.name || nameFromUri(a.uri, 'file')),
    mime_type: a.mimeType || 'application/octet-stream',
    data_b64: data,
    thumb_b64: null,
    size_bytes: base64Size(data),
  };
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
