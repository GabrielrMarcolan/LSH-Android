// The map image on disk (cache folder), one file per stamp. The store keeps only the file URI.
import { Directory, File, Paths } from 'expo-file-system';

/** The cache file name for a stamp: reversible (the stamp is URI-encoded), plus the extension of the image kind. */
export function imageFileName(stamp: string, mime?: string): string {
  const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/png' ? 'png' : 'img';
  return `map-${encodeURIComponent(stamp)}.${ext}`;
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

/** The stamp a cache file name was saved under (null: not a map image file). */
export function stampOfFileName(name: string): string | null {
  const m = /^map-(.+)\.(?:png|jpg|img)$/.exec(name);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch { return null; }
}

/** After a restart / new login: the cached file saved under `stamp` (its URI, no download), and every other
 *  map-* file deleted. null when there is none ('' adopts nothing and clears them all). */
export function adoptImage(stamp: string): string | null {
  let found: string | null = null;
  try {
    for (const entry of new Directory(Paths.cache).list()) {
      const saved = stampOfFileName(entry.name);
      if (saved === null) continue;
      if (stamp && saved === stamp && found === null) found = entry.uri;
      else deleteImage(entry.uri);
    }
  } catch { /* no cache folder to read: nothing to adopt */ }
  return found;
}
