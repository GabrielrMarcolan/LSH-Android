// The map image on disk (cache folder), one file per stamp. The store keeps only the file URI.
import { File, Paths } from 'expo-file-system';

/** The cache file name for a stamp: only safe characters, and the extension of the image kind. */
export function imageFileName(stamp: string, mime?: string): string {
  const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/png' ? 'png' : 'img';
  return `map-${stamp.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64)}.${ext}`;
}

/** Writes the base64 image and returns its file URI. */
export async function writeImage(stamp: string, b64: string, mime?: string): Promise<string> {
  const file = new File(Paths.cache, imageFileName(stamp, mime));
  file.create({ overwrite: true });
  await file.write(b64, { encoding: 'base64' });
  return file.uri;
}

/** Best effort: a file that is already gone is not an error. */
export function deleteImage(uri: string): void {
  try { new File(uri).delete(); } catch { /* already gone */ }
}
